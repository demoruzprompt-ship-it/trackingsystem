'use strict';
/**
 * Fasa 2 (06-IPD): Upload full report (S-03), F-02.
 * Test IPD: FF 09/12: 80 order. AA 12/12: 150 order (37 NA-LOSS tak bertindih). Upload ulang: kiraan sama.
 *
 * NOTA: fail report sebenar belum ada. Fixture dijana (test/helpers.js makeReport) dengan
 * bilangan IPD (80 / 150 / 37 NA-LOSS / Complete 121, Return 15, WIP 14). Ujian terhadap fail
 * sebenar client mesti dibuat sendiri selepas deploy (lihat README).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, addReadyUser, makeReport, uploadAll, serialOf } = require('./helpers');

const TAB = 'ORD_2026_12';
const FF = () => makeReport({ kind: 'FF', date: '2026-12-09', count: 80, complete: 64, ret: 8, wip: 8, callBy: ['Umai', 'Luqman'] });
const AA = () => makeReport({ kind: 'AA', date: '2026-12-12', count: 150, naLoss: 37, complete: 121, ret: 15, wip: 14 });

function rowOf(env, tab, key) { return env.table(tab).find((r) => r.key === key); }
function rowNumOf(env, tab, key) { return env.table(tab).findIndex((r) => r.key === key) + 2; }
function one(over) {
  return Object.assign({
    n: 2, wot: 'FFWOT000001', order_id: 'O-1', date: '09/12/2026', time: '9AM', isp_name: 'ISP', order_type: 'New Registration',
    sub_order_type: 'Standard', customer_type: 'SME', state: 'Selangor', zone: 'Z1', address: 'No 1, Jalan A', maxpert: 'M1',
    status_raw: 'Work In Progress', return_reason: '', call_by: ''
  }, over);
}
const commit = (env, tok, rows, o) => uploadAll(env, tok, rows, o);

/* ---------------- Ujian penerimaan IPD ---------------- */

test('IPD: FF 09/12 = 80 order, AA 12/12 = 150 order (37 NA-LOSS tak bertindih), upload ulang kiraan sama', () => {
  const { env, admin } = boot();
  const a = commit(env, admin.token, FF());
  assert.deepEqual([a.new, a.updated, a.skipped, a.errors], [80, 0, 0, 0]);
  const b = commit(env, admin.token, AA());
  assert.deepEqual([b.new, b.updated, b.skipped, b.errors], [150, 0, 0, 0]);

  const rows = env.table(TAB);
  assert.equal(rows.length, 230);
  assert.equal(rows.filter((r) => r.date === '2026-12-09').length, 80);
  assert.equal(rows.filter((r) => r.date === '2026-12-12').length, 150);
  assert.equal(rows.filter((r) => r.category === 'FF').length, 80);
  assert.equal(rows.filter((r) => r.category === 'AA').length, 150);
  const na = rows.filter((r) => r.wot === 'NA-LOSS');
  assert.equal(na.length, 37, '37 NA-LOSS semuanya disimpan, tak runtuh jadi satu');
  assert.equal(new Set(na.map((r) => r.key)).size, 37);
  assert.ok(na.every((r) => r.key === `${r.order_id.toUpperCase()}|2026-12-12`), 'kunci NA = ORDER ID + DATE');
  assert.equal(new Set(rows.map((r) => r.key)).size, 230, 'tiada kunci berulang');

  // status ikut STATUS (Fasa 4 akan guna angka ini)
  const aa = rows.filter((r) => r.category === 'AA');
  assert.equal(aa.filter((r) => r.status === 'Complete').length, 121);
  assert.equal(aa.filter((r) => r.status === 'Return').length, 15);
  assert.equal(aa.filter((r) => r.status === 'WIP').length, 14);
  // CALL BY dibawa untuk dipetakan di Fasa 3 (Umai 40, Luqman 40)
  const ff = rows.filter((r) => r.category === 'FF');
  assert.equal(ff.filter((r) => r.call_by === 'Umai').length, 40);
  assert.equal(ff.filter((r) => r.call_by === 'Luqman').length, 40);
  assert.ok(rows.every((r) => r.coordinator_id === ''), 'belum ada assign (Fasa 3): semua Unassigned');
  assert.ok(rows.every((r) => r.source === 'upload'));

  const snapshot = JSON.stringify(env.table(TAB));
  const a2 = commit(env, admin.token, FF());
  const b2 = commit(env, admin.token, AA());
  assert.deepEqual([a2.new, a2.updated, a2.skipped], [0, 0, 80]);
  assert.deepEqual([b2.new, b2.updated, b2.skipped], [0, 0, 150]);
  assert.equal(env.table(TAB).length, 230);
  assert.equal(JSON.stringify(env.table(TAB)), snapshot, 'upload ulang tak ubah satu sel pun');
});

