import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';

export type SkillKind = 'writing' | 'speaking';
export type SkillState = {
  kind: SkillKind;
  taskId: string;
  taskVersion: number;
  revision: number;
  status: 'in_progress' | 'submitted';
  startedAt: number;
  submittedAt: number | null;
  text: string;
  wordCount: number;
  submissionId?: string;
  signature?: string;
  /** Snapshot of the task at start so later admin edits/archiving never change a past attempt. */
  task?: unknown;
  recording?: { mode: string; durationMs: number | null } | null;
};
// Reuses exam_attempts (JSON snapshot, discriminated by snapshot.kind). No new schema.
@Injectable()
export class SkillStore {
  private readonly memory = new Map<
    string,
    { owner: string; state: SkillState }
  >();
  constructor(private db: DataSource) {}
  private get mysql() {
    const mode = process.env.EXAM_STORE;
    if (mode === 'mysql') return true;
    if (mode === 'fixture' && process.env.NODE_ENV === 'development')
      return false;
    throw new ServiceUnavailableException('SKILLS_DISABLED');
  }
  get backend() {
    return this.mysql ? 'mysql' : 'fixture';
  }
  async create(owner: string, state: SkillState) {
    const id = randomUUID();
    if (!this.mysql) {
      this.memory.set(id, { owner, state: structuredClone(state) });
      return id;
    }
    await this.db.query(
      'INSERT INTO exam_attempts(id,user_id,started_ms,snapshot_version,revision,status,snapshot) VALUES(?,?,?,?,?,?,?)',
      [
        id,
        owner,
        state.startedAt,
        1,
        state.revision,
        state.status,
        JSON.stringify(state),
      ],
    );
    return id;
  }
  async access(
    owner: string,
    id: string,
    kind: SkillKind,
    mutate: (s: SkillState) => void,
  ) {
    if (!this.mysql) {
      const r = this.memory.get(id);
      if (!r || r.owner !== owner || r.state.kind !== kind)
        throw new NotFoundException();
      const copy = structuredClone(r.state);
      mutate(copy);
      r.state = structuredClone(copy);
      return copy;
    }
    return this.db.transaction(async (m) => {
      const [row] = await m.query<{ snapshot: SkillState }[]>(
        "SELECT snapshot FROM exam_attempts WHERE id=? AND user_id=? AND snapshot->>'$.kind'=? FOR UPDATE",
        [id, owner, kind],
      );
      if (!row) throw new NotFoundException();
      const copy = structuredClone(row.snapshot);
      mutate(copy); // throws => transaction rolls back, row unchanged
      await m.query(
        'UPDATE exam_attempts SET snapshot=?,revision=?,status=? WHERE id=? AND user_id=?',
        [JSON.stringify(copy), copy.revision, copy.status, id, owner],
      );
      return copy;
    });
  }
  async list(owner: string, kind: SkillKind) {
    if (!this.mysql)
      return [...this.memory.entries()]
        .filter(([, r]) => r.owner === owner && r.state.kind === kind)
        .reverse()
        .slice(0, 100)
        .map(([id, r]) => ({ id, snapshot: structuredClone(r.state) }));
    return this.db.query<{ id: string; snapshot: SkillState }[]>(
      "SELECT id,snapshot FROM exam_attempts WHERE user_id=? AND snapshot->>'$.kind'=? ORDER BY started_ms DESC LIMIT 100",
      [owner, kind],
    );
  }
}
