import { SubscriptionService } from '../../subscription/subscription.service';
import { DataSource } from 'typeorm';
import { Test } from '@nestjs/testing';
import { RetrievalService } from '../../retrieval/retrieval.service';
import { SessionRepository } from '../sessions/session.repository';
import { ContentLlmProvider } from './content-llm.provider';
import { ContentRepository } from './content.repository';
import { ContentService } from './content.service';
import type { GenerationInput, ValidatedContent } from './content.types';

const reading = {
  title: 'Training update',
  genre: 'email',
  passage: 'We must reschedule the training.',
  translation: 'Chúng ta phải dời lịch đào tạo.',
  sourceUses: [],
};
const dialogue = {
  title: 'Training plans',
  transcriptLines: [
    {
      speaker: 'A',
      text: 'Can we reschedule?',
      translation: 'Dời lịch được không?',
    },
    { speaker: 'B', text: 'Yes, of course.', translation: 'Được chứ.' },
  ],
  sourceUses: [],
};

async function setup(
  passageCount?: number | null,
  dialogCount?: number | null,
) {
  const config = { passageCount, dialogCount, targetWordCoveragePercent: 100 };
  const session = {
    set_id: '8',
    set: { title: 'Schedule' },
    settings: { config },
    word_links: [{ role: 'target', word: { id: '7', word: 'reschedule' } }],
  };
  const findOne = jest.fn().mockResolvedValue(session);
  const rows: (ValidatedContent & {
    id: string;
    session_id: string;
    created_at: Date;
  })[] = [];
  const saveMissing = jest.fn(
    (
      _user: string,
      id: string,
      _counts: unknown,
      drafts: ValidatedContent[],
    ) => {
      for (const draft of drafts) {
        rows.push({
          ...draft,
          id: String(rows.length + 1),
          session_id: id,
          created_at: new Date(),
        });
      }
      return Promise.resolve(rows);
    },
  );
  const generate = jest.fn(({ activityType, count }: GenerationInput) =>
    Promise.resolve({
      output: {
        items: Array.from({ length: count }, (_, i) =>
          activityType === 'reading'
            ? { ...reading, passage: reading.passage + ' Item ' + i }
            : {
                ...dialogue,
                transcriptLines: dialogue.transcriptLines.map((l) => ({
                  ...l,
                  text: l.text + ' Item ' + i,
                })),
              },
        ),
      },
      isMockContent: true,
    }),
  );
  const module = await Test.createTestingModule({
    providers: [
      SubscriptionService,
      { provide: DataSource, useValue: {} },
      ContentService,
      RetrievalService,
      { provide: SessionRepository, useValue: { findOne } },
      {
        provide: ContentRepository,
        useValue: { list: () => rows, saveMissing },
      },
      { provide: ContentLlmProvider, useValue: { generate } },
    ],
  }).compile();
  const service = module.get(ContentService);
  return {
    run: () => service.generate('1', '2'),
    generate,
    saveMissing,
    config,
    rows,
    findOne,
  };
}

describe('ContentService.generate', () => {
  it.each([
    [0, 2],
    [2, 0],
    [2, 1],
    [5, 5],
  ])('generates %i readings and %i dialogues and reuses them', async (r, d) => {
    const { run, generate, saveMissing } = await setup(r, d);
    const result = await run();
    const calls = generate.mock.calls.map(([input]) => [
      input.activityType,
      input.count,
    ]);
    expect(calls).toEqual([
      ...(r ? [['reading', r]] : []),
      ...(d ? [['listening', d]] : []),
    ]);
    expect(result.contents).toHaveLength(r + d);
    expect(
      result.contents.filter((c) => c.activityType === 'reading'),
    ).toHaveLength(r);
    expect(
      result.contents.filter((c) => c.activityType === 'listening'),
    ).toHaveLength(d);
    expect(saveMissing.mock.calls[0][2]).toEqual({ reading: r, dialogue: d });
    expect(await run()).toEqual(result);
    expect(generate).toHaveBeenCalledTimes(Number(r > 0) + Number(d > 0));
    expect(saveMissing).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0, 0],
    [-1, 1],
    [1, 6],
    [1.5, 0],
  ])('rejects counts %i / %i before generation', async (r, d) => {
    const { run, generate, saveMissing } = await setup(r, d);
    await expect(run()).rejects.toMatchObject({ status: 400 });
    expect(generate).not.toHaveBeenCalled();
    expect(saveMissing).not.toHaveBeenCalled();
  });

  it('keeps the legacy default for null and missing settings', async () => {
    const { run, generate } = await setup(null);
    expect((await run()).contents).toHaveLength(2);
    expect(generate.mock.calls.map(([input]) => input.count)).toEqual([1, 1]);
  });

  it('fills only the gap and preserves old disabled content in storage', async () => {
    const { run, config, generate, rows } = await setup(1, 1);
    await run();
    config.passageCount = 0;
    config.dialogCount = 2;
    const result = await run();
    expect(generate).toHaveBeenCalledTimes(3);
    expect(generate).toHaveBeenLastCalledWith(
      expect.objectContaining({ activityType: 'listening', count: 1 }),
    );
    expect(result.contents.map((c) => c.id)).toEqual(['2', '3']);
    expect(rows).toHaveLength(3);
    expect(await run()).toEqual(result);
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it('checks ownership before count validation', async () => {
    const { run, findOne, generate, saveMissing } = await setup(0, 0);
    findOne.mockResolvedValue(null);
    await expect(run()).rejects.toMatchObject({ status: 404 });
    expect(generate).not.toHaveBeenCalled();
    expect(saveMissing).not.toHaveBeenCalled();
  });

  it('does not persist either batch if coverage fails', async () => {
    const { run, generate, saveMissing } = await setup(1, 1);
    generate.mockResolvedValueOnce({
      output: { items: [{ ...reading, passage: 'We must meet today.' }] },
      isMockContent: true,
    });
    await expect(run()).rejects.toMatchObject({ status: 502 });
    expect(generate).toHaveBeenCalledTimes(2);
    expect(saveMissing).not.toHaveBeenCalled();
  });
});

it('coalesces concurrent requests before provider calls', async () => {
  const { run, generate, saveMissing } = await setup(1, 1);
  const [a, b] = await Promise.all([run(), run()]);
  expect(a).toEqual(b);
  expect(generate).toHaveBeenCalledTimes(2);
  expect(saveMissing).toHaveBeenCalledTimes(1);
});