test('format tarikh teks DD/MM/YYYY dan serial Excel memberi kunci dan tarikh yang sama', () => {
  const { env, admin } = boot();
  commit(env, admin.token, makeReport({ kind: 'FF', date: '2026-12-09', count: 10, dateStyle: 'text' }));
  const r = commit(env, admin.token, makeReport({ kind: 'FF', date: '2026-12-09', count: 10, dateStyle: 'serial' }));
  assert.deepEqual([r.new, r.updated, r.skipped], [0, 0, 10]);
  assert.equal(env.table(TAB).length, 10);
  assert.equal(serialOf('2026-12-09'), 46365);
});

test('DD/MM tak pernah ditafsir MM/DD', () => {
  const { env, admin } = boot();
  const r = commit(env, admin.token, [one({ wot: 'A1', date: '03/12/2026' }), one({ wot: 'A2', date: '3-12-26' }),
    one({ wot: 'A3', date: '2026-12-03' }), one({ wot: 'A4', date: '03 Dec 2026' })]);
  assert.equal(r.errors, 0);
  assert.deepEqual(env.table(TAB).map((x) => x.date), ['2026-12-03', '2026-12-03', '2026-12-03', '2026-12-03']);
});

/* ---------------- Preview ---------------- */

test('preview: tiada tulis langsung (tiada tab baru, tiada row, tiada audit), angka sama dengan commit', () => {
  const { env, admin } = boot();
  const sheetsBefore = env.ss.getSheets().map((s) => s.getName());
  const auditBefore = env.table('AuditLog').length;
  const rows = FF().concat(makeReport({ kind: 'FF', date: '2027-01-02', count: 3, startAt: 500 }));
  const p = commit(env, admin.token, rows, { commit: false });
  assert.deepEqual([p.new, p.updated, p.skipped, p.errors], [83, 0, 0, 0]);
  assert.deepEqual(env.ss.getSheets().map((s) => s.getName()), sheetsBefore, 'tab ORD_2027_01 tak dicipta semasa preview');
  assert.equal(env.table(TAB).length, 0);
  assert.equal(env.table('AuditLog').length, auditBefore);
  const c = commit(env, admin.token, rows);
  assert.deepEqual([c.new, c.updated, c.skipped, c.errors], [83, 0, 0, 0]);
  assert.equal(env.table('ORD_2027_01').length, 3, 'tab bulan baru dicipta bila commit');
});

test('preview pulang ringkasan: FF/AA, Complete/Return/WIP, bulan, 10 contoh tanpa alamat', () => {
  const { env, admin } = boot();
  const r = env.api('upload.preview', admin.token, { type: 'full', rows: AA() });
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.by_category, { FF: 0, AA: 150 });
  assert.deepEqual(r.data.by_status, { Complete: 121, Return: 15, WIP: 14 });
  assert.deepEqual(r.data.months.map((m) => [m.tab, m.exists]), [[TAB, true]]);
  assert.equal(r.data.sample.length, 10);
  assert.ok(!JSON.stringify(r.data.sample).includes('Jalan Contoh'), 'alamat tak dipaparkan dalam preview');
});

test('preview mengesan update dan skip tanpa menulis', () => {
  const { env, admin } = boot();
  commit(env, admin.token, FF());
  const changed = FF();
  changed[0].status_raw = 'Completed';
  changed[1].state = 'Johor';
  const p = commit(env, admin.token, changed, { commit: false });
  assert.equal(p.updated + p.skipped, 80);
  assert.ok(p.updated >= 1);
  const before = rowOf(env, TAB, changed[1].wot);
  assert.equal(before.state, 'Selangor', 'preview tak mengubah data');
});

