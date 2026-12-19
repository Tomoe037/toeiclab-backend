import type { MigrationInterface, QueryRunner } from 'typeorm';
import { assertMigrationTarget } from '../migration-guard';

// Part of the baseline chain (Initial -> AuthAccounts -> Review -> Plan -> ExamAttempts).
// Already applied on the trial database under this exact name, so history stays valid.
export class AuthAccounts1797552001000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await assertMigrationTarget(runner);
    await runner.query(`CREATE TABLE users (
  id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  email VARCHAR(254) COLLATE utf8mb4_bin NOT NULL UNIQUE,
  display_name VARCHAR(100) NULL,
  role ENUM('USER','ADMIN') NOT NULL DEFAULT 'USER',
  status ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  preferences JSON NULL,
  session_hash BINARY(32) NULL UNIQUE,
  session_expires_at DATETIME(3) NULL,
  last_seen_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
    await runner.query(`CREATE TABLE auth_identities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  provider VARCHAR(32) NOT NULL,
  subject VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
  password_hash VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_provider_subject (provider,subject),
  UNIQUE KEY uq_user_provider (user_id,provider),
  FOREIGN KEY (user_id) REFERENCES users(id),
  CHECK ((provider = 'LOCAL' AND password_hash IS NOT NULL) OR (provider <> 'LOCAL' AND password_hash IS NULL))
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  }
  down(): Promise<void> {
    throw new Error('Account rollback requires a reviewed recovery plan.');
  }
}
