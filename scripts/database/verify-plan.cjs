const { connect } = require('./trial-backend.cjs');
const { call, random } = require('./verify-trial.cjs');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { Workbook } = require('exceljs');
const { DataSource } = require('typeorm');
const {
  SubscriptionService,
} = require((process.env.DIST_DIR || '../../dist') + '/subscription/subscription.service');
const base = 'http://127.0.0.1:3104';
let step = 'startup';
async function main() {
  const db = await connect();
  const sql = async (q, ...args) => (await db.query(q, args))[0];
  const ds = new DataSource({
    type: 'mysql',
    host: '127.0.0.1',
    port: 3307,
    database: 'toeiclab_migration_test',
    username: 'trial_app',
    password: require('D:/ToeicLabTrial01/runtime.json').app,
    synchronize: false,
  });
  await ds.initialize();
  process.env.PLAN_ENFORCEMENT = 'true';
  const svc = new SubscriptionService(ds);
  const child = fork(require.resolve('./trial-backend.cjs'), ['--plans'], {
    silent: true,
  });
  const a = {},
    b = {},
    ids = [];
  const api = async (user, method, path, status, body) => {
    step = method + ' ' + path + ' ' + status;
    return call(user, method, path, status, body, base);
  };
  const me = (user = a) => api(user, 'GET', '/api/subscriptions/me', 200);
  const root = '/api/personalized',
    sets = root + '/sets',
    progress = root + '/progress?include=metrics&range=';
  try {
    await Promise.race([
      once(child, 'message'),
      once(child, 'exit').then(() => {
        throw Error();
      }),
    ]);
    for (const u of [a, b]) {
      const login = {
        email: random() + '@example.invalid',
        password: random(),
      };
      u.id = (await api(u, 'POST', '/api/auth/register', 201, login)).id;
      ids.push(u.id);
      await api(u, 'POST', '/api/auth/login', 200, login);
    }
    await require('./verify-exam.cjs')({ api, a, b, random });
    const initial = await me();
    assert(initial.plan === 'FREE' && initial.enforcement);
    await api(a, 'GET', progress + '30d', 403);
    await api(a, 'GET', progress + '7d', 200);
    await assert.rejects(
      svc.change(a.id, a.id, 1, 'test', random()),
      (e) => e.status === 403,
    );
    await sql("UPDATE users SET role='ADMIN' WHERE id=?", b.id);
    const grant = random();
    await svc.change(b.id, a.id, 1, 'test', grant);
    await svc.change(b.id, a.id, 1, 'test', grant);
    assert.equal((await me()).plan, 'PRO');
    assert.equal((await me(b)).plan, 'FREE');
    await api(a, 'GET', progress + 'all', 200);
    const set = await api(a, 'POST', sets, 201, { title: 'limit' });
    await sql(
      'UPDATE user_subscriptions SET starts_at=UTC_TIMESTAMP()-INTERVAL 2 DAY,expires_at=UTC_TIMESTAMP()-INTERVAL 1 DAY WHERE user_id=?',
      a.id,
    );
    assert.equal((await me()).plan, 'FREE');
    await sql(
      'INSERT INTO vocabulary_sets(user_id,title,source) VALUES ?',
      Array.from({ length: 9 }, (_, i) => [a.id, 'trial' + i, 'manual']),
    );
    await api(a, 'POST', sets, 409, { title: 'over' });
    await svc.change(b.id, a.id, 2, 'test', random());
    const extra = await api(a, 'POST', sets, 201, { title: 'extra' });
    await svc.change(b.id, a.id, null, 'test', random());
    assert.equal((await api(a, 'GET', sets, 200)).length, 11);
    await api(a, 'PATCH', sets + '/' + extra.id, 200, { title: 'edit' });
    await api(a, 'DELETE', sets + '/' + extra.id, 204);
    await sql(
      'INSERT INTO vocabulary_words(set_id,word) VALUES ?',
      Array.from({ length: 499 }, (_, i) => [set.id, 'word' + i]),
    );
    const url = sets + '/' + set.id;
    const book = new Workbook();
    book
      .addWorksheet('Sheet')
      .addRows([
        ['Từ vựng', 'Loại từ', 'Nghĩa tiếng Việt', 'Câu ví dụ'],
        ['invoice','','hóa đơn'],
        ['receipt','','biên lai'],
      ]);
    const form = new FormData();
    form.append(
      'file',
      new Blob([await book.xlsx.writeBuffer()]),
      'words.xlsx',
    );
    await api(a, 'POST', url + '/import', 409, form);
    assert.equal((await api(a, 'GET', url + '/words', 200)).length, 499);
    const imports = await Promise.all(
      ['invoice', 'receipt'].map(async (term) => {
        const single = new Workbook();
        single
          .addWorksheet('Sheet')
          .addRows([
            book.worksheets[0].getRow(1).values.slice(1),
            ['word0','','đã có'],
            [term,'','nghĩa'],
          ]);
        const body = new FormData();
        body.append(
          'file',
          new Blob([await single.xlsx.writeBuffer()]),
          'words.xlsx',
        );
        return api(a, 'POST', url + '/import', [200, 409], body);
      }),
    );
    assert.deepEqual(imports.sort(), [200, 409]);
    const saved = await api(a, 'GET', url + '/words', 200);
    assert.equal(new Set(saved.map((w) => w.word)).size, 500);
    assert.equal(saved.length, 500);
    assert.equal(saved.filter((w) => /^word[0-9]+$/.test(w.word)).length, 499);
    assert.equal(
      (await me()).features.find((f) => f.feature === 'vocabulary').used,
      500,
    );
    await api(
      a,
      'DELETE',
      root +
        '/words/' +
        saved.find((w) => ['invoice', 'receipt'].includes(w.word)).id,
      204,
    );
    console.log('PASS concurrent Excel 499 -> 500');
    const raced = await Promise.all(
      ['invoice', 'receipt'].map((word) =>
        api(a, 'POST', url + '/words', [201, 409], { word }),
      ),
    );
    assert.deepEqual(raced.sort(), [201, 409]);
    console.log(
      'PASS FREE PRO, admin, expiration, analytics, preservation, inventory, Excel rollback',
    );
    step = 'quota';
    const mock = (key, units, fail = false) =>
      svc.run(a.id, key, units, async (settle) => {
        if (fail) throw Error('provider');
        await ds.transaction((m) => settle(m, units));
      });
    await assert.rejects(mock('failed', { tts: 2 }, true), /provider/);
    await mock('failed', { tts: 2 });
    await assert.rejects(mock('failed', { tts: 2 }), (e) => e.status === 409);
    await assert.rejects(
      mock('batch', { reading: 2, dialogue: 2 }),
      (e) => e.status === 429,
    );
    const results = await Promise.allSettled(
      ['one', 'two'].map((k) => mock(k, { reading: 2, dialogue: 1 })),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const state = await me();
    for (const feature of ['reading', 'dialogue', 'tts'])
      assert.equal(
        state.features.find((x) => x.feature === feature).remaining,
        0,
      );
    await sql(
      "UPDATE feature_usage SET state='reserved',charged_units=0,lease_until=UTC_TIMESTAMP()-INTERVAL 1 DAY WHERE user_id=? AND feature='tts'",
      a.id,
    );
    await svc.recover(a.id);
    await mock('failed', { tts: 1 });
    console.log(
      'PASS reservation, mock failure, mixed quota, concurrency, replay, recovery',
    );
    const session = root + '/sessions';
    const input = {
      setId: set.id,
      config: {
        mode: 'smart',
        currentLevel: 'Intermediate',
        targetToeic: 650,
        dailyMinutes: 12,
        difficulty: 'medium',
        totalQuestions: 10,
        passageCount: 1,
        dialogCount: 1,
        targetWordCoveragePercent: 50,
        maxNewWords: 20,
        includeReviewFromPreviousSessions: true,
      },
      proposal: {
        setId: set.id,
        mode: 'smart',
        recommendedParts: [],
        allocations: [],
        totalQuestions: 0,
        totalQuestionsAdjusted: false,
        adjustmentNotes: [],
        estimatedMinutes: 0,
        selectedActivities: [],
        warnings: [],
        usedHistory: false,
        isExperimentalHeuristic: true,
      },
    };
    await api(b, 'POST', session, 404, input);
    await api(a, 'PATCH', root + '/onboarding', 200, {
      complete: true,
      preferences: {
        examTrack: 'toeic_lr',
        targetScore: 750,
        noExamDate: true,
        purposes: ['graduation'],
        proficiency: 'beginner',
        dailyMinutes: 10,
        studyFrequency: 'daily',
        preferredActivities: ['quiz'],
      },
    });
    const plan = await api(a, 'POST', session, 201, input);
    assert.equal(plan.config.targetToeic, 750);
    assert.equal(plan.config.dailyMinutes, 10);
    assert.equal(plan.config.currentLevel, 'Foundation');
    assert.equal(plan.targetWordIds.length, 10);
    assert(
      plan.targetWordIds.length <= 12 &&
        plan.config.passageCount === 0 &&
        plan.config.dialogCount === 0,
    );
    await api(a, 'POST', session + '/' + plan.id + '/generate', 400);
    await svc.change(b.id, a.id, 1, 'test', random());
    const live = await api(a, 'POST', session, 201, input);
    const path = session + '/' + live.id;
    await api(b, 'POST', path + '/generate', 404);
    const before = await me();
    const [one, two] = await Promise.all(
      [1, 2].map(() => api(a, 'POST', path + '/generate', 200)),
    );
    assert.deepEqual(one, two);
    assert.equal(one.contents.length, 2);
    assert.deepEqual(
      (await api(a, 'POST', path + '/generate', 200)).contents,
      one.contents,
    );
    assert.deepEqual(
      await api(a, 'GET', path + '/contents', 200),
      one.contents,
    );
    for (const item of one.contents) {
      assert(item.isMockContent && item.quality.coveragePercent === 100);
      if (item.activityType === 'listening')
        assert(
          item.transcriptLines[1].speakerId && !item.hasVerifiedTimestamps,
        );
      await api(b, 'GET', root + '/contents/' + item.id, 404);
      assert.deepEqual(
        await api(a, 'GET', root + '/contents/' + item.id, 200),
        item,
      );
    }
    const dialogue = one.contents.find((x) => x.activityType === 'listening');
    const endpoint = root + '/contents/' + dialogue.id;
    await api({}, 'POST', endpoint + '/audio', 401);
    await api({ ...a, csrf: random() }, 'POST', endpoint + '/audio', 403);
    await api(b, 'POST', endpoint + '/audio', 404);
    const [audio, again] = await Promise.all(
      [1, 2].map(() => api(a, 'POST', endpoint + '/audio', 201)),
    );
    assert.equal(audio.id, again.id);
    assert(audio.isMock && !audio.hasVerifiedTimestamps);
    assert.equal(audio.subtitles[1].startMs, audio.subtitles[0].endMs);
    assert.equal(
      audio.subtitles[1].endMs,
      Math.round(audio.durationSeconds * 1000),
    );
    assert.deepEqual(await api(a, 'GET', endpoint + '/media', 200), [audio]);
    assert.equal((await api(a, 'POST', endpoint + '/audio', 201)).id, audio.id);
    await api(b, 'GET', audio.url, 404);
    for (const [range, status] of [
      ['', 200],
      ['bytes=0-3', 206],
      ['bytes=-5', 206],
      ['bytes=999999999-', 416],
    ]) {
      const response = await fetch(base + audio.url, {
        headers: { cookie: a.cookie, ...(range ? { range } : {}) },
      });
      assert.equal(response.status, status);
      const data = Buffer.from(await response.arrayBuffer());
      if (!range)
        assert.equal((data.length - 44) / 48000, audio.durationSeconds);
      if (range === 'bytes=0-3') assert.equal(data.toString(), 'RIFF');
      if (range === 'bytes=-5') assert.equal(data.length, 5);
    }
    const captions = await fetch(base + audio.url + '?format=vtt', {
      headers: { cookie: a.cookie },
    });
    assert.equal(captions.status, 200);
    assert.match(await captions.text(), /^WEBVTT[\s\S]*Tôi sẽ ôn/);
    await require('./verify-practice.cjs')({
      api,
      a,
      b,
      sql,
      random,
      live,
      dialogue,
      audio,
      root,
      progress,
    });
    const after = await me();
    assert.equal(
      after.features.find((x) => x.feature === 'tts').used -
        before.features.find((x) => x.feature === 'tts').used,
      1,
    );
    console.log(
      'PASS audio mock, CSRF, ownership, cache, quota, ranges 200/206/416',
    );
    for (const key of ['reading', 'dialogue']) {
      const usage = (x) => x.features.find((f) => f.feature === key).used;
      assert.equal(usage(after) - usage(before), 1);
    }
    console.log(
      'PASS mixed generation, replay, coverage, ownership, usage and persistence',
    );
    console.log('PASS Smart session, ownership, zero-quota BE04');
  } finally {
    if (child.connected) child.disconnect();
    if (a.id) {
      await sql(
        'DELETE q FROM generated_questions q JOIN generated_contents c ON c.id=q.content_id JOIN learning_sessions s ON s.id=c.session_id WHERE s.user_id=?',
        a.id,
      );
      await sql(
        'DELETE p FROM practice_attempts p JOIN learning_sessions s ON s.id=p.session_id WHERE s.user_id=?',
        a.id,
      );
      await sql(
        'DELETE m FROM generated_media m JOIN generated_contents c ON c.id=m.content_id JOIN learning_sessions s ON s.id=c.session_id WHERE s.user_id=?',
        a.id,
      );
      await sql(
        'DELETE g FROM generated_contents g JOIN learning_sessions s ON s.id=g.session_id WHERE s.user_id=?',
        a.id,
      );
      await sql(
        'DELETE l FROM learning_session_words l JOIN learning_sessions s ON s.id=l.session_id WHERE s.user_id=?',
        a.id,
      );
      await sql('DELETE FROM learning_sessions WHERE user_id=?', a.id);
      await sql(
        'DELETE w FROM vocabulary_words w JOIN vocabulary_sets s ON s.id=w.set_id WHERE s.user_id=?',
        a.id,
      );
      for (const table of [
        'vocabulary_sets',
        'feature_usage',
        'user_subscriptions',
      ])
        await sql('DELETE FROM ' + table + ' WHERE user_id=?', a.id);
    }
    for (const id of ids) {
      await sql('DELETE FROM auth_identities WHERE user_id=?', id);
      await sql('DELETE FROM users WHERE id=?', id);
    }
    await db.end();
    await ds.destroy();
  }
}
main().catch((e) => {
  console.error(
    'FAIL',
    step,
    e.code || e.name,
    e.stack?.match(/verify-plan.cjs:\d+/)?.[0],
    e.actual === undefined ? '' : typeof e.actual === 'number' ? e.actual : '',
  );
  process.exit(1);
});