/* ---------------- Kemas kini ---------------- */

test('row berubah dikemas kini, row sama dilangkau; updated_at/by hanya berubah pada row yang berubah', () => {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  const rows = FF();
  commit(env, admin.token, rows);
  env.advance(3600000);
  const changed = FF();
  changed[5].status_raw = 'Return - Customer Cancelled';
  const r = commit(env, umai.token, changed);
  assert.deepEqual([r.new, r.updated, r.skipped], [0, 1, 79]);
  const row = rowOf(env, TAB, changed[5].wot);
  assert.equal(row.status, 'Return');
  assert.equal(row.updated_by, umai.user.user_id);
  assert.match(row.updated_at, /^2026-12-13T11:00:00\+08:00$/);
  const other = rowOf(env, TAB, changed[6].wot);
  assert.equal(other.updated_by, admin.user.user_id);
  assert.match(other.updated_at, /^2026-12-13T10:00:00\+08:00$/);
});

test('peraturan status: mula Completed = Complete, mula Return = Return, lain = WIP; trim dan abai huruf besar', () => {
  const { env, admin } = boot();
  const cases = [
    ['Completed', 'Complete'], ['  completed - verified ', 'Complete'], ['COMPLETED', 'Complete'], ['Completed', 'Complete'],
    ['Return', 'Return'], ['RETURN - No access', 'Return'], [' return', 'Return'], ['Returned to vendor', 'Return'],
    ['Work In Progress', 'WIP'], ['Pending Customer', 'WIP'], ['', 'WIP'], ['Incomplete', 'WIP'], ['Not Completed', 'WIP'],
    ['Reschedule', 'WIP'], ['Cancelled', 'WIP']
  ];
  const rows = cases.map((c, i) => one({ wot: 'S' + i, order_id: 'S' + i, status_raw: c[0] }));
  const r = commit(env, admin.token, rows);
  assert.equal(r.errors, 0);
  const got = env.table(TAB);
  cases.forEach((c, i) => assert.equal(got[i].status, c[1], `"${c[0]}" -> ${c[1]}`));
  assert.equal(got[1].status_raw, 'completed - verified', 'status_raw disimpan trim, huruf asal');
});

test('kategori: hanya FTTX Assurance = AA (abai huruf besar dan jarak); selebihnya FF', () => {
  const { env, admin } = boot();
  const types = [['FTTX Assurance', 'AA'], ['fttx assurance ', 'AA'], ['FTTX ASSURANCE', 'AA'], ['New Registration', 'FF'],
    ['Relocation', 'FF'], ['Service Request', 'FF'], ['Termination', 'FF'], ['FTTX Assurance Plus', 'FF']];
  const r = commit(env, admin.token, types.map((t, i) => one({ wot: 'C' + i, order_id: 'C' + i, order_type: t[0] })));
  assert.equal(r.errors, 0);
  env.table(TAB).forEach((row, i) => assert.equal(row.category, types[i][1], types[i][0]));
});

/* ---------------- Kunci ---------------- */

test('kunci: WOT biasa = WOT; bermula NA (apa-apa huruf) atau kosong = ORDER ID + DATE', () => {
  const { env, admin } = boot();
  const rows = [
    one({ wot: 'abc123', order_id: 'O1' }),
    one({ wot: 'na-loss', order_id: 'O2' }),
    one({ wot: 'NA-LOSS', order_id: 'O3' }),
    one({ wot: '', order_id: 'O4' }),
    one({ wot: 'NA-LOSS', order_id: 'O3', date: '10/12/2026' }) // order id sama, tarikh lain = order lain
  ];
  const r = commit(env, admin.token, rows);
  assert.deepEqual([r.new, r.errors], [5, 0]);
  assert.deepEqual(env.table(TAB).map((x) => x.key), ['ABC123', 'O2|2026-12-09', 'O3|2026-12-09', 'O4|2026-12-09', 'O3|2026-12-10']);
  // upload ulang NA-LOSS yang sama tak gandakan
  const again = commit(env, admin.token, rows);
  assert.deepEqual([again.new, again.skipped], [0, 5]);
});

