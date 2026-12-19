import { sample, validateBank } from './bank';
import { change, player, start, expire, retry } from './engine';
describe('exam', () => {
  it('validates the published fixture, grouped Parts and grammar reuse', () => {
    const e = validateBank(sample);
    expect(new Set(e.groups.map((g) => g.part)).size).toBe(7);
    expect(
      start(e, { mode: 'topic', topic: 'adverbs' }, 0).exam.groups[0]
        .questions[0].id,
    ).toBe('p5b');
    expect(
      start(e, { mode: 'type', kind: 'grammar' }, 0).exam.groups,
    ).toHaveLength(2);
  });
  it.each(['option', 'duplicate', 'audio', 'image', 'status', 'key', 'group'])(
    'rejects invalid %s',
    (what) => {
      const e = structuredClone(sample),
        g = e.groups[0],
        q = g.questions[0];
      if (what === 'option') q.options.pop();
      if (what === 'duplicate') q.options[1] = 'a';
      if (what === 'audio') delete g.audio;
      if (what === 'image') delete g.image;
      if (what === 'status') Object.assign(e, { status: 'hidden' });
      if (what === 'key') q.key = '';
      if (what === 'group') e.groups[2].questions.pop();
      expect(() => validateBank(e)).toThrow();
    },
  );
  it('uses server deadlines and expires saved answers across F5', () => {
    const s = start(sample, { mode: 'mini' }, 1000);
    change(
      s,
      { revision: 0, answers: { p1: 'A' }, flags: ['p1'] },
      false,
      2000,
    );
    expect(player('x', s, 3000).remainingSeconds).toBe(478);
    expect(() =>
      change(s, { revision: 1, answers: { p5a: 'B' } }, false, 180999),
    ).toThrow();
    expect(() =>
      change(s, { revision: 1, answers: { p1: 'C' } }, false, 181000),
    ).toThrow();
    change(s, { revision: 1, answers: { p5a: 'B' } }, false, 181000);
    expect(() =>
      change(
        s,
        { revision: 2, answers: {}, submissionId: 'late' },
        true,
        481000,
      ),
    ).toThrow();
    expire(s, 500000);
    expect(s.status).toBe('expired');
    expect(s.result?.correct).toBe(2);
    expect(s.submittedAt).toBe(481000);
  });
  it('keeps snapshots, rejects client scores and grades once', () => {
    const e = structuredClone(sample);
    const s = start(e, { mode: 'part', part: 5 }, 0);
    e.groups[4].questions[0].key = 'C';
    expect(JSON.stringify(player('1', s, 10))).not.toMatch(
      /"key"|explanation|transcript/,
    );
    const body = {
      revision: 0,
      submissionId: 'sub',
      answers: { p5a: 'B', p5b: 'A' },
    };
    expect(() => change(s, { ...body, score: 100 }, true, 1)).toThrow();
    change(s, body, true, 2);
    change(s, body, true, 3);
    expect(s.revision).toBe(1);
    expect(s.result).toMatchObject({
      correct: 1,
      incorrect: 1,
      unanswered: 1,
      accuracy: 33.33,
      sections: { reading: { total: 3 } },
      parts: { 5: { correct: 1 } },
    });
    expect(retry(s, 4).exam.groups[0].questions).toHaveLength(2);
  });
  it('only published snapshots may start', () => {
    expect(() =>
      start({ ...sample, status: 'draft' }, { mode: 'mini' }, 0),
    ).toThrow();
  });
  it('uses separate full configuration only for a full bank', () => {
    expect(() => start(sample, { mode: 'full' }, 0)).toThrow();
    expect(
      start(
        {
          ...sample,
          source: 'manual',
          full: true,
          timing: { listening: 20, reading: 40 },
        },
        { mode: 'full' },
        0,
      ).expiresAt,
    ).toBe(60000);
  });
});
