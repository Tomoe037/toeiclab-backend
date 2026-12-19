import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, Column, Entity, PrimaryColumn, Index } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { expire, type State } from './engine';
@Entity('exam_attempts')
@Index(['userId', 'started'])
export class ExamAttempt {
  @PrimaryColumn({ type: 'char', length: 36 }) declare id: string;
  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  declare userId: string;
  @Column({ name: 'started_ms', type: 'bigint', unsigned: true })
  declare started: string;
  @Column({ name: 'snapshot_version', type: 'smallint', unsigned: true })
  declare snapshotVersion: number;
  @Column({ type: 'int', unsigned: true }) declare revision: number;
  @Column({ type: 'varchar', length: 16 }) declare status: string;
  @Column({ type: 'json' }) declare snapshot: State;
}
type Entry = { id: string; snapshot: State };
export interface AttemptRepository {
  create(owner: string, s: State): Promise<string>;
  access(
    owner: string,
    id: string,
    mutate: (s: State, now: number) => void,
  ): Promise<State>;
  list(owner: string): Promise<Entry[]>;
}
@Injectable()
export class ExamStore implements AttemptRepository {
  private readonly memory = new Map<string, Entry & { owner: string }>();
  get backend() {
    if (process.env.EXAM_STORE === 'mysql') return 'mysql';
    if (
      process.env.NODE_ENV === 'development' &&
      process.env.EXAM_STORE === 'fixture'
    )
      return 'fixture';
    throw new ServiceUnavailableException('EXAM_DISABLED');
  }
  constructor(private db: DataSource) {}
  create(owner: string, s: State) {
    const id = randomUUID();
    if (this.backend === 'fixture') {
      this.memory.set(id, { id, owner, snapshot: structuredClone(s) });
      return Promise.resolve(id);
    }
    return this.db
      .query(
        'INSERT INTO exam_attempts(id,user_id,started_ms,snapshot_version,revision,status,snapshot) VALUES(?,?,?,?,?,?,?)',
        [id, owner, s.startedAt, 1, s.revision, s.status, JSON.stringify(s)],
      )
      .then(() => id);
  }
  async access(
    owner: string,
    id: string,
    mutate: (state: State, now: number) => void,
  ) {
    if (this.backend === 'fixture') {
      const r = this.memory.get(id);
      if (!r || r.owner !== owner) throw new NotFoundException();
      const now = Date.now();
      expire(r.snapshot, now);
      const state = structuredClone(r.snapshot);
      mutate(state, now);
      r.snapshot = structuredClone(state);
      return state;
    }
    const outcome = await this.db.transaction(async (m) => {
      const [r] = await m.query<Entry[]>(
        "SELECT id,snapshot FROM exam_attempts WHERE id=? AND user_id=? AND snapshot->>'$.kind' IS NULL FOR UPDATE",
        [id, owner],
      );
      if (!r) throw new NotFoundException();
      const now = Date.now(),
        s = r.snapshot;
      expire(s, now);
      const copy = structuredClone(s);
      let error: Error | undefined;
      try {
        mutate(copy, now);
      } catch (e) {
        error = e instanceof Error ? e : new Error('Exam mutation failed');
      }
      const state = error ? s : copy;
      await m.query(
        'UPDATE exam_attempts SET snapshot=?,revision=?,status=? WHERE id=? AND user_id=?',
        [JSON.stringify(state), state.revision, state.status, id, owner],
      );
      return { state, error };
    });
    if (outcome.error) throw outcome.error;
    return outcome.state;
  }
  async list(owner: string) {
    const entries =
      this.backend === 'fixture'
        ? [...this.memory.values()]
            .filter((r) => r.owner === owner)
            .reverse()
            .slice(0, 100)
        : await this.db.query<Entry[]>(
            "SELECT id,snapshot FROM exam_attempts WHERE user_id=? AND snapshot->>'$.kind' IS NULL ORDER BY started_ms DESC LIMIT 100",
            [owner],
          );
    return entries.map(({ id, snapshot }) => {
      expire(snapshot, Date.now());
      return { id, snapshot };
    });
  }
}
