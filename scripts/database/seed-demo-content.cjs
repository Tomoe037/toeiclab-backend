#!/usr/bin/env node
// Seeds the self-authored demo content pack into content_items (idempotent, validated, audited).
// Default is a DRY RUN. Credentials come from the environment, never from arguments or files:
//   DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD [DB_SSL=true] [DB_SSL_CA=<PEM with \n>]
//   [DIST_DIR=<path relative to the repository root, default dist>]
// Usage:
//   node scripts/database/seed-demo-content.cjs --actor-email <admin email> [--status draft|published] [--pack <dir>]
//   ... --execute --confirm <database name> --target <host:port/database>
// Existing (type, slug) rows are never modified: they are reported as "exists" and skipped.
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const has = (n) => args.includes(n);
const fail = (code, msg) => { console.error('ERROR: ' + msg); process.exit(code); };
for (const k of ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) if (!process.env[k]) fail(1, `Missing environment variable ${k}`);
const actorEmail = opt('--actor-email')?.trim().toLowerCase();
const actorId = opt('--actor-id');
if (!actorEmail && !actorId) fail(1, 'Provide --actor-email or --actor-id of an existing ACTIVE ADMIN (recorded as author and in the audit log).');
if (actorId && !/^\d{1,20}$/.test(actorId)) fail(1, 'Invalid --actor-id');
const status = opt('--status') ?? 'draft';
if (!['draft', 'published'].includes(status)) fail(1, '--status must be draft or published');
const execute = has('--execute');
const root = path.resolve(__dirname, '../..');
const pack = path.resolve(root, opt('--pack') ?? 'docs/samples/content/demo-pack');
const dist = path.resolve(root, process.env.DIST_DIR ?? 'dist');
const { validateContent } = require(path.join(dist, 'admin/content/validators.js'));
const { bank } = require(path.join(dist, 'personalized/exam/bank.js'));
const { lessons } = require(path.join(dist, 'personalized/exam/grammar-data.js'));
const skills = require(path.join(dist, 'personalized/skills/data.js'));
const staticSlugs = {
  exams: new Set(bank.filter((e) => e.source !== 'fixture').map((e) => e.id)),
  grammar: new Set(lessons.map((l) => l.topic)),
  writing: new Set(skills.writingTasks.map((t) => t.id)),
  speaking: new Set(skills.speakingTasks.map((t) => t.id)),
};
const files = { grammar: 'grammar.import.json', exams: 'exams.import.json', writing: 'writing.import.json', speaking: 'speaking.import.json' };
const target = `${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`;

(async () => {
  const plan = [];
  let invalid = 0;
  for (const [type, file] of Object.entries(files)) {
    const p = path.join(pack, file);
    if (!fs.existsSync(p)) continue;
    const items = JSON.parse(fs.readFileSync(p, 'utf8')).items;
    for (const [i, raw] of items.entries()) {
      try {
        const v = validateContent(type, raw);
        if (staticSlugs[type].has(v.slug)) throw new Error('collides with the static bank (seed never overrides it)');
        plan.push({ type, ...v });
      } catch (e) { invalid++; console.error(`INVALID ${type}[${i}]: ${e.message}`); }
    }
  }
  if (invalid) fail(2, `${invalid} invalid item(s); nothing written.`);
  const ca = process.env.DB_SSL_CA?.replace(/\\n/g, '\n');
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME, supportBigNumbers: true, bigNumberStrings: true,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) } : undefined,
  });
  try {
    const [[srv]] = await db.query('SELECT @@server_uuid uuid, @@hostname host, @@port port, DATABASE() db');
    console.log(`Target database : ${target}`);
    console.log(`Server          : host=${srv.host} port=${srv.port} uuid=${srv.uuid} database=${srv.db}`);
    const [tables] = await db.query("SELECT table_name n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('content_items','admin_audit_log')");
    if (tables.length !== 2) fail(3, 'content_items / admin_audit_log are missing: apply migration AdminContentAudit first.');
    const [users] = await db.query(actorId ? 'SELECT id,email,role,status FROM users WHERE id=?' : 'SELECT id,email,role,status FROM users WHERE LOWER(email)=?', [actorId ?? actorEmail]);
    if (!users.length || users[0].role !== 'ADMIN' || users[0].status !== 'ACTIVE') fail(3, 'Actor must be an existing ACTIVE ADMIN account.');
    const actor = users[0].id;
    console.log(`Actor           : id=${actor} (ADMIN) | Status for new rows: ${status}`);
    const [have] = await db.query('SELECT type,slug FROM content_items');
    const exists = new Set(have.map((r) => `${r.type}/${r.slug}`));
    const todo = plan.filter((p) => !exists.has(`${p.type}/${p.slug}`));
    const summary = {};
    for (const p of plan) { const s = (summary[p.type] ??= { new: 0, exists: 0 }); s[exists.has(`${p.type}/${p.slug}`) ? 'exists' : 'new']++; }
    for (const [t, s] of Object.entries(summary)) console.log(`  ${t.padEnd(9)} new=${s.new} exists(skipped)=${s.exists}`);
    if (!execute) {
      console.log('DRY RUN: nothing written. To write run again with:');
      console.log(`  --execute --confirm ${srv.db} --target ${target}`);
      return;
    }
    if (opt('--confirm') !== srv.db) fail(4, `--confirm must equal the database name (${srv.db}).`);
    if (opt('--target') !== target) fail(4, `--target must equal ${target}.`);
    if (!todo.length) { console.log('Nothing to do: every item already exists.'); return; }
    await db.beginTransaction();
    try {
      for (const p of todo)
        await db.query(
          'INSERT INTO content_items(type,slug,title,status,revision,payload,created_by,updated_by,published_at) VALUES(?,?,?,?,1,?,?,?,' + (status === 'published' ? 'NOW(3)' : 'NULL') + ')',
          [p.type, p.slug, String(p.payload.title ?? p.slug).slice(0, 200), status, JSON.stringify(p.payload), actor, actor],
        );
      for (const [t, s] of Object.entries(summary))
        if (s.new)
          await db.query('INSERT INTO admin_audit_log(actor_id,action,target_type,target_id,detail) VALUES(?,?,?,?,?)', [actor, 'content.import', t, 'demo-pack', JSON.stringify({ type: t, count: s.new, status })]);
      await db.commit();
    } catch (e) { await db.rollback(); throw e; }
    console.log(`DONE: inserted ${todo.length} item(s) as ${status}. Re-running is safe (existing items are skipped).`);
  } finally { await db.end(); }
})().catch((e) => fail(9, String(e.message ?? e).replace(process.env.DB_PASSWORD, '***').slice(0, 300)));
