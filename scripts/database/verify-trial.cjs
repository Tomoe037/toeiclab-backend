// Run after build, with the isolated launcher listening on 3102.
const { connect, origin } = require('./trial-backend.cjs');
const { randomBytes } = require('node:crypto');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { Workbook } = require('exceljs');
const assert = require('node:assert/strict');
const random = () => randomBytes(20).toString('hex');
const backend = process.argv.includes('--practice')
    ? 'http://127.0.0.1:3106'
    : process.argv.includes('--content')
      ? 'http://127.0.0.1:3105'
      : 'http://127.0.0.1:3102',
  probe = 'http://127.0.0.1:3103';
const sets = '/api/personalized/sets',
  overview = '/api/personalized/overview',
  auth = '/api/auth/';
let step = 'connect',
  checks = 0;
async function call(who, method, path, expected, body, base = backend) {
  step = method + ' ' + path.replace(/\d+/g, ':id') + ' expected ' + expected;
  const headers = {
    origin,
    'sec-fetch-site': 'same-origin',
    'x-toeiclab': 'session',
  };
  if (who.cookie) headers.cookie = who.cookie;
  if (who.csrf && method !== 'GET') headers['x-csrf-token'] = who.csrf;
  if (body && !(body instanceof FormData)) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(base + path, {
    method,
    headers,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  step += ' got ' + res.status;
  if (Array.isArray(expected)) {
    assert(expected.includes(res.status));
    await res.body?.cancel();
    checks++;
    return res.status;
  }
  assert.equal(res.status, expected);
  checks++;
  if (expected >= 400 || expected === 204) {
    await res.body?.cancel();
    return;
  }
  const data = await res.json();
  if (path === auth + 'login') {
    const cookie = res.headers.get('set-cookie');
    for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/'])
      assert(cookie.includes(flag));
    who.cookie = cookie.split(';')[0];
    who.csrf = data.csrfToken;
    assert.equal(data.user.id, who.id);
  }
  return data;
}
async function main() {
  const db = await connect();
  const sql = async (q, ...args) => (await db.query(q, args))[0];
  let child;
  async function start() {
    step = 'probe start';
    child = fork(require.resolve('./trial-backend.cjs'), ['--verify'], {
      silent: true,
    });
    await Promise.race([
      once(child, 'message'),
      once(child, 'exit').then(() => {
        throw Error();
      }),
    ]);
  }
  async function stop() {
    if (child?.connected) {
      const exit = once(child, 'exit');
      child.disconnect();
      await exit;
    }
  }
  const a = {},
    b = {},
    ids = [];
  try {
    for (const u of [a, b]) {
      u.login = { email: random() + '@example.invalid', password: random() };
      const profile = await call(u, 'POST', auth + 'register', 201, u.login);
      assert.equal(profile.role, 'USER');
      assert.equal(typeof profile.id, 'string');
      u.id = profile.id;
      ids.push(u.id);
      await call(u, 'POST', auth + 'register', 409, u.login);
      await call(u, 'POST', auth + 'login', 401, {
        ...u.login,
        password: random(),
      });
      await call(u, 'POST', auth + 'login', 200, u.login);
      assert.equal((await call(u, 'GET', auth + 'me', 200)).user.id, u.id);
      const [row] = await sql(
        "SELECT length(session_hash) n,password_hash LIKE 'scrypt-v1$%' hashed FROM users JOIN auth_identities ON users.id=user_id WHERE users.id=?",
        u.id,
      );
      assert(Number(row.n) === 32 && Number(row.hashed) === 1);
    }
    console.log('PASS two accounts, duplicate, bad login, session storage');
    await call({}, 'GET', overview, 401);
    await call(a, 'GET', overview + '?userId=1', 400);
    await call(a, 'GET', overview + '?tz=Bad', 400);
    const empty = await call(a, 'GET', overview, 200);
    assert(!empty.hasData && empty.dueNow === null && empty.streak === 0);
    for (const csrf of ['', random()])
      await call({ ...a, csrf }, 'POST', sets, 403, { title: 'deny' });
    await call(a, 'POST', sets, 400, { title: '  ' });
    await call(a, 'POST', sets, 400, { title: 'test', user_id: b.id });
    const set = await call(a, 'POST', sets, 201, { title: 'Trial' });
    assert.equal(typeof set.id, 'string');
    const path = sets + '/' + set.id,
      words = path + '/words';
    await call(a, 'PATCH', path, 200, { title: 'Updated' });
    assert.equal((await call(a, 'GET', path, 200)).title, 'Updated');
    assert.equal((await call(a, 'GET', sets, 200)).length, 1);
    const w = await call(a, 'POST', words, 201, { word: 'receipt' });
    assert.equal(typeof w.id, 'string');
    const word = '/api/personalized/words/' + w.id;
    await call(a, 'PATCH', word, 200, { word: 'invoice', meaning: 'bill' });
    await call(a, 'POST', words, 409, { word: ' invoice ' });
    await call(a, 'POST', words, 400, { word: ' ' });
    const book = new Workbook();
    book.addWorksheet('Words').addRows([
      [
        'Từ vựng',
        'Loại từ',
        'Nghĩa tiếng Việt',
        'Câu ví dụ',
        'IPA Anh–Mỹ',
        'IPA Anh–Anh',
        'Collocations',
      ],
      [
        'receipt',
        'noun',
        'biên lai',
        'Keep the receipt.',
        'US',
        'UK',
        'keep a receipt',
      ],
    ]);
    const form = new FormData();
    form.append(
      'file',
      new Blob([await book.xlsx.writeBuffer()]),
      'words.xlsx',
    );
    const upload = () => call(a, 'POST', path + '/import', 200, form);
    const reports = await Promise.all([upload(), upload()]);
    assert.equal(
      reports.reduce((n, r) => n + r.imported_count, 0),
      1,
    );
    assert.equal(
      reports.reduce((n, r) => n + r.duplicate_count, 0),
      1,
    );
    await call(a, 'PATCH', word, 409, { word: 'receipt' });
    await call(a, 'DELETE', path, 409);
    for (const [method, url, body] of [
      ['GET', path],
      ['PATCH', path, { title: 'Forbidden' }],
      ['DELETE', path],
      ['GET', words],
      ['POST', words, { word: 'x' }],
      ['PATCH', word, { word: 'x' }],
      ['DELETE', word],
      ['POST', path + '/import', form],
    ])
      await call(b, method, url, 404, body);
    assert.equal((await call(b, 'GET', sets, 200)).length, 0);
    console.log('PASS CRUD, concurrent imports, validation, isolation');
    await start();
    await call(a, 'GET', '/trial-role', 403, undefined, probe);
    await sql("UPDATE users SET role='ADMIN' WHERE id=?", b.id);
    try {
      await call(b, 'GET', '/trial-role', 200, undefined, probe);
    } finally {
      await sql("UPDATE users SET role='USER' WHERE id=?", b.id);
    }
    await stop();
    await start();
    assert.equal(
      (await call(a, 'GET', auth + 'me', 200, undefined, probe)).user.id,
      a.id,
    );
    const list = await call(a, 'GET', words, 200, undefined, probe);
    assert.equal(list.length, 2);
    assert.equal(list[0].meaning, 'bill');
    const details = list[1].lexical_details;
    assert(
      details.ipa_us === 'US' &&
        details.ipa_uk === 'UK' &&
        details.extra_columns.Collocations === 'keep a receipt',
    );
    console.log('PASS role guards, restart, lexical details');
    const settings = {
      title: 'Trial',
      status: 'in_progress',
      currentActivityType: 'quiz',
      activities: [{ type: 'quiz', status: 'pending' }],
      lastStudiedAt: new Date().toISOString(),
    };
    const session = await sql(
      'INSERT INTO learning_sessions(user_id,set_id,settings) VALUES(?,?,?)',
      a.id,
      set.id,
      JSON.stringify(settings),
    );
    const progress = await sql(
      'INSERT INTO vocabulary_progress(word_id) VALUES(?)',
      w.id,
    );
    await sql(
      "INSERT INTO review_schedules(progress_id,review_day,due_at,status) VALUES (?,1,UTC_TIMESTAMP(),'pending'),(?,2,UTC_TIMESTAMP(),'completed'),(?,4,UTC_TIMESTAMP()+INTERVAL 1 DAY,'skipped')",
      progress.insertId,
      progress.insertId,
      progress.insertId,
    );
    const dash = await call(a, 'GET', overview + '?tz=UTC', 200);
    assert.equal(dash.activeSessionId, String(session.insertId));
    assert(
      dash.setCount === 1 &&
        dash.totalWords === 2 &&
        dash.dueNow === 1 &&
        dash.availability.reviews,
    );
    assert.deepEqual(await call(b, 'GET', overview, 200), empty);
    await sql(
      "UPDATE learning_sessions SET status='completed' WHERE id=?",
      session.insertId,
    );
    assert.equal((await call(a, 'GET', overview, 200)).continueLearning, null);
    console.log('PASS overview empty, active, completed, reviews, owner');
    await sql(
      'DELETE FROM review_schedules WHERE progress_id=?',
      progress.insertId,
    );
    await sql('DELETE FROM vocabulary_progress WHERE id=?', progress.insertId);
    await sql(
      'DELETE FROM learning_sessions WHERE id=? AND user_id=?',
      session.insertId,
      a.id,
    );
    await require('./verify-review.cjs')({
      a,
      b,
      call,
      sql,
      list,
      path,
      random,
      stop,
      start,
      probe,
    });
    for (const item of list)
      await call(a, 'DELETE', '/api/personalized/words/' + item.id, 204);
    await call(a, 'DELETE', path, 204);
    assert.deepEqual(await call(a, 'GET', overview, 200), empty);
    const profile = '/api/personalized/onboarding';
    const patch = (body, status = 200) =>
      call(a, 'PATCH', profile, status, body);
    const get = () => call(a, 'GET', profile, 200);
    const blank = await get();
    assert.equal(blank.status, 'not_started');
    assert.equal(blank.updatedAt, null);
    assert(
      empty.availability.onboarding &&
        !empty.onboardingComplete &&
        !empty.availability.goal,
    );
    await call({}, 'GET', profile, 401);
    await call({ ...a, csrf: random() }, 'PATCH', profile, 403, {
      currentStep: 1,
    });
    await call(a, 'GET', profile + '?userId=1', 400);
    await patch({ userId: b.id, currentStep: 1 }, 400);
    await patch({ complete: true }, 400);
    await sql(
      "UPDATE users SET preferences=JSON_OBJECT('other',JSON_OBJECT('enabled',1)) WHERE id=?",
      a.id,
    );
    const steps = [
      { examTrack: 'toeic_4skills' },
      {
        targetScore: 700,
        noExamDate: true,
        examDate: null,
        purposes: ['graduation'],
      },
      { proficiency: 'unknown', currentScore: null },
      { dailyMinutes: 30, studyFrequency: 'daily' },
      {
        preferredTopics: ['Công sở & Cuộc họp'],
        preferredActivities: ['quiz'],
      },
    ];
    for (const [index, preferences] of steps.entries()) {
      const draft = await patch({ preferences, currentStep: index + 2 });
      assert.equal(draft.currentStep, index + 2);
      assert.equal(draft.status, 'in_progress');
      assert.deepEqual(await get(), draft);
    }
    const completion = {
      complete: true,
      preferences: Object.assign({}, ...steps),
    };
    const done = await patch(completion);
    assert.equal(done.status, 'completed');
    assert.deepEqual(done.completedSteps, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(await patch(completion), done);
    await Promise.all([
      patch({ preferences: { dailyMinutes: 45 } }),
      patch({ preferences: { targetScore: 750 } }),
    ]);
    const merged = await get();
    assert.equal(merged.preferences.dailyMinutes, 45);
    assert.equal(merged.preferences.targetScore, 750);
    await patch(completion, 409);
    await patch({ currentStep: 6, preferences: { dailyMinutes: 30 } }, 409);
    await patch(
      { expectedUpdatedAt: done.updatedAt, preferences: { targetScore: 760 } },
      409,
    );
    const race = await Promise.all(
      [800, 850].map((targetScore) =>
        patch(
          { expectedUpdatedAt: merged.updatedAt, preferences: { targetScore } },
          [200, 409],
        ),
      ),
    );
    assert.deepEqual(race.sort(), [200, 409]);
    const saved = await get();
    assert.equal(saved.completedAt, done.completedAt);
    assert.deepEqual(await call(b, 'GET', profile, 200), blank);
    assert.deepEqual(await call(b, 'GET', overview, 200), empty);
    const summary = await call(a, 'GET', overview, 200);
    assert(summary.availability.goal && summary.onboardingComplete);
    assert.deepEqual(summary.learningGoal, {
      examTrack: 'toeic_4skills',
      dailyMinutes: 45,
      targetScore: saved.preferences.targetScore,
    });
    assert(
      summary.streak === 0 &&
        summary.xp === null &&
        summary.dailyMinutes === null,
    );
    const [stored] = await sql(
      'SELECT preferences FROM users WHERE id=?',
      a.id,
    );
    assert.equal(stored.preferences.other.enabled, 1);
    assert.deepEqual(stored.preferences.onboardingV1, saved);
    await stop();
    await start();
    assert.deepEqual(
      await call(a, 'GET', profile, 200, undefined, probe),
      saved,
    );
    console.log(
      'PASS onboarding steps, duplicate, stale, concurrency, JSON, restart, isolation and dashboard',
    );
    await sql(
      'UPDATE users SET session_expires_at=NOW()-INTERVAL 1 DAY WHERE id=?',
      b.id,
    );
    await call(b, 'GET', auth + 'me', 401);
    await call(a, 'POST', auth + 'logout', 204);
    await call(a, 'GET', auth + 'me', 401);
    console.log('PASS expiry, logout, total HTTP assertions', checks);
    if (process.argv.includes('--proxy')) {
      await call(a, 'POST', auth + 'login', 200, a.login, origin);
      await call(a, 'GET', auth + 'me', 200, undefined, origin);
      assert.deepEqual(
        await call(a, 'GET', profile, 200, undefined, origin),
        saved,
      );
      await call(a, 'PATCH', profile, 409, completion, origin);
      await call(
        a,
        'PATCH',
        profile,
        200,
        { preferences: { targetScore: 875 } },
        origin,
      );
      const temp = await call(a, 'POST', sets, 201, { title: 'proxy' }, origin);
      const viaProxy = await call(
        a,
        'GET',
        overview + '?tz=UTC',
        200,
        undefined,
        origin,
      );
      assert.equal(viaProxy.timezone, 'UTC');
      assert.equal(viaProxy.learningGoal.targetScore, 875);
      assert.equal(viaProxy.setCount, 1);
      assert.equal(viaProxy.dueNow, null);
      await call(a, 'DELETE', sets + '/' + temp.id, 204, undefined, origin);
      await call(a, 'POST', auth + 'logout', 204, undefined, origin);
      console.log(
        'PASS HTTPS proxy login, me, create, overview, delete, logout',
      );
    }
  } finally {
    await stop();
    for (const id of ids) {
      const [used] = await sql(
        'SELECT COUNT(*) n FROM vocabulary_sets WHERE user_id=?',
        id,
      );
      if (Number(used.n) === 0) {
        await sql('DELETE FROM auth_identities WHERE user_id=?', id);
        await sql('DELETE FROM users WHERE id=?', id);
      }
    }
    await db.end();
  }
}
module.exports = { call, random };
if (require.main === module)
  main().catch((e) => {
    console.error(
      'FAIL',
      step,
      e.code || e.name,
      e.stack?.match(/verify-review\.cjs:\d+/)?.[0] ??
        e.stack?.match(/verify-trial\.cjs:\d+/)?.[0],
    );
    process.exitCode = 1;
  });
