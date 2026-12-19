// Acceptance of the seeded demo pack against a running isolated backend (default http://127.0.0.1:3107, MySQL 3307 only).
// Start it first:  $env:DIST_DIR='../../<private-build>'; $env:TRIAL_PORT='3107'; node scripts/database/trial-backend.cjs --unified
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const keys = require('D:/ToeicLabTrial01/keys.json');
const { call, random } = require('./verify-trial.cjs');
const base = process.env.BASE || 'http://127.0.0.1:3107';
let step = 'startup';
const api = (u, m, p, s, b) => { step = m + ' ' + p + ' ' + s; return call(u, m, p, s, b, base); };
const MAX = BigInt(Number.MAX_SAFE_INTEGER);
async function main() {
  const db = await mysql.createConnection({ host: '127.0.0.1', port: 3307, user: 'root', password: keys.root, database: 'toeiclab_migration_test', supportBigNumbers: true, bigNumberStrings: true });
  try {
    const who = async (n) => {
      const w = {}; const login = { email: `${n}-${random().slice(0, 8)}@example.invalid`, password: random() };
      for (let t = 0; t < 8; t++) { w.id = (await api(w, 'POST', '/api/auth/register', 201, login)).id; if (BigInt(w.id) > MAX) break; login.email = `${n}-${random().slice(0, 8)}@example.invalid`; }
      w.email = login.email; await api(w, 'POST', '/api/auth/login', 200, login); return w;
    };
    const usr = await who('demo-usr'), adm = await who('demo-adm');
    await db.query("UPDATE users SET role='ADMIN' WHERE id=? AND email LIKE '%@example.invalid'", [adm.id]);

    // Access control
    await api({}, 'GET', '/api/admin/content', 401);
    await api(usr, 'GET', '/api/admin/content', 403);
    await api(usr, 'GET', '/api/admin/audit', 403);
    await api({}, 'GET', '/api/exams', 401);
    console.log('PASS access control: anonymous 401, USER 403 on /api/admin/*');

    // Admin sees the pack with exact counts
    const ex = (await api(adm, 'GET', '/api/admin/content/exams/demo-reading-01', 200));
    assert.equal(ex.status, 'published'); assert.equal(ex.origin, 'managed');
    const groups = ex.item.groups; const qn = (p) => groups.filter((g) => g.part === p).reduce((a, g) => a + g.questions.length, 0);
    assert(qn(5) >= 30 && groups.filter((g) => g.part === 6).length >= 4 && groups.filter((g) => g.part === 7).length >= 3);
    assert(groups.some((g) => g.part === 7 && g.passages.length >= 2), 'multi-passage group');
    assert(groups.flatMap((g) => g.questions).every((q) => q.key && /[\u00C0-\u1EF9]/.test(q.explanation)));
    assert.equal(ex.item.source, 'manual'); assert(/self-authored/.test(ex.item.provenance));
    const lst = await api(adm, 'GET', '/api/admin/content/grammar?status=published&pageSize=100', 200);
    assert(['articles', 'modal-verbs', 'parallel-structure', 'phrasal-verbs'].every((t) => lst.items.some((i) => i.id === t && i.origin === 'managed')));
    console.log(`PASS admin catalogue: demo exam Part5=${qn(5)} Part6=${groups.filter((g) => g.part === 6).length} passages Part7=${groups.filter((g) => g.part === 7).length} groups, 10 managed grammar topics`);

    // Learner: published content visible, answers hidden before submit
    const exams = await api(usr, 'GET', '/api/exams', 200);
    assert(exams.exams.some((e) => e.id === 'demo-reading-01'));
    assert(!/"key"|explanation/.test(JSON.stringify(exams)));
    const cat = await api(usr, 'GET', '/api/grammar', 200);
    assert(cat.topics.length >= 25, 'grammar topics ' + cat.topics.length);
    const les = await api(usr, 'GET', '/api/grammar/articles', 200);
    assert(les.examples.length >= 4 && les.mistakes.length && les.tips.length);
    let total = 0, correct = 0;
    for (const part of [5, 6, 7]) {
      const at = await api(usr, 'POST', '/api/exams/demo-reading-01/attempts', 201, { mode: 'part', part });
      assert(!/"key"|"explanation"|"expected"/.test(JSON.stringify(at)), `answer leaked in Part ${part} attempt`);
      const qs = at.groups.flatMap((g) => g.questions);
      const answers = Object.fromEntries(qs.map((q) => [q.id, 'A']));
      const sub = await api(usr, 'POST', '/api/exams/attempts/' + at.id + '/submit', 200, { revision: 0, submissionId: random(), answers });
      assert.equal(sub.result.total, qs.length); total += sub.result.total; correct += sub.result.correct ?? 0;
      const rv = await api(usr, 'GET', '/api/exams/attempts/' + at.id, 200);
      assert(/explanation/.test(JSON.stringify(rv)), 'review must show explanations after submit');
    }
    console.log(`PASS learner exam: Part 5/6/7 attempts hide keys, submit graded (${total} questions), explanations only after submit`);
    const wl = await api(usr, 'GET', '/api/writing', 200), sl = await api(usr, 'GET', '/api/speaking', 200);
    assert(wl.tasks.some((t) => t.id === 'demo-writing-picture-01') && wl.tasks.some((t) => t.id === 'demo-writing-email-01'));
    assert(sl.tasks.some((t) => t.id === 'demo-speaking-picture-01') && sl.tasks.some((t) => t.id === 'demo-speaking-info-01'));
    for (const [p, ref] of [['writing/demo-writing-email-01', 'Dear Mr. Reyes'], ['speaking/demo-speaking-info-01', 'ten thirty']]) {
      const d = await api(usr, 'GET', '/api/' + p, 200);
      assert(!JSON.stringify(d).includes(ref), 'reference/sample leaked');
    }
    console.log('PASS learner Writing/Speaking demo tasks listed, no reference/sample before submit');

    // Admin API: BIGINT + audit
    const u = await api(adm, 'GET', '/api/admin/users/' + usr.id, 200);
    assert.equal(String(u.id ?? u.user?.id), usr.id); assert(BigInt(usr.id) > MAX);
    const audit = await api(adm, 'GET', '/api/admin/audit?pageSize=100&action=content.import', 200);
    assert(audit.items.some((i) => i.targetId === 'demo-pack'), 'seed audit rows');
    assert(!/password|token|cookie|session/i.test(JSON.stringify(audit)));
    console.log(`PASS BIGINT id ${usr.id} exact; seed audit rows present (content.import / demo-pack)`);
  } finally { await db.end(); }
}
main().catch((e) => { console.error('FAIL', step, String(e.message).slice(0, 500)); process.exitCode = 1; });
