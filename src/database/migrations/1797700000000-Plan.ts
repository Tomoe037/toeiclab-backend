import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Plan1797700000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    const [v] = (await r.query(
      'SELECT DATABASE() db,@@port port,@@server_uuid uuid',
    )) as { db: string; port: number; uuid: string }[];
    if (
      v.db !== 'toeiclab_migration_test' ||
      Number(v.port) !== 3307 ||
      v.uuid !== '9e94aedb-face-11f1-91f4-30169db5818b'
    )
      throw Error('Trial approval only');
    await r.query(`CREATE TABLE user_subscriptions(
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL, granted_by BIGINT UNSIGNED NOT NULL,
 starts_at DATETIME(3) NOT NULL, expires_at DATETIME(3) NOT NULL,
 revoked_at DATETIME(3), revoked_by BIGINT UNSIGNED,
 reason VARCHAR(255) NOT NULL, revoke_reason VARCHAR(255),
 request_id VARBINARY(128) NOT NULL,
 UNIQUE(granted_by,request_id), INDEX(user_id,expires_at),
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(granted_by) REFERENCES users(id),
 FOREIGN KEY(revoked_by) REFERENCES users(id),
 CHECK(expires_at>starts_at),CHECK((revoked_at IS NULL)=(revoked_by IS NULL))
 ) ENGINE=InnoDB`);
    await r.query(`CREATE TABLE feature_usage(
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL, feature VARCHAR(48) NOT NULL,
 request_id VARBINARY(128) NOT NULL, request_hash BINARY(32) NOT NULL,
 period_start DATETIME(3) NOT NULL, reserved_units INT UNSIGNED NOT NULL,
 charged_units INT UNSIGNED NOT NULL DEFAULT 0,
 state ENUM('reserved','committed','released','unknown') NOT NULL,
 lease_until DATETIME(3) NOT NULL, result_ref VARCHAR(255),
 created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id), UNIQUE(user_id,feature,request_id),
 INDEX(user_id,feature,period_start,state),INDEX(state,lease_until),
 CHECK(reserved_units>0 AND charged_units<=reserved_units)
 ) ENGINE=InnoDB`);
  }
  down(): Promise<void> {
    throw new Error('Keep grant and usage history. Disable enforcement first.');
  }
}
