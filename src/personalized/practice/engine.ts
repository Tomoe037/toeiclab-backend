import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
export type Question = {
  id: string;
  prompt: string;
  options?: string[];
  expected: string;
  wordId?: string;
  utteranceId?: string;
  segmentId?: string;
  startMs?: number;
  endMs?: number;
  explanation?: string;
};
export type Word = {
  id: string;
  word: string;
  meaning: string | null;
  example: string | null;
};
export type Mode =
  | 'meaning'
  | 'english'
  | 'context'
  | 'typing'
  | 'dictation'
  | 'fill'
  | 'comprehension';
export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[‘’ʼ]/gu, "'")
    .replace(/[‐‑]/gu, '-')
    .replace(/\s+/gu, ' ');
function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function quiz(words: Word[], mode: Mode) {
  const valid = words.filter((w) => w.meaning?.trim() && w.word.trim());
  const senses = new Map(
    valid.map((w) => [
      w.id,
      normalize(w.meaning!)
        .split(/[,;/]/u)
        .map((x) => x.trim())
        .filter(Boolean),
    ]),
  );
  const unique = valid.filter(
    (w) =>
      !valid.some(
        (x) =>
          w.id !== x.id &&
          (normalize(x.word) === normalize(w.word) ||
            senses.get(w.id)!.some((m) => senses.get(x.id)!.includes(m))),
      ),
  );
  const questions: Question[] = [];
  for (const w of unique) {
    const value = (x: Word) => (mode === 'meaning' ? x.meaning! : x.word);
    let prompt = mode === 'meaning' ? w.word : w.meaning!;
    if (mode === 'context') {
      if (!w.example || normalize(w.example).split(' ').length < 4) continue;
      const pieces = normalize(w.example).split(normalize(w.word));
      if (
        pieces.length !== 2 ||
        /[\p{L}\p{N}]$/u.test(pieces[0]) ||
        /^[\p{L}\p{N}]/u.test(pieces[1])
      )
        continue;
      prompt = pieces.join('___') + ' (' + w.meaning + ')';
    }
    const expected = value(w);
    if (normalize(prompt).includes(normalize(expected))) continue;
    const others = shuffle(
      unique.filter(
        (x) =>
          x.id !== w.id && !normalize(prompt).includes(normalize(value(x))),
      ),
    ).slice(0, 3);
    if (mode !== 'typing' && others.length < 3) continue;
    questions.push({
      id: 'q' + (questions.length + 1),
      wordId: w.id,
      prompt,
      expected,
      options:
        mode === 'typing'
          ? undefined
          : shuffle([expected, ...others.map(value)]),
    });
    if (questions.length === 20) break;
  }
  if (!questions.length)
    throw new UnprocessableEntityException('INSUFFICIENT_VOCABULARY');
  return questions;
}
export type Cue = {
  text: string;
  utteranceId: string;
  segmentId: string;
  startMs: number;
  endMs: number;
};
const token =
  /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’ʼ‐‑-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu;
export function blanks(lines: Cue[], percent: number) {
  if (![30, 50, 100].includes(percent))
    throw new BadRequestException('INVALID_MASK');
  const questions: Question[] = [];
  for (const l of lines) {
    if (
      typeof l?.text !== 'string' ||
      !Number.isInteger(l.startMs) ||
      !Number.isInteger(l.endMs)
    )
      throw new UnprocessableEntityException('INVALID_CUE');
    const tokens = Array.from(l.text.matchAll(token));
    if (
      !tokens.length ||
      !l.utteranceId ||
      !l.segmentId ||
      !(l.startMs >= 0 && l.endMs > l.startMs)
    )
      throw new UnprocessableEntityException('INVALID_CUE');
    const count = Math.max(1, Math.round((tokens.length * percent) / 100));
    const masked = new Set(shuffle(tokens.map((_, i) => i)).slice(0, count));
    let i = 0;
    const keys: string[] = [];
    const prompt = l.text.replace(token, (t) => {
      if (!masked.has(i++)) return t;
      keys.push(t);
      return '___';
    });
    const { utteranceId, segmentId, startMs, endMs } = l;
    questions.push({
      id: 'q' + (questions.length + 1),
      prompt,
      expected: keys.join(' '),
      utteranceId,
      segmentId,
      startMs,
      endMs,
    });
  }
  if (!questions.length) throw new UnprocessableEntityException('NO_AUDIO');
  return questions;
}
export function comprehension(raw: unknown): Question[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 30)
    throw new UnprocessableEntityException('NO_QUESTIONS');
  return raw.map((q: unknown, i) => {
    const x = q as {
      prompt: string;
      options: string[];
      correctIndex: number;
      explanation: string;
    };
    if (
      typeof x?.prompt !== 'string' ||
      !x.prompt.trim() ||
      !Array.isArray(x.options) ||
      x.options.length !== 4 ||
      !x.options.every((o) => typeof o === 'string' && o.trim()) ||
      new Set(x.options.map(normalize)).size !== 4 ||
      !Number.isInteger(x.correctIndex) ||
      !x.options[x.correctIndex] ||
      typeof x.explanation !== 'string' ||
      !x.explanation.trim()
    )
      throw new UnprocessableEntityException('INVALID_QUESTION');
    return {
      id: 'q' + (i + 1),
      prompt: x.prompt,
      options: x.options,
      expected: x.options[x.correctIndex],
      explanation: x.explanation,
    };
  });
}
export type Answers = Record<string, string>;
export function grade(questions: Question[], answers: Answers) {
  const items = questions.map((q) => {
    const answer = answers[q.id] ?? '';
    const clean = (s: string) =>
      q.segmentId ? (normalize(s).match(token) ?? []).join(' ') : normalize(s);
    const a = clean(answer),
      b = clean(q.expected);
    const status =
      a === b
        ? 'correct'
        : !a
          ? 'missing'
          : q.segmentId && a.split(' ').length !== b.split(' ').length
            ? a.split(' ').length > b.split(' ').length
              ? 'extra'
              : 'missing'
            : 'incorrect';
    return {
      id: q.id,
      answer,
      expected: q.expected,
      explanation: q.explanation,
      status,
    };
  });
  const total = items.length,
    correct = items.filter((i) => i.status === 'correct').length;
  return {
    items,
    total,
    correct,
    incorrect: total - correct,
    accuracy: Math.round((correct * 10000) / total) / 100,
  };
}
