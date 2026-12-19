import {
  allGrammar,
  validateBank,
  type Exam,
} from '../../personalized/exam/bank';
import type { Lesson } from '../../personalized/exam/grammar-data';
import type { SpeakingTask, WritingTask } from '../../personalized/skills/data';

export const contentTypes = [
  'exams',
  'grammar',
  'writing',
  'speaking',
] as const;
export type ContentType = (typeof contentTypes)[number];
export const isContentType = (v: string): v is ContentType =>
  (contentTypes as readonly string[]).includes(v);
export const slugPattern = /^[a-zA-Z0-9-]{1,64}$/;
type Obj = Record<string, unknown>;
const fail = (m: string): never => {
  throw new Error(m);
};
const isObj = (v: unknown): v is Obj =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const str = (o: Obj, k: string, max = 4000) => {
  const v = o[k];
  if (typeof v !== 'string' || !v.trim() || v.length > max)
    fail(`Invalid ${k}`);
  return v as string;
};
const int = (o: Obj, k: string, min: number, max: number) => {
  const v = o[k];
  if (!Number.isInteger(v) || (v as number) < min || (v as number) > max)
    fail(`Invalid ${k}`);
  return v as number;
};
const list = (o: Obj, k: string, max = 30) => {
  const v = o[k];
  if (
    !Array.isArray(v) ||
    !v.length ||
    v.length > max ||
    !v.every((x) => typeof x === 'string' && x.trim() && x.length <= 1000)
  )
    fail(`Invalid ${k}`);
  return v as string[];
};
const only = (o: Obj, allowed: string[]) => {
  for (const k of Object.keys(o))
    if (!allowed.includes(k)) fail(`Unknown field ${k}`);
};
const oneOf = (o: Obj, k: string, values: string[]) => {
  if (typeof o[k] !== 'string' || !values.includes(o[k])) fail(`Invalid ${k}`);
};
const pair = (o: Obj, k: string, a: string, b: string) => {
  const v = o[k];
  if (!isObj(v)) return fail(`Invalid ${k}`);
  only(v, [a, b]);
  str(v, a);
  str(v, b);
};
const difficulty = ['easy', 'medium', 'hard'];

export function validateLesson(raw: unknown): Lesson {
  if (!isObj(raw)) return fail('Invalid lesson');
  only(raw, [
    'topic',
    'title',
    'titleVi',
    'priority',
    'summary',
    'theory',
    'formulas',
    'examples',
    'mistakes',
    'tips',
    'related',
  ]);
  if (typeof raw.topic !== 'string' || !allGrammar.includes(raw.topic))
    fail('Unknown grammar topic');
  str(raw, 'title', 200);
  str(raw, 'titleVi', 200);
  str(raw, 'summary', 1000);
  if (typeof raw.priority !== 'boolean') fail('Invalid priority');
  for (const k of ['theory', 'formulas', 'mistakes', 'tips']) list(raw, k);
  const related = raw.related;
  if (
    !Array.isArray(related) ||
    related.length > 10 ||
    !related.every((x) => typeof x === 'string' && allGrammar.includes(x))
  )
    fail('Invalid related');
  const ex = raw.examples;
  if (!Array.isArray(ex) || !ex.length || ex.length > 20)
    fail('Invalid examples');
  for (const e of ex as unknown[]) {
    if (!isObj(e)) fail('Invalid example');
    only(e as Obj, ['en', 'vi']);
    str(e as Obj, 'en', 1000);
    str(e as Obj, 'vi', 1000);
  }
  return raw as unknown as Lesson;
}
export function validateWriting(raw: unknown): WritingTask {
  if (!isObj(raw)) return fail('Invalid writing task');
  only(raw, [
    'id',
    'type',
    'title',
    'instructions',
    'prompt',
    'keywords',
    'picture',
    'timeLimitSeconds',
    'minWords',
    'maxWords',
    'difficulty',
    'tips',
    'reference',
  ]);
  if (typeof raw.id !== 'string' || !slugPattern.test(raw.id))
    fail('Invalid id');
  oneOf(raw, 'type', ['picture-sentence', 'email-response', 'opinion-essay']);
  str(raw, 'title', 200);
  str(raw, 'instructions');
  str(raw, 'prompt');
  int(raw, 'timeLimitSeconds', 30, 7200);
  const min = int(raw, 'minWords', 1, 2000),
    max = int(raw, 'maxWords', 1, 3000);
  if (min > max) fail('minWords exceeds maxWords');
  oneOf(raw, 'difficulty', difficulty);
  list(raw, 'tips', 10);
  pair(raw, 'reference', 'text', 'notes');
  if (raw.type === 'picture-sentence') {
    const k = raw.keywords;
    if (
      !Array.isArray(k) ||
      k.length !== 2 ||
      !k.every((x) => typeof x === 'string' && x.trim())
    )
      fail('Invalid keywords');
    if (!isObj(raw.picture)) fail('Invalid picture');
    str(raw.picture as Obj, 'description', 1000);
  } else if (raw.keywords !== undefined || raw.picture !== undefined)
    fail('keywords/picture only for picture-sentence');
  return raw as unknown as WritingTask;
}
export function validateSpeaking(raw: unknown): SpeakingTask {
  if (!isObj(raw)) return fail('Invalid speaking task');
  only(raw, [
    'id',
    'type',
    'etsQuestion',
    'title',
    'instructions',
    'prepSeconds',
    'readSeconds',
    'responseSeconds',
    'text',
    'picture',
    'script',
    'information',
    'difficulty',
    'tips',
    'sample',
  ]);
  if (typeof raw.id !== 'string' || !slugPattern.test(raw.id))
    fail('Invalid id');
  oneOf(raw, 'type', [
    'read-aloud',
    'describe-picture',
    'respond-questions',
    'respond-information',
    'express-opinion',
  ]);
  str(raw, 'etsQuestion', 20);
  str(raw, 'title', 200);
  str(raw, 'instructions');
  int(raw, 'prepSeconds', 0, 600);
  int(raw, 'readSeconds', 0, 600);
  int(raw, 'responseSeconds', 1, 600);
  oneOf(raw, 'difficulty', difficulty);
  list(raw, 'tips', 10);
  pair(raw, 'sample', 'text', 'notes');
  const need = (k: string) => str(raw, k);
  switch (raw.type) {
    case 'read-aloud':
      need('text');
      break;
    case 'describe-picture':
      if (!isObj(raw.picture)) fail('Invalid picture');
      str(raw.picture as Obj, 'description', 1000);
      break;
    case 'respond-information':
      need('information');
      need('script');
      break;
    default:
      need('script');
  }
  return raw as unknown as SpeakingTask;
}
export function validateContent(
  type: ContentType,
  raw: unknown,
): { slug: string; title: string; payload: unknown } {
  if (type === 'exams') {
    if (!isObj(raw)) return fail('Invalid exam');
    if (raw.source === 'fixture') fail('Fixture source is not allowed');
    const e = validateBank(
      structuredClone({ ...raw, status: 'published' }) as unknown as Exam,
    );
    const { status: _status, ...rest } = raw;
    void _status;
    return { slug: e.id, title: e.title, payload: rest };
  }
  if (type === 'grammar') {
    const l = validateLesson(raw);
    return { slug: l.topic, title: l.title, payload: l };
  }
  const t = type === 'writing' ? validateWriting(raw) : validateSpeaking(raw);
  return { slug: t.id, title: t.title, payload: t };
}
