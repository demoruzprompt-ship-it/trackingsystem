'use strict';
/**
 * Bahagian browser bagi F-02: baca Excel dengan SheetJS, padan column ikut NAMA header,
 * buang column yang tak disenaraikan. Ujian guna SheetJS sebenar (test/vendor) dan laluan
 * kod yang sama seperti Client.html (XLSX.read type 'array', raw:true, sheet_to_json header:1).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { boot, makeReport, uploadAll, serialOf } = require('./helpers');

const SRC = path.join(__dirname, '..', 'src');

function loadParse() {
  const html = fs.readFileSync(path.join(SRC, 'Parse.html'), 'utf8');
  const js = html.replace(/^<script>\s*/, '').replace(/<\/script>\s*$/, '');
  const ctx = vm.createContext({});
  vm.runInContext(js, ctx);
  const raw = vm.runInContext('ReportParse', ctx);
  // hasil dari konteks vm ada prototype berbeza: klon supaya deepEqual berfungsi
  const out = {};
  Object.keys(raw).forEach((k) => {
    out[k] = typeof raw[k] === 'function'
      ? (...a) => { const r = raw[k](...a); return r !== null && typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r; }
      : JSON.parse(JSON.stringify(raw[k]));
  });
  return out;
}
const RP = loadParse();

const vendor = path.join(__dirname, 'vendor', 'xlsx.full.min.js');
const XLSX = fs.existsSync(vendor) ? require(vendor) : null;

/** Susunan column FF (dengan column peribadi, STATE berulang). */
const HEAD_FF = ['No', 'WOT', 'ORDER ID', 'DATE', 'TIME', 'ISP NAME', 'ORDER TYPE', 'SUB ORDER TYPE', 'CUSTOMER TYPE',
  'CUSTOMER NAME', 'CONTACT NO', 'EMAIL', 'STATE', 'ZONE', 'ADDRESS', 'MAXPERT', 'ONT PASSWORD', 'SIM NO', 'STATE', 'FSM STATUS', 'STATUS',
  'RETURN REASON', 'CALL BY'];
/** AA: susunan lain, header dalam huruf kecil/underscore, tiada TIME */
const HEAD_AA = ['wot', 'order_id', 'ORDER TYPE', 'Date', 'status', 'zone', 'state', 'address', 'phone', 'call_by'];

function aoaFF(rows, extraTop = 0) {
  const out = [];
  for (let i = 0; i < extraTop; i++) out.push(i === 0 ? ['LAPORAN HARIAN FF'] : []);
  out.push(HEAD_FF);
  rows.forEach((r, i) => out.push([i + 1, r.wot, r.order_id, r.date, r.time, r.isp_name, r.order_type, r.sub_order_type, r.customer_type,
    'Ali bin Abu', '0123456789', 'ali@example.com', r.state, r.zone, r.address, r.maxpert, 'ontpw' + i, '8960' + i, 'STATE-DUA-' + i,
    'FSM-X', r.status_raw, r.return_reason, r.call_by]));
  return out;
}

test('detectHeader: padan ikut nama, STATE berulang ambil yang pertama, FSM STATUS bukan STATUS', () => {
  const det = RP.detectHeader(aoaFF(makeReport({ kind: 'FF', date: '2026-12-09', count: 3 })));
  assert.equal(det.rowIndex, 0);
  assert.equal(det.map.state, HEAD_FF.indexOf('STATE'), 'STATE pertama');
  assert.equal(det.map.status_raw, HEAD_FF.indexOf('STATUS'), 'bukan FSM STATUS');
  assert.deepEqual(det.missing, []);
  assert.ok(det.dropped.includes('CUSTOMER NAME') && det.dropped.includes('CONTACT NO') && det.dropped.includes('ONT PASSWORD'));
  assert.ok(det.dropped.includes('FSM STATUS'));
  assert.equal(det.dropped.filter((x) => x === 'STATE').length, 1, 'STATE kedua dibuang');
});

