import { bank, grammar, validateBank } from './bank';
import { lessons } from './grammar-data';
import { partInfo } from './exam.controller';

const lab = bank.filter((e) => e.source === 'manual');
describe('question bank', () => {
  it('publishes self-authored exams that are not marked official', () => {
    expect(lab.map((e) => e.id)).toEqual(['lab-mini-01', 'lab-practice-01']);
    for (const e of lab) {
      expect(e.provenance).toMatch(/not an official/);
      expect(['licensed']).not.toContain(e.source);
    }
  });
  it('covers Part 1-7 with grouped and multi-passage items', () => {
    const [mini, practice] = lab;
    for (const e of [mini, practice])
      expect([...new Set(e.groups.map((g) => g.part))].sort()).toEqual([
        1, 2, 3, 4, 5, 6, 7,
      ]);
    const groups = practice.groups;
    for (const part of [3, 4, 6, 7])
      expect(
        groups.some((g) => g.part === part && g.questions.length >= 2),
      ).toBe(true);
    expect(
      groups.some((g) => g.part === 7 && (g.passages?.length ?? 0) >= 2),
    ).toBe(true);
    expect(groups.some((g) => g.part === 7 && g.passages?.length === 1)).toBe(
      true,
    );
    expect(partInfo(lab).every((p) => p.count > 0 && p.examId)).toBe(true);
  });
  it('never uses silent audio for authored listening items', () => {
    for (const e of lab)
      for (const g of e.groups.filter((x) => x.part <= 4)) {
        expect(g.audio).toBe('script-only');
        expect(g.script).toBeTruthy();
        expect(g.transcript).toBeUndefined();
      }
  });
  it('rejects authored questions without difficulty or Vietnamese explanation', () => {
    const copy = structuredClone(lab[0]);
    delete copy.groups[0].questions[0].difficulty;
    expect(() => validateBank(copy)).toThrow('Invalid exam bank');
    const plain = structuredClone(lab[0]);
    plain.groups[0].questions[0].explanation = 'English only.';
    expect(() => validateBank(plain)).toThrow('Invalid exam bank');
  });
  it('has Part 5 questions for every grammar topic and a lesson for each', () => {
    const part5 = lab[1].groups
      .filter((g) => g.part <= 6)
      .flatMap((g) => g.questions);
    for (const topic of grammar) {
      expect(
        part5.filter((q) => q.topic === topic).length,
      ).toBeGreaterThanOrEqual(2);
      const lesson = lessons.find((l) => l.topic === topic);
      expect(lesson).toBeDefined();
      expect(lesson?.theory.length).toBeGreaterThan(0);
      expect(lesson?.formulas.length).toBeGreaterThan(0);
      expect(lesson?.examples.every((x) => x.en && x.vi)).toBe(true);
      expect(lesson?.mistakes.length).toBeGreaterThan(0);
      expect(lesson?.tips.length).toBeGreaterThan(0);
    }
    expect(lessons.map((l) => l.topic)).toEqual(grammar);
  });
});