test('row berulang dalam satu batch: yang terakhir menang, tiada duplicate', () => {
  const { env, admin } = boot();
  const r = commit(env, admin.token, [one({ wot: 'DUP1', status_raw: 'Work In Progress' }), one({ wot: 'dup1', status_raw: 'Completed' })]);
  assert.deepEqual([r.new, r.updated, r.skipped], [1, 1, 0]);
  assert.equal(env.table(TAB).length, 1);
  assert.equal(env.table(TAB)[0].status, 'Complete');
});

test('row berulang merentas batch ditangani sebagai update/skip (tiada duplicate)', () => {
  const { env, admin } = boot();
  const base = makeReport({ kind: 'FF', date: '2026-12-09', count: 1000 });
  const tail = base.slice(0, 5).map((x) => Object.assign({}, x)); // WOT sama dengan 5 yang pertama
  const r = commit(env, admin.token, base.concat(tail));
  assert.equal(env.table(TAB).length, 1000);
  assert.equal(r.new, 1000);
  assert.equal(r.skipped, 5);
});

/* ---------------- Edit manual (F-03: bahagian upload) ---------------- */

function seedEdited(env, admin) {
  const rows = FF();
  commit(env, admin.token, rows);
  const key = rows[0].wot;
  const n = rowNumOf(env, TAB, key);
  env.setCell(TAB, n, 'status_raw', 'Completed - Manual Fix');
  env.setCell(TAB, n, 'status', 'Complete');
  env.setCell(TAB, n, 'edited_fields', 'status_raw,status');
  env.setCell(TAB, n, 'coordinator_id', 'U002');
  return { rows, key };
}

test('edit manual tak ditimpa upload; medan lain pada row sama masih dikemas kini', () => {
  const { env, admin } = boot();
  const { rows, key } = seedEdited(env, admin);
  const next = FF();
  next[0].status_raw = 'Return - Dibatalkan';  // diedit manual: mesti kekal
  next[0].state = 'Perak';                       // tak diedit: mesti berubah
  const r = commit(env, admin.token, next);
  assert.deepEqual([r.updated, r.skipped], [1, 79]);
  const row = rowOf(env, TAB, key);
  assert.equal(row.status_raw, 'Completed - Manual Fix');
  assert.equal(row.status, 'Complete');
  assert.equal(row.state, 'Perak');
  assert.equal(row.edited_fields, 'status_raw,status');
  assert.equal(row.coordinator_id, 'U002');
  // upload ulang tanpa perubahan: terus skip
  assert.equal(commit(env, admin.token, next).skipped, 80);
  assert.ok(rows);
});

test('overwrite dipilih: upload menimpa edit manual dan melepaskan tanda edit; assign (coordinator) kekal', () => {
  const { env, admin } = boot();
  const { key } = seedEdited(env, admin);
  const next = FF();
  next[0].status_raw = 'Return - Dibatalkan';
  const r = commit(env, admin.token, next, { overwrite: true });
  assert.equal(r.updated, 1);
  const row = rowOf(env, TAB, key);
  assert.equal(row.status_raw, 'Return - Dibatalkan');
  assert.equal(row.status, 'Return');
  assert.equal(row.edited_fields, '');
  assert.equal(row.coordinator_id, 'U002', 'overwrite tak mengosongkan assign');
  assert.equal(commit(env, admin.token, next).skipped, 80, 'stabil selepas overwrite');
});

test('status diedit manual (tanda "status" sahaja): status_raw baru masuk tapi status kekal', () => {
  const { env, admin } = boot();
  const rows = FF();
  commit(env, admin.token, rows);
  const n = rowNumOf(env, TAB, rows[3].wot);
  env.setCell(TAB, n, 'status', 'Return');
  env.setCell(TAB, n, 'edited_fields', 'status');
  const next = FF();
  next[3].status_raw = 'Completed';
  commit(env, admin.token, next);
  const row = rowOf(env, TAB, rows[3].wot);
  assert.equal(row.status_raw, 'Completed');
  assert.equal(row.status, 'Return');
});

