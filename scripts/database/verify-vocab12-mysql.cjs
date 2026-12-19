// Vocabulary 12-column import (CSV with BOM and XLSX) on MySQL 3307 with private test data. Backend on 3107.
const { connect } = require('./trial-backend.cjs');
const { call, random } = require('./verify-trial.cjs');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { Workbook } = require('exceljs');
const base = 'http://127.0.0.1:3107';
let step = 'startup', child;
const api = (u, m, p, s, b) => { step = m + ' ' + p + ' ' + s; return call(u, m, p, s, b, base); };
const H = ['Từ vựng', 'Loại từ', 'Phiên âm (Anh-Anh)', 'Phiên âm (Anh-Mỹ)', 'Nghĩa tiếng Việt', 'Cụm từ thường gặp (Collocation)', 'Từ đồng nghĩa', 'Từ trái nghĩa', 'Họ từ (Word family)', 'Câu ví dụ', 'Nghĩa câu ví dụ', 'Mẹo TOEIC'];
const R1 = ['accommodate', 'v', '/əˈkɒmədeɪt/', '/əˈkɑːmədeɪt/', 'chứa được; đáp ứng', 'accommodate a request', 'house; hold', 'reject', 'accommodation', 'The hotel can accommodate 500 guests.', 'Khách sạn chứa được 500 khách.', 'Part 7; sức chứa'];
const R2 = ['invoice', 'n', '/ˈɪnvɔɪs/', '/ˈɪnvɔɪs/', 'hóa đơn', 'send an invoice', 'bill', '', 'invoice', 'Please pay the invoice.', 'Vui lòng thanh toán hóa đơn.', 'Part 5'];
async function main() {
  const db = await connect();
  const sql = async (q, ...a) => (await db.query(q, a))[0];
  const u = {}; let uid;
  child = fork(require.resolve('./trial-backend.cjs'), ['--exam'], { silent: true });
  try {
    await Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw Error('backend exited'); })]);
    const login = { email: random() + '@example.invalid', password: random() };
    uid = u.id = (await api(u, 'POST', '/api/auth/register', 201, login)).id;
    await api(u, 'POST', '/api/auth/login', 200, login);
    const set = await api(u, 'POST', '/api/personalized/sets', 201, { title: 'Import 12' });
    const url = '/api/personalized/sets/' + set.id;
    const csv = '\uFEFF' + [H, R1].map((r) => r.map((c) => (/[,"]/.test(c) ? '"' + c + '"' : c)).join(',')).join('\r\n') + '\r\n';
    const f1 = new FormData(); f1.append('file', new Blob([csv]), 'mau.csv');
    const r1 = await api(u, 'POST', url + '/import', 200, f1);
    const book = new Workbook(); book.addWorksheet('S').addRows([H, R2]);
    const f2 = new FormData(); f2.append('file', new Blob([await book.xlsx.writeBuffer()]), 'mau.xlsx');
    await api(u, 'POST', url + '/import', 200, f2);
    const words = await api(u, 'GET', url + '/words', 200);
    assert.equal(words.length, 2);
    const [row] = await sql("SELECT word,word_type,meaning,example,ipa,lexical_details->>'$.ipa_us' ipa_us,lexical_details->>'$.ipa_uk' ipa_uk,lexical_details->>'$.toeic_tip' toeic_tip,lexical_details->'$.extra_columns' extra FROM vocabulary_words w WHERE w.set_id=? AND word='accommodate'", set.id);
    assert.equal(row.meaning, 'chứa được; đáp ứng'); assert.equal(row.ipa, row.ipa_us);
    assert.equal(row.ipa_us, '/əˈkɑːmədeɪt/'); assert.equal(row.ipa_uk, '/əˈkɒmədeɪt/');
    assert.equal(row.toeic_tip, 'Part 7; sức chứa');
    assert.equal(row.example, 'The hotel can accommodate 500 guests.');
    const extra = typeof row.extra === 'string' ? JSON.parse(row.extra) : row.extra;
    assert.equal(extra['Từ đồng nghĩa'], 'house; hold'); assert.equal(extra['Nghĩa câu ví dụ'], 'Khách sạn chứa được 500 khách.');
    const [x] = await sql("SELECT word_type,lexical_details->>'$.toeic_tip' toeic_tip,lexical_details->>'$.ipa_us' ipa_us FROM vocabulary_words WHERE set_id=? AND word='invoice'", set.id);
    assert.equal(x.toeic_tip, 'Part 5'); assert.equal(x.ipa_us, '/ˈɪnvɔɪs/');
    console.log('PASS Vocabulary 12-column CSV (BOM) and XLSX import persisted in MySQL; imported', JSON.stringify(r1).slice(0, 80));
    const data = await sql('SELECT COUNT(*) n FROM vocabulary_words WHERE set_id=?', set.id);
    assert.equal(Number(data.n ?? data[0]?.n), 2);
  } finally {
    if (child?.connected) { const e = once(child, 'exit'); child.disconnect(); await e; }
    if (uid) {
      await sql('DELETE w FROM vocabulary_words w JOIN vocabulary_sets s ON s.id=w.set_id WHERE s.user_id=?', uid);
      await sql('DELETE FROM vocabulary_sets WHERE user_id=?', uid);
      await sql('DELETE FROM auth_identities WHERE user_id=?', uid);
      await sql('DELETE FROM users WHERE id=?', uid);
    }
    await db.end();
  }
}
main().catch((e) => { console.error('FAIL', step, e.message?.slice(0, 500)); process.exitCode = 1; });
