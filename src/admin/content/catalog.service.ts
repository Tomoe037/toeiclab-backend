import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { allGrammar, bank, type Exam } from '../../personalized/exam/bank';
import { lessons, type Lesson } from '../../personalized/exam/grammar-data';
import {
  speakingTasks,
  writingTasks,
  type SpeakingTask,
  type WritingTask,
} from '../../personalized/skills/data';
import { AdminSchema } from './schema.service';
import type { ContentType } from './validators';

export type Row = {
  slug: string;
  title: string;
  status: string;
  revision: number;
  payload: unknown;
};
export const staticItems = {
  exams: () =>
    bank
      .filter((e) => e.source !== 'fixture')
      .map((e) => ({ slug: e.id, title: e.title, payload: e })),
  grammar: () =>
    lessons.map((l) => ({
      slug: l.topic,
      title: l.title,
      payload: l,
    })),
  writing: () =>
    writingTasks.map((t) => ({
      slug: t.id,
      title: t.title,
      payload: t,
    })),
  speaking: () =>
    speakingTasks.map((t) => ({
      slug: t.id,
      title: t.title,
      payload: t,
    })),
} satisfies Record<
  ContentType,
  () => { slug: string; title: string; payload: unknown }[]
>;

export const statics = (
  type: ContentType,
): { slug: string; title: string; payload: unknown }[] => staticItems[type]();

// Learner-facing catalogue: static bank plus admin-published rows (a published row overrides a static item with the same slug).
@Injectable()
export class ContentCatalog {
  constructor(
    private db: DataSource,
    private schema: AdminSchema,
  ) {}
  async published<T>(type: ContentType): Promise<Map<string, T>> {
    if (!(await this.schema.contentReady())) return new Map();
    const rows = await this.db.query<{ slug: string; payload: T }[]>(
      "SELECT slug,payload FROM content_items WHERE type=? AND status='published'",
      [type],
    );
    return new Map(rows.map((r) => [r.slug, r.payload]));
  }
  async exams(includeFixture: boolean): Promise<Exam[]> {
    const db = await this.published<Exam>('exams');
    const base = bank.filter(
      (e) =>
        e.status === 'published' &&
        (e.source !== 'fixture' || includeFixture) &&
        !db.has(e.id),
    );
    return [
      ...base,
      ...[...db.values()].map((e) => ({ ...e, status: 'published' as const })),
    ];
  }
  async lessons(): Promise<Lesson[]> {
    const db = await this.published<Lesson>('grammar');
    const known = new Set(lessons.map((l) => l.topic));
    // Static lessons (overridable) first, then DB-only topics from the extended taxonomy in taxonomy order.
    return [
      ...lessons.map((l) => db.get(l.topic) ?? l),
      ...allGrammar
        .filter((t) => !known.has(t) && db.has(t))
        .map((t) => db.get(t) as Lesson),
    ];
  }
  async writing(): Promise<WritingTask[]> {
    const db = await this.published<WritingTask>('writing');
    return [...writingTasks.filter((t) => !db.has(t.id)), ...db.values()];
  }
  async speaking(): Promise<SpeakingTask[]> {
    const db = await this.published<SpeakingTask>('speaking');
    return [...speakingTasks.filter((t) => !db.has(t.id)), ...db.values()];
  }
}
