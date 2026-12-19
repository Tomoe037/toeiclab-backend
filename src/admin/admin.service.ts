import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { SubscriptionService } from '../subscription/subscription.service';
import { isUnsignedBigIntId } from '../personalized/unsigned-bigint-id';

const ACTIVE_GRANT =
  'revoked_at IS NULL AND starts_at<=UTC_TIMESTAMP(3) AND expires_at>UTC_TIMESTAMP(3)';
export function pageQuery(q: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(q).some((k) => !allowed.includes(k)))
    throw new BadRequestException('INVALID_QUERY');
  const num = (v: unknown, d: number, min: number, max: number) => {
    if (v === undefined) return d;
    const n = Number(v);
    if (typeof v !== 'string' || !/^\d{1,6}$/.test(v) || n < min || n > max)
      throw new BadRequestException('INVALID_QUERY');
    return n;
  };
  const text = q.q;
  if (text !== undefined && (typeof text !== 'string' || text.length > 100))
    throw new BadRequestException('INVALID_QUERY');
  return {
    page: num(q.page, 1, 1, 100000),
    pageSize: num(q.pageSize, 20, 1, 100),
    q: typeof text === 'string' ? text.trim() : '',
  };
}
const like = (s: string) => '%' + s.replace(/[\\%_]/g, '\\$&') + '%';
type Row = Record<string, unknown>;
const userSelect = `SELECT CAST(u.id AS CHAR) id,u.email,u.display_name displayName,u.role,u.status,
 DATE_FORMAT(u.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') createdAt,
 DATE_FORMAT(u.last_seen_at,'%Y-%m-%dT%H:%i:%s.%fZ') lastSeenAt,
 (SELECT DATE_FORMAT(MAX(s.expires_at),'%Y-%m-%dT%H:%i:%s.%fZ') FROM user_subscriptions s WHERE s.user_id=u.id AND ${ACTIVE_GRANT.replace(/(\w+_at)/g, 's.$1')}) proExpiresAt
 FROM users u`;
const shape = (r: Row) => ({
  ...r,
  plan: r.role === 'ADMIN' ? null : r.proExpiresAt ? 'PRO' : 'FREE',
});