test('upload tak sentuh coordinator_id dan source=manual kekal', () => {
  const { env, admin } = boot();
  const rows = FF();
  commit(env, admin.token, rows);
  const n = rowNumOf(env, TAB, rows[0].wot);
  env.setCell(TAB, n, 'coordinator_id', 'U003');
  env.setCell(TAB, n, 'source', 'manual');
  const next = FF(); next[0].zone = 'ZX';
  commit(env, admin.token, next);
  const row = rowOf(env, TAB, rows[0].wot);
  assert.equal(row.coordinator_id, 'U003');
  assert.equal(row.source, 'manual');
  assert.equal(row.zone, 'ZX');
});

/* ---------------- Tarikh bertukar bulan ---------------- */

test('order bertukar bulan: dipindah ke tab bulan baru, satu salinan sahaja, assign dan edit kekal', () => {
  const { env, admin } = boot();
  commit(env, admin.token, [one({ wot: 'MOVE1', date: '30/11/2026' }), one({ wot: 'STAY1', date: '30/11/2026' })]);
  assert.equal(env.table('ORD_2026_11').length, 2);
  env.setCell('ORD_2026_11', rowNumOf(env, 'ORD_2026_11', 'MOVE1'), 'coordinator_id', 'U002');
  const r = commit(env, admin.token, [one({ wot: 'MOVE1', date: '02/12/2026' }), one({ wot: 'STAY1', date: '30/11/2026' })]);
  assert.deepEqual([r.updated, r.skipped, r.moved], [1, 1, 1]);
  assert.deepEqual(env.table('ORD_2026_11').map((x) => x.key), ['STAY1']);
  const moved = env.table(TAB).filter((x) => x.key === 'MOVE1');
  assert.equal(moved.length, 1);
  assert.equal(moved[0].date, '2026-12-02');
  assert.equal(moved[0].coordinator_id, 'U002');
  // upload ulang: stabil
  assert.deepEqual(commit(env, admin.token, [one({ wot: 'MOVE1', date: '02/12/2026' }), one({ wot: 'STAY1', date: '30/11/2026' })]).skipped, 2);
});

/* ---------------- Ralat per row ---------------- */

test('row tak sah dilapor dengan nombor baris; row sah dalam batch yang sama tetap disimpan', () => {
  const { env, admin } = boot();
  const rows = [
    one({ n: 10, wot: 'OK1' }),
    one({ n: 11, wot: 'BAD1', date: '31/02/2026' }),
    one({ n: 12, wot: 'BAD2', date: '' }),
    one({ n: 13, wot: 'BAD3', date: 'esok' }),
    one({ n: 14, wot: '', order_id: '' }),
    one({ n: 15, wot: 'BAD5', order_type: '' }),
    one({ n: 16, wot: 'BAD6', date: '01/01/1999' }),
    one({ n: 17, wot: 'BAD7', date: '01/01/2099' }),
    one({ n: 18, wot: 'OK2' }),
    null, 'teks', [1, 2], 42
  ];
  const r = commit(env, admin.token, rows);
  assert.deepEqual([r.new, r.errors], [2, 11]);
  assert.deepEqual(env.table(TAB).map((x) => x.key), ['OK1', 'OK2']);
  const nums = r.error_details.map((e) => e.n);
  assert.deepEqual(nums.slice(0, 7), [11, 12, 13, 14, 15, 16, 17]);
  assert.match(r.error_details[0].msg, /DATE tak sah/);
  assert.match(r.error_details[3].msg, /tiada kunci/);
});

test('baris kosong diabaikan senyap (bukan ralat)', () => {
  const { env, admin } = boot();
  const r = commit(env, admin.token, [one(), { n: 3 }, { n: 4, wot: '  ', date: '' }]);
  assert.deepEqual([r.new, r.errors, r.blank], [1, 0, 2]);
});

test('ralat dipotong 50 butiran tetapi dikira penuh', () => {
  const { env, admin } = boot();
  const bad = Array.from({ length: 80 }, (_, i) => one({ n: i + 2, wot: 'B' + i, date: 'x' }));
  const r = commit(env, admin.token, bad);
  assert.equal(r.errors, 80);
  assert.equal(r.error_details.length, 50);
});

