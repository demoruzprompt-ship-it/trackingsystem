'use strict';
/** Fasa 0 (06-IPD): Sheet, Apps Script, setupSystem(). Test: tab wujud, admin boleh login. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gas-mock');

const EXPECTED_TABS = ['Users', 'ORD_2026_12', 'DailySummary', 'Devices', 'KPI_Master', 'KPI_Monthly', 'StatusMap', 'AuditLog', 'CallByMap'];

function headersOf(env, tab) {
  const sh = env.sheet(tab);
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
}

test('setupSystem cipta semua tab dengan header ikut BSD, termasuk tab bulan semasa', () => {
  const env = createEnv();
  env.setup();
  const names = env.ss.getSheets().map((s) => s.getName());
  assert.deepEqual(names.sort(), EXPECTED_TABS.slice().sort(), 'tab Sheet1 default dibuang, 8 tab wujud');
  assert.deepEqual(headersOf(env, 'ORD_2026_12'), env.eval('HEADERS_.ORD'));
  // header BSD (05-BSD.md) tanpa dua tambahan yang ditanda (+)
  const bsdOrd = ['key', 'wot', 'order_id', 'date', 'time', 'isp_name', 'order_type', 'sub_order_type', 'customer_type', 'category',
    'state', 'zone', 'address', 'maxpert', 'status_raw', 'status', 'return_reason', 'coordinator_id', 'source', 'edited_fields', 'updated_at', 'updated_by'];
  assert.deepEqual(headersOf(env, 'ORD_2026_12').filter((h) => h !== 'call_by'), bsdOrd);
  assert.deepEqual(headersOf(env, 'Users').filter((h) => h !== 'must_change_pin'),
    ['user_id', 'name', 'username', 'role', 'pin_hash', 'salt', 'active', 'failed_count', 'locked_until']);
  assert.deepEqual(headersOf(env, 'DailySummary'), ['date', 'coordinator_id', 'category', 'total', 'complete', 'returned', 'wip']);
  assert.deepEqual(headersOf(env, 'Devices'), ['device_id', 'order_key', 'wot', 'device_type', 'coordinator_id', 'start_date', 'status', 'done_date', 'note']);
  assert.deepEqual(headersOf(env, 'KPI_Master'), ['kpi_id', 'name', 'target', 'direction', 'weightage', 'source', 'active']);
  assert.deepEqual(headersOf(env, 'KPI_Monthly'), ['month', 'kpi_id', 'target', 'auto_value', 'manual_value', 'population', 'updated_at']);
  assert.deepEqual(headersOf(env, 'StatusMap'), ['prefix', 'status']);
  assert.deepEqual(headersOf(env, 'AuditLog'), ['time', 'user_id', 'action', 'detail']);
});

test('admin boleh login dengan PIN sementara dari log, dan PIN tak tersimpan dalam sheet', () => {
  const env = createEnv();
  const { adminPin } = env.setup();
  assert.match(adminPin, /^\d{6}$/);
  const r = env.api('auth.login', undefined, { username: 'admin', pin: adminPin });
  assert.equal(r.ok, true);
  assert.equal(r.data.user.role, 'admin');
  assert.equal(r.data.user.must_change_pin, true);
  const users = env.table('Users');
  assert.equal(users.length, 1);
  assert.match(users[0].pin_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(users[0].pin_hash, adminPin);
  const everything = JSON.stringify(env.ss.getSheets().map((s) => s.rows));
  assert.ok(!everything.includes(adminPin), 'PIN sementara tak ada dalam mana-mana sel');
});

test('PIN sementara dipapar sekali: log setupSystem sekali sahaja dan tak dipulangkan oleh fungsi', () => {
  const env = createEnv();
  const ret = env.call('setupSystem');
  const pinLogs = env.logs.filter((l) => l.includes('PIN sementara'));
  assert.equal(pinLogs.length, 1);
  assert.ok(!JSON.stringify(ret).match(/\d{6}/), 'pulangan setupSystem tiada PIN');
});

test('setupSystem idempotent: run kali kedua tak gandakan apa-apa dan tak timpa tetapan', () => {
  const env = createEnv();
  const { adminPin } = env.setup();
  // admin ubah target KPI antara dua run
  env.setCell('KPI_Master', 2, 'target', 91);
  const logsBefore = env.logs.length;
  env.call('setupSystem');
  assert.equal(env.ss.getSheets().length, 9);
  assert.equal(env.table('Users').length, 1, 'tiada admin kedua');
  assert.equal(env.table('KPI_Master').length, 8);
  assert.equal(env.table('KPI_Master')[0].target, 91, 'tetapan admin tak ditimpa');
  assert.equal(env.table('StatusMap').length, 3);
  assert.equal(env.triggers.length, 1, 'trigger tak dipasang dua kali');
  assert.equal(env.logs.slice(logsBefore).filter((l) => l.includes('PIN sementara')).length, 0, 'tiada PIN baru');
  // PIN lama masih sah
  assert.equal(env.api('auth.login', undefined, { username: 'admin', pin: adminPin }).ok, true);
});

test('seed: StatusMap 3 baris dan 8 KPI ikut PRD (jumlah weightage 5.00%)', () => {
  const env = createEnv();
  env.setup();
  assert.deepEqual(env.table('StatusMap').map((r) => [r.prefix, r.status]),
    [['completed', 'Complete'], ['return', 'Return'], ['work in progress', 'WIP']]);
  const k = env.table('KPI_Master');
  assert.deepEqual(k.map((r) => r.name), ['MCAT', 'FTR', 'NPS', 'MWise', 'Max-WiFi', 'Quality Assurance', 'Infant Failure', 'Certification']);
  assert.deepEqual(k.map((r) => r.target), [90, 87, 80, 80, '', 95, 2, 95]);
  assert.deepEqual(k.map((r) => r.weightage), [0.5, 0.5, 0.5, 1, 1.25, 0.5, 0.5, 0.25]);
  assert.equal(k.reduce((a, r) => a + r.weightage, 0), 5);
  assert.deepEqual(k.map((r) => r.source), ['auto', 'auto', 'manual', 'manual', 'manual', 'manual', 'manual', 'manual']);
});

test('trigger harian purgeOldAddresses dipasang', () => {
  const env = createEnv();
  env.setup();
  assert.deepEqual(env.triggers.map((t) => t.fn), ['purgeOldAddresses']);
});

test('setupSystem ditolak kalau pemanggil bukan owner (panggilan dari web app)', () => {
  const env = createEnv();
  env.identity.active = ''; // pengguna anonymous: email tak diketahui
  assert.throws(() => env.call('setupSystem'), /hanya boleh dijalankan oleh owner/);
  assert.equal(env.ss.getSheets().length, 1, 'tiada tab dicipta');
  env.identity.active = 'orang.lain@example.com';
  assert.throws(() => env.call('setupSystem'), /hanya boleh dijalankan oleh owner/);
  assert.equal(env.props.size, 0, 'tiada Script Property ditulis');
});

test('setupSystem beri mesej jelas kalau script tak terikat pada Sheet', () => {
  const env = createEnv({ noActiveSpreadsheet: true });
  assert.throws(() => env.call('setupSystem'), /Tiada spreadsheet/);
});

test('lajur teks diformat "@" sebelum tulis: hash hex yang nampak macam nombor tak rosak', () => {
  const env = createEnv();
  env.setup();
  const out = env.eval(`(function(){
    const u = usersRead_()[0];
    u.pin_hash = '12345678e90123456789012345678901234567890123456789012345678901';
    u.salt = '0007';
    userSave_(u);
    const v = usersRead_()[0];
    return [v.pin_hash, v.salt];
  })()`);
  assert.equal(out[0], '12345678e90123456789012345678901234567890123456789012345678901');
  assert.equal(out[1], '0007', 'sifar depan kekal');
});

test('kalau sistem belum disetup, API pulang NOT_SETUP (bukan crash)', () => {
  const env = createEnv();
  const r = env.api('auth.login', undefined, { username: 'admin', pin: '123456' });
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'NOT_SETUP');
});

test('doGet pulang halaman dengan tajuk dan viewport', () => {
  const env = createEnv();
  const out = env.call('doGet');
  assert.equal(out.title, 'Order & KPI Dashboard');
  assert.equal(out.meta.viewport, 'width=device-width, initial-scale=1');
  assert.match(out.html, /id="app"/);
  assert.match(out.html, /var ReportParse/);
  assert.ok(!/<\?!=/.test(out.html), 'semua include diselesaikan');
});