test('detectHeader: lompat baris tajuk di atas; header huruf kecil dan underscore; susunan berbeza (AA)', () => {
  const rows = makeReport({ kind: 'AA', date: '2026-12-12', count: 2 });
  const aoa = [['LAPORAN'], [], HEAD_AA, ...rows.map((r) => [r.wot, r.order_id, r.order_type, r.date, r.status_raw, r.zone, r.state, r.address, '0111', r.call_by])];
  const det = RP.detectHeader(aoa);
  assert.equal(det.rowIndex, 2);
  assert.deepEqual(det.missing, []);
  assert.ok(det.optionalMissing.includes('time'));
  const ex = RP.extractRows(aoa, det);
  assert.equal(ex.rows.length, 2);
  assert.equal(ex.rows[0].n, 4, 'nombor baris Excel (1-based)');
  assert.equal(ex.rows[0].wot, rows[0].wot);
  assert.equal(ex.rows[0].status_raw, rows[0].status_raw);
});

test('column peribadi tak pernah ada dalam row yang dihantar', () => {
  const rows = makeReport({ kind: 'FF', date: '2026-12-09', count: 5 });
  const aoa = aoaFF(rows);
  const det = RP.detectHeader(aoa);
  const ex = RP.extractRows(aoa, det);
  const allowed = new Set(['n', ...Object.keys(RP.ALIASES)]);
  ex.rows.forEach((r) => Object.keys(r).forEach((k) => assert.ok(allowed.has(k), 'field luar senarai: ' + k)));
  const dump = JSON.stringify(ex.rows);
  ['Ali bin Abu', '0123456789', 'ali@example.com', 'ontpw', '8960', 'STATE-DUA', 'FSM-X'].forEach((v) => assert.ok(!dump.includes(v), v));
});

test('header wajib tak lengkap dilapor; bukan report langsung = null', () => {
  const aoa = aoaFF(makeReport({ kind: 'FF', date: '2026-12-09', count: 2 }));
  aoa[0] = aoa[0].map((h) => (h === 'STATUS' ? 'STATUS PELIK' : h));
  const det = RP.detectHeader(aoa);
  assert.deepEqual(det.missing, ['status_raw']);
  assert.equal(RP.detectHeader([['a', 'b'], [1, 2]]), null);
  assert.equal(RP.detectHeader([]), null);
});

test('baris kosong diabaikan; nombor kekal nombor untuk DATE sahaja, ID jadi teks', () => {
  const aoa = [['WOT', 'ORDER ID', 'DATE', 'ORDER TYPE', 'STATUS'], [123456789012, 99, 46365, 'Relocation', 'Completed'], ['', '', '', '', ''], [], [null, undefined, '', ' ', ' ']];
  const det = RP.detectHeader(aoa);
  const ex = RP.extractRows(aoa, det);
  assert.equal(ex.rows.length, 1);
  assert.equal(ex.blank, 3);
  assert.deepEqual([ex.rows[0].wot, ex.rows[0].order_id, ex.rows[0].date], ['123456789012', '99', 46365]);
});

test('dedupe: kunci sama dengan peraturan server; NA-LOSS tak runtuh; yang terakhir menang', () => {
  const rows = [
    { wot: 'A1', order_id: 'o1', date: '09/12/2026', status_raw: 'WIP' },
    { wot: 'a1', order_id: 'o9', date: '09/12/2026', status_raw: 'Completed' },
    { wot: 'NA-LOSS', order_id: 'n1', date: '12/12/2026' },
    { wot: 'NA-LOSS', order_id: 'n2', date: '12/12/2026' },
    { wot: 'NA-LOSS', order_id: 'N1', date: '12/12/2026' },
    { wot: '', order_id: '', date: '12/12/2026' }
  ];
  const d = RP.dedupe(rows);
  assert.equal(d.dups, 2);
  assert.equal(d.rows.length, 4);
  assert.equal(d.rows[0].status_raw, 'Completed');
});

test('chunk 1,000', () => {
  const c = RP.chunk(Array.from({ length: 2500 }, (_, i) => i), 1000);
  assert.deepEqual(c.map((x) => x.length), [1000, 1000, 500]);
});

