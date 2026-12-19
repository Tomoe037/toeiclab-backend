// Writing/Speaking on MySQL 3307 (exam_attempts reuse). Own backend on 3107 from DIST_DIR (default dist).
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
  await Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw Error('backend exited'); })]);
}
async function halt() {
  if (child?.connected) { const e = once(child, 'exit'); child.disconnect(); await e; }
}
const leak = /"reference":\{|"sample":\{|expected/;
async function main() {
  const db = await connect();
  const sql = async (q, ...args) => (await db.query(q, args))[0];
  const a = {}, b = {}, ids = [];
  try {
    await boot();
    for (const u of [a, b]) {
      const login = { email: random() + '@example.invalid', password: random() };
      u.id = (await api(u, 'POST', '/api/auth/register', 201, login)).id;
      ids.push(u.id);
      await api(u, 'POST', '/api/auth/login', 200, login);
    }
    await api({}, 'GET', '/api/writing', 401);
    const wc = await api(a, 'GET', '/api/writing', 200);
    assert.equal(wc.storage, 'mysql');
    assert.equal(wc.assessment.status, 'assessmentUnavailable');
    assert.deepEqual(new Set(wc.tasks.map((t) => t.type)).size, 3);
    assert(!leak.test(JSON.stringify(wc)));
    const sc = await api(a, 'GET', '/api/speaking', 200);
    assert.equal(new Set(sc.tasks.map((t) => t.type)).size, 5);
    assert.equal(sc.recording.serverStoresAudio, false);
    assert(!leak.test(JSON.stringify(sc)) && !/"sample":\{/.test(JSON.stringify(await api(a, 'GET', '/api/speaking/so-01', 200))));
    await api(a, 'GET', '/api/writing/nope', 404);
    assert(!leak.test(JSON.stringify(await api(a, 'GET', '/api/writing/we-01', 200))));
    console.log('PASS catalogues, details, no reference leakage, assessment unavailable');

    // Writing flow
    const path = '/api/writing/we-01/attempts';
    await api({ ...a, csrf: random() }, 'POST', path, 403, {});
    await api(a, 'POST', path, 400, { score: 100 });
    const w = await api(a, 'POST', path, 201, {});
    assert(w.reference === null && w.assessment === null && w.status === 'in_progress');
    assert(!leak.test(JSON.stringify(w)));
    const id = '/api/writing/attempts/' + w.id;
    await api(b, 'GET', id, 404);
    await api(b, 'PATCH', id + '/draft', 404, { revision: 0, text: 'x' });
    await api(a, 'GET', '/api/speaking/attempts/' + w.id, 404); // kind isolation
    const d = await api(a, 'PATCH', id + '/draft', 200, { revision: 0, text: 'Dear Ms. Kim, we can deliver on Wednesday.' });
    assert.equal(d.wordCount, 8); assert.equal(d.revision, 1); assert.equal(d.meetsMinimum, false);
    await api(a, 'PATCH', id + '/draft', 409, { revision: 0, text: 'old' });
    await api(a, 'GET', id + '/review', 409);
    await halt(); await boot();
    const r = await api(a, 'GET', id, 200);
    assert.equal(r.text, d.text); assert.equal(r.revision, 1);
    const body = { revision: 1, submissionId: random(), text: d.text + ' Could you confirm the address? Is someone home?' };
    await api(a, 'POST', id + '/submit', 400, { ...body, score: 5 });
    const subs = await Promise.all([1, 2].map(() => api(a, 'POST', id + '/submit', 200, body)));
    assert.equal(subs[0].revision, subs[1].revision);
    const done = subs[0];
    assert.equal(done.status, 'submitted');
    assert(done.reference.text.includes('Dear Ms. Kim'));
    assert.equal(done.assessment.status, 'assessmentUnavailable');
    assert.equal(done.assessment.scores, null); assert.equal(done.assessment.estimatedToeicScore, null);
    await api(a, 'POST', id + '/submit', 409, { ...body, submissionId: random() });
    await api(a, 'PATCH', id + '/draft', 409, { revision: 2, text: 'late' });
    const rev = await api(a, 'GET', id + '/review', 200);
    assert.equal(rev.text, body.text); assert(rev.reference);
    const wh = await api(a, 'GET', '/api/writing/attempts', 200);
    assert.equal(wh.length, 1); assert.equal(wh[0].graded, false);
    assert.equal((await api(b, 'GET', '/api/writing/attempts', 200)).length, 0);
    await api(a, 'POST', '/api/writing/wp-01/attempts', 201, {});
    await api(a, 'POST', '/api/writing/wp-01/attempts', 201, {}).then((x) => api(a, 'POST', '/api/writing/attempts/' + x.id + '/submit', 400, { revision: 0, submissionId: random(), text: '   ' }));
    console.log('PASS writing draft, resume after restart, submit, duplicate, isolation, history, review');

    // Speaking flow
    const sp = await api(a, 'POST', '/api/speaking/sd-01/attempts', 201, {});
    assert(sp.sample === null && sp.assessment === null && !leak.test(JSON.stringify(sp)));
    const sid = '/api/speaking/attempts/' + sp.id;
    await api(b, 'GET', sid, 404);
    await api(b, 'POST', sid + '/complete', 404, { revision: 0, submissionId: 'x' });
    await api(a, 'GET', sid + '/review', 409);
    const audioBody = { revision: 0, submissionId: random(), audio: 'UklGRg==' };
    await api(a, 'POST', sid + '/complete', 400, audioBody);
    const cb = { revision: 0, submissionId: random(), recording: { mode: 'client-local', durationMs: 21000 } };
    const c = await api(a, 'POST', sid + '/complete', 200, cb);
    assert.equal(c.status, 'submitted'); assert.equal(c.audioStored, false); assert.equal(c.pronunciationVerified, false);
    assert.equal(c.assessment.status, 'assessmentUnavailable'); assert.equal(c.assessment.pronunciationVerified, false);
    assert(c.sample.text);
    assert.equal((await api(a, 'POST', sid + '/complete', 200, cb)).revision, c.revision);
    await api(a, 'POST', sid + '/complete', 409, { ...cb, submissionId: random() });
    const sh = await api(a, 'GET', '/api/speaking/attempts', 200);
    assert.equal(sh.length, 1); assert.equal(sh[0].recordedLocally, true);
    assert.equal((await api(b, 'GET', '/api/speaking/attempts', 200)).length, 0);
    console.log('PASS speaking attempt, completion, no audio accepted, history, assessment unavailable');

    // Coexistence with Exam
    assert.equal((await api(a, 'GET', '/api/exams/attempts', 200)).length, 0);
    await api(a, 'GET', '/api/exams/attempts/' + w.id, 404);
    const prog = await api(a, 'GET', '/api/personalized/progress?include=metrics&range=all', 200);
    assert.equal(prog.metrics.exam.attempts, 0);
    const [row] = await sql("SELECT status,JSON_UNQUOTE(JSON_EXTRACT(snapshot,'$.kind')) k FROM exam_attempts WHERE id=?", w.id);
    assert.equal(row.k, 'writing'); assert.equal(row.status, 'submitted');
    console.log('PASS exam/dashboard isolation and MySQL persistence');
  } finally {
    await halt();
    for (const id of ids) {
      await sql('DELETE FROM exam_attempts WHERE user_id=?', id);
      await sql('DELETE FROM auth_identities WHERE user_id=?', id);
      await sql('DELETE FROM users WHERE id=?', id);
    }
    await db.end();
  }
}
main().catch((e) => { console.error('FAIL', step, e.message?.slice(0, 400)); process.exitCode = 1; });
