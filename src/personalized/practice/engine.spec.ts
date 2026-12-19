import { quiz, grade, blanks, comprehension } from './engine';
const words = ['business', 'check-in', 'invoice', 'refund'].map((word, i) => ({
  id: String(i),
  word,
  meaning: ['kinh doanh', 'nhận phòng', 'hóa đơn', 'hoàn tiền'][i],
  example: 'Please review the ' + word + ' now.',
}));
describe('objective practice', () => {
  it.each([
    ['business', 'Business', true],
    ['business meeting', ' Business   meeting ', true],
    ['business', 'buisness', false],
    ['check-in', 'check in', false],
    ['check-in', 'check‑in', true],
    ["don't", 'don’t', true],
    ['café', 'café', true],
    ['business', 'business.', false],
  ] as const)('typing %s / %s', (expected, answer, ok) => {
    expect(
      grade([{ id: 'q', prompt: '', expected }], { q: answer }).correct,
    ).toBe(Number(ok));
  });
  it.each(['english', 'meaning', 'context'] as const)(
    'unique %s choices',
    (mode) => {
      const q = quiz(words, mode)[0];
      expect(new Set(q.options).size).toBe(4);
      expect(grade([q], { q1: q.expected }).accuracy).toBe(100);
      expect(
        grade([q], { q1: q.options!.find((v) => v !== q.expected)! }).accuracy,
      ).toBe(0);
    },
  );
  it('excludes overlapping senses and ambiguous options', () => {
    expect(() => quiz(words.slice(1), 'meaning')).toThrow();
    expect(() =>
      quiz(
        [
          ...words,
          {
            ...words[0],
            word: 'trade',
            id: '5',
            meaning: 'kinh doanh; thương mại',
          },
        ],
        'english',
      ),
    ).toThrow();
  });
  const cue = {
    utteranceId: 'u',
    segmentId: 's',
    startMs: 0,
    endMs: 300,
    text: "Don't check-in before 10 today.",
  };
  it.each([
    [30, 2],
    [50, 3],
    [100, 5],
  ])('mask %i percent', (ratio, n) => {
    const [q] = blanks([cue], ratio);
    expect(q.prompt.match(/___/g)).toHaveLength(n);
    expect(q.segmentId).toBe('s');
    expect(q.utteranceId).toBe('u');
    expect(grade([q], { q1: q.expected + '!' }).correct).toBe(1);
    expect(grade([q], { q1: q.expected + ' more' }).items[0].status).toBe(
      'extra',
    );
    expect(grade([q], {}).items[0].status).toBe('missing');
  });
  it('short transcript and punctuation', () => {
    expect(blanks([{ ...cue, text: 'Hi!' }], 30)[0].prompt).toBe('___!');
    expect(() => blanks([{ ...cue, text: '...' }], 100)).toThrow();
  });
  it('authored comprehension fixture retains the explanation after grading', () => {
    const item = {
      prompt: 'When does the office open?',
      options: ['At nine', 'At ten', 'At noon', 'At six'],
      correctIndex: 0,
      explanation: 'The notice says 9 AM.',
    };
    expect(
      grade(comprehension([item]), { q1: 'At nine' }).items[0].explanation,
    ).toBe(item.explanation);
    expect(() => comprehension([{ ...item, correctIndex: 4 }])).toThrow();
  });
});