/* ---------------- Keselamatan dan PDPA ---------------- */

test('server buang field di luar senarai: phone, email, password ONT, nombor SIM tak pernah disimpan', () => {
  const { env, admin } = boot();
  const row = one({ wot: 'PII1', phone: '0123456789', email: 'a@b.com', ont_password: 'secret-ont-pw', sim_number: '8960123456789',
    customer_name: 'Ali bin Abu', contact_number: '0199998888' });
  const r = commit(env, admin.token, [row]);
  assert.equal(r.new, 1);
  const dump = JSON.stringify(env.ss.getSheets().map((s) => s.rows));
  ['0123456789', 'a@b.com', 'secret-ont-pw', '8960123456789', 'Ali bin Abu', '0199998888'].forEach((v) => {
    assert.ok(!dump.includes(v), v + ' tak sepatutnya ada dalam sheet');
  });
  assert.equal(env.table(TAB)[0].address, 'No 1, Jalan A', 'alamat memang disimpan');
});

test('formula injection: nilai bermula = + - @ dineutralkan, tiada sel jadi formula', () => {
  const { env, admin } = boot();
  const evil = '=HYPERLINK("http://jahat.example","klik")';
  const r = commit(env, admin.token, [one({ wot: 'INJ1', address: evil, maxpert: '+cmd|calc', state: '-2+3', zone: '@SUM(A1)', return_reason: '=1+1' })]);
  assert.equal(r.new, 1);
  assert.equal(env.ss.formulaCount, 0);
  const row = env.table(TAB)[0];
  assert.equal(row.address, "'" + evil);
  assert.equal(row.maxpert, "'+cmd|calc");
  assert.equal(row.zone, "'@SUM(A1)");
  // upload ulang tak ubah (idempotent), dan tak berganda petik
  const again = commit(env, admin.token, [one({ wot: 'INJ1', address: evil, maxpert: '+cmd|calc', state: '-2+3', zone: '@SUM(A1)', return_reason: '=1+1' })]);
  assert.deepEqual([again.skipped, again.updated], [1, 0]);
  assert.equal(env.table(TAB)[0].address, "'" + evil);
  // kunci bermula "=" juga selamat
  commit(env, admin.token, [one({ wot: '=EVIL()', order_id: 'X9' })]);
  assert.equal(env.ss.formulaCount, 0);
});

test('sifar depan dan nombor panjang kekal sebagai teks (ID tak jadi nombor)', () => {
  const { env, admin } = boot();
  commit(env, admin.token, [one({ wot: '00123', order_id: '000987', zone: '007' }), one({ wot: 123456789012, order_id: 1.5e9, n: 3 })]);
  const rows = env.table(TAB);
  assert.equal(rows[0].key, '00123');
  assert.equal(rows[0].order_id, '000987');
  assert.equal(rows[0].zone, '007');
  assert.equal(rows[1].key, '123456789012');
  assert.equal(rows[1].order_id, '1500000000');
  assert.equal(typeof rows[1].key, 'string');
});

test('teks terlalu panjang dipotong; aksara kawalan dibuang', () => {
  const { env, admin } = boot();
  commit(env, admin.token, [one({ address: 'A'.repeat(10000), maxpert: 'Nama\u0000Pelik\r\nBaris2', isp_name: 'B'.repeat(900) })]);
  const row = env.table(TAB)[0];
  assert.equal(row.address.length, 500);
  assert.equal(row.isp_name.length, 200);
  assert.equal(row.maxpert, 'Nama Pelik Baris2');
});

