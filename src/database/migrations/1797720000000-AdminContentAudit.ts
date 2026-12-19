import type { MigrationInterface, QueryRunner } from 'typeorm';
import { assertMigrationTarget } from '../migration-guard';

// DRAFT (outside the migration glob). Not applied to any database. Needs review and approval.
// Adds: content_items (admin-managed Grammar/Exam/Writing/Speaking, draft/published/archived with revisions)
//       admin_audit_log (who did what: PRO grant/revoke, account lock, content changes).
// Impact: two new tables only; no existing table is altered. Learner attempts keep their own snapshots.
// Rollback: refuses to drop while rows exist so history is preserved.
export class AdminContentAudit1797720000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await assertMigrationTarget(r);
    await r.query(`CREATE TABLE content_items(
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 type ENUM('exams','grammar','writing','speaking') NOT NULL,
 slug VARCHAR(64) NOT NULL,
 title VARCHAR(200) NOT NULL,
 status ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
 revision INT UNSIGNED NOT NULL DEFAULT 1,
 payload JSON NOT NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 updated_by BIGINT UNSIGNED NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 published_at DATETIME(3) NULL,
 archived_at DATETIME(3) NULL,
 UNIQUE KEY uq_content_slug(type,slug),
 INDEX idx_content_list(type,status,updated_at),
 CONSTRAINT fk_content_creator FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE RESTRICT,
 CONSTRAINT fk_content_updater FOREIGN KEY(updated_by) REFERENCES users(id) ON DELETE RESTRICT
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
    await r.query(`CREATE TABLE admin_audit_log(
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 actor_id BIGINT UNSIGNED NOT NULL,
 action VARCHAR(48) NOT NULL,
 target_type VARCHAR(32) NOT NULL,
 target_id VARCHAR(64) NOT NULL,
 detail JSON NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX idx_audit_time(created_at),
 INDEX idx_audit_target(target_type,target_id),
 INDEX idx_audit_actor(actor_id,created_at),
 CONSTRAINT fk_audit_actor FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE RESTRICT
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  }
  async down(r: QueryRunner) {
    for (const t of ['content_items', 'admin_audit_log']) {
      const rows = (await r.query(`SELECT id FROM ${t} LIMIT 1`)) as unknown[];
      if (rows.length) throw Error('Preserve content and audit history');
    }
    await r.query('DROP TABLE admin_audit_log');
    await r.query('DROP TABLE content_items');
  }
}
