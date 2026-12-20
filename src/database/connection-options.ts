// Shared TLS and pool settings for the app (TypeORM Nest module) and the migration CLI.
type Env = Record<string, string | undefined>;

/** DB_SSL=true verifies the server certificate against DB_SSL_CA (PEM, \n escaped) or the system/Node root store. */
export function dbSsl(env: Env = process.env) {
  if (env.DB_SSL !== 'true') return undefined;
  const ca = env.DB_SSL_CA?.replace(/\\n/g, '\n');
  return {
    // DB_SSL_REJECT_UNAUTHORIZED=false is a diagnostic escape hatch only (encrypts but does not authenticate the server).
    rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
    ...(ca ? { ca } : {}),
  };
}

const bounded = (
  v: string | undefined,
  d: number,
  min: number,
  max: number,
) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : d;
};

/**
 * mysql2 pool options. Managed MySQL (e.g. TiDB Cloud) closes connections after ~30 minutes, so idle connections are
 * dropped after DB_POOL_IDLE_MS (default 60 s, max 5 min) and TCP keep-alive is on. mysql2 has no max-lifetime option:
 * a connection that is busy for the full 30 minutes is replaced by the pool after the server closes it.
 */
export function dbPoolExtra(env: Env = process.env) {
  const limit = bounded(env.DB_POOL_SIZE, 10, 1, 50);
  return {
    connectionLimit: limit,
    maxIdle: Math.min(limit, 5),
    idleTimeout: bounded(env.DB_POOL_IDLE_MS, 60_000, 1_000, 300_000),
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
  };
}
