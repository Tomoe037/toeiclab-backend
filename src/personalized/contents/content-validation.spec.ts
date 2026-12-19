import { validateGeneratedContents } from './content-validation';
import type { GenerationInput } from './content.types';

const input: GenerationInput = {
  activityType: 'reading',
  count: 1,
  topic: 'Lịch hẹn',
  currentLevel: 'Intermediate',
  difficulty: 'medium',
  minCoveragePercent: 75,
  targetParts: [7],
  words: [
    { id: '1', term: 'reschedule', meaning: 'đổi lịch', role: 'target' },
    { id: '2', term: 'receipt', meaning: 'biên lai', role: 'target' },
    { id: '3', term: 'refund', meaning: 'hoàn tiền', role: 'review' },
  ],
  sources: [
    {
      reference: {
        reference_id: 'toeic-p7-schedule-updates-v1',
        title: 'Thay đổi lịch hẹn',
        source_type: 'toeic_pattern',
        topic: 'Thay đổi lịch hẹn',
        part: 7,
        excerpt: 'Đọc email đổi lịch.',
        source_url: 'https://www.ets.org/toeic/about/listening-reading.html',
        is_demo_illustration: true,
      },
      keywords: ['reschedule'],
    },
  ],
};

const reading = {
  title: 'Training update',
  genre: 'email',
  passage:
    'We must reschedule the training. Please keep your receipt for the refund.',
  translation:
    'Chúng ta phải dời buổi đào tạo. Hãy giữ biên lai để được hoàn tiền.',
  sourceUses: [
    {
      referenceId: 'toeic-p7-schedule-updates-v1',
      evidence: 'We must reschedule the training.',
    },
  ],
};

describe('validateGeneratedContents', () => {
  it('counts target and review matches from the English content and checks citations', () => {
    const [content] = validateGeneratedContents(
      { items: [reading] },
      input,
      true,
    );
    expect(content.body.coverageWords).toEqual([
      'reschedule',
      'receipt',
      'refund',
    ]);
    expect(content.body.references).toEqual([input.sources[0].reference]);
    expect(content.validation.coveredTargetWordIds).toEqual(['1', '2']);
    expect(content.validation.coveragePercent).toBe(100);
  });

  it('ignores title, translation and substrings when checking the target threshold', () => {
    expect(() =>
      validateGeneratedContents(
        {
          items: [
            {
              ...reading,
              title: 'Your receipt',
              passage:
                'We must reschedule the training. The prereceipt is attached.',
              translation: 'Dời lịch. receipt',
            },
          ],
        },
        input,
        true,
      ),
    ).toThrow('chưa đạt 75%');
  });

  it('rejects a citation whose evidence neither appears nor matches the provided source', () => {
    expect(() =>
      validateGeneratedContents(
        {
          items: [
            {
              ...reading,
              sourceUses: [
                {
                  referenceId: 'toeic-p7-schedule-updates-v1',
                  evidence: 'Please keep your receipt',
                },
              ],
            },
          ],
        },
        input,
        true,
      ),
    ).toThrow('Không xác minh được bằng chứng');
    expect(() =>
      validateGeneratedContents(
        { items: [{ title: 'Incomplete' }] },
        input,
        true,
      ),
    ).toThrow('sai cấu trúc');
  });

  it('requires at least two speakers for Listening and excludes speaker labels from coverage', () => {
    const line = {
      speaker: 'Manager',
      text: 'Could we reschedule the training?',
      translation: 'Có thể dời buổi đào tạo không?',
    };
    const listening = { ...input, activityType: 'listening' as const };
    const draft = { title: 'A training call', sourceUses: [] };
    expect(() =>
      validateGeneratedContents(
        {
          items: [{ ...draft, transcriptLines: [line, { ...line }] }],
        },
        listening,
        true,
      ),
    ).toThrow('ít nhất hai người nói');
    expect(() =>
      validateGeneratedContents(
        {
          items: [
            {
              ...draft,
              transcriptLines: [line, { ...line, speaker: 'receipt' }],
            },
          ],
        },
        listening,
        true,
      ),
    ).toThrow('chưa đạt 75%');
  });
});

it('rejects duplicate passages and ignores token fragments', () => {
  expect(() =>
    validateGeneratedContents(
      { items: [reading, reading] },
      { ...input, count: 2 },
      true,
    ),
  ).toThrow('Duplicate');
  const [r] = validateGeneratedContents(
    {
      items: [
        {
          ...reading,
          passage: 'The department will issue an invoice.',
          sourceUses: [],
        },
      ],
    },
    {
      ...input,
      minCoveragePercent: 0,
      words: ['art', 'he', 'issue an invoice'].map((term) => ({
        id: term,
        term,
        role: 'target',
        meaning: null,
      })),
    },
    true,
  );
  expect(r.body.coverageWords).toEqual(['issue an invoice']);
});
