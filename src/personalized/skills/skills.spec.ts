import {
  assess,
  NoAssessmentProvider,
  unavailable,
  type AssessmentProvider,
} from './assessment';
import { speakingTasks, writingTasks } from './data';
import {
  begin,
  completeSpeaking,
  countWords,
  saveDraft,
  submitWriting,
} from './engine';

describe('writing/speaking foundation', () => {
  it('counts words', () => {
    expect(countWords("  Don't stop-gap  now. 3 times ")).toBe(5);
    expect(countWords('')).toBe(0);
  });
  it('covers all ETS task groups with required fields', () => {
    expect(new Set(writingTasks.map((t) => t.type)).size).toBe(3);
    expect(new Set(speakingTasks.map((t) => t.type)).size).toBe(5);
    for (const t of writingTasks)
      expect(t.reference.text.length).toBeGreaterThan(20);
    for (const t of writingTasks.filter((x) => x.type === 'picture-sentence'))
      expect(t.keywords).toHaveLength(2);
    const read = speakingTasks.find((t) => t.type === 'read-aloud');
    expect([read?.prepSeconds, read?.responseSeconds]).toEqual([45, 45]);
    expect(
      speakingTasks.find((t) => t.etsQuestion === 'Q11')?.responseSeconds,
    ).toBe(60);
  });
  it('drafts, submits and replays idempotently', () => {
    const s = begin('writing', 'wp-01', 1);
    saveDraft(s, { revision: 0, text: 'A mechanic is repairing a bicycle.' });
    expect(s.revision).toBe(1);
    expect(() => saveDraft(s, { revision: 0, text: 'x' })).toThrow(
      'STALE_REVISION',
    );
    expect(() => saveDraft(s, { revision: 1, text: 'x', score: 9 })).toThrow(
      'INVALID_FIELDS',
    );
    const body = {
      revision: 1,
      submissionId: 'sub-1',
      text: 'A mechanic is repairing a bicycle.',
    };
    submitWriting(s, body, 5);
    const rev = s.revision;
    submitWriting(s, body, 6);
    expect(s.revision).toBe(rev);
    expect(() =>
      submitWriting(s, { ...body, submissionId: 'sub-2' }, 7),
    ).toThrow('SUBMITTED');
    expect(() => saveDraft(s, { revision: rev, text: 'late' })).toThrow(
      'SUBMITTED',
    );
    expect(() =>
      submitWriting(
        begin('writing', 'wp-01', 1),
        { revision: 0, submissionId: 'a', text: '  ' },
        1,
      ),
    ).toThrow('EMPTY_RESPONSE');
  });
  it('speaking accepts only local-recording metadata', () => {
    const s = begin('speaking', 'sr-01', 1);
    expect(() =>
      completeSpeaking(s, { revision: 0, submissionId: 'a', audio: 'AAAA' }, 2),
    ).toThrow('INVALID_FIELDS');
    expect(() =>
      completeSpeaking(
        s,
        { revision: 0, submissionId: 'a', recording: { mode: 'upload' } },
        2,
      ),
    ).toThrow('INVALID_RECORDING');
    completeSpeaking(
      s,
      {
        revision: 0,
        submissionId: 'a',
        recording: { mode: 'client-local', durationMs: 4000 },
      },
      2,
    );
    expect(s.status).toBe('submitted');
  });
  it('reports assessmentUnavailable without fake scores; mock is only for tests', async () => {
    const none = await assess(
      new NoAssessmentProvider(),
      'speaking',
      {} as never,
    );
    expect(none).toMatchObject({
      status: 'assessmentUnavailable',
      scores: null,
      estimatedToeicScore: null,
      pronunciationVerified: false,
    });
    expect(unavailable('writing').criteria).toEqual([
      'grammar',
      'vocabulary',
      'coherence',
      'taskCompletion',
    ]);
    const mock: AssessmentProvider = {
      available: true,
      assessWriting: () =>
        Promise.resolve([
          { criterion: 'grammar', score: 1, max: 5, feedback: 'MOCK' },
        ]),
      assessSpeaking: () => Promise.reject(new Error('x')),
    };
    expect((await assess(mock, 'writing', {} as never)).status).toBe('graded');
    expect((await assess(mock, 'speaking', {} as never)).status).toBe(
      'assessmentUnavailable',
    );
  });
});