test('alamat order lebih 90 hari tak disimpan; purgeOldAddresses padam alamat yang melepasi 90 hari sahaja', () => {
  const { env, admin } = boot();
  // 13/12/2026 - 90 hari = 14/09/2026
  commit(env, admin.token, [one({ wot: 'OLD1', date: '01/09/2026' }), one({ wot: 'EDGE1', date: '14/09/2026' }), one({ wot: 'NEW1', date: '09/12/2026' })]);
  assert.equal(rowOf(env, 'ORD_2026_09', 'OLD1').address, '', 'order lama: alamat tak disimpan');
  assert.equal(rowOf(env, 'ORD_2026_09', 'EDGE1').address, 'No 1, Jalan A');
  assert.equal(rowOf(env, TAB, 'NEW1').address, 'No 1, Jalan A');

  env.advance(2 * 86400000); // 15/12: EDGE1 kini 92 hari
  const p = env.call('purgeOldAddresses');
  assert.equal(p.cleared, 1);
  assert.equal(rowOf(env, 'ORD_2026_09', 'EDGE1').address, '');
  assert.equal(rowOf(env, 'ORD_2026_09', 'EDGE1').status_raw, 'Work In Progress', 'data lain kekal');
  assert.equal(rowOf(env, TAB, 'NEW1').address, 'No 1, Jalan A');
  assert.deepEqual(env.call('purgeOldAddresses'), { skipped: true }, 'dihadkan sekali setiap 10 minit');
  env.advance(11 * 60000);
  assert.equal(env.call('purgeOldAddresses').cleared, 0);
});

test('purgeOldAddresses boleh dipanggil dari luar (public) tanpa bahaya: tak pulang data', () => {
  const { env, admin } = boot();
  commit(env, admin.token, [one()]);
  env.identity.active = '';
  const r = env.call('purgeOldAddresses');
  assert.deepEqual(Object.keys(r), ['cleared']);
});

/* ---------------- Kebenaran dan input API ---------------- */

test('R-02 boleh upload; tanpa login atau token palsu tak boleh', () => {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  const rows = FF().slice(0, 5);
  const r = commit(env, umai.token, rows);
  assert.equal(r.new, 5);
  assert.ok(env.table(TAB).every((x) => x.updated_by === umai.user.user_id));
  assert.equal(env.api('upload.commit', undefined, { rows }).error.code, 'UNAUTHENTICATED');
  assert.equal(env.api('upload.preview', 'f'.repeat(64), { rows }).error.code, 'SESSION_EXPIRED');
  assert.equal(env.table(TAB).length, 5);
});