/* ---------- Dengan SheetJS sebenar, hujung ke hujung ke server ---------- */

const SKIP = XLSX ? false : 'test/vendor/xlsx.full.min.js tiada (jalankan tools/fetch-sheetjs.sh)';

function browserPath(buf, type) {
  const wb = XLSX.read(buf, { type: 'array', raw: true, cellDates: false });
  for (const name of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: true });
    const det = RP.detectHeader(aoa);
    if (det && det.missing.length === 0) {
      const ex = RP.extractRows(aoa, det);
      return { sheet: name, det, rows: RP.dedupe(ex.rows).rows, type };
    }
  }
  return null;
}

test('xlsx dengan tarikh sebagai nombor serial (format dd/mm/yyyy): dibaca dan disimpan betul', { skip: SKIP }, () => {
  const rows = makeReport({ kind: 'FF', date: '2026-12-09', count: 80, complete: 64, ret: 8, wip: 8, callBy: ['Umai', 'Luqman'] });
  const aoa = aoaFF(rows, 2);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const dcol = HEAD_FF.indexOf('DATE');
  for (let r = 3; r < aoa.length; r++) {
    const ref = XLSX.utils.encode_cell({ r, c: dcol });
    ws[ref] = { t: 'n', v: serialOf('2026-12-09'), z: 'dd/mm/yyyy' };
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['kosong']]), 'Cover');
  XLSX.utils.book_append_sheet(wb, ws, 'FF 09-12');
  const buf = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  const got = browserPath(buf);
  assert.equal(got.sheet, 'FF 09-12', 'sheet pertama tanpa header dilangkau');
  assert.equal(got.det.rowIndex, 2);
  assert.equal(got.rows.length, 80);
  assert.equal(typeof got.rows[0].date, 'number');
  assert.equal(got.rows[0].n, 4);

  const { env, admin } = boot();
  const r = uploadAll(env, admin.token, got.rows);
  assert.deepEqual([r.new, r.errors], [80, 0]);
  const stored = env.table('ORD_2026_12');
  assert.equal(stored.length, 80);
  assert.ok(stored.every((x) => x.date === '2026-12-09'));
  assert.equal(stored.filter((x) => x.call_by === 'Umai').length, 40);
  assert.ok(!JSON.stringify(stored).includes('0123456789'));
});

test('xlsx dengan tarikh teks "09/12/2026": tak ditukar ikut MM/DD', { skip: SKIP }, () => {
  const rows = makeReport({ kind: 'FF', date: '2026-12-09', count: 3 });
  const ws = XLSX.utils.aoa_to_sheet(aoaFF(rows));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'S');
  const buf = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  const got = browserPath(buf);
  assert.equal(got.rows[0].date, '09/12/2026');
  const { env, admin } = boot();
  uploadAll(env, admin.token, got.rows);
  assert.ok(env.table('ORD_2026_12').every((x) => x.date === '2026-12-09'));
});

test('csv: tarikh "09/12/2026" kekal teks (raw:true), bukan ditukar ke tarikh US', { skip: SKIP }, () => {
  const csv = 'WOT,ORDER ID,DATE,ORDER TYPE,STATUS\nW1,O1,09/12/2026,Relocation,Completed\nW2,O2,03/12/2026,FTTX Assurance,Return - x\n';
  const buf = new Uint8Array(Buffer.from(csv, 'utf8'));
  const got = browserPath(buf);
  assert.deepEqual(got.rows.map((r) => r.date), ['09/12/2026', '03/12/2026']);
  const { env, admin } = boot();
  uploadAll(env, admin.token, got.rows);
  assert.deepEqual(env.table('ORD_2026_12').map((x) => x.date), ['2026-12-09', '2026-12-03']);
});

test('format .xls lama (BIFF8) dibaca juga', { skip: SKIP }, () => {
  const rows = makeReport({ kind: 'AA', date: '2026-12-12', count: 4 });
  const aoa = [HEAD_AA, ...rows.map((r) => [r.wot, r.order_id, r.order_type, r.date, r.status_raw, r.zone, r.state, r.address, '0111', r.call_by])];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'AA');
  const buf = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'biff8' }));
  const got = browserPath(buf);
  assert.equal(got.rows.length, 4);
  assert.equal(got.rows[0].order_type, 'FTTX Assurance');
});

