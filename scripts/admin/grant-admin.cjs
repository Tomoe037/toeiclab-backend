#!/usr/bin/env node
// Grants ADMIN to an EXISTING account (by email or user id). Operator-run only; there is no API for this.
// Default is a dry run. Credentials come from the environment, never from arguments or files.
//   DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD [DB_SSL=true] [DB_SSL_CA=<PEM with \n>]
const mysql = require('mysql2/promise');

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name) => args.includes(name);
const email = opt('--email')?.trim().toLowerCase();
const userId = opt('--user-id');
const execute = has('--execute');
const fail = (code, msg) => {
  console.error('ERROR: ' + msg);
  process.exit(code);
};
if (has('--help') || (!email && !userId))
  fail(1, 'Usage: node scripts/admin/grant-admin.cjs (--email <email> | --user-id <id>) [--execute --confirm <email|id> --target <host:port/database>]');
if (email && userId) fail(1, 'Use either --email or --user-id');
if (userId && !/^\d{1,20}$/.test(userId)) fail(1, 'Invalid --user-id');
if (email && !/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email)) fail(1, 'Invalid --email');
for (const k of ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'])
  if (!process.env[k]) fail(1, `Missing environment variable ${k}`);

const target = `${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`;
(async () => {
  const ca = process.env.DB_SSL_CA?.replace(/\\n/g, '\n');
  const db = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    supportBigNumbers: true,
    bigNumberStrings: true,
    bigNumberStrings: true,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) } : undefined,
  });
  try {
    const [users] = await db.query(
      userId
        ? 'SELECT id,email,role,status FROM users WHERE id=?'
        : 'SELECT id,email,role,status FROM users WHERE LOWER(email)=?',
      [userId ?? email],
    );
    console.log(`Target database : ${target}`);
    if (!users.length) fail(2, 'No such account. The user must register first.');
    const u = users[0];
    console.log(`Account         : id=${u.id} email=${u.email} role=${u.role} status=${u.status}`);
    if (u.status !== 'ACTIVE') fail(3, 'Account is not ACTIVE.');
    if (u.role === 'ADMIN') {
      console.log('Nothing to do: already ADMIN.');
      return;
    }
    if (!execute) {
      console.log('DRY RUN. No change made. To apply, re-run with:');
      console.log(`  --execute --confirm ${userId ?? u.email} --target ${target}`);
      return;
    }
    if (opt('--confirm')?.toLowerCase() !== String(userId ?? u.email).toLowerCase())
      fail(4, '--confirm must repeat the account email or id exactly.');
    if (opt('--target') !== target) fail(4, `--target must equal ${target}`);
    await db.beginTransaction();
    const [res] = await db.query("UPDATE users SET role='ADMIN' WHERE id=? AND role='USER' AND status='ACTIVE'", [u.id]);
    if (res.affectedRows !== 1) {
      await db.rollback();
      fail(5, 'Account changed concurrently. Nothing applied.');
    }
    const [t] = await db.query("SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='admin_audit_log'");
    if (t.length)
      await db.query('INSERT INTO admin_audit_log(actor_id,action,target_type,target_id,detail) VALUES(?,?,?,?,?)', [u.id, 'admin.bootstrap', 'user', String(u.id), JSON.stringify({ via: 'cli' })]);
    await db.commit();
    console.log(`DONE: ${u.email} is now ADMIN. Ask them to log in again.`);
  } finally {
    await db.end();
  }
})().catch((e) => fail(9, e.code || e.message?.slice(0, 120)));
