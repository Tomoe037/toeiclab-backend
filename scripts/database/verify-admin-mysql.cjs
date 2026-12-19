// Admin API on MySQL 3307 via own backend (3107). Use DIST_DIR for a private build.
const { connect } = require('./trial-backend.cjs');
const { call, random } = require('./verify-trial.cjs');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const base = 'http://127.0.0.1:3107';
let step = 'startup', child;
const api = (u, m, p, s, b) => { step = m + ' ' + p + ' ' + s; return call(u, m, p, s, b, base); };
async function boot() {
  child = fork(require.resolve('./trial-backend.cjs'), ['--exam'], { silent: true });
  child.stderr?.on('data', (d) => (global.__err = (global.__err || '') + d));
  await Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw Error('backend exited ' + (global.__err || '').slice(0, 300)); })]);
}
async function halt() { if (child?.connected) { const e = once(child, 'exit'); child.disconnect(); await e; } }
async function main() {
  const db = await connect();
  const sql = async (q, ...args) => (await db.query(q, args))[0];
  const admin = {}, u = {}, v = {}, ids = [];
  const tag = random().slice(0, 10);
  const root = '/api/admin';
  try {
    await boot();
    for (const [who, name] of [[admin, 'adm'], [u, 'usr'], [v, 'oth']]) {
      const login = { email: `${name}-${tag}@example.invalid`, password: random() };
      who.id = (await api(who, 'POST', '/api/auth/register', 201, login)).id;
      ids.push(who.id);
      await api(who, 'POST', '/api/auth/login', 200, login);
    }
    // No public route can grant ADMIN: registration with a role field must not elevate.
    await api(admin, 'POST', '/api/auth/register', [400, 409, 201], { email: `x-${tag}@example.invalid`, password: random(), role: 'ADMIN' });
    await sql("DELETE i FROM auth_identities i JOIN users x ON x.id=i.user_id WHERE x.email=?", `x-${tag}@example.invalid`).catch(() => {});
    const [[sx]] = [await sql('SELECT role FROM users WHERE email=?', `x-${tag}@example.invalid`)];
    if (sx) { assert.equal(sx.role, 'USER'); await sql('DELETE FROM users WHERE email=?', `x-${tag}@example.invalid`); }
    await sql("UPDATE users SET role='ADMIN' WHERE id=?", admin.id); // out-of-band, as a DBA would
    const paths = ['/dashboard', '/users', '/users/' + u.id, '/content', '/content/exams', '/content/exams/lab-mini-01'];
    for (const p of paths) {
      await api({}, 'GET', root + p, 401);
      await api(u, 'GET', root + p, 403);
      await api(admin, 'GET', root + p, 200);
    }
    for (const [p, b] of [['/users/' + v.id + '/subscription/grant', { days: 5, reason: 'x', requestId: 'r1' }], ['/users/' + v.id + '/status', { status: 'DISABLED' }], ['/content/exams/validate', { exam: {} }]]) {
      await api(u, 'POST', root + p, 403, b);
      await api({ ...admin, csrf: random() }, 'POST', root + p, 403, b);
    }
    console.log('PASS unauthenticated 401, USER 403, CSRF 403, no self-service ADMIN');

    // Dashboard truth
    const d0 = await api(admin, 'GET', root + '/dashboard', 200);
    const [c] = await sql("SELECT (SELECT COUNT(*) FROM users) t,(SELECT COUNT(*) FROM vocabulary_words) w,(SELECT COUNT(*) FROM exam_attempts WHERE snapshot->>'$.kind' IS NULL AND status IN('submitted','expired')) e");
    assert.equal(d0.users.total, Number(c.t));
    assert.equal(d0.library.vocabularyWords, Number(c.w));
    assert.equal(d0.activity.examAttempts, Number(c.e));
    assert.equal(d0.revenue, null);
    assert.equal(d0.plans.pro + d0.plans.free, d0.users.activeLearners);
    const ex = await api(u, 'POST', '/api/exams/lab-practice-01/attempts', 201, { mode: 'part', part: 5 });
    await api(u, 'POST', '/api/exams/attempts/' + ex.id + '/submit', 200, { revision: 0, submissionId: random(), answers: { w1: 'A' } });
    const w = await api(u, 'POST', '/api/writing/wp-01/attempts', 201, {});
    await api(u, 'POST', '/api/writing/attempts/' + w.id + '/submit', 200, { revision: 0, submissionId: random(), text: 'A mechanic is repairing a bicycle.' });
    const sp = await api(u, 'POST', '/api/speaking/sr-01/attempts', 201, {});
    await api(u, 'POST', '/api/speaking/attempts/' + sp.id + '/complete', 200, { revision: 0, submissionId: random() });
    const d1 = await api(admin, 'GET', root + '/dashboard', 200);
    assert.equal(d1.activity.examAttempts - d0.activity.examAttempts, 1);
    assert.equal(d1.activity.writingSubmissions - d0.activity.writingSubmissions, 1);
    assert.equal(d1.activity.speakingCompletions - d0.activity.speakingCompletions, 1);
    assert(d1.recentActivity.length >= 3 && !JSON.stringify(d1).includes('example.invalid'));
    console.log('PASS dashboard matches DB, no double counting across exam/writing/speaking');

    // Users
    const list = await api(admin, 'GET', root + `/users?q=${tag}&pageSize=2&page=1`, 200);
    assert.equal(list.total, 3); assert.equal(list.items.length, 2);
    const p2 = await api(admin, 'GET', root + `/users?q=${tag}&pageSize=2&page=2`, 200);
    assert.equal(p2.items.length, 1);
    assert.equal((await api(admin, 'GET', root + `/users?q=${tag}&role=ADMIN`, 200)).total, 1);
    assert.equal((await api(admin, 'GET', root + '/users?q=%25', 200)).total, 0); // wildcard is escaped
    for (const bad of ['pageSize=0', 'pageSize=1000', 'page=abc', 'role=ROOT', 'foo=1']) await api(admin, 'GET', root + '/users?' + bad, 400);
    assert(!/password|hash|token|session/i.test(JSON.stringify(list)));
    const detail = await api(admin, 'GET', root + '/users/' + u.id, 200);
    assert.equal(detail.plan, 'FREE'); assert.equal(detail.usage.writingAttempts, 1);
    await api(admin, 'GET', root + '/users/999999999', 404);
    assert.equal((await api(admin, 'GET', root + '/users/' + admin.id, 200)).plan, null);
    console.log('PASS users pagination, search, filters, validation, no secrets');

    // Subscription
    const g = { days: 30, reason: 'Demo grant', requestId: 'req-' + tag };
    await api(admin, 'POST', root + `/users/${u.id}/subscription/grant`, 400, { ...g, role: 'ADMIN' });
    await api(admin, 'POST', root + `/users/${u.id}/subscription/grant`, 400, { ...g, days: 0 });
    const granted = await api(admin, 'POST', root + `/users/${u.id}/subscription/grant`, 200, g);
    assert.equal(granted.plan, 'PRO'); assert(granted.proExpiresAt); assert.equal(granted.role, 'USER');
    await api(admin, 'POST', root + `/users/${u.id}/subscription/grant`, 200, g); // idempotent replay
    await api(admin, 'POST', root + `/users/${u.id}/subscription/grant`, 409, { ...g, requestId: 'req2-' + tag });
    assert.equal((await api(u, 'GET', '/api/subscriptions/me', 200)).plan, 'PRO');
    const revoked = await api(admin, 'POST', root + `/users/${u.id}/subscription/revoke`, 200, { reason: 'Demo revoke', requestId: 'rv-' + tag });
    assert.equal(revoked.plan, 'FREE');
    await api(admin, 'POST', root + `/users/${admin.id}/subscription/grant`, 409, g); // admin protected
    await api(admin, 'POST', root + `/users/${admin.id}/status`, 409, { status: 'DISABLED' });
    await api(admin, 'POST', root + `/users/${v.id}/status`, 400, { status: 'BANNED' });
    console.log('PASS grant, replay, conflict, revoke, admin protection');

    // Soft lock preserves data
    const before = await sql('SELECT COUNT(*) n FROM exam_attempts WHERE user_id=?', v.id);
    await api(v, 'POST', '/api/exams/lab-practice-01/attempts', 201, { mode: 'part', part: 5 });
    const off = await api(admin, 'POST', root + `/users/${v.id}/status`, 200, { status: 'DISABLED' });
    assert.equal(off.status, 'DISABLED');
    await api(v, 'GET', '/api/exams/attempts', 401); // session ended
    const [kept] = await sql('SELECT COUNT(*) n FROM exam_attempts WHERE user_id=?', v.id);
    assert.equal(Number(kept.n), Number(before[0]?.n ?? before.n) + 1);
    await api(admin, 'POST', root + `/users/${v.id}/status`, 200, { status: 'ACTIVE' });
    console.log('PASS disable/enable without deleting data');

    // Content
    const cat = await api(admin, 'GET', root + '/content', 200);
    assert.equal(cat.persistence, 'static'); assert(cat.sources.every((s) => s.editable === false));
    const ex1 = await api(admin, 'GET', root + '/content/exams?q=mini', 200);
    assert.equal(ex1.total, 1);
    const item = await api(admin, 'GET', root + '/content/exams/lab-mini-01', 200);
    assert(item.item.groups[0].questions[0].key);
    await api(admin, 'GET', root + '/content/nope', 404);
    assert((await api(admin, 'GET', root + '/content/vocabulary-sets?pageSize=5', 200)).items.length <= 5);
    const exam = { ...item.item, id: 'import-test' };
    const ok = await api(admin, 'POST', root + '/content/exams/validate', 200, { exam });
    assert(ok.valid && !ok.persisted && !ok.idConflict);
    assert((await api(admin, 'POST', root + '/content/exams/validate', 200, { exam: item.item })).idConflict);
    assert.equal((await api(admin, 'POST', root + '/content/exams/validate', 200, { exam: { ...exam, groups: [] } })).valid, false);
    assert.equal((await api(admin, 'POST', root + '/content/exams/validate', 200, { exam: null })).valid, false);
    // Persistence not approved on this database: writes refused, reads and learners unaffected
    const wpay = { id: 'np-01', type: 'opinion-essay', title: 'x', instructions: 'x', prompt: 'x', timeLimitSeconds: 60, minWords: 1, maxWords: 5, difficulty: 'easy', tips: ['t'], reference: { text: 't', notes: 'n' } };
    await api(admin, 'POST', root + '/content/writing', 503, { payload: wpay });
    await api(admin, 'PATCH', root + '/content/writing/np-01', 503, { revision: 1, payload: wpay });
    await api(admin, 'POST', root + '/content/writing/np-01/status', 503, { revision: 1, status: 'published' });
    const auditReady = (await sql("SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='admin_audit_log'")).length > 0;
    await api(admin, 'GET', root + '/audit', auditReady ? 200 : 503);
    const pv = await api(admin, 'POST', root + '/content/writing/import/preview', 200, { items: [wpay] });
    assert.equal(pv.writable, false); assert.equal(pv.valid, 1); assert.equal(pv.persisted, false);
    await api(admin, 'POST', root + '/content/writing/import/confirm', 503, { items: [wpay], digest: pv.digest });
    assert.equal((await api(admin, 'GET', root + '/content/writing', 200)).writable, false);
    assert((await api(u, 'GET', '/api/writing', 200)).tasks.length >= 7);
    assert.equal(cat.writable, false);
    console.log('PASS content read-only fallback: catalogue, search, detail, validation, writes refused (503), learners unaffected');
  } finally {
    await halt();
    for (const id of ids) {
      await sql('DELETE FROM exam_attempts WHERE user_id=?', id);
      await sql('DELETE FROM user_subscriptions WHERE user_id=? OR granted_by=?', id, id).catch(() => {});
      await sql('DELETE FROM auth_identities WHERE user_id=?', id);
      // admin_audit_log keeps RESTRICT FKs on purpose: accounts that appear in the audit trail are never hard-deleted
      await sql('DELETE FROM users WHERE id=?', id).catch((e) => { if (!/foreign key/i.test(String(e.message))) throw e; });
    }
    await db.end();
  }
}
main().catch((e) => { console.error('FAIL', step, e.message?.slice(0, 500)); process.exitCode = 1; });
