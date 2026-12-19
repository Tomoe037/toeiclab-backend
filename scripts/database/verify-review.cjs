const assert = require('node:assert/strict');
module.exports = async function verify({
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
}) {
  const base = '/api/personalized',
    reviews = base + '/reviews',
    due = reviews + '/due',
    sessions = reviews + '/sessions';
  const [x, y] = list.map((w) => w.id);
  const progress = process.argv.includes('--progress')
    ? require('./verify-progress.cjs')(sql, call, a, b)
    : null;
  if (progress) await progress.empty(a.id);
  const single = (id) => base + '/words/' + id + '/progress';
  const grade = (
    id,
    expectedRevision,
    rating = 'GOOD',
    submissionId = random(),
    status = 200,
  ) =>
    call(a, 'PATCH', single(id), status, {
      expectedRevision,
      rating,
      submissionId,
    });
  const forceDue = async (id, stage, late = 0) => {
    // Move only the synthetic fixture's cycle, never the system clock.
    await sql(
      `UPDATE review_schedules r JOIN vocabulary_progress p ON p.id=r.pending_progress
 SET r.anchor_date=DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR)-INTERVAL ? DAY,
 r.due_at=DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR)-INTERVAL 7 HOUR-INTERVAL ? DAY,
 p.last_reviewed_at=UTC_TIMESTAMP()-INTERVAL ? DAY WHERE p.word_id=?`,
      stage + late,
      late,
      late + 1,
      id,
    );
  };
  try {
    await call({}, 'GET', due, 401);
    const first = {
      expectedRevision: 0,
      rating: 'GOOD',
      submissionId: random(),
    };
    await call({ ...a, csrf: random() }, 'PATCH', single(x), 403, first);
    await call(b, 'PATCH', single(x), 404, first);
    await call(a, 'PATCH', single(x), 400, { ...first, interval: 3 });
    const res = await call(a, 'PATCH', single(x), 200, first);
    assert.equal(res.stage, 1);
    assert.deepEqual(await call(a, 'PATCH', single(x), 200, first), res);
    await grade(x, 0, 'HARD', first.submissionId, 409);
    await grade(x, 1, 'GOOD', random(), 409);
    const race = await Promise.all(
      [1, 2].map(() => grade(y, 0, 'GOOD', random(), [200, 409])),
    );
    assert.deepEqual(race.sort(), [200, 409]);
    if (progress) await progress.first(a.id);
    await forceDue(x, 1, 3);
    await forceDue(y, 1);
    const queue = await call(a, 'GET', due + '?limit=1', 200);
    assert.equal(queue.summary.dueNow, 2);
    assert.equal(queue.summary.overdue, 1);
    assert.equal((await call(a, 'GET', base + '/overview', 200)).dueNow, 2);
    assert.equal((await call(b, 'GET', due, 200)).items.length, 0);
    if (process.argv.includes('--smart')) {
      const input = {
        setId: path.split('/').at(-1),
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
          setId: path.split('/').at(-1),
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

      const plan = await call(a, 'POST', base + '/sessions', 201, input);
      try {
        assert.deepEqual(plan.reviewWordIds, [x, y]);
        assert.equal(plan.targetWordIds.length, 0);
        assert(plan.recommendation.words[0].codes.includes('OVERDUE_REVIEW'));
        assert.deepEqual(await call(a, 'GET', due + '?limit=1', 200), queue);
        console.log(
          'PASS smart overdue priority, no duplicates, unchanged queue',
        );
      } finally {
        await sql(
          'DELETE FROM learning_session_words WHERE session_id=?',
          plan.id,
        );
        await sql(
          'DELETE FROM learning_sessions WHERE user_id=? AND id=?',
          a.id,
          plan.id,
        );
      }
    }
    const create = {
      submissionId: random(),
      mode: 'flashcard',
      wordIds: [x, y],
    };
    const s = await call(a, 'POST', sessions, 201, create);
    assert.deepEqual(await call(a, 'POST', sessions, 201, create), s);
    const detail = sessions + '/' + s.id,
      finish = reviews + '/' + s.id + '/complete';
    await call(b, 'GET', detail, 404);
    assert.deepEqual(await call(a, 'GET', detail, 200), s);
    const payload = {
      submissionId: random(),
      items: [
        { wordId: x, rating: 'HARD', expectedRevision: 1 },
        { wordId: y, rating: 'AGAIN', expectedRevision: 1 },
      ],
    };
    await call(a, 'POST', finish, 409, {
      ...payload,
      items: payload.items.slice(0, 1),
    });
    await sql(
      'UPDATE review_schedules r JOIN vocabulary_progress p ON p.id=r.pending_progress SET due_at=UTC_TIMESTAMP()+INTERVAL 1 DAY WHERE p.word_id=?',
      y,
    );
    await call(a, 'POST', finish, 409, payload);
    assert.equal(
      (await call(a, 'GET', base + '/progress?wordId=' + x, 200)).items.length,
      1,
    );
    await forceDue(y, 1);
    const done = await call(a, 'POST', finish, 200, payload);
    assert.deepEqual(await call(a, 'POST', finish, 200, payload), done);
    assert.equal((await call(a, 'GET', detail, 200)).status, 'completed');
    await grade(x, 1, 'GOOD', random(), 409);
    let rev = 2,
      stage = 1;
    for (const [rating, expected] of [
      ['EASY', 4],
      ['GOOD', 7],
      ['EASY', 14],
      ['GOOD', 30],
      ['EASY', 30],
      ['AGAIN', 1],
    ]) {
      await forceDue(x, stage);
      const outcome = await grade(x, rev++, rating);
      stage = outcome.stage;
      assert.equal(stage, expected);
    }
    if (progress) await progress.check(a.id, b.id, rev);
    await stop();
    await start();
    const report = await call(
      a,
      'GET',
      path + '/progress',
      200,
      undefined,
      probe,
    );
    assert.equal(report.items[0].revision, rev);
    assert.equal(report.summary.dueNow, 0);
    assert.equal(
      (await call(a, 'GET', base + '/progress?wordId=' + x, 200)).items.length,
      rev,
    );
    await call(b, 'GET', path + '/progress', 404);
    assert.equal(
      Number(
        (
          await sql(
            'SELECT COUNT(*) n FROM review_schedules r JOIN vocabulary_progress p ON p.id=r.pending_progress WHERE p.word_id IN (?,?)',
            x,
            y,
          )
        )[0].n,
      ),
      2,
    );
    console.log(
      'PASS review replay, concurrency, queue, isolation, rollback, ratings, maintenance, history, restart',
    );
  } finally {
    for (const query of [
      'DELETE i FROM review_event_words i JOIN review_events e ON e.id=i.event_id WHERE e.user_id=?',
      'DELETE FROM review_events WHERE user_id=?',
      'DELETE i FROM review_session_words i JOIN review_sessions s ON s.id=i.session_id WHERE s.user_id=?',
      'DELETE FROM review_sessions WHERE user_id=?',
    ])
      await sql(query, a.id);
    await sql(
      'DELETE r FROM review_schedules r JOIN vocabulary_progress p ON p.id=r.progress_id WHERE p.word_id IN (?,?)',
      x,
      y,
    );
    await sql('DELETE FROM vocabulary_progress WHERE word_id IN (?,?)', x, y);
  }
};
