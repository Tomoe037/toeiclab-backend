import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { AdminSchema } from './content/schema.service';

const ALLOWED = [
  'days',
  'reason',
  'requestId',
  'status',
  'type',
  'slug',
  'revision',
  'count',
  'from',
  'to',
];
// Only whitelisted, non-sensitive keys are ever stored (never passwords, tokens, cookies or content bodies).
export function cleanDetail(detail: Record<string, unknown>) {
  const out: Record<string, string | number | boolean> = {};
  for (const k of ALLOWED) {
    const v = detail[k];
    if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, 255);
  }
  return out;
}
@Injectable()
export class AuditService {
  constructor(
    private db: DataSource,
    private schema: AdminSchema,
  ) {}
  /** Returns false (no-op) while the audit table is not approved/applied. */
  async record(
    actor: string,
    action: string,
    targetType: string,
    targetId: string,
    detail: Record<string, unknown> = {},
    m?: EntityManager,
  ) {
    if (!(await this.schema.has('admin_audit_log'))) return false;
    await (m ?? this.db).query(
      'INSERT INTO admin_audit_log(actor_id,action,target_type,target_id,detail) VALUES(?,?,?,?,?)',
      [
        actor,
        action.slice(0, 48),
        targetType.slice(0, 32),
        targetId.slice(0, 64),
        JSON.stringify(cleanDetail(detail)),
      ],
    );
    return true;
  }
  async list(page: number, pageSize: number, action?: string) {
    const where = action ? ' WHERE action=?' : '';
    const args = action ? [action] : [];
    const [{ total }] = await this.db.query<{ total: string }[]>(
      'SELECT COUNT(*) total FROM admin_audit_log' + where,
      args,
    );
    const items = await this.db.query<Record<string, unknown>[]>(
      `SELECT id,CAST(actor_id AS CHAR) actorId,action,target_type targetType,target_id targetId,detail,DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s.%fZ') createdAt FROM admin_audit_log${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...args, pageSize, (page - 1) * pageSize],
    );
    return { page, pageSize, total: Number(total), items };
  }
}
