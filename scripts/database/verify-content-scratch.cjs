// Empty-database baseline + admin content/audit/CLI verification on a SCRATCH database (3307 only).
// Never touches toeiclab_migration_test data or 3306. Run: DIST=dist-r11 node scripts/database/verify-content-scratch.cjs
const fs = require('node:fs');
const cp = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');
const keys = require('D:/ToeicLabTrial01/keys.json');
const { call, random } = require('./verify-trial.cjs');
const root = path.resolve(__dirname, '../..');
const dist = path.resolve(root, process.env.DIST || 'dist-r11');
const scratchDir = process.env.SCRATCH_TMP || require('node:os').tmpdir();
const BIN = 'D:/Program Files All/MySQL/MySQL Server 26.7/bin/mysql.exe';
const SCRATCH = 'toeiclab_scratch_r11_' + Date.now().toString(36);
const base = 'http://127.0.0.1:3109';
let step = 'startup', server;
const cnf = path.join(scratchDir, 'r11.cnf');
const sql = (q, db) => {
  const r = cp.spawnSync(BIN, ['--defaults-file=' + cnf, '-N', '-B', ...(db ? ['-D', db] : []), '-e', q], { encoding: 'utf8' });
  if (r.status) throw new Error('mysql: ' + r.stderr.slice(0, 200));
  return r.stdout.trim().split(/\r?\n/).filter(Boolean);
};
const api = (u, m, p, s, b) => { step = m + ' ' + p + ' ' + s; return call(u, m, p, s, b, base); };
const env = (extra = {}) => ({
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  DB_HOST: '127.0.0.1', DB_PORT: '3307', DB_NAME: SCRATCH, DB_USER: 'root', DB_PASSWORD: keys.root,
  MIGRATION_TARGET: `127.0.0.1:3307/${SCRATCH}`, MIGRATION_APPROVED: 'deploy', ...extra,
});
const wp = (id, o = {}) => ({ id, type: 'opinion-essay', title: 'Scratch ' + id, instructions: 'Viết ý kiến của bạn.', prompt: 'Is remote work good?', timeLimitSeconds: 600, minWords: 5, maxWords: 100, difficulty: 'easy', tips: ['Nêu lý do'], reference: { text: 'REFERENCE-ONE sample answer text.', notes: 'ghi chú' }, ...o });
const sp = (id) => ({ id, type: 'express-opinion', etsQuestion: 'Q11', title: 'Scratch speaking', instructions: 'Nói', prepSeconds: 15, readSeconds: 0, responseSeconds: 30, difficulty: 'easy', script: 'Do you like tea?', tips: ['Nêu lý do'], sample: { text: 'Yes I do.', notes: 'ghi chú' } });
async function main() {
  fs.writeFileSync(cnf, `[client]\nuser=root\npassword="${keys.root}"\nhost=127.0.0.1\nport=3307\nprotocol=TCP\n`);
  const [uuid, port, dd] = sql('SELECT @@server_uuid,@@port,@@datadir')[0].split('\t');
  assert(uuid === keys.uuid && port === '3307' && dd.replace(/\\+/g, '/').toLowerCase() === 'd:/toeiclabtrial01/data/', 'wrong instance');
  sql(`CREATE DATABASE ${SCRATCH}`);
  try {
    // 1. Baseline on an EMPTY database via the real migration chain
    step = 'migrations';
    const run = cp.spawnSync('node', [path.join(root, 'node_modules/typeorm/cli.js'), 'migration:run', '-d', path.join(dist, 'database/data-source.js')], { cwd: scratchDir, env: env(), encoding: 'utf8' });
    assert.equal(run.status, 0, 'migration:run failed: ' + (run.stdout + run.stderr).slice(-300));
    const hist = sql('SELECT name FROM toeiclab_migrations ORDER BY id', SCRATCH);
    assert.equal(hist.length, 5, hist.join());
    // Refuses when target not approved
    const refused = cp.spawnSync('node', [path.join(root, 'node_modules/typeorm/cli.js'), 'migration:show', '-d', path.join(dist, 'database/data-source.js')], { cwd: scratchDir, env: env({ MIGRATION_TARGET: '127.0.0.1:3307/other' }), encoding: 'utf8' });
    assert.notEqual(refused.status, 0);
    // Draft migration applied to the scratch DB only
    const draft = require(path.join(dist, 'database/drafts/1797720000000-AdminContentAudit.js'));
    const { DataSource } = require(path.join(root, 'node_modules/typeorm'));
    Object.assign(process.env, env());
    const ds = new DataSource({ type: 'mysql', host: '127.0.0.1', port: 3307, username: 'root', password: keys.root, database: SCRATCH });
    await ds.initialize();
    const qr = ds.createQueryRunner();
    await new draft.AdminContentAudit1797720000000().up(qr);
    await qr.release(); await ds.destroy();
    const cols = (db) => sql(`SELECT CONCAT(table_name,'.',column_name,':',column_type) FROM information_schema.columns WHERE table_schema='${db}' AND table_name NOT IN('content_items','admin_audit_log') ORDER BY 1`);
    const a = cols('toeiclab_migration_test'), b = cols(SCRATCH);
    assert.deepEqual(b, a, 'scratch baseline columns differ from trial database');
    console.log(`PASS empty-database baseline: 5 migrations, ${new Set(b.map((x) => x.split('.')[0])).size} tables identical to trial schema, draft content/audit tables applied to scratch only, unapproved target refused`);

    // 2. Backend on scratch (production start)
    server = cp.spawn('node', [path.join(dist, 'main.js')], { cwd: scratchDir, env: env({ NODE_ENV: 'production', PORT: '3109', AUTH_MODE: 'session', AUTH_ORIGIN: 'https://localhost:3001', AUTH_CSRF_SECRET: keys.csrf, EXAM_STORE: 'mysql', CONTENT_STORE: 'mysql', CONTENT_PROVIDER: 'mock', TTS_PROVIDER: 'mock', MEDIA_STORAGE_DIR: path.join(scratchDir, 'media-r11') }), stdio: 'ignore' });
    for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/health/ready')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 500)); }
    const adm = {}, usr = {};
    for (const [w, n] of [[adm, 'adm'], [usr, 'usr']]) {
      const login = { email: `${n}-${random().slice(0, 8)}@example.invalid`, password: random() };
      w.email = login.email; w.id = (await api(w, 'POST', '/api/auth/register', 201, login)).id;
      await api(w, 'POST', '/api/auth/login', 200, login);
    }
    // 3. Bootstrap CLI: dry run, wrong confirmation, execute
    const cli = (...a) => cp.spawnSync('node', [path.join(root, 'scripts/admin/grant-admin.cjs'), ...a], { env: env(), encoding: 'utf8' });
    const target = `127.0.0.1:3307/${SCRATCH}`;
    let r = cli('--email', adm.email);
    assert.equal(r.status, 0); assert(r.stdout.includes('DRY RUN'));
    assert.equal(sql(`SELECT role FROM users WHERE id=${adm.id}`, SCRATCH)[0], 'USER');
    assert.notEqual(cli('--email', adm.email, '--execute', '--confirm', 'x@y.z', '--target', target).status, 0);
    assert.notEqual(cli('--email', adm.email, '--execute', '--confirm', adm.email, '--target', '127.0.0.1:3306/toeic_db').status, 0);
    assert.notEqual(cli('--email', 'nobody@example.invalid').status, 0);
    assert(!(r.stdout + r.stderr).includes(keys.root));
    r = cli('--email', adm.email, '--execute', '--confirm', adm.email, '--target', target);
    assert.equal(r.status, 0, r.stderr); assert(r.stdout.includes('DONE'));
    assert.equal(sql(`SELECT role FROM users WHERE id=${adm.id}`, SCRATCH)[0], 'ADMIN');
    assert(cli('--email', adm.email).stdout.includes('already ADMIN'));
    assert.equal(sql("SELECT COUNT(*) FROM admin_audit_log WHERE action='admin.bootstrap'", SCRATCH)[0], '1');
    console.log('PASS admin bootstrap CLI: dry-run default, confirmation and target required, audit row, no secrets printed');

    // 4. Authorization
    const A = '/api/admin/content';
    await api({}, 'GET', A, 401);
    await api(usr, 'GET', A, 403);
    await api(usr, 'POST', A + '/writing', 403, { payload: wp('x1') });
    await api({ ...adm, csrf: random() }, 'POST', A + '/writing', 403, { payload: wp('x1') });
    const cat = await api(adm, 'GET', A, 200);
    assert.equal(cat.persistence, 'mysql'); assert.equal(cat.writable, true);

    // 5. Writing lifecycle
    await api(adm, 'POST', A + '/writing', 400, { payload: wp('wx-01', { minWords: 50, maxWords: 5 }) });
    await api(adm, 'POST', A + '/writing', 400, { payload: { ...wp('wx-01'), extra: 1 } });
    await api(adm, 'POST', A + '/writing', 409, { payload: wp('wp-01') }); // static collision
    const c1 = await api(adm, 'POST', A + '/writing', 201, { payload: wp('wx-01') });
    assert.equal(c1.status, 'draft'); assert.equal(c1.revision, 1);
    await api(adm, 'POST', A + '/writing', 409, { payload: wp('wx-01') }); // duplicate
    await api(usr, 'GET', '/api/writing/wx-01', 404);
    assert(!(await api(usr, 'GET', '/api/writing', 200)).tasks.some((t) => t.id === 'wx-01'));
    await api(adm, 'PATCH', A + '/writing/wx-01', 409, { revision: 7, payload: wp('wx-01') });
    const race = await Promise.all([1, 2].map((n) => call(adm, 'PATCH', A + '/writing/wx-01', [200, 409], { revision: 1, payload: wp('wx-01', { title: 'T' + n }) }, base)));
    assert.deepEqual(race.slice().sort(), [200, 409]);
    const cur = await api(adm, 'GET', A + '/writing/wx-01', 200);
    assert.equal(cur.revision, 2);
    await api(adm, 'POST', A + '/writing/wx-01/status', 409, { revision: 1, status: 'published' }); // stale
    await api(adm, 'POST', A + '/writing/wx-01/status', 200, { revision: 2, status: 'published' });
    const pubd = await api(adm, 'GET', A + '/writing/wx-01', 200);
    assert.equal(pubd.status, 'published');
    assert(!JSON.stringify(await api(usr, 'GET', '/api/writing/wx-01', 200)).includes('REFERENCE-ONE'));
    const at = await api(usr, 'POST', '/api/writing/wx-01/attempts', 201, {});
    assert(at.reference === null && !JSON.stringify(at).includes('REFERENCE-ONE'));
    const wid = '/api/writing/attempts/' + at.id;
    const done = await api(usr, 'POST', wid + '/submit', 200, { revision: 0, submissionId: random(), text: 'Remote work is good for focus and family.' });
    assert(done.reference.text.includes('REFERENCE-ONE'));
    // Admin changes content after the learner started: history keeps the snapshot
    await api(adm, 'POST', A + '/writing/wx-01/status', 200, { revision: pubd.revision, status: 'draft' });
    const d2 = await api(adm, 'GET', A + '/writing/wx-01', 200);
    await api(adm, 'PATCH', A + '/writing/wx-01', 200, { revision: d2.revision, payload: wp('wx-01', { reference: { text: 'CHANGED-REFERENCE', notes: 'n' } }) });
    const d3 = await api(adm, 'GET', A + '/writing/wx-01', 200);
    await api(adm, 'POST', A + '/writing/wx-01/status', 200, { revision: d3.revision, status: 'archived' });
    await api(usr, 'GET', '/api/writing/wx-01', 404);
    const review = await api(usr, 'GET', wid + '/review', 200);
    assert(review.reference.text.includes('REFERENCE-ONE') && !review.reference.text.includes('CHANGED'));
    assert.equal((await api(usr, 'GET', '/api/writing/attempts', 200)).length, 1);
    const arch = await api(adm, 'GET', A + '/writing/wx-01', 200);
    await api(adm, 'POST', A + '/writing/wx-01/status', 409, { revision: arch.revision, status: 'published' }); // archived -> draft only
    console.log('PASS writing CRUD: draft hidden from learners, validation, duplicates, revision race, publish, snapshot kept after edit/archive');

    // 6. Speaking
    await api(adm, 'POST', A + '/speaking', 201, { payload: sp('sx-01') });
    let s1 = await api(adm, 'GET', A + '/speaking/sx-01', 200);
    await api(adm, 'POST', A + '/speaking/sx-01/status', 200, { revision: s1.revision, status: 'published' });
    assert((await api(usr, 'GET', '/api/speaking', 200)).tasks.some((t) => t.id === 'sx-01'));
    assert(!JSON.stringify(await api(usr, 'GET', '/api/speaking/sx-01', 200)).includes('Yes I do'));

    // 7. Exam lifecycle with grouped questions and snapshot protection
    const mini = (await api(adm, 'GET', A + '/exams/lab-mini-01', 200)).item;
    const exam = { ...mini, id: 'scratch-exam-1', title: 'Scratch exam', timing: undefined, version: 1 };
    await api(adm, 'POST', A + '/exams', 400, { payload: { ...exam, groups: [] } });
    await api(adm, 'POST', A + '/exams', 400, { payload: { ...exam, source: 'fixture' } });
    const bad = JSON.parse(JSON.stringify(exam)); bad.groups[0].questions[0].key = 'Z';
    await api(adm, 'POST', A + '/exams', 400, { payload: bad });
    await api(adm, 'POST', A + '/exams', 201, { payload: exam });
    assert(!(await api(usr, 'GET', '/api/exams', 200)).exams.some((e) => e.id === 'scratch-exam-1'));
    let e1 = await api(adm, 'GET', A + '/exams/scratch-exam-1', 200);
    await api(adm, 'POST', A + '/exams/scratch-exam-1/status', 200, { revision: e1.revision, status: 'published' });
    const cx = await api(usr, 'GET', '/api/exams', 200);
    assert(cx.exams.some((e) => e.id === 'scratch-exam-1')); assert(cx.exams.some((e) => e.id === 'lab-mini-01'));
    const ea = await api(usr, 'POST', '/api/exams/scratch-exam-1/attempts', 201, { mode: 'part', part: 5 });
    assert(!/"key"|explanation|"expected"/.test(JSON.stringify(ea)));
    e1 = await api(adm, 'GET', A + '/exams/scratch-exam-1', 200);
    await api(adm, 'PATCH', A + '/exams/scratch-exam-1', 409, { revision: e1.revision, payload: { ...exam, title: 'No version bump' } });
    await api(adm, 'PATCH', A + '/exams/scratch-exam-1', 200, { revision: e1.revision, payload: { ...exam, title: 'Edited', version: 2 } });
    e1 = await api(adm, 'GET', A + '/exams/scratch-exam-1', 200);
    await api(adm, 'POST', A + '/exams/scratch-exam-1/status', 200, { revision: e1.revision, status: 'archived' });
    await api(usr, 'POST', '/api/exams/scratch-exam-1/attempts', 404, { mode: 'part', part: 5 });
    const resumed = await api(usr, 'GET', '/api/exams/attempts/' + ea.id, 200);
    assert.equal(resumed.version, 1);
    const q = resumed.groups.flatMap((g) => g.questions)[0].id;
    const sub = await api(usr, 'POST', '/api/exams/attempts/' + ea.id + '/submit', 200, { revision: 0, submissionId: random(), answers: { [q]: 'A' } });
    assert(sub.result.total > 0);
    console.log('PASS exam CRUD: validation, grouped Part 5-7 bank, hidden draft, no key leak, version bump, archived exam keeps in-flight attempt');

    // 8. Grammar override
    const g0 = await api(usr, 'GET', '/api/grammar/nouns', 200);
    const lesson = (await api(adm, 'GET', A + '/grammar/nouns', 200)).item;
    await api(adm, 'POST', A + '/grammar', 409, { payload: lesson });
    await api(adm, 'POST', A + '/grammar', 201, { payload: { ...lesson, title: 'Nouns (edited)' }, override: true });
    assert.equal((await api(usr, 'GET', '/api/grammar/nouns', 200)).title, g0.title);
    const gr = await api(adm, 'GET', A + '/grammar/nouns', 200);
    await api(adm, 'POST', A + '/grammar/nouns/status', 200, { revision: gr.revision, status: 'published' });
    assert.equal((await api(usr, 'GET', '/api/grammar/nouns', 200)).title, 'Nouns (edited)');
    await api(adm, 'POST', A + '/grammar/nouns/status', 200, { revision: gr.revision + 1, status: 'archived' });
    assert.equal((await api(usr, 'GET', '/api/grammar/nouns', 200)).title, g0.title);

    // 9. Import preview / confirm
    const items = [wp('wi-01'), wp('wi-02'), { ...wp('wi-03'), minWords: 0 }];
    const pv = await api(adm, 'POST', A + '/writing/import/preview', 200, { items });
    assert.equal(pv.valid, 2); assert.equal(pv.invalid, 1); assert.equal(pv.persisted, false);
    assert.equal(sql("SELECT COUNT(*) FROM content_items WHERE slug LIKE 'wi-%'", SCRATCH)[0], '0');
    await api(adm, 'POST', A + '/writing/import/confirm', 400, { items, digest: pv.digest });
    const ok = items.slice(0, 2);
    const pv2 = await api(adm, 'POST', A + '/writing/import/preview', 200, { items: ok });
    await api(adm, 'POST', A + '/writing/import/confirm', 409, { items: ok, digest: 'f'.repeat(64) });
    await api(usr, 'POST', A + '/writing/import/confirm', 403, { items: ok, digest: pv2.digest });
    const imp = await api(adm, 'POST', A + '/writing/import/confirm', 200, { items: ok, digest: pv2.digest });
    assert.equal(imp.imported, 2); assert.equal(imp.status, 'draft');
    await api(adm, 'POST', A + '/writing/import/confirm', 400, { items: ok, digest: pv2.digest }); // duplicates now
    const lst = await api(adm, 'GET', A + '/writing?status=draft&q=wi-&pageSize=1&page=2', 200);
    assert.equal(lst.total, 2); assert.equal(lst.items.length, 1);
    await api(adm, 'GET', A + '/writing?status=bogus', 400);
    console.log('PASS grammar override, import preview/confirm (digest, duplicates, atomic), list filter and pagination');

    // 10. Audit
    await api(adm, 'POST', `/api/admin/users/${usr.id}/subscription/grant`, 200, { days: 7, reason: 'scratch', requestId: 'r-' + random().slice(0, 8) });
    await api(adm, 'POST', `/api/admin/users/${usr.id}/subscription/revoke`, 200, { reason: 'scratch', requestId: 'v-' + random().slice(0, 8) });
    await api(adm, 'POST', `/api/admin/users/${usr.id}/status`, 200, { status: 'DISABLED' });
    await api(adm, 'POST', `/api/admin/users/${usr.id}/status`, 200, { status: 'ACTIVE' });
    await api(usr, 'GET', '/api/admin/audit', 401); // lock ended usr session; USER 403 is covered above
    const audit = await api(adm, 'GET', '/api/admin/audit?pageSize=100', 200);
    const actions = new Set(audit.items.map((i) => i.action));
    for (const x of ['subscription.grant', 'subscription.revoke', 'user.disable', 'user.enable', 'content.create', 'content.publish', 'content.update', 'content.archive', 'content.import', 'admin.bootstrap'])
      assert(actions.has(x), 'missing audit ' + x);
    assert(!/password|token|cookie|session|REFERENCE-ONE/i.test(JSON.stringify(audit)));
    console.log('PASS audit: grants, revokes, locks, content changes and bootstrap recorded without sensitive data');
  } finally {
    if (server) server.kill();
    await new Promise((r) => setTimeout(r, 500));
    try { sql(`DROP DATABASE IF EXISTS ${SCRATCH}`); } catch { /* ignore */ }
    fs.rmSync(cnf, { force: true });
    fs.rmSync(path.join(scratchDir, 'media-r11'), { recursive: true, force: true });
  }
}
main().catch((e) => { console.error('FAIL', step, String(e.message).slice(0, 600)); process.exitCode = 1; });
