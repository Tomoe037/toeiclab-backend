import { cleanDetail } from '../audit.service';
import { digest } from './content.service';
import { speakingTasks, writingTasks } from '../../personalized/skills/data';
import { lessons } from '../../personalized/exam/grammar-data';
import { bank } from '../../personalized/exam/bank';
import { checkMigrationTarget } from '../../database/migration-guard';
import { validateContent } from './validators';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isUnsignedBigIntId } from '../../personalized/unsigned-bigint-id';

describe('admin content', () => {
  it('accepts every static item (static bank stays compatible)', () => {
    for (const t of writingTasks)
      expect(validateContent('writing', t).slug).toBe(t.id);
    for (const t of speakingTasks)
      expect(validateContent('speaking', t).slug).toBe(t.id);
    for (const l of lessons)
      expect(validateContent('grammar', l).slug).toBe(l.topic);
    for (const e of bank.filter((x) => x.source !== 'fixture'))
      expect(validateContent('exams', e).slug).toBe(e.id);
  });
  it('rejects invalid content', () => {
    const w = { ...writingTasks[0] };
    expect(() =>
      validateContent('writing', { ...w, minWords: 99, maxWords: 1 }),
    ).toThrow();
    expect(() => validateContent('writing', { ...w, extra: 1 })).toThrow(
      'Unknown field',
    );
    expect(() =>
      validateContent('speaking', { ...speakingTasks[0], text: undefined }),
    ).toThrow();
    expect(() =>
      validateContent('grammar', { ...lessons[0], topic: 'made-up' }),
    ).toThrow();
    const e = structuredClone(bank[1]);
    e.groups[0].questions[0].key = 'Z';
    expect(() => validateContent('exams', e)).toThrow();
    expect(() => validateContent('exams', { ...bank[0] })).toThrow('Fixture');
  });
  it('digest is stable regardless of key order and changes with content', () => {
    expect(digest([{ a: 1, b: 2 }])).toBe(digest([{ b: 2, a: 1 }]));
    expect(digest([{ a: 1 }])).not.toBe(digest([{ a: 2 }]));
  });
  it('audit keeps only whitelisted non-sensitive keys', () => {
    expect(
      cleanDetail({
        days: 7,
        reason: 'x',
        password: 'p',
        token: 't',
        cookie: 'c',
        body: { a: 1 },
      }),
    ).toEqual({ days: 7, reason: 'x' });
  });
  it('migration guard: trial identity unchanged, others need matching approval', () => {
    const trial = {
      db: 'toeiclab_migration_test',
      port: 3307,
      uuid: '9e94aedb-face-11f1-91f4-30169db5818b',
    };
    expect(() => checkMigrationTarget(trial, {})).not.toThrow();
    const other = { db: 'prod_db', port: 3306, uuid: 'x' };
    expect(() => checkMigrationTarget(other, {})).toThrow('not approved');
    expect(() =>
      checkMigrationTarget(other, { MIGRATION_TARGET: 'h:3306/prod_db' }),
    ).toThrow();
    expect(() =>
      checkMigrationTarget(other, {
        MIGRATION_TARGET: 'h:3306/prod_db',
        MIGRATION_APPROVED: 'deploy',
      }),
    ).not.toThrow();
    expect(() =>
      checkMigrationTarget(other, {
        MIGRATION_TARGET: 'h:3306/other',
        MIGRATION_APPROVED: 'deploy',
      }),
    ).toThrow();
    expect(() =>
      checkMigrationTarget(
        { ...other, db: 'toeic_db' },
        { MIGRATION_TARGET: 'h:3306/toeic_db', MIGRATION_APPROVED: 'deploy' },
      ),
    ).toThrow();
  });

  it('sample import files stay valid', () => {
    const dir = join(__dirname, '../../../docs/samples/content');
    for (const [file, type] of [
      ['writing', 'writing'],
      ['speaking', 'speaking'],
      ['exams', 'exams'],
      ['grammar', 'grammar'],
    ] as const) {
      const body = JSON.parse(
        readFileSync(join(dir, file + '.import.json'), 'utf8'),
      ) as { items: unknown[] };
      for (const it of body.items)
        expect(validateContent(type, it).slug).toBeTruthy();
    }
  });

  it('keeps BIGINT ids above MAX_SAFE_INTEGER exact', () => {
    const big = '18405493567013053800';
    expect(String(Number(big))).not.toBe(big);
    expect(isUnsignedBigIntId(big)).toBe(true);
    expect(isUnsignedBigIntId('18446744073709551616')).toBe(false);
    expect(cleanDetail({ requestId: 'r', count: 2 })).toEqual({
      requestId: 'r',
      count: 2,
    });
  });

  it('demo pack carries Mini Test 02 and 03 with 40 questions each', () => {
    const file = join(
      __dirname,
      '../../../docs/samples/content/demo-pack/exams.import.json',
    );
    const items = (
      JSON.parse(readFileSync(file, 'utf8')) as {
        items: {
          id: string;
          timing?: unknown;
          groups: { questions: unknown[] }[];
        }[];
      }
    ).items;
    for (const id of ['lab-mini-02', 'lab-mini-03']) {
      const e = items.find((x) => x.id === id);
      expect(e?.timing).toBeDefined();
      expect(e?.groups.reduce((n, g) => n + g.questions.length, 0)).toBe(40);
    }
  });
  it('demo pack validates and meets the agreed volume', () => {
    const dir = join(__dirname, '../../../docs/samples/content/demo-pack');
    const load = (f: string) =>
      (
        JSON.parse(readFileSync(join(dir, f + '.import.json'), 'utf8')) as {
          items: unknown[];
        }
      ).items;
    const slugs = new Set<string>();
    for (const t of ['grammar', 'exams', 'writing', 'speaking'] as const)
      for (const it of load(t)) {
        const v = validateContent(t, it);
        expect(slugs.has(t + '/' + v.slug)).toBe(false);
        slugs.add(t + '/' + v.slug);
      }
    expect(lessons.length + load('grammar').length).toBeGreaterThanOrEqual(25);
    const exam = load('exams')[0] as {
      groups: { part: number; questions: unknown[]; passages?: unknown[] }[];
    };
    const q = (p: number) =>
      exam.groups
        .filter((g) => g.part === p)
        .reduce((n, g) => n + g.questions.length, 0);
    expect(q(5)).toBeGreaterThanOrEqual(30);
    expect(
      exam.groups.filter((g) => g.part === 6).length,
    ).toBeGreaterThanOrEqual(4);
    expect(
      exam.groups.filter((g) => g.part === 7).length,
    ).toBeGreaterThanOrEqual(3);
    expect(
      exam.groups.some((g) => g.part === 7 && (g.passages?.length ?? 0) > 1),
    ).toBe(true);
  });
});
