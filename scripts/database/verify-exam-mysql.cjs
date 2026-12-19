// Real MySQL 3307 integration for Exam persistence. Run after `npm run build`.
// Starts its own isolated backend on 3107 (EXAM_STORE=mysql, mock LLM/TTS), restarts it to prove persistence.
const { connect } = require('./trial-backend.cjs');
const { call, random } = require('./verify-trial.cjs');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const base = 'http://127.0.0.1:3107';
let step = 'startup',
  child;
const api = (u, m, p, s, b) => {
  step = m + ' ' + p + ' ' + s;
  return call(u, m, p, s, b, base);
};
async function boot() {
  child = fork(require.resolve('./trial-backend.cjs'), ['--exam'], {
    silent: true,
  });
  await Promise.race([
    once(child, 'message'),
    once(child, 'exit').then(() => {
      throw Error('backend exited');
    }),
  ]);
}
async function halt() {
  if (child?.connected) {
    const exit = once(child, 'exit');
    child.disconnect();
    await exit;
  }
}
const leak = /transcript|explanation|"key"|isCorrect|"expected"/;
async function main() {
  const db = await connect();
  const sql = async (q, ...args) => (await db.query(q, args))[0];
  const { bank } = require('../../dist/personalized/exam/bank');
  const mini = bank.find((e) => e.id === 'lab-mini-01');
  const keys = Object.fromEntries(
    mini.groups.flatMap((g) => g.questions.map((q) => [q.id, q.key])),
  );
  const a = {},
    b = {},
    ids = [];
  const root = '/api/exams';
  try {
    await boot();
    for (const u of [a, b]) {
      const login = { email: random() + '@example.invalid', password: random() };
      u.id = (await api(u, 'POST', '/api/auth/register', 201, login)).id;
      ids.push(u.id);
      await api(u, 'POST', '/api/auth/login', 200, login);
    }
    // Catalogue, grammar, parts
    await api({}, 'GET', root, 401);
    const cat = await api(a, 'GET', root, 200);
    assert.equal(cat.storage, 'mysql');
    assert(!cat.exams.some((e) => e.id === 'demo' || e.source === 'fixture'));
    assert.equal(cat.parts.length, 7);
    for (const p of cat.parts) assert(p.count > 0 && p.examId, 'part ' + p.part);
    assert.equal(cat.grammar.length, 17);
    assert(cat.grammar.every((g) => g.count >= 2));
    const g = await api(a, 'GET', '/api/grammar', 200);
    assert.equal(g.topics.length, 17);
    assert(g.topics.every((t) => t.practice?.count >= 2));
    const lesson = await api(a, 'GET', '/api/grammar/word-forms', 200);
    assert(lesson.theory.length && lesson.formulas.length && lesson.examples[0].vi);
    await api(a, 'GET', '/api/grammar/unknown', 404);
    const gp = await api(a, 'POST', '/api/grammar/prepositions/practice', 201, {});
    assert(!leak.test(JSON.stringify(gp)));
    assert(gp.groups.every((x) => x.part === 5 || x.part === 6));
    console.log('PASS catalogue, parts, grammar detail and grammar practice');

    // Start mini (timed), no answer key leak, CSRF
    const path = root + '/lab-mini-01/attempts';
    await api({ ...a, csrf: random() }, 'POST', path, 403, { mode: 'mini' });
    await api(a, 'POST', path, 400, { mode: 'mini', score: 1 });
    const s = await api(a, 'POST', path, 201, { mode: 'mini' });
    assert(!leak.test(JSON.stringify(s)));
    assert(s.groups.every((x) => x.part <= 4) && s.groups.some((x) => x.script));
    assert(s.expiresAt && s.switchAt && s.remainingSeconds > 0);
    const id = root + '/attempts/' + s.id;
    const [row] = await sql(
      'SELECT user_id,revision,status,snapshot_version FROM exam_attempts WHERE id=?',
      s.id,
    );
    assert(row && String(row.user_id) === String(a.id) && row.status === 'in_progress');
    await api(b, 'GET', id, 404);
    // Save draft, flag, stale revision, concurrent saves
    const save = await api(a, 'PATCH', id + '/progress', 200, {
      revision: 0,
      answers: { l1a1: 'B', l2a1: 'A' },
      flags: ['l1a1'],
      current: 'l2a1',
    });
    assert.equal(save.revision, 1);
    await api(a, 'PATCH', id + '/progress', 409, { revision: 0, answers: {} });
    await api(a, 'PATCH', id + '/progress', 400, {
      revision: 1,
      answers: { r6a1: 'A' },
    }); // reading closed during listening
    const race = await Promise.all(
      [1, 2].map(() =>
        call(a, 'PATCH', id + '/progress', [200, 409], {
          revision: 1,
          answers: { l1b1: 'C' },
        }, base),
      ),
    );
    assert.deepEqual(race.slice().sort(), [200, 409]);
    // F5 + restart persistence
    const before = await api(a, 'GET', id, 200);
    await halt();
    await boot();
    console.log('PASS start, ownership, save, stale revision, concurrent save');
    // Session survives restart (cookie hash stored in DB)
    const after = await api(a, 'GET', id, 200);
    assert.deepEqual(after.answers, before.answers);
    assert.deepEqual(after.flags, ['l1a1']);
    assert.equal(after.current, 'l2a1');
    assert.equal(after.expiresAt, before.expiresAt);
    assert.equal(after.revision, before.revision);
    console.log('PASS resume after backend restart');

    // Time travel (DB) to the reading section, answer and submit
    const now = Date.now();
    await sql(
      "UPDATE exam_attempts SET snapshot=JSON_SET(snapshot,'$.switchAt',?,'$.expiresAt',?) WHERE id=?",
      now - 1000,
      now + 600000,
      s.id,
    );
    const reading = await api(a, 'GET', id, 200);
    assert(reading.groups.every((x) => x.part >= 5));
    const cur = (await api(a, 'GET', id, 200)).revision;
    const answers = {
      l1a1: keys.l1a1, // kept from draft
      l2a1: keys.l2a1,
      w1: keys.w1,
      w2: keys.w2,
      w3: 'D',
      t1: keys.t1,
    };
    const readingOnly = Object.fromEntries(
      Object.entries(answers).filter(([k]) => !/^l/.test(k)),
    );
    await api(a, 'POST', id + '/submit', 400, {
      revision: cur,
      submissionId: 'x',
      answers: { l1a1: 'A' },
    }); // listening closed now
    const submission = { revision: cur, submissionId: random(), answers: readingOnly };
    const subs = await Promise.all(
      [1, 2].map(() => api(a, 'POST', id + '/submit', 200, submission)),
    );
    assert.deepEqual(subs[0].result, subs[1].result);
    const r = subs[0].result;
    // Listening answers saved earlier (l1a1:B wrong? keys.l1a1=B correct, l2a1=A correct, l1b1=C correct)
    assert.equal(r.total, Object.keys(keys).length);
    assert.equal(r.correct, 3 + 3);
    assert.equal(r.incorrect, 1);
    assert.equal(r.unanswered, r.total - 7);
    assert.equal(r.correct + r.incorrect + r.unanswered, r.total);
    assert.equal(r.scaledScore, null);
    assert(r.parts['5'] && r.sections.listening && r.sections.reading);
    assert.equal(r.parts['1'].total, 2);
    await api(a, 'POST', id + '/submit', 409, {
      ...submission,
      submissionId: random(),
    });
    await api(a, 'PATCH', id + '/progress', 409, { revision: 99, answers: {} });
    const res = await api(a, 'GET', id + '/results', 200);
    assert.deepEqual(res.result, r);
    assert(res.result.items.every((i) => i.explanation && i.expected));
    const [done] = await sql('SELECT status,revision FROM exam_attempts WHERE id=?', s.id);
    assert.equal(done.status, 'submitted');
    console.log('PASS reading switch, concurrent submit, idempotency, grading');

    // Expiration persisted
    const e = await api(a, 'POST', path, 201, { mode: 'mini' });
    await sql(
      "UPDATE exam_attempts SET snapshot=JSON_SET(snapshot,'$.switchAt',?,'$.expiresAt',?) WHERE id=?",
      Date.now() - 5000,
      Date.now() - 1000,
      e.id,
    );
    const expired = await api(a, 'GET', root + '/attempts/' + e.id, 200);
    assert.equal(expired.status, 'expired');
    assert.equal(expired.remainingSeconds, 0);
    assert(expired.result.unanswered === expired.result.total);
    await api(a, 'POST', root + '/attempts/' + e.id + '/submit', 409, {
      revision: 0,
      submissionId: random(),
      answers: {},
    });
    const [ex] = await sql('SELECT status FROM exam_attempts WHERE id=?', e.id);
    assert.equal(ex.status, 'expired');
    console.log('PASS expiration persisted');

    // History, retry wrong
    const hist = await api(a, 'GET', root + '/attempts', 200);
    const mine = hist.find((h) => h.id === s.id);
    assert(mine && mine.correct === 6 && mine.total === r.total && mine.scaledScore === null);
    assert.equal((await api(b, 'GET', root + '/attempts', 200)).length, 0);
    const retry = await api(a, 'POST', id + '/retry', 201, {});
    assert.equal(retry.mode, 'retry');
    const retryCount = retry.groups.flatMap((x) => x.questions).length;
    assert.equal(retryCount, r.total - 6);
    await api(b, 'POST', id + '/retry', 404, {});
    console.log('PASS history, ownership, retry wrong');

    // Part practice (untimed) incl. grouped Part 7 with multiple passages
    for (const part of [1, 2, 3, 4, 5, 6, 7]) {
      const p = await api(a, 'POST', root + '/lab-practice-01/attempts', 201, {
        mode: 'part',
        part,
      });
      assert(p.groups.length && p.groups.every((x) => x.part === part));
      assert.equal(p.expiresAt, null);
      assert(!leak.test(JSON.stringify(p)));
      if (part === 7)
        assert(p.groups.some((x) => x.passages.length >= 2) && p.groups.some((x) => x.passages.length === 1));
      if (part === 7 || part === 3) assert(p.groups.some((x) => x.questions.length >= 2));
    }
    const p5 = await api(a, 'POST', root + '/lab-practice-01/attempts', 201, {
      mode: 'part',
      part: 5,
    });
    const qs = p5.groups.flatMap((x) => x.questions);
    const full = Object.fromEntries(qs.map((q) => [q.id, 'A']));
    const done5 = await api(a, 'POST', root + '/attempts/' + p5.id + '/submit', 200, {
      revision: 0,
      submissionId: random(),
      answers: full,
    });
    assert.equal(done5.result.total, qs.length);
    console.log('PASS part practice 1-7');

    // Dashboard/Progress: finished attempts with answers counted once
    const finished = await sql(
      "SELECT COUNT(*) n FROM exam_attempts WHERE user_id=? AND status IN('submitted','expired') AND JSON_LENGTH(snapshot->'$.answers')>0",
      a.id,
    );
    const prog = await api(a, 'GET', '/api/personalized/progress?include=metrics&range=all', 200);
    assert.equal(prog.metrics.exam.attempts, Number(finished[0].n));
    assert(prog.metrics.exam.attempts >= 2);
    assert.equal(prog.metrics.practiceAttempts, null);
    const ov = await api(a, 'GET', '/api/personalized/overview', 200);
    assert.equal(ov.studiedToday, true);
    console.log('PASS progress/overview integration');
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
main().catch((e) => {
  console.error('FAIL', step, e.message?.slice(0, 400));
  process.exitCode = 1;
});
