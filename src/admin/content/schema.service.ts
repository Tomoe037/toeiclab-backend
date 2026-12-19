import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

// Detects optional, not-yet-approved tables so features degrade instead of failing.
@Injectable()
export class AdminSchema {
  private readonly cache = new Map<string, { ok: boolean; at: number }>();
  constructor(private db: DataSource) {}
  async has(table: string) {
    const hit = this.cache.get(table);
    if (hit && (hit.ok || Date.now() - hit.at < 30000)) return hit.ok;
    const rows = await this.db.query<unknown[]>(
      'SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=? LIMIT 1',
      [table],
    );
    this.cache.set(table, { ok: rows.length > 0, at: Date.now() });
    return rows.length > 0;
  }
  /** Content CRUD needs CONTENT_STORE=mysql and the approved content_items table. */
  async contentReady() {
    return (
      process.env.CONTENT_STORE === 'mysql' && (await this.has('content_items'))
    );
  }
}