test('5,000 row: dibaca, dibahagi 5 batch, upload dan upload ulang tiada duplicate (Fasa 7 lebih awal)', { skip: SKIP }, () => {
  const rows = makeReport({ kind: 'FF', date: '2026-12-09', count: 5000 });
  const ws = XLSX.utils.aoa_to_sheet(aoaFF(rows));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'S');
  const buf = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  const got = browserPath(buf);
  assert.equal(got.rows.length, 5000);
  assert.equal(RP.chunk(got.rows, 1000).length, 5);
  const { env, admin } = boot();
  const a = uploadAll(env, admin.token, got.rows);
  assert.deepEqual([a.new, a.errors, a.batches], [5000, 0, 5]);
  const b = uploadAll(env, admin.token, got.rows);
  assert.deepEqual([b.new, b.updated, b.skipped], [0, 0, 5000]);
});

/* ---------------- MasterParse (Fasa 6) ---------------- */

function loadMaster() {
  const html = fs.readFileSync(path.join(SRC, 'Parse.html'), 'utf8');
  const js = html.replace(/^<script>\s*/, '').replace(/<\/script>\s*$/, '');
  const ctx = vm.createContext({});
  vm.runInContext(js, ctx);
  const clone = (r) => (r !== null && typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r);
  const raw = vm.runInContext('MasterParse', ctx);
  const out = {};
  Object.keys(raw).forEach((k) => { out[k] = typeof raw[k] === 'function' ? (...a) => clone(raw[k](...a)) : clone(raw[k]); });
  return out;
}

const SCOPE = ['FTTX ASSURANCE', 'NEW REGISTRATION', 'RELOCATION'];

test('MasterParse.parseMonth: pelbagai bentuk bulan; tahun tiada guna default dan ditanda', () => {
  const M = loadMaster();
  assert.deepEqual(M.parseMonth('2026-08'), { month: '2026-08', inferred: false });
  assert.deepEqual(M.parseMonth('08/2026'), { month: '2026-08', inferred: false });
  assert.deepEqual(M.parseMonth('Aug 2026'), { month: '2026-08', inferred: false });
  assert.deepEqual(M.parseMonth('Aug-26'), { month: '2026-08', inferred: false });
  assert.deepEqual(M.parseMonth('August 2026'), { month: '2026-08', inferred: false });
  assert.deepEqual(M.parseMonth('15/08/2026'), { month: '2026-08', inferred: false }, 'DD/MM/YYYY, bukan MM/DD');
  assert.deepEqual(M.parseMonth(serialOf('2026-08-15')), { month: '2026-08', inferred: false });
  assert.deepEqual(M.parseMonth('Aug', 2026), { month: '2026-08', inferred: true });
  assert.deepEqual(M.parseMonth(8, 2026), { month: '2026-08', inferred: true });
  assert.deepEqual(M.parseMonth('Aug'), { month: null, inferred: false });
  assert.deepEqual(M.parseMonth('Ogos 2026'), { month: '2026-08', inferred: false });
  ['', null, 'abc', '13/2026', '2026-13', 99999999].forEach((v) => assert.equal(M.parseMonth(v, 2026).month, null, String(v)));
});

