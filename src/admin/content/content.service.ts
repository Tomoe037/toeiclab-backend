import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { strict } from '../../personalized/exam/engine';
import { AuditService } from '../audit.service';
import { pageQuery } from '../admin.service';
import { statics } from './catalog.service';
import { AdminSchema } from './schema.service';
import {
  contentTypes,
  isContentType,
  slugPattern,
  validateContent,
  type ContentType,
} from './validators';

const STATUSES = ['draft', 'published', 'archived'] as const;
type Status = (typeof STATUSES)[number];
const MOVES: Record<Status, Status[]> = {
  draft: ['published', 'archived'],
  published: ['draft', 'archived'],
  archived: ['draft'],
};
const MAX_IMPORT = 50;
const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, stable(x)]),
        )
      : v;
export const digest = (items: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(stable(items)))
    .digest('hex');
type DbRow = {
  type: string;
  slug: string;
  title: string;
  status: Status;
  revision: number;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};
const cols = `type,slug,title,status,revision,payload,DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s.%fZ') createdAt,DATE_FORMAT(updated_at,'%Y-%m-%dT%H:%i:%s.%fZ') updatedAt`;

@Injectable()
export class AdminContentService {
  constructor(
    private db: DataSource,
    private schema: AdminSchema,
    private audit: AuditService,
  ) {}
  type(raw: string): ContentType {
    if (!isContentType(raw)) throw new NotFoundException();
    return raw;
  }
  private async ready() {
    if (!(await this.schema.contentReady()))
      throw new ServiceUnavailableException('CONTENT_PERSISTENCE_UNAVAILABLE');
  }
  private slugOf(
    type: ContentType,
    p: unknown,
    v: ReturnType<typeof validateContent>,
  ) {
    if (!slugPattern.test(v.slug))
      throw new BadRequestException('INVALID_SLUG');
    void type;
    void p;
    return v.slug;
  }
  private check(type: ContentType, payload: unknown) {
    try {
      return validateContent(type, payload);
    } catch (e) {
      throw new BadRequestException({
        code: 'INVALID_CONTENT',
        message: e instanceof Error ? e.message : 'Invalid content',
      });
    }
  }
  async catalogue() {
    const ready = await this.schema.contentReady();
    const counts: Record<string, number> = {};
    if (ready)
      for (const r of await this.db.query<{ type: string; n: string }[]>(
        'SELECT type,COUNT(*) n FROM content_items GROUP BY type',
      ))
        counts[r.type] = Number(r.n);
    return {
      persistence: ready ? 'mysql' : 'static',
      writable: ready,
      reason: ready
        ? null
        : 'CONTENT_STORE=mysql and the content_items migration are required for create/update/archive.',
      sources: [
        ...contentTypes.map((type) => ({
          type,
          static: statics(type).length,
          managed: counts[type] ?? 0,
          editable: ready,
          statuses: [...STATUSES],
        })),
        {
          type: 'vocabulary-sets',
          static: 0,
          managed: null,
          editable: false,
          statuses: ['published'],
          note: 'Dữ liệu của học viên, chỉ liệt kê metadata.',
        },
      ],
    };
  }
  async list(typeRaw: string, raw: Record<string, unknown>) {
    const type = this.type(typeRaw);
    const { page, pageSize, q } = pageQuery(raw, [
      'page',
      'pageSize',
      'q',
      'status',
    ]);
    const status = raw.status;
    if (
      status !== undefined &&
      !(STATUSES as readonly unknown[]).includes(status)
    )
      throw new BadRequestException('INVALID_QUERY');
    const ready = await this.schema.contentReady();
    const managed = ready
      ? await this.db.query<DbRow[]>(
          `SELECT ${cols} FROM content_items WHERE type=?`,
          [type],
        )
      : [];
    const published = new Set(
      managed.filter((m) => m.status === 'published').map((m) => m.slug),
    );
    const rows = [
      ...managed.map((m) => ({
        id: m.slug,
        title: m.title,
        origin: 'managed',
        status: m.status,
        revision: m.revision,
        updatedAt: m.updatedAt,
        overridesStatic: statics(type).some((s) => s.slug === m.slug),
        editable: true,
      })),
      ...statics(type).map((s) => ({
        id: s.slug,
        title: s.title,
        origin: 'static',
        status: 'published',
        revision: null,
        updatedAt: null,
        overridden: published.has(s.slug),
        editable: false,
      })),
    ].filter(
      (r) =>
        (!status || r.status === status) &&
        (!q || (r.id + ' ' + r.title).toLowerCase().includes(q.toLowerCase())),
    );
    return {
      page,
      pageSize,
      total: rows.length,
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      writable: ready,
    };
  }
  async detail(typeRaw: string, slug: string) {
    const type = this.type(typeRaw);
    if (await this.schema.contentReady()) {
      const [m] = await this.db.query<DbRow[]>(
        `SELECT ${cols} FROM content_items WHERE type=? AND slug=?`,
        [type, slug],
      );
      if (m)
        return {
          type,
          origin: 'managed',
          status: m.status,
          revision: m.revision,
          updatedAt: m.updatedAt,
          editable: true,
          item: m.payload,
        };
    }
    const s = statics(type).find((x) => x.slug === slug);
    if (!s) throw new NotFoundException();
    return {
      type,
      origin: 'static',
      status: 'published',
      revision: null,
      editable: false,
      item: s.payload,
    };
  }
  private isStatic(type: ContentType, slug: string) {
    return statics(type).some((s) => s.slug === slug);
  }
  async create(actor: string, typeRaw: string, body: unknown) {
    const type = this.type(typeRaw);
    const b = strict(body, ['payload', 'override']);
    await this.ready();
    const v = this.check(type, b.payload);
    const slug = this.slugOf(type, b.payload, v);
    if (this.isStatic(type, slug) && b.override !== true)
      throw new ConflictException('DUPLICATE_STATIC');
    try {
      await this.db.transaction(async (m) => {
        await m.query(
          "INSERT INTO content_items(type,slug,title,status,revision,payload,created_by,updated_by) VALUES(?,?,?,'draft',1,?,?,?)",
          [
            type,
            slug,
            v.title.slice(0, 200),
            JSON.stringify(v.payload),
            actor,
            actor,
          ],
        );
        await this.audit.record(
          actor,
          'content.create',
          type,
          slug,
          { type, slug },
          m,
        );
      });
    } catch (e) {
      if ((e as { errno?: number }).errno === 1062)
        throw new ConflictException('DUPLICATE');
      throw e;
    }
    return this.detail(type, slug);
  }
  async update(actor: string, typeRaw: string, slug: string, body: unknown) {
    const type = this.type(typeRaw);
    const b = strict(body, ['revision', 'payload']);
    await this.ready();
    if (!Number.isInteger(b.revision))
      throw new BadRequestException('INVALID_REVISION');
    const v = this.check(type, b.payload);
    if (v.slug !== slug) throw new BadRequestException('SLUG_MISMATCH');
    await this.db.transaction(async (m) => {
      const [cur] = await m.query<DbRow[]>(
        `SELECT ${cols} FROM content_items WHERE type=? AND slug=? FOR UPDATE`,
        [type, slug],
      );
      if (!cur) throw new NotFoundException();
      if (cur.revision !== b.revision)
        throw new ConflictException('STALE_REVISION');
      if (type === 'exams' && cur.status === 'published') {
        const oldV = Number(cur.payload.version),
          newV = Number((b.payload as { version?: number }).version);
        if (!(newV > oldV)) throw new ConflictException('VERSION_REQUIRED');
      }
      await m.query(
        'UPDATE content_items SET title=?,payload=?,revision=revision+1,updated_by=? WHERE type=? AND slug=? AND revision=?',
        [
          v.title.slice(0, 200),
          JSON.stringify(v.payload),
          actor,
          type,
          slug,
          b.revision,
        ],
      );
      await this.audit.record(
        actor,
        'content.update',
        type,
        slug,
        { type, slug, revision: Number(b.revision) + 1 },
        m,
      );
    });
    return this.detail(type, slug);
  }
  async setStatus(actor: string, typeRaw: string, slug: string, body: unknown) {
    const type = this.type(typeRaw);
    const b = strict(body, ['revision', 'status']);
    await this.ready();
    if (
      !Number.isInteger(b.revision) ||
      !(STATUSES as readonly unknown[]).includes(b.status)
    )
      throw new BadRequestException('INVALID_FIELDS');
    const to = b.status as Status;
    await this.db.transaction(async (m) => {
      const [cur] = await m.query<DbRow[]>(
        `SELECT ${cols} FROM content_items WHERE type=? AND slug=? FOR UPDATE`,
        [type, slug],
      );
      if (!cur) throw new NotFoundException();
      if (cur.revision !== b.revision)
        throw new ConflictException('STALE_REVISION');
      if (!MOVES[cur.status].includes(to))
        throw new ConflictException('INVALID_TRANSITION');
      if (to === 'published') this.check(type, cur.payload); // re-validate before it reaches learners
      await m.query(
        "UPDATE content_items SET status=?,revision=revision+1,updated_by=?,published_at=IF(?='published',UTC_TIMESTAMP(3),published_at),archived_at=IF(?='archived',UTC_TIMESTAMP(3),NULL) WHERE type=? AND slug=? AND revision=?",
        [to, actor, to, to, type, slug, b.revision],
      );
      await this.audit.record(
        actor,
        'content.' +
          (to === 'archived'
            ? 'archive'
            : to === 'published'
              ? 'publish'
              : 'unpublish'),
        type,
        slug,
        { type, slug, from: cur.status, to },
        m,
      );
    });
    return this.detail(type, slug);
  }
  private async inspect(type: ContentType, body: unknown) {
    const b = strict(body, ['items', 'override', 'digest']);
    if (
      !Array.isArray(b.items) ||
      !b.items.length ||
      b.items.length > MAX_IMPORT
    )
      throw new BadRequestException('INVALID_ITEMS');
    const ready = await this.schema.contentReady();
    const seen = new Set<string>();
    const existing = new Set<string>(
      ready
        ? (
            await this.db.query<{ slug: string }[]>(
              'SELECT slug FROM content_items WHERE type=?',
              [type],
            )
          ).map((r) => r.slug)
        : [],
    );
    const items = b.items.map((raw, index) => {
      try {
        const v = validateContent(type, raw);
        const conflict = seen.has(v.slug)
          ? 'duplicate-in-file'
          : existing.has(v.slug)
            ? 'managed'
            : this.isStatic(type, v.slug) && b.override !== true
              ? 'static'
              : 'none';
        seen.add(v.slug);
        return {
          index,
          slug: v.slug,
          valid: conflict === 'none',
          error: conflict === 'none' ? null : 'DUPLICATE',
          conflict,
          payload: v.payload,
        };
      } catch (e) {
        return {
          index,
          slug: null as string | null,
          valid: false,
          error: e instanceof Error ? e.message : 'Invalid',
          conflict: 'none',
          payload: null,
        };
      }
    });
    return { b, items, ready, digest: digest(b.items) };
  }
  async importPreview(typeRaw: string, body: unknown) {
    const type = this.type(typeRaw);
    const r = await this.inspect(type, body);
    return {
      type,
      persisted: false,
      writable: r.ready,
      digest: r.digest,
      total: r.items.length,
      valid: r.items.filter((i) => i.valid).length,
      invalid: r.items.filter((i) => !i.valid).length,
      items: r.items.map(({ payload: _p, ...rest }) => (void _p, rest)),
    };
  }
  async importConfirm(actor: string, typeRaw: string, body: unknown) {
    const type = this.type(typeRaw);
    await this.ready();
    const r = await this.inspect(type, body);
    if (r.b.digest !== r.digest) throw new ConflictException('DIGEST_MISMATCH');
    if (r.items.some((i) => !i.valid))
      throw new BadRequestException({
        code: 'IMPORT_INVALID',
        items: r.items
          .filter((i) => !i.valid)
          .map(({ payload: _p, ...x }) => (void _p, x)),
      });
    try {
      await this.db.transaction(async (m) => {
        for (const i of r.items)
          await m.query(
            "INSERT INTO content_items(type,slug,title,status,revision,payload,created_by,updated_by) VALUES(?,?,?,'draft',1,?,?,?)",
            [
              type,
              i.slug,
              String((i.payload as { title?: string }).title ?? i.slug).slice(
                0,
                200,
              ),
              JSON.stringify(i.payload),
              actor,
              actor,
            ],
          );
        await this.audit.record(
          actor,
          'content.import',
          type,
          r.digest.slice(0, 16),
          { type, count: r.items.length },
          m,
        );
      });
    } catch (e) {
      if ((e as { errno?: number }).errno === 1062)
        throw new ConflictException('DUPLICATE');
      throw e;
    }
    return {
      type,
      imported: r.items.length,
      status: 'draft',
      slugs: r.items.map((i) => i.slug),
    };
  }
}
