const assert = require('node:assert/strict');
module.exports = async ({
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
}) => {
  const route = root + '/attempts',
    post = (body, code = 201) => api(a, 'POST', route, code, body);
  const sessionId = live.id,
    mode = 'typing';
  await api({}, 'GET', route, 401);
  await api({ ...a, csrf: random() }, 'POST', route, 403, { sessionId, mode });
  await api(b, 'POST', route, 404, { sessionId, mode });
  await post({ sessionId, mode, score: 100 }, 400);
  await sql(
    "UPDATE vocabulary_words w JOIN learning_session_words l ON w.id=l.word_id JOIN learning_sessions s ON s.id=l.session_id SET w.meaning=CONCAT('meaning-',w.id) WHERE s.user_id=? AND s.id=?",
    a.id,
    sessionId,
  );
  await post({ sessionId, mode: 'comprehension', contentId: dialogue.id }, 422);
  await sql(
    "INSERT INTO generated_questions(content_id,question_type,prompt,options,correct_answer,explanation) VALUES(?,'comprehension-v1','When will Sam review?',JSON_ARRAY('Before lunch','Friday','Tonight','Never'),JSON_OBJECT('correctIndex',0),'Sam says before lunch.')",
    dialogue.id,
  );
  const fixture = await post({
    sessionId,
    mode: 'comprehension',
    contentId: dialogue.id,
  });
  assert(!JSON.stringify(fixture).includes('Sam says'));
  const quiz = await post({ sessionId, mode: 'english' });
  assert.equal(new Set(quiz.questions[0].options).size, 4);
  const t = await post({ sessionId, mode });
  assert(!/expected|correctIndex|explanation/.test(JSON.stringify(t)));
  const path = route + '/' + t.id;
  await api(b, 'GET', path, 404);
  await api(a, 'GET', path + '/results', 409);
  const first = t.questions[0];
  const [word] = await sql(
    'SELECT word FROM vocabulary_words WHERE id=?',
    first.prompt.split('-')[1],
  );
  const answers = { [first.id]: word.word };
  const draft = await api(a, 'PATCH', path + '/progress', 200, {
    answers,
    revision: 0,
  });
  assert.deepEqual(await api(a, 'GET', path, 200), draft);
  await api(a, 'PATCH', path + '/progress', 409, { answers, revision: 0 });
  const submit = { answers, revision: 1, submissionId: random() };
  await api(a, 'POST', path + '/submit', 400, { ...submit, isCorrect: true });
  const [x, y] = await Promise.all(
    [1, 2].map(() => api(a, 'POST', path + '/submit', 200, submit)),
  );
  assert.deepEqual(x, y);
  assert.equal(x.result.correct, 1);
  assert.deepEqual(await api(a, 'GET', path + '/results', 200), x);
  await api(a, 'POST', path + '/submit', 409, {
    ...submit,
    answers: { q1: 'changed' },
  });
  const retry = await api(a, 'POST', path + '/retry', 201, {});
  assert.equal(retry.questions.length, t.questions.length - 1);
  assert(!retry.result);
  const metrics = (await api(a, 'GET', progress + '7d', 200)).metrics;
  assert.equal(metrics.practiceAttempts, 1);
  assert.equal(metrics.correctAnswers, 1);
  assert.equal(
    (await api(a, 'GET', root + '/overview', 200)).studiedToday,
    true,
  );
  for (const maskPercent of [30, 50, 100]) {
    const d = await post({
      sessionId,
      mode: 'dictation',
      mediaId: audio.id,
      contentId: dialogue.id,
      maskPercent,
    });
    assert(d.isMock && d.questions[0].segmentId);
    assert.deepEqual(await api(a, 'GET', route + '/' + d.id, 200), d);
    assert(!JSON.stringify(d).includes(audio.subtitles[0].text));
    if (maskPercent === 100) {
      const res = await api(a, 'POST', route + '/' + d.id + '/submit', 200, {
        answers: { q1: audio.subtitles[0].text },
        revision: 0,
        submissionId: random(),
      });
      assert.equal(res.result.correct, 1);
    }
  }
  assert.equal(
    (await api(a, 'GET', route, 200)).filter((r) => r.status === 'submitted')
      .length,
    2,
  );
  console.log(
    'PASS Practice lifecycle, ownership, security, concurrency, metrics, dictation',
  );
};
