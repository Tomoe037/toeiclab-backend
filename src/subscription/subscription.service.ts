import {
  BadRequestException,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpException,
  Injectable,
  NotFoundException,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { SessionGuard } from '../auth/auth.guards';
import type { AuthRequest } from '../auth/auth.service';
import { entitlement, policy } from './entitlement.policy';
import { utc } from '../personalized/progress/learning-progress';
import { isUnsignedBigIntId } from '../personalized/unsigned-bigint-id';
type Feature = keyof typeof policy;
export type Units = Partial<Record<'reading' | 'dialogue' | 'tts', number>>;
export type Settle = (m: EntityManager, units: Units) => Promise<void>;
export function period(now: Date, weekly = false) {
  const start = new Date(+now + 7 * 3600000);
  start.setUTCHours(0, 0, 0, 0);
  if (weekly)
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return {
    start: utc(new Date(+start - 7 * 3600000)),
    resetAt: new Date(
      +start - 7 * 3600000 + (weekly ? 7 : 1) * 86400000,
    ).toISOString(),
  };
}
function limit(code: string, feature: Feature) {
  const statusCode =
    code === 'QUOTA_EXCEEDED'
      ? 429
      : code === 'PLAN_LIMIT_EXCEEDED'
        ? 409
        : 403;
  throw new HttpException(
    { statusCode, code, feature, message: code },
    statusCode,
  );
}
@Injectable()
export class SubscriptionService {
  constructor(private readonly db: DataSource) {}
  get enabled() {
    return process.env.PLAN_ENFORCEMENT === 'true';
  }
  async lock(m: EntityManager, id: string) {
    if (
      !(
        await m.query<object[]>(
          "SELECT id FROM users WHERE id=? AND status='ACTIVE' FOR UPDATE",
          [id],
        )
      ).length
    )
      throw new NotFoundException();
  }
  async change(
    actor: string,
    id: string,
    days: number | null,
    reason: string,
    requestId: string,
  ) {
    if (
      !isUnsignedBigIntId(actor) ||
      !isUnsignedBigIntId(id) ||
      !reason.trim() ||
      reason.length > 255 ||
      !/^[\w-]{1,128}$/.test(requestId) ||
      (days !== null && (!Number.isInteger(days) || days < 1 || days > 3660))
    )
      throw new BadRequestException();
    await this.db.transaction(async (m) => {
      await this.lock(m, id);
      if (
        !(
          await m.query<object[]>(
            "SELECT id FROM users WHERE id=? AND role='ADMIN' AND status='ACTIVE' FOR UPDATE",
            [actor],
          )
        ).length
      )
        throw new ForbiddenException();
      if (days === null) {
        await m.query(
          'UPDATE user_subscriptions SET revoked_at=UTC_TIMESTAMP(3),revoked_by=?,revoke_reason=? WHERE user_id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP(3)',
          [actor, reason, id],
        );
        return;
      }
      const [old] = await m.query<{ same: number }[]>(
        'SELECT (user_id=? AND reason=? AND TIMESTAMPDIFF(DAY,starts_at,expires_at)=?) same FROM user_subscriptions WHERE granted_by=? AND request_id=?',
        [id, reason, days, actor, requestId],
      );
      if (old) {
        if (!Number(old.same)) throw new ConflictException();
        return;
      }
      if ((await this.resolve(m, id)).plan === 'PRO')
        throw new ConflictException();
      await m.query(
        'INSERT INTO user_subscriptions(user_id,granted_by,starts_at,expires_at,reason,request_id) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)+INTERVAL ? DAY,?,?)',
        [id, actor, days, reason, requestId],
      );
    });
  }
  async resolve(m: EntityManager, id: string) {
    const [grant] = await m.query<({ expiresAt: string } | undefined)[]>(
      "SELECT DATE_FORMAT(expires_at,'%Y-%m-%dT%H:%i:%s.%fZ') expiresAt FROM user_subscriptions WHERE user_id=? AND revoked_at IS NULL AND starts_at<=UTC_TIMESTAMP(3) AND expires_at>UTC_TIMESTAMP(3) ORDER BY expires_at DESC LIMIT 1",
      [id],
    );
    return {
      plan: grant ? ('PRO' as const) : ('FREE' as const),
      status: grant ? 'active' : 'default',
      expiresAt: grant?.expiresAt ?? null,
    };
  }
  async snapshot(id: string, m = this.db.manager) {
    const current = await this.resolve(m, id),
      now = new Date(),
      day = period(now),
      week = period(now, true);
    const [counts] = await m.query<{ sets: number; vocabulary: number }[]>(
      'SELECT COUNT(DISTINCT s.id) sets,COUNT(w.id) vocabulary FROM vocabulary_sets s LEFT JOIN vocabulary_words w ON w.set_id=s.id WHERE s.user_id=?',
      [id],
    );
    const rows = await m.query<
      { feature: Feature; used: number; reserved: number }[]
    >(
      `SELECT feature,SUM(IF(state='committed',charged_units,0)) used,SUM(IF(state IN ('reserved','unknown'),reserved_units,0)) reserved FROM feature_usage WHERE user_id=? AND period_start=IF(feature='writingSpeaking',?,?) GROUP BY feature`,
      [id, week.start, day.start],
    );
    const features = (Object.keys(policy) as Feature[]).map((feature) => {
      const row = rows.find((r) => r.feature === feature),
        used = Number(
          feature === 'sets' || feature === 'vocabulary'
            ? counts[feature]
            : (row?.used ?? 0),
        ),
        reserved = Number(row?.reserved ?? 0);
      const rule = entitlement(current.plan, feature, used, reserved);
      return {
        ...rule,
        used: feature === 'analytics' ? null : used,
        reserved,
        resetAt:
          rule.window === 'week'
            ? week.resetAt
            : rule.window === 'day'
              ? day.resetAt
              : null,
      };
    });
    return { ...current, enforcement: this.enabled, features };
  }
  async inventory(
    m: EntityManager,
    id: string,
    feature: 'sets' | 'vocabulary',
    delta: number,
  ) {
    if (!this.enabled) return;
    const { plan } = await this.resolve(m, id);
    const [r] = await m.query<{ n: number }[]>(
      'SELECT COUNT(*) n FROM vocabulary_sets s ' +
        (feature === 'sets'
          ? ''
          : 'JOIN vocabulary_words w ON w.set_id=s.id ') +
        'WHERE s.user_id=?',
      [id],
    );
    if (Number(r.n) + delta > policy[feature][plan])
      limit('PLAN_LIMIT_EXCEEDED', feature);
  }
  async history(id: string, days: number) {
    if (
      this.enabled &&
      days > policy.analytics.FREE &&
      (await this.resolve(this.db.manager, id)).plan === 'FREE'
    )
      limit('FEATURE_NOT_AVAILABLE', 'analytics');
  }
  async run<T>(
    id: string,
    key: string,
    units: Units,
    work: (settle?: Settle) => Promise<T>,
  ) {
    if (!this.enabled) return work();
    const token = randomUUID(),
      hash = createHash('sha256').update(key).digest();
    const entries = Object.entries(units) as [keyof Units, number][];
    await this.db.transaction(async (m) => {
      await this.lock(m, id);
      await m.query(
        "UPDATE feature_usage SET state='released' WHERE user_id=? AND state='reserved' AND lease_until<=UTC_TIMESTAMP(3)",
        [id],
      );
      const { features } = await this.snapshot(id, m);
      for (const [feature, n] of entries) {
        if (!Number.isSafeInteger(n) || n <= 0) throw new BadRequestException();
        const [old] = await m.query<{ state: string }[]>(
          'SELECT state FROM feature_usage WHERE user_id=? AND feature=? AND request_id=? FOR UPDATE',
          [id, feature, key],
        );
        if (old && old.state !== 'released')
          throw new ConflictException(
            'Generation already reserved or saved. Reload resource.',
          );
        const rule = features.find((f) => f.feature === feature)!;
        if (n > rule.remaining!) limit('QUOTA_EXCEEDED', feature);
        const start = utc(new Date(Date.parse(rule.resetAt!) - 86400000));
        await m.query(
          `INSERT INTO feature_usage(user_id,feature,request_id,request_hash,period_start,reserved_units,state,lease_until,result_ref,created_at,updated_at)
 VALUES(?,?,?,?,?,?,'reserved',UTC_TIMESTAMP(3)+INTERVAL 15 MINUTE,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
 ON DUPLICATE KEY UPDATE state='reserved',period_start=?,reserved_units=?,lease_until=UTC_TIMESTAMP(3)+INTERVAL 15 MINUTE,result_ref=?,updated_at=UTC_TIMESTAMP(3)`,
          [id, feature, key, hash, start, n, token, start, n, token],
        );
      }
    });
    const settle: Settle = async (m, actual) => {
      // Same lock order as the reservation transaction (user row first) to avoid InnoDB deadlocks.
      await this.lock(m, id);
      for (const [feature, n] of entries) {
        const charge = actual[feature] ?? 0;
        if (charge > n) throw new ConflictException();
        const r = await m.query<{ affectedRows: number }>(
          "UPDATE feature_usage SET state=?,charged_units=?,updated_at=UTC_TIMESTAMP(3) WHERE user_id=? AND feature=? AND request_id=? AND result_ref=? AND state='reserved' AND lease_until>UTC_TIMESTAMP(3)",
          [charge ? 'committed' : 'released', charge, id, feature, key, token],
        );
        if (!r.affectedRows) throw new ConflictException('Reservation expired');
      }
    };
    try {
      return await work(settle);
    } finally {
      await this.db.query(
        "UPDATE feature_usage SET state='released',updated_at=UTC_TIMESTAMP(3) WHERE user_id=? AND request_id=? AND result_ref=? AND state='reserved'",
        [id, key, token],
      );
    }
  }
  async recover(id: string) {
    await this.db.query(
      "UPDATE feature_usage SET state='released',updated_at=UTC_TIMESTAMP(3) WHERE user_id=? AND state='reserved' AND lease_until<=UTC_TIMESTAMP(3)",
      [id],
    );
  }
}
@Controller('api/subscriptions')
@UseGuards(SessionGuard)
export class SubscriptionController {
  constructor(private readonly plans: SubscriptionService) {}
  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  me(@Req() req: AuthRequest) {
    return this.plans.snapshot(req.userId);
  }
}