test('input upload tak sah: batch >1000, kosong, bukan array, jenis Master (Fasa 6)', () => {
  const { env, admin } = boot();
  const big = Array.from({ length: 1001 }, (_, i) => one({ wot: 'W' + i }));
  assert.equal(env.api('upload.commit', admin.token, { rows: big }).error.code, 'BAD_INPUT');
  assert.equal(env.api('upload.commit', admin.token, { rows: [] }).error.code, 'BAD_INPUT');
  assert.equal(env.api('upload.commit', admin.token, { rows: 'x' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('upload.commit', admin.token, {}).error.code, 'BAD_INPUT');
  assert.equal(env.api('upload.commit', admin.token, { rows: [one()], type: 'master' }).error.code, 'BAD_INPUT');
  assert.equal(env.table(TAB).length, 0);
});

test('commit semasa sistem sibuk: BUSY, tiada tulis separuh jalan', () => {
  const { env, admin } = boot();
  assert.equal(env.eval('LockService.getScriptLock().tryLock(1)'), true);
  const r = env.api('upload.commit', admin.token, { rows: [one()] });
  assert.equal(r.error.code, 'BUSY');
  env.eval('LockService.getScriptLock().releaseLock()');
  assert.equal(env.table(TAB).length, 0);
});

test('AuditLog merekod setiap batch upload dengan kiraan, tanpa data pelanggan', () => {
  const { env, admin } = boot();
  commit(env, admin.token, FF(), { file: 'ff-09-12.xlsx' });
  const logs = env.table('AuditLog').filter((a) => a.action === 'upload');
  assert.equal(logs.length, 1);
  const d = JSON.parse(logs[0].detail.replace(/^'/, ''));
  assert.equal(d.file, 'ff-09-12.xlsx');
  assert.equal(d.new, 80);
  assert.ok(!logs[0].detail.includes('Jalan Contoh'));
});

/* ---------------- Skala ---------------- */

test('1,500 row (melepasi grid asal 1,000 baris) dan 5,000 row dalam 5 batch berjaya; upload ulang tiada duplicate', () => {
  const { env, admin } = boot();
  const t0 = Date.now();
  const rows = makeReport({ kind: 'FF', date: '2026-12-09', count: 5000 });
  const r = commit(env, admin.token, rows.slice(0, 1500));
  assert.equal(r.new, 1500);
  assert.equal(env.table(TAB).length, 1500);
  const all = commit(env, admin.token, rows);
  assert.deepEqual([all.new, all.skipped, all.errors, all.batches], [3500, 1500, 0, 5]);
  assert.equal(env.table(TAB).length, 5000);
  assert.equal(new Set(env.table(TAB).map((x) => x.key)).size, 5000);
  const again = commit(env, admin.token, rows);
  assert.deepEqual([again.new, again.updated, again.skipped], [0, 0, 5000]);
  assert.ok(Date.now() - t0 < 60000);
});

test('baris selepas grid dikembangkan (>1,000) pun kekal teks: ID bersifar depan tak jadi nombor, "=..." bukan formula', () => {
  const { env, admin } = boot();
  const rows = makeReport({ kind: 'FF', date: '2026-12-09', count: 1300 });
  rows[1250] = Object.assign({}, rows[1250], { wot: '0001250', order_id: '000777', zone: '=1+1', state: '007' });
  commit(env, admin.token, rows);
  assert.ok(env.ss.getSheetByName(TAB).getMaxRows() > 1000, 'grid dikembangkan');
  const r = env.table(TAB)[1250];
  assert.equal(r.key, '0001250');
  assert.equal(r.order_id, '000777');
  assert.equal(r.state, '007');
  assert.equal(r.zone, "'=1+1");
  assert.equal(env.ss.formulaCount, 0);
});

test('upload merentas banyak bulan: tab dicipta ikut bulan dan indeks kunci merentas tab berfungsi', () => {
  const { env, admin } = boot();
  const rows = [
    one({ wot: 'M1', date: '15/10/2026' }), one({ wot: 'M2', date: '15/11/2026' }),
    one({ wot: 'M3', date: '09/12/2026' }), one({ wot: 'M4', date: '05/01/2027' })
  ];
  const r = commit(env, admin.token, rows);
  assert.equal(r.new, 4);
  ['ORD_2026_10', 'ORD_2026_11', 'ORD_2026_12', 'ORD_2027_01'].forEach((t) => assert.equal(env.table(t).length, 1, t));
  assert.equal(commit(env, admin.token, rows).skipped, 4);
});

/* ---------------- Pemetaan status berubah (F-10) ---------------- */

test('ubah pemetaan status: order sedia ada dikira semula, kecuali status yang diedit manual', () => {
  const { env, admin } = boot();
  const rows = FF();
  commit(env, admin.token, rows);
  const pendingCount = env.table(TAB).filter((x) => x.status_raw === 'Pending Customer').length;
  assert.ok(pendingCount > 0);
  const manualRow = env.table(TAB).find((x) => x.status_raw === 'Pending Customer');
  env.setCell(TAB, rowNumOf(env, TAB, manualRow.key), 'edited_fields', 'status');
  const r = env.api('statusmap.save', admin.token, { map: [
    { prefix: 'completed', status: 'Complete' }, { prefix: 'return', status: 'Return' }, { prefix: 'pending customer', status: 'Return' }] });
  assert.equal(r.ok, true);
  assert.equal(r.data.reclassified, pendingCount - 1 + env.table(TAB).filter((x) => x.status_raw === 'Work In Progress').length * 0);
  const after = env.table(TAB);
  assert.ok(after.filter((x) => x.status_raw === 'Pending Customer' && x.key !== manualRow.key).every((x) => x.status === 'Return'));
  assert.equal(after.find((x) => x.key === manualRow.key).status, 'WIP', 'yang diedit manual tak disentuh');
  // upload baru pun guna peraturan baru
  commit(env, admin.token, [one({ wot: 'PEND', status_raw: 'Pending Customer: tunggu' })]);
  assert.equal(rowOf(env, TAB, 'PEND').status, 'Return');
});
