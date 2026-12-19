import type { MigrationInterface, QueryRunner } from 'typeorm';
import { assertMigrationTarget } from '../migration-guard';

export class ExamAttempts1797710000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await assertMigrationTarget(r);
    await r.query(`CREATE TABLE exam_attempts(
 id CHAR(36) NOT NULL PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 started_ms BIGINT UNSIGNED NOT NULL,
 snapshot_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,
 revision INT UNSIGNED NOT NULL DEFAULT 0,
 status VARCHAR(16) NOT NULL DEFAULT 'in_progress',
 snapshot JSON NOT NULL,
 INDEX idx_exam_user(user_id),
 INDEX idx_exam_user_started(user_id,started_ms),
 CONSTRAINT fk_exam_owner FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
 ) ENGINE=InnoDB`);
  }
  async down(r: QueryRunner) {
    const rows = (await r.query(
      'SELECT id FROM exam_attempts LIMIT 1',
    )) as unknown[];
    if (rows.length) throw Error('Preserve exam history');
    await r.query('DROP TABLE exam_attempts');
  }
}
