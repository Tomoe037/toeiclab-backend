// Only for trial. Bootstrap one disposable identity, with credentials outside Git.
const { connect, dir } = require('./trial-backend.cjs');
const { call, random } = require('./verify-trial.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const file = dir + '/review-d1.json';
async function main() {
  const db = await connect();
  const user = {},
    root = '/api/personalized';
  const sql = async (q, ...params) => (await db.query(q, params))[0];
  try {
    if (process.argv[2] === 'cleanup') {
      const { email, id } = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert(/^d1-[a-f0-9]{40}@example[.]invalid$/.test(email));
      await db.beginTransaction();
      const rows = await sql(
        "SELECT id FROM users WHERE id=? AND email=? AND role='USER' FOR UPDATE",
        id,
        email,
      );
      assert.equal(rows.length, 1);
      const sets = await sql(
        'SELECT title FROM vocabulary_sets WHERE user_id=?',
        id,
      );
      assert(sets.length === 1 && sets[0].title === 'Round04 D1 ' + id);
      for (const query of [
        'DELETE i FROM review_event_words i JOIN review_events e ON e.id=i.event_id WHERE e.user_id=?',
        'DELETE FROM review_events WHERE user_id=?',
        'DELETE i FROM review_session_words i JOIN review_sessions s ON s.id=i.session_id WHERE s.user_id=?',
        'DELETE FROM review_sessions WHERE user_id=?',
        'DELETE r FROM review_schedules r JOIN vocabulary_progress p ON p.id=r.progress_id JOIN vocabulary_words w ON w.id=p.word_id JOIN vocabulary_sets s ON s.id=w.set_id WHERE s.user_id=?',
        'DELETE p FROM vocabulary_progress p JOIN vocabulary_words w ON w.id=p.word_id JOIN vocabulary_sets s ON s.id=w.set_id WHERE s.user_id=?',
        'DELETE w FROM vocabulary_words w JOIN vocabulary_sets s ON w.set_id=s.id WHERE s.user_id=?',
        'DELETE FROM vocabulary_sets WHERE user_id=?',
        'DELETE FROM auth_identities WHERE user_id=?',
        'DELETE FROM users WHERE id=?',
      ])
        await sql(query, id);
      await db.commit();
      fs.unlinkSync(file);
      return;
    }
    assert(
      process.argv[2] === 'resume' ||
        (process.argv[2] === 'setup' && !fs.existsSync(file)),
    );
    const existing = process.argv[2] === 'resume';
    const login = existing
      ? JSON.parse(fs.readFileSync(file, 'utf8'))
      : { email: 'd1-' + random() + '@example.invalid', password: random() };
    const { id } = existing
      ? login
      : await call(user, 'POST', '/api/auth/register', 201, login);
    user.id = id;
    if (!existing)
      fs.writeFileSync(file, JSON.stringify({ ...login, id }), {
        flag: 'wx',
        mode: 0o600,
      });
    await call(user, 'POST', '/api/auth/login', 200, {
      email: login.email,
      password: login.password,
    });
    assert.equal((await call(user, 'GET', root + '/sets', 200)).length, 0);
    const set = await call(user, 'POST', root + '/sets', 201, {
      title: 'Round04 D1 ' + id,
    });
    for (const word of ['reschedule', 'receipt']) {
      const w = await call(
        user,
        'POST',
        root + '/sets/' + set.id + '/words',
        201,
        { word },
      );
      const result = await call(
        user,
        'PATCH',
        root + '/words/' + w.id + '/progress',
        200,
        { expectedRevision: 0, rating: 'GOOD', submissionId: random() },
      );
      assert.equal(result.stage, 1);
      const changes = await sql(
        'UPDATE review_schedules r JOIN vocabulary_progress p ON p.id=r.pending_progress JOIN vocabulary_words w ON w.id=p.word_id JOIN vocabulary_sets s ON s.id=w.set_id SET r.anchor_date=DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR)-INTERVAL 1 DAY,r.due_at=DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR)-INTERVAL 7 HOUR,p.last_reviewed_at=UTC_TIMESTAMP()-INTERVAL 1 DAY WHERE s.user_id=? AND p.word_id=?',
        id,
        w.id,
      );
      assert(changes.affectedRows >= 1);
    }
    assert.equal(
      (await call(user, 'GET', root + '/reviews/due', 200)).summary.dueNow,
      2,
    );
    assert.equal((await call(user, 'GET', root + '/overview', 200)).dueNow, 2);
    console.log('PASS D1 queue and dashboard = 2');
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(
    typeof e.actual === 'number' ? e.actual : '',
    e.code || e.name,
    e.stack?.match(/review-d1.cjs:\d+/)?.[0],
  );
  process.exitCode = 1;
});