test('MasterParse: header ikut nama, survey nilai berbeza, aggregate ikut klasifikasi dan skop', () => {
  const M = loadMaster();
  const aoa = [
    ['Laporan Master'], [],
    ['NO', 'MONTH', 'Order Type', 'WOT', 'FROM MCAT', 'DERUPDATED VERSION 2', 'NAMA'],
    [1, 'Aug 2026', 'FTTX Assurance', 'W1', 'On Time', 'Completed', 'x'],
    [2, 'Aug 2026', 'FTTX Assurance', 'W2', 'Delayed<30', 'Returned - X', 'x'],
    [3, 'Aug 2026', 'Relocation', 'W3', 'Delayed>30', 'Completed', 'x'],
    [4, 'Aug 2026', 'New Registration', 'W4', 'Pending', 'In Progress', 'x'],
    [5, 'Aug 2026', 'Service Request', 'W5', 'On Time', 'Completed', 'x'],   // luar skop
    [6, 'Sep 2026', 'Relocation', 'W6', 'On Time', 'Completed', 'x'],
    [7, 'xxx', 'Relocation', 'W7', 'On Time', 'Completed', 'x'],             // bulan rosak
    [], ['', '', '', '', '', '', '']
  ];
  const det = M.detectHeader(aoa);
  assert.equal(det.rowIndex, 2);
  assert.deepEqual(det.missing, []);
  const sv = M.survey(aoa, det, SCOPE);
  assert.deepEqual([sv.stats.inScope, sv.stats.outScope, sv.stats.noMonth], [6, 1, 1]);
  assert.deepEqual(sv.months, ['2026-08', '2026-09']);
  assert.deepEqual(sv.mcat.map((x) => x.value).sort(), ['delayed<30', 'delayed>30', 'on time', 'pending']);
  const mc = {}; sv.mcat.forEach((x) => { mc[x.value] = M.defaultClass('mcat', x.value); });
  assert.deepEqual(mc, { 'on time': 'pass', 'delayed<30': 'pass', 'delayed>30': 'fail', pending: 'exclude' });
  const fc = {}; sv.ftr.forEach((x) => { fc[x.value] = M.defaultClass('ftr', x.value); });
  assert.deepEqual(fc, { completed: 'completed', 'returned - x': 'returned', 'in progress': 'exclude' });
  const ag = M.aggregate(aoa, det, SCOPE, mc, fc);
  assert.deepEqual(ag.months, [
    { month: '2026-08', mcat_total: 3, mcat_ok: 2, ftr_completed: 2, ftr_returned: 1 },
    { month: '2026-09', mcat_total: 1, mcat_ok: 1, ftr_completed: 1, ftr_returned: 0 }]);
  assert.deepEqual(ag.skipped, { noMonth: 1, outScope: 1 });
  // pengguna ubah klasifikasi: 'pending' dikira gagal
  mc.pending = 'fail';
  assert.equal(M.aggregate(aoa, det, SCOPE, mc, fc).months[0].mcat_total, 4);
});

test('MasterParse: header tak lengkap dikesan; fail tak berkaitan ditolak', () => {
  const M = loadMaster();
  assert.equal(M.detectHeader([['A', 'B'], [1, 2]]), null);
  const d = M.detectHeader([['MONTH', 'ORDER TYPE', 'FROM MCAT'], ['Aug 2026', 'Relocation', 'On Time']]);
  assert.deepEqual(d.missing, ['ftr']);
});

test('MasterParse -> master.commit: kiraan beragregat diterima server end-to-end', () => {
  const M = loadMaster();
  const { env, admin } = boot();
  const aoa = [['MONTH', 'ORDER TYPE', 'FROM MCAT', 'DERUPDATED VERSION 2']];
  for (let i = 0; i < 100; i++) aoa.push(['Aug 2026', 'FTTX Assurance', i < 86 ? 'On Time' : 'Delayed>30', i < 88 ? 'Completed' : 'Returned']);
  const det = M.detectHeader(aoa);
  const mc = {}, fc = {};
  M.survey(aoa, det, SCOPE).mcat.forEach((x) => { mc[x.value] = M.defaultClass('mcat', x.value); });
  M.survey(aoa, det, SCOPE).ftr.forEach((x) => { fc[x.value] = M.defaultClass('ftr', x.value); });
  const ag = M.aggregate(aoa, det, SCOPE, mc, fc);
  const r = env.api('master.commit', admin.token, { months: ag.months, file_name: 'm.xlsx' });
  assert.equal(r.ok, true);
  const k = env.api('kpi.month', admin.token, { month: '2026-08' }).data.rows;
  assert.equal(k.find((x) => x.kpi_id === 'mcat').auto_value, 86);
  assert.equal(k.find((x) => x.kpi_id === 'ftr').auto_value, 88);
});
