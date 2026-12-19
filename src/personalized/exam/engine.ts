import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { grade } from '../practice/engine';
import type { Exam, Group } from './bank';
export type Draft = {
  answers: Record<string, string>;
  flags: string[];
  current: string;
  revision: number;
  submissionId?: string;
};
export type Start = {
  mode: 'part' | 'topic' | 'type' | 'mini' | 'full' | 'retry';
  part?: number;
  topic?: string;
  kind?: string;
};
export type State = Draft & {
  exam: Exam;
  mode: Start['mode'];
  startedAt: number;
  expiresAt: number | null;
  switchAt: number | null;
  submittedAt: number | null;
  status: 'in_progress' | 'submitted' | 'expired';
  result?: ReturnType<typeof score>;
  prior?: string;
};
export function strict(input: unknown, allowed: string[]) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !allowed.includes(k))
  )
    throw new BadRequestException('INVALID_FIELDS');
  return input as Record<string, unknown>;
}
export function start(exam: Exam, selection: Start, now: number): State {
  if (exam.status !== 'published') throw new NotFoundException();
  const { mode, part, topic, kind } = selection;
  if (!['part', 'topic', 'type', 'mini', 'full', 'retry'].includes(mode))
    throw new BadRequestException('INVALID_MODE');
  const allowed =
    mode === 'part'
      ? ['mode', 'part']
      : mode === 'topic'
        ? ['mode', 'topic']
        : mode === 'type'
          ? ['mode', 'kind']
          : ['mode'];
  strict(selection, allowed);
  const timed = mode === 'mini' || mode === 'full';
  if (mode === 'full' && (!exam.full || exam.source === 'fixture'))
    throw new ConflictException('FULL_UNAVAILABLE');
  if (mode === 'mini' && exam.full)
    throw new ConflictException('MINI_UNAVAILABLE');
  const groups = exam.groups
    .filter((g) => mode !== 'part' || g.part === part)
    .map((g) => ({
      ...g,
      questions: g.questions.filter((q) =>
        mode === 'topic'
          ? q.topic === topic
          : mode === 'type'
            ? q.kind === kind
            : true,
      ),
    }))
    .filter((g) => g.questions.length);
  if (!groups.length) throw new BadRequestException('EMPTY_SELECTION');
  const t = exam.timing;
  if (timed && !t) throw new ConflictException('NO_TIMING');
  const split = timed && t ? now + t.listening * 1000 : null;
  return {
    exam: structuredClone({ ...exam, groups }),
    mode,
    startedAt: now,
    expiresAt: split && t ? split + t.reading * 1000 : null,
    switchAt: split,
    submittedAt: null,
    status: 'in_progress',
    revision: 0,
    answers: {},
    flags: [],
    current: groups[0].questions[0].id,
  };
}
export interface ScoringPolicy {
  version: string;
  convert(listening: number, reading: number): number | null;
}
const section = (g: Group) => (g.part <= 4 ? 'listening' : 'reading');
function score(groups: Group[], answers: Draft['answers']) {
  const questions = groups.flatMap((g) =>
    g.questions.map((q) => ({
      ...q,
      part: g.part,
      section: section(g),
      expected: q.key,
    })),
  );
  const { items, correct, total, accuracy } = grade(questions, answers);
  const breakdown = (field: 'part' | 'section' | 'topic') =>
    Object.fromEntries(
      [...new Set(questions.map((q) => q[field]))].map((key) => {
        const subset = items.filter((_, i) => questions[i][field] === key);
        const right = subset.filter((i) => i.status === 'correct').length,
          unanswered = subset.filter((i) => i.status === 'missing').length;
        return [
          key,
          {
            total: subset.length,
            correct: right,
            unanswered,
            incorrect: subset.length - right - unanswered,
            accuracy: Math.round((right * 10000) / subset.length) / 100,
          },
        ];
      }),
    );
  const unanswered = items.filter((i) => i.status === 'missing').length;
  return {
    policy: 'raw-v1',
    scaledScore: null,
    total,
    correct,
    unanswered,
    incorrect: total - correct - unanswered,
    accuracy,
    sections: breakdown('section'),
    parts: breakdown('part'),
    topics: breakdown('topic'),
    items: items.map((i) => ({
      ...i,
      status: i.status === 'missing' ? 'unanswered' : i.status,
    })),
  };
}
function finish(s: State, time: number, expired: boolean) {
  s.result = score(s.exam.groups, s.answers);
  s.status = expired ? 'expired' : 'submitted';
  s.submittedAt = time;
}
export function expire(s: State, now: number) {
  if (!s.result && s.expiresAt !== null && now >= s.expiresAt) {
    finish(s, s.expiresAt, true);
    s.revision++;
  }
}
function active(s: State, now: number) {
  return s.exam.groups.filter(
    (g) =>
      s.result ||
      !s.switchAt ||
      section(g) === (now < s.switchAt ? 'listening' : 'reading'),
  );
}
export function change(s: State, raw: unknown, submit: boolean, now: number) {
  expire(s, now);
  const body = strict(
    raw,
    submit
      ? ['revision', 'answers', 'submissionId']
      : ['revision', 'answers', 'flags', 'current'],
  );
  const questions = s.exam.groups.flatMap((g) => g.questions);
  const ids = questions.map((q) => q.id);
  const answers = strict(body.answers, ids);
  const pairs = Object.keys(answers)
    .sort()
    .map((k) => [k, answers[k]]);
  const signature = JSON.stringify(pairs);
  if (s.result) {
    if (
      submit &&
      s.status === 'submitted' &&
      s.submissionId === body.submissionId &&
      signature === s.prior
    )
      return;
    throw new ConflictException(
      s.status === 'expired' ? 'EXPIRED' : 'SUBMITTED',
    );
  }
  if (s.revision !== body.revision)
    throw new ConflictException('STALE_REVISION');
  const open = active(s, now).flatMap((g) => g.questions);
  const next = { ...s.answers };
  for (const [k, v] of Object.entries(answers)) {
    const q = open.find((item) => item.id === k);
    if (!q && s.answers[k] === v) continue;
    if (
      !q ||
      typeof v !== 'string' ||
      (v !== '' && !['A', 'B', 'C', 'D'].slice(0, q.options.length).includes(v))
    )
      throw new BadRequestException('INVALID_ANSWER_OR_SECTION');
    if (v === '') delete next[k];
    else next[k] = v;
  }
  if (submit) {
    if (
      typeof body.submissionId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(body.submissionId)
    )
      throw new BadRequestException('INVALID_SUBMISSION');
    s.submissionId = body.submissionId;
    s.prior = signature;
  } else {
    if (
      body.flags !== undefined &&
      (!Array.isArray(body.flags) ||
        !body.flags.every(
          (k: unknown) => typeof k === 'string' && ids.includes(k),
        ) ||
        new Set(body.flags).size !== body.flags.length)
    )
      throw new BadRequestException('INVALID_FLAGS');
    if (body.current !== undefined && !open.some((q) => q.id === body.current))
      throw new BadRequestException('INVALID_NAVIGATION');
    if (body.flags !== undefined) s.flags = body.flags as string[];
    if (typeof body.current === 'string') s.current = body.current;
  }
  s.answers = next;
  s.revision++;
  if (submit) finish(s, now, false);
}
export function retry(s: State, now: number) {
  if (!s.result) throw new ConflictException('NOT_FINISHED');
  const wrong = new Set(
    s.result.items.filter((i) => i.status !== 'correct').map((i) => i.id),
  );
  if (!wrong.size) throw new ConflictException('NO_MISTAKES');
  const groups = s.exam.groups
    .map((g) => ({
      ...g,
      questions: g.questions.filter((q) => wrong.has(q.id)),
    }))
    .filter((g) => g.questions.length);
  return start({ ...s.exam, groups }, { mode: 'retry' }, now);
}
export function player(id: string, s: State, now: number) {
  const groups = active(s, now);
  const iso = (v: number | null) =>
    v === null ? null : new Date(v).toISOString();
  return {
    id,
    examId: s.exam.id,
    version: s.exam.version,
    source: s.exam.source,
    mode: s.mode,
    status: s.status,
    revision: s.revision,
    startedAt: iso(s.startedAt),
    expiresAt: iso(s.expiresAt),
    submittedAt: iso(s.submittedAt),
    switchAt: iso(s.switchAt),
    serverNow: iso(now),
    remainingSeconds: s.result
      ? 0
      : s.expiresAt
        ? Math.max(0, Math.ceil((s.expiresAt - now) / 1000))
        : null,
    current: groups.some((g) => g.questions.some((q) => q.id === s.current))
      ? s.current
      : groups[0].questions[0].id,
    answers: s.answers,
    flags: s.flags,
    progress: ['listening', 'reading'].map((name) => {
      const qs = s.exam.groups
        .filter((g) => section(g) === name)
        .flatMap((g) => g.questions);
      return {
        section: name,
        total: qs.length,
        answered: qs.filter((q) => s.answers[q.id]).length,
      };
    }),
    groups: groups.map((g) => ({
      id: g.id,
      part: g.part,
      passages: g.passages,
      audio: g.audio,
      script: g.script,
      image: g.image,
      transcript: s.result ? g.transcript : undefined,
      questions: g.questions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        options: q.options,
      })),
    })),
    result: s.result,
  };
}
