import type { QueryRunner } from 'typeorm';

// The recorded trial instance keeps its original exact-match approval (history stays valid).
const TRIAL = {
  db: 'toeiclab_migration_test',
  port: 3307,
  uuid: '9e94aedb-face-11f1-91f4-30169db5818b',
};
type Target = { db: string | null; port: number; uuid: string };
export function checkMigrationTarget(
  v: Target,
  env: NodeJS.ProcessEnv = process.env,
) {
  if (
    v.db === TRIAL.db &&
    Number(v.port) === TRIAL.port &&
    v.uuid === TRIAL.uuid
  )
    return;
  // Any other database needs an explicit, matching, operator-supplied approval.
  const target = env.MIGRATION_TARGET ?? '';
  const match = /^[^/]+:(\d{1,5})\/([\w$-]{1,64})$/.exec(target);
  if (
    !v.db ||
    env.MIGRATION_APPROVED !== 'deploy' ||
    !match ||
    match[2] !== v.db ||
    Number(match[1]) !== Number(v.port) ||
    (v.db.toLowerCase() === 'toeic_db' &&
      env.MIGRATION_ALLOW_TOEIC_DB !== 'approved')
  )
    throw new Error(
      'Migration target not approved. Set MIGRATION_TARGET=host:port/database and MIGRATION_APPROVED=deploy.',
    );
}
export async function assertMigrationTarget(r: Pick<QueryRunner, 'query'>) {
  const [v] = (await r.query(
    'SELECT DATABASE() db,@@port port,@@server_uuid uuid',
  )) as Target[];
  checkMigrationTarget(v);
}