@Injectable()
export class AdminService {
  constructor(
    private db: DataSource,
    private plans: SubscriptionService,
  ) {}
  async users(raw: Record<string, unknown>) {
    const { page, pageSize, q } = pageQuery(raw, [
      'page',
      'pageSize',
      'q',
      'role',
      'status',
    ]);
    const where: string[] = [];
    const args: unknown[] = [];
    if (q) {
      where.push(
        "(u.email LIKE ? ESCAPE '\\\\' OR u.display_name LIKE ? ESCAPE '\\\\')",
      );
      args.push(like(q), like(q));
    }
    for (const [key, values] of [
      ['role', ['USER', 'ADMIN']],
      ['status', ['ACTIVE', 'DISABLED']],
    ] as const) {
      const v = raw[key];
      if (v === undefined) continue;
      if (typeof v !== 'string' || !(values as readonly string[]).includes(v))
        throw new BadRequestException('INVALID_QUERY');
      where.push(`u.${key}=?`);
      args.push(v);
    }
    const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
    const [{ total }] = await this.db.query<{ total: string }[]>(
      'SELECT COUNT(*) total FROM users u' + clause,
      args,
    );
    const rows = await this.db.query<Row[]>(
      userSelect + clause + ' ORDER BY u.id DESC LIMIT ? OFFSET ?',
      [...args, pageSize, (page - 1) * pageSize],
    );
    return { page, pageSize, total: Number(total), items: rows.map(shape) };
  }
  async user(id: string) {
    if (!isUnsignedBigIntId(id)) throw new NotFoundException();
    const [row] = await this.db.query<Row[]>(userSelect + ' WHERE u.id=?', [
      id,
    ]);
    if (!row) throw new NotFoundException();
    const [c] = await this.db.query<Row[]>(
      `SELECT (SELECT COUNT(*) FROM vocabulary_sets WHERE user_id=?) vocabularySets,
 (SELECT COUNT(*) FROM exam_attempts WHERE user_id=? AND snapshot->>'$.kind' IS NULL) examAttempts,
 (SELECT COUNT(*) FROM exam_attempts WHERE user_id=? AND snapshot->>'$.kind'='writing') writingAttempts,
 (SELECT COUNT(*) FROM exam_attempts WHERE user_id=? AND snapshot->>'$.kind'='speaking') speakingAttempts`,
      [id, id, id, id],
    );
    return {
      ...shape(row),
      usage: Object.fromEntries(
        Object.entries(c).map(([k, v]) => [k, Number(v)]),
      ),
    };
  }
  private async target(m: EntityManager, id: string, actor: string) {
    if (!isUnsignedBigIntId(id)) throw new NotFoundException();
    const [t] = await m.query<{ id: string; role: string; status: string }[]>(
      'SELECT id,role,status FROM users WHERE id=? FOR UPDATE',
      [id],
    );
    if (!t) throw new NotFoundException();
    if (t.role === 'ADMIN' || String(t.id) === String(actor))
      throw new ConflictException('ADMIN_PROTECTED');
    return t;
  }
  async grant(
    actor: string,
    id: string,
    days: unknown,
    reason: unknown,
    requestId: unknown,
  ) {
    if (
      typeof days !== 'number' ||
      typeof reason !== 'string' ||
      typeof requestId !== 'string'
    )
      throw new BadRequestException('INVALID_FIELDS');
    await this.db.transaction((m) => this.target(m, id, actor));
    await this.plans.change(actor, id, days, reason, requestId);
    return this.user(id);
  }
  async revoke(actor: string, id: string, reason: unknown, requestId: unknown) {
    if (typeof reason !== 'string' || typeof requestId !== 'string')
      throw new BadRequestException('INVALID_FIELDS');
    await this.db.transaction((m) => this.target(m, id, actor));
    await this.plans.change(actor, id, null, reason, requestId);
    return this.user(id);
  }
  async setStatus(actor: string, id: string, status: unknown) {
    if (status !== 'ACTIVE' && status !== 'DISABLED')
      throw new BadRequestException('INVALID_FIELDS');
    await this.db.transaction(async (m) => {
      await this.target(m, id, actor);
      // Soft lock only: rows are kept. Disabling also ends the live session.
      await m.query(
        status === 'DISABLED'
          ? "UPDATE users SET status='DISABLED',session_hash=NULL,session_expires_at=NULL WHERE id=?"
          : "UPDATE users SET status='ACTIVE' WHERE id=?",
        [id],
      );
    });
    return this.user(id);
  }
  async vocabularySets(raw: Record<string, unknown>) {
    const { page, pageSize, q } = pageQuery(raw, ['page', 'pageSize', 'q']);
    const where = q ? " WHERE s.title LIKE ? ESCAPE '\\\\'" : '';
    const args = q ? [like(q)] : [];
    const [{ total }] = await this.db.query<{ total: string }[]>(
      'SELECT COUNT(*) total FROM vocabulary_sets s' + where,
      args,
    );
    const items = await this.db.query<Row[]>(
      `SELECT CAST(s.id AS CHAR) id,s.title,s.topic,s.source,CAST(s.user_id AS CHAR) ownerId,
 (SELECT COUNT(*) FROM vocabulary_words w WHERE w.set_id=s.id) wordCount,
 DATE_FORMAT(s.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') createdAt FROM vocabulary_sets s${where} ORDER BY s.id DESC LIMIT ? OFFSET ?`,
      [...args, pageSize, (page - 1) * pageSize],
    );
    return {
      page,
      pageSize,
      total: Number(total),
      items: items.map((i) => ({
        ...i,
        wordCount: Number(i.wordCount),
        status: 'published',
        editable: false,
      })),
    };
  }
  async dashboard() {
    const [r] = await this.db.query<Row[]>(
      `SELECT
 (SELECT COUNT(*) FROM users) totalUsers,
 (SELECT COUNT(*) FROM users WHERE role='USER' AND status='ACTIVE') activeLearners,
 (SELECT COUNT(*) FROM users WHERE role='ADMIN') admins,
 (SELECT COUNT(*) FROM users WHERE status='DISABLED') disabledUsers,
 (SELECT COUNT(*) FROM users WHERE last_seen_at>=UTC_TIMESTAMP(3)-INTERVAL 7 DAY) seenLast7Days,
 (SELECT COUNT(DISTINCT s.user_id) FROM user_subscriptions s JOIN users u ON u.id=s.user_id WHERE u.role='USER' AND u.status='ACTIVE' AND ${ACTIVE_GRANT.replace(/(\w+_at)/g, 's.$1')}) proUsers,
 (SELECT COUNT(*) FROM vocabulary_sets) vocabularySets,
 (SELECT COUNT(*) FROM vocabulary_words) vocabularyWords,
 (SELECT COUNT(*) FROM practice_attempts WHERE status='submitted') practiceAttempts,
 (SELECT COUNT(*) FROM exam_attempts WHERE snapshot->>'$.kind' IS NULL AND status IN('submitted','expired')) examAttempts,
 (SELECT COUNT(*) FROM exam_attempts WHERE snapshot->>'$.kind'='writing' AND status='submitted') writingSubmissions,
 (SELECT COUNT(*) FROM exam_attempts WHERE snapshot->>'$.kind'='speaking' AND status='submitted') speakingCompletions,
 (SELECT COUNT(*) FROM generated_contents) generatedContents`,
    );
    const n = (k: string) => Number(r[k]);
    const recent = await this.db.query<Row[]>(
      `SELECT COALESCE(snapshot->>'$.kind','exam') type,status,
 DATE_FORMAT(DATE_ADD('1970-01-01',INTERVAL started_ms/1000 SECOND),'%Y-%m-%dT%H:%i:%sZ') startedAt
 FROM exam_attempts ORDER BY started_ms DESC LIMIT 10`,
    );
    const learners = n('activeLearners');
    const pro = n('proUsers');
    return {
      generatedAt: new Date().toISOString(),
      users: {
        total: n('totalUsers'),
        activeLearners: learners,
        admins: n('admins'),
        disabled: n('disabledUsers'),
        seenLast7Days: n('seenLast7Days'),
      },
      plans: {
        pro,
        free: learners - pro,
        note: 'Active USER accounts only; ADMIN is independent of subscription.',
      },
      library: {
        vocabularySets: n('vocabularySets'),
        vocabularyWords: n('vocabularyWords'),
        generatedContents: n('generatedContents'),
      },
      activity: {
        practiceAttempts: n('practiceAttempts'),
        examAttempts: n('examAttempts'),
        writingSubmissions: n('writingSubmissions'),
        speakingCompletions: n('speakingCompletions'),
      },
      revenue: null,
      recentActivity: recent,
    };
  }
}
