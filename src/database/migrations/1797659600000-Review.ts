import type { MigrationInterface, QueryRunner } from 'typeorm';
import { assertMigrationTarget } from '../migration-guard';
export class Review1797659600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    const query = <T = unknown>(sql: string): Promise<T> =>
      r.query(sql) as Promise<T>;
    await assertMigrationTarget(r);
    const duplicates: unknown[] = await query(
      "SELECT 1 FROM review_schedules WHERE status='pending' GROUP BY progress_id HAVING COUNT(*)>1 LIMIT 1",
    );
    if (duplicates.length)
      throw Error('Resolve duplicate schedules before rollout');
    await query(
      'ALTER TABLE vocabulary_progress ADD revision INT UNSIGNED NOT NULL DEFAULT 0',
    );
    // TiDB cannot add a STORED generated column with ALTER TABLE (VIRTUAL + a unique index on it is supported, and is
    // equivalent for one_pending), and CHECK handling differs. MIGRATION_DIALECT=tidb|mysql overrides auto-detection.
    const [{ v }] = await query<{ v: string }[]>('SELECT VERSION() v');
    const dialect =
      process.env.MIGRATION_DIALECT ?? (/tidb/i.test(v) ? 'tidb' : 'mysql');
    if (dialect === 'tidb') {
      try {
        await query(
          'ALTER TABLE review_schedules DROP CHECK review_schedules_chk_1',
        );
      } catch {
        // CHECK constraints may be unsupported/ignored on this server (tidb_enable_check_constraint=OFF): nothing to drop.
      }
      await query(
        'ALTER TABLE review_schedules ADD CONSTRAINT review_stage CHECK(review_day IN(1,2,4,7,14,30))',
      );
      await query(
        'ALTER TABLE review_schedules ADD anchor_date DATE NULL, ADD algorithm_version VARCHAR(24) NULL',
      );
      await query(
        "ALTER TABLE review_schedules ADD pending_progress BIGINT UNSIGNED GENERATED ALWAYS AS (IF(status='pending',progress_id,NULL)) VIRTUAL",
      );
      await query(
        'ALTER TABLE review_schedules ADD UNIQUE KEY one_pending(pending_progress)',
      );
    } else {
      await query(`ALTER TABLE review_schedules DROP CHECK review_schedules_chk_1,
 ADD CONSTRAINT review_stage CHECK(review_day IN(1,2,4,7,14,30)),
 ADD anchor_date DATE NULL, ADD algorithm_version VARCHAR(24) NULL,
 ADD pending_progress BIGINT UNSIGNED GENERATED ALWAYS AS (IF(status='pending',progress_id,NULL)) STORED,
 ADD UNIQUE KEY one_pending(pending_progress)`);
    }
    await query(`CREATE TABLE review_sessions(
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(200),mode VARCHAR(16) NOT NULL, completed_at DATETIME(3),
 created_at DATETIME(3) NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id)) ENGINE=InnoDB`);
    await query(`CREATE TABLE review_session_words(
 session_id BIGINT UNSIGNED NOT NULL,word_id BIGINT UNSIGNED NOT NULL,revision INT UNSIGNED NOT NULL,
 position_index INT NOT NULL,PRIMARY KEY(session_id,word_id),FOREIGN KEY(session_id) REFERENCES review_sessions(id),
 FOREIGN KEY(word_id) REFERENCES vocabulary_words(id)) ENGINE=InnoDB`);
    await query(`CREATE TABLE review_events(
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,
 submission_id VARBINARY(128) NOT NULL,request_hash CHAR(64) NOT NULL,
 session_id BIGINT UNSIGNED, result JSON NOT NULL, created_at DATETIME(3) NOT NULL,
 UNIQUE KEY replay(user_id,submission_id), FOREIGN KEY(user_id) REFERENCES users(id),
 FOREIGN KEY(session_id) REFERENCES review_sessions(id)) ENGINE=InnoDB`);
    await query(`CREATE TABLE review_event_words(
 event_id BIGINT UNSIGNED NOT NULL, progress_id BIGINT UNSIGNED NOT NULL, revision INT UNSIGNED NOT NULL,
 rating VARCHAR(8) NOT NULL, outcome JSON NOT NULL,PRIMARY KEY(event_id,progress_id),
 UNIQUE KEY one_grade(progress_id,revision),FOREIGN KEY(event_id) REFERENCES review_events(id),
 FOREIGN KEY(progress_id) REFERENCES vocabulary_progress(id)) ENGINE=InnoDB`);
  }
  down(): Promise<void> {
    throw Error(
      'Preserve review history. Roll back application and repair forward.',
    );
  }
}
