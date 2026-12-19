const assert = require('node:assert/strict');
module.exports = async ({ api, a, b, random }) => {
  const root = '/api/exams',
    path = root + '/demo/attempts';
  await api({}, 'GET', root, 401);
  const catalogue = await api(a, 'GET', root, 200);
  assert.equal(catalogue.storage, 'fixture');
  assert.equal(catalogue.parts.length, 7);
  assert.equal(catalogue.grammar.length, 17);
  await api({ ...a, csrf: random() }, 'POST', path, 403, { mode: 'mini' });
  const start = await api(a, 'POST', path, 201, { mode: 'mini' });
  assert(!/transcript|explanation|"key"|isCorrect/.test(JSON.stringify(start)));
  const id = root + '/attempts/' + start.id;
  await api(b, 'GET', id + '/media/photo', 404);
  const audio = await fetch('http://127.0.0.1:3104' + id + '/media/photo', {
    headers: { cookie: a.cookie, range: 'bytes=0-3' },
  });
  assert.equal(audio.status, 206);
  assert.equal(await audio.text(), 'RIFF');
  await api(b, 'GET', id, 404);
  await api(b, 'POST', id + '/submit', 404, {});
  await api(a, 'GET', id + '/results', 409);
  const body = {
    revision: 0,
    answers: { p1: 'A' },
    flags: ['p1'],
    current: 'p2',
  };
  const save = await api(a, 'PATCH', id + '/progress', 200, body);
  await api(a, 'PATCH', id + '/progress', 409, body);
  const again = await api(a, 'GET', id, 200);
  assert.equal(again.expiresAt, start.expiresAt);
  assert.deepEqual(again.answers, save.answers);
  assert.equal(again.current, 'p2');
  const submit = { revision: 1, submissionId: random(), answers: {} };
  await api(a, 'POST', id + '/submit', 400, { ...submit, score: 99 });
  const attempts = await Promise.all(
    [1, 2].map(() => api(a, 'POST', id + '/submit', 200, submit)),
  );
  assert.deepEqual(attempts[0].result, attempts[1].result);
  assert.equal(attempts[0].result.correct, 1);
  assert.equal((await api(a, 'GET', id + '/results', 200)).revision, 2);
  assert.equal((await api(a, 'GET', root + '/attempts', 200)).length, 1);
  assert.equal((await api(b, 'GET', root + '/attempts', 200)).length, 0);
  const retry = await api(a, 'POST', id + '/retry', 201, {});
  assert(!retry.groups.some((g) => g.part === 1));
  assert(!retry.result);
  console.log(
    'PASS Exam fixture auth, CSRF, resume, ownership, replay, grading and retry',
  );
};
