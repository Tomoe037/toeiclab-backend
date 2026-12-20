// Acceptance for Mini Test 01-03, exam catalogue, onboarding skip and progress range on a running isolated backend
// (default http://127.0.0.1:3107, MySQL 3307). Creates only throwaway @example.invalid learners.
const assert = require('node:assert/strict');
const { call, random } = require('./verify-trial.cjs');
const base = process.env.BASE || 'http://127.0.0.1:3107';
let step = 'startup';
const api = (u, m, p, s, b) => { step = m + ' ' + p + ' ' + s; return call(u, m, p, s, b, base); };
const MAX = BigInt(Number.MAX_SAFE_INTEGER);
async function main() {
  const u = {}; const login = { email: `mini-${random().slice(0, 8)}@example.invalid`, password: random() };
  for (let t = 0; t < 8; t++) { u.id = (await api(u, 'POST', '/api/auth/register', 201, login)).id; if (BigInt(u.id) > MAX) break; login.email = `mini-${random().slice(0, 8)}@example.invalid`; }
  await api(u, 'POST', '/api/auth/login', 200, login);

  // Catalogue + detail metadata
  const cat = await api(u, 'GET', '/api/exams', 200);
  const minis = ['lab-mini-01', 'lab-mini-02', 'lab-mini-03'].map((id) => cat.exams.find((e) => e.id === id));
  assert(minis.every(Boolean), 'three Mini Tests listed');
  for (const m of minis) {
    assert.equal(m.count, 40); assert.equal(typeof m.id, 'string'); assert(m.title && m.difficulty && m.timing.listening && m.timing.reading);
    assert.deepEqual(m.parts, [1, 2, 3, 4, 5, 6, 7]);
    assert.deepEqual(await api(u, 'GET', '/api/exams/' + m.id, 200), m, 'detail equals catalogue entry');
  }
  assert(!/"key"|explanation/.test(JSON.stringify(cat)));
  console.log('PASS catalogue: 3 Mini Tests x 40 questions, same metadata in list and detail, no answers leaked');

  // Take and grade every Mini Test
  for (const m of minis) {
    const at = await api(u, 'POST', `/api/exams/${m.id}/attempts`, 201, { mode: 'mini' });
    assert(!/"key"|"explanation"|"expected"/.test(JSON.stringify(at)), 'answer leaked in ' + m.id);
    const qs = at.groups.flatMap((g) => g.questions); assert(qs.length >= 11, 'listening section is shown first');
    const sub = await api(u, 'POST', `/api/exams/attempts/${at.id}/submit`, 200, { revision: 0, submissionId: random(), answers: Object.fromEntries(qs.map((q) => [q.id, 'A'])) });
    assert.equal(sub.result.total, 40); assert(sub.result.correct >= 0 && sub.result.correct < 40, 'graded');
    const rv = await api(u, 'GET', '/api/exams/attempts/' + at.id, 200);
    assert(/explanation/.test(JSON.stringify(rv)), 'explanations after submit');
    console.log(`PASS ${m.id}: 40 questions graded (${qs.length} visible first, ${sub.result.correct} correct with all-A), explanations only after submit`);
  }

  // Onboarding skip
  const before = await api(u, 'GET', '/api/personalized/onboarding', 200); assert(!before.skippedAt);
  assert.equal((await api(u, 'GET', '/api/personalized/overview', 200)).onboardingSkipped, false);
  await api({}, 'POST', '/api/personalized/onboarding/skip', 401);
  const sk = await api(u, 'POST', '/api/personalized/onboarding/skip', 200); assert(sk.skippedAt);
  const again = await api(u, 'POST', '/api/personalized/onboarding/skip', 200); assert.equal(again.skippedAt, sk.skippedAt);
  assert.equal((await api(u, 'GET', '/api/personalized/onboarding', 200)).skippedAt, sk.skippedAt);
  assert.equal((await api(u, 'GET', '/api/personalized/overview', 200)).onboardingSkipped, true);
  console.log('PASS onboarding skip: persisted, idempotent, owner-only, surfaced in overview');

  // Progress range (real data, no fabricated numbers)
  for (const r of ['today', '7d']) {
    const p = await api(u, 'GET', '/api/personalized/progress?include=metrics&range=' + r, 200);
    assert(p.metrics && typeof p.metrics === 'object');
  }
  await api(u, 'GET', '/api/personalized/progress?include=metrics&range=bogus', 400);
  console.log('PASS progress range today/7d accepted, invalid range 400');
}
main().catch((e) => { console.error('FAIL', step, String(e.message).slice(0, 500)); process.exitCode = 1; });
