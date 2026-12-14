'use strict';
/**
 * Fasa 3 (06-IPD): senarai order, tambah/edit manual, assign (F-03, F-04, S-04).
 * Ujian IPD: assign 50 order serentak; edit manual terus kekal selepas upload semula.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, addReadyUser, makeReport, uploadAll } = require('./helpers');

const TAB = 'ORD_2026_12';
const FF = () => makeReport({ kind: 'FF', date: '2026-12-09', count: 80, complete: 64, ret: 8, wip: 8, callBy: ['Umai', 'Luqman'] });
const AA = () => makeReport({ kind: 'AA', date: '2026-12-12', count: 150, naLoss: 37, complete: 121, ret: 15, wip: 14 });
const newOrder = (o) => Object.assign({
  wot: 'MAN0001', order_id: 'M-1', date: '10/12/2026', time: '9AM', isp_name: 'ISP', order_type: 'New Registration',
  sub_order_type: 'Standard', customer_type: 'SME', state: 'Selangor', zone: 'Z1', address: 'No 1, Jalan A', maxpert: 'M1',
  status_raw: 'Work In Progress', return_reason: '', call_by: ''
}, o);

function setup() {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  const luqman = addReadyUser(env, admin.token, 'luqman');
  return { env, admin, umai, luqman };
}
const api = (env, tok, a, p) => env.api(a, tok, p || {});

test('orders.list: julat tarikh, penapis, paging 50, pilihan state/zone', () => {
  const { env, admin, umai } = setup();
  uploadAll(env, admin.token, FF());
  uploadAll(env, admin.token, AA());
  const all = api(env, umai.token, 'orders.list', { from: '01/12/2026', to: '13/12/2026' });
  assert.equal(all.ok, true);
  assert.equal(all.data.total, 230);
  assert.equal(all.data.rows.length, 50);
  assert.equal(all.data.pages, 5);
  assert.deepEqual(all.data.options.states, ['Selangor']);
  assert.deepEqual(all.data.options.zones, ['Z1', 'Z2', 'Z3', 'Z4']);
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-12-01', to: '2026-12-13', page: 5 }).data.rows.length, 30);
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-12-01', to: '2026-12-13', page: 99 }).data.page, 5);
  const aa = api(env, umai.token, 'orders.list', { from: '2026-12-01', to: '2026-12-13', category: 'AA' });
  assert.equal(aa.data.total, 150);
  const done = api(env, umai.token, 'orders.list', { from: '2026-12-01', to: '2026-12-13', category: 'AA', status: 'Complete' });
  assert.equal(done.data.total, 121);
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-12-09', to: '2026-12-09' }).data.total, 80);
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-12-01', to: '2026-12-13', zone: 'Z1', category: 'FF' }).data.total > 0, true);
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-12-01', to: '2026-12-13', q: 'ffwot000005' }).data.total, 1);
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-12-01', to: '2026-12-13', coordinator: 'none' }).data.total, 230); // tiada pemetaan CALL BY lagi
  // julat terlalu panjang ditolak
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-01-01', to: '2026-12-13' }).error.code, 'BAD_INPUT');
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-12-13', to: '2026-12-01' }).error.code, 'BAD_INPUT');
  assert.equal(api(env, umai.token, 'orders.list', { from: '2026-12-01', to: '2026-12-13', status: 'Foo' }).error.code, 'BAD_INPUT');
});

test('CALL BY: upload auto-assign order BARU ikut pemetaan; order sedia ada tak ditimpa', () => {
  const { env, admin, umai, luqman } = setup();
  const s = api(env, admin.token, 'callby.save', { map: [{ call_by: 'Umai', user_id: umai.user.user_id }, { call_by: ' luqman ', user_id: luqman.user.user_id }] });
  assert.equal(s.ok, true);
  uploadAll(env, admin.token, FF());
  const rows = env.table(TAB);
  assert.equal(rows.filter((r) => r.coordinator_id === umai.user.user_id).length, 40);
  assert.equal(rows.filter((r) => r.coordinator_id === luqman.user.user_id).length, 40);
  // admin tukar satu ke Umai -> upload semula tak menimpa
  const k = rows.find((r) => r.coordinator_id === luqman.user.user_id).key;
  api(env, admin.token, 'orders.assign', { keys: [k], coordinator_id: umai.user.user_id });
  uploadAll(env, admin.token, FF(), { overwrite: true });
  assert.equal(env.table(TAB).find((r) => r.key === k).coordinator_id, umai.user.user_id);
});

test('callby.save: semak user aktif, duplicate, dan apply pada order tak assign sedia ada', () => {
  const { env, admin, umai } = setup();
  uploadAll(env, admin.token, FF());
  assert.equal(env.table(TAB).filter((r) => r.coordinator_id === '').length, 80);
  assert.equal(api(env, admin.token, 'callby.save', { map: [{ call_by: 'Umai', user_id: 'U999' }] }).error.code, 'BAD_INPUT');
  assert.equal(api(env, admin.token, 'callby.save', { map: [{ call_by: 'Umai', user_id: umai.user.user_id }, { call_by: 'UMAI', user_id: umai.user.user_id }] }).error.code, 'DUPLICATE');
  const r = api(env, admin.token, 'callby.save', { map: [{ call_by: 'Umai', user_id: umai.user.user_id }] });
  assert.equal(r.data.applied, 40);
  assert.equal(env.table(TAB).filter((x) => x.coordinator_id === umai.user.user_id).length, 40);
  assert.equal(api(env, umai.token, 'callby.save', { map: [] }).error.code, 'FORBIDDEN');
});

test('IPD: assign 50 order serentak oleh admin; R-02 tak boleh assign', () => {
  const { env, admin, umai, luqman } = setup();
  uploadAll(env, admin.token, AA());
  const keys = env.table(TAB).slice(0, 50).map((r) => r.key);
  const r = api(env, admin.token, 'orders.assign', { keys, coordinator_id: umai.user.user_id });
  assert.deepEqual([r.data.matched, r.data.assigned], [50, 50]);
  assert.equal(env.table(TAB).filter((x) => x.coordinator_id === umai.user.user_id).length, 50);
  // ulang: tiada perubahan
  assert.equal(api(env, admin.token, 'orders.assign', { keys, coordinator_id: umai.user.user_id }).data.assigned, 0);
  // assign semula ke Luqman, kemudian unassign
  assert.equal(api(env, admin.token, 'orders.assign', { keys, coordinator_id: luqman.user.user_id }).data.assigned, 50);
  assert.equal(api(env, admin.token, 'orders.assign', { keys, coordinator_id: '' }).data.assigned, 50);
  assert.equal(env.table(TAB).filter((x) => x.coordinator_id !== '').length, 0);
  // R-02 ditolak, dan tak ada perubahan
  assert.equal(api(env, umai.token, 'orders.assign', { keys, coordinator_id: umai.user.user_id }).error.code, 'FORBIDDEN');
  // coordinator tak sah / tak aktif
  assert.equal(api(env, admin.token, 'orders.assign', { keys, coordinator_id: 'U999' }).error.code, 'BAD_INPUT');
  api(env, admin.token, 'users.update', { user_id: luqman.user.user_id, active: false });
  assert.equal(api(env, admin.token, 'orders.assign', { keys, coordinator_id: luqman.user.user_id }).error.code, 'BAD_INPUT');
});

test('assign ikut penapis (semua order tak assign dalam julat) dan had 2,000 tak separuh siap', () => {
  const { env, admin, umai } = setup();
  uploadAll(env, admin.token, AA());
  const r = api(env, admin.token, 'orders.assign', { filter: { from: '2026-12-01', to: '2026-12-13', coordinator: 'none' }, coordinator_id: umai.user.user_id });
  assert.equal(r.data.assigned, 150);
  // had
  const big = makeReport({ kind: 'FF', date: '2026-12-10', count: 1000, startAt: 5000 }).concat(makeReport({ kind: 'FF', date: '2026-12-10', count: 1100, startAt: 7000 }));
  uploadAll(env, admin.token, big);
  const before = env.table(TAB).filter((x) => x.coordinator_id === '').length;
  assert.ok(before > 2000);
  const lim = api(env, admin.token, 'orders.assign', { filter: { from: '2026-12-10', to: '2026-12-10', coordinator: 'none' }, coordinator_id: umai.user.user_id });
  assert.equal(lim.error.code, 'LIMIT');
  assert.equal(env.table(TAB).filter((x) => x.coordinator_id === '').length, before, 'tiada perubahan separuh jalan');
});

test('orders.create: R-02 jadi miliknya, admin boleh pilih, duplicate ditolak, CALL BY dipetakan', () => {
  const { env, admin, umai, luqman } = setup();
  const r = api(env, umai.token, 'orders.create', { order: newOrder(), coordinator_id: luqman.user.user_id });
  assert.equal(r.ok, true);
  assert.equal(r.data.order.coordinator_id, umai.user.user_id, 'R-02 tak boleh assign kepada orang lain');
  assert.equal(r.data.order.source, 'manual');
  assert.equal(api(env, umai.token, 'orders.create', { order: newOrder() }).error.code, 'DUPLICATE');
  api(env, admin.token, 'callby.save', { map: [{ call_by: 'Luqman', user_id: luqman.user.user_id }] });
  const a = api(env, admin.token, 'orders.create', { order: newOrder({ wot: 'MAN0002', order_id: 'M-2', call_by: 'luqman' }) });
  assert.equal(a.data.order.coordinator_id, luqman.user.user_id);
  const b = api(env, admin.token, 'orders.create', { order: newOrder({ wot: 'MAN0003', order_id: 'M-3' }), coordinator_id: umai.user.user_id });
  assert.equal(b.data.order.coordinator_id, umai.user.user_id);
  // ralat
  assert.equal(api(env, admin.token, 'orders.create', { order: newOrder({ wot: 'MAN9', date: '99/99/2026' }) }).error.code, 'BAD_INPUT');
  assert.equal(api(env, admin.token, 'orders.create', { order: newOrder({ wot: '', order_id: '' }) }).error.code, 'BAD_INPUT');
  assert.equal(api(env, admin.token, 'orders.create', { order: {} }).error.code, 'BAD_INPUT');
  assert.equal(api(env, admin.token, 'orders.create', { order: newOrder({ wot: 'X', date: '01/01/2020' }) }).error.code, 'BAD_INPUT');
  // injeksi formula disanitasi
  const inj = api(env, admin.token, 'orders.create', { order: newOrder({ wot: 'MAN0004', order_id: 'M-4', maxpert: '=HYPERLINK("http://x")' }) });
  assert.equal(inj.data.order.maxpert, "'=HYPERLINK(\"http://x\")");
});

test('orders.update: R-02 hanya milik sendiri; edit ditanda; status terbitan dikira semula', () => {
  const { env, admin, umai, luqman } = setup();
  const k1 = api(env, umai.token, 'orders.create', { order: newOrder() }).data.order.key;
  const k2 = api(env, luqman.token, 'orders.create', { order: newOrder({ wot: 'MAN0002', order_id: 'M-2' }) }).data.order.key;
  // R-02 edit milik orang lain ditolak
  assert.equal(api(env, umai.token, 'orders.update', { key: k2, fields: { state: 'Johor' } }).error.code, 'FORBIDDEN');
  // milik sendiri OK
  const u = api(env, umai.token, 'orders.update', { key: k1, fields: { state: 'Johor', status_raw: 'Completed - Verified' } });
  assert.equal(u.ok, true);
  assert.equal(u.data.order.state, 'Johor');
  assert.equal(u.data.order.status, 'Complete');
  assert.deepEqual(u.data.order.edited.sort(), ['state', 'status_raw']);
  // admin boleh edit sesiapa; tukar order_type -> kategori
  const a = api(env, admin.token, 'orders.update', { key: k2, fields: { order_type: 'FTTX Assurance' } });
  assert.equal(a.data.order.category, 'AA');
  // medan tak dibenarkan
  ['key', 'coordinator_id', 'wot', 'category', 'source'].forEach((f) => {
    assert.equal(api(env, admin.token, 'orders.update', { key: k1, fields: { [f]: 'X' } }).error.code, 'BAD_INPUT', f);
  });
  assert.equal(api(env, admin.token, 'orders.update', { key: k1, fields: { status: 'Hebat' } }).error.code, 'BAD_INPUT');
  assert.equal(api(env, admin.token, 'orders.update', { key: k1, fields: { order_type: '' } }).error.code, 'BAD_INPUT');
  assert.equal(api(env, admin.token, 'orders.update', { key: 'TIADA', fields: { state: 'X' } }).error.code, 'NOT_FOUND');
  // order tak assign: R-02 tak boleh edit
  uploadAll(env, admin.token, FF());
  const free = env.table(TAB).find((r) => r.coordinator_id === '').key;
  assert.equal(api(env, umai.token, 'orders.update', { key: free, fields: { state: 'X' } }).error.code, 'FORBIDDEN');
  // tiada perubahan = changed 0 dan tiada tanda edit baru
  assert.equal(api(env, admin.token, 'orders.update', { key: k1, fields: { state: 'Johor' } }).data.changed, 0);
});

test('orders.update: tukar tarikh pindah tab bulan; kunci bertarikh (NA) tak boleh tukar tarikh', () => {
  const { env, admin } = setup();
  uploadAll(env, admin.token, AA());
  const na = env.table(TAB).find((r) => r.wot === 'NA-LOSS');
  assert.equal(api(env, admin.token, 'orders.update', { key: na.key, fields: { date: '01/11/2026' } }).error.code, 'BAD_INPUT');
  const normal = env.table(TAB).find((r) => r.wot !== 'NA-LOSS');
  const r = api(env, admin.token, 'orders.update', { key: normal.key, fields: { date: '30/11/2026' } });
  assert.equal(r.ok, true);
  assert.equal(env.table(TAB).some((x) => x.key === normal.key), false);
  assert.equal(env.table('ORD_2026_11').filter((x) => x.key === normal.key).length, 1);
  assert.equal(env.table(TAB).length, 149);
});

test('IPD: edit manual kekal selepas upload semula (tanpa overwrite); overwrite melepaskannya', () => {
  const { env, admin } = setup();
  uploadAll(env, admin.token, FF());
  const k = env.table(TAB)[3].key;
  api(env, admin.token, 'orders.update', { key: k, fields: { state: 'Pahang', status: 'Return' } });
  const up = uploadAll(env, admin.token, FF());
  assert.equal(up.errors, 0);
  const row = env.table(TAB).find((r) => r.key === k);
  assert.equal(row.state, 'Pahang');
  assert.equal(row.status, 'Return');
  uploadAll(env, admin.token, FF(), { overwrite: true });
  const row2 = env.table(TAB).find((r) => r.key === k);
  assert.equal(row2.state, 'Selangor');
});

test('edit order jadi >90 hari: alamat dikosongkan; log audit tak mengandungi nilai PII', () => {
  const { env, admin } = setup();
  const k = api(env, admin.token, 'orders.create', { order: newOrder({ address: 'Alamat Rahsia 123' }) }).data.order.key;
  api(env, admin.token, 'orders.update', { key: k, fields: { address: 'Alamat Baru Rahsia 456', date: '01/08/2026' } });
  const row = env.table('ORD_2026_08').find((r) => r.key === k);
  assert.equal(row.address, '');
  const audit = JSON.stringify(env.table('AuditLog'));
  assert.equal(/Rahsia/.test(audit), false);
});

test('users.directory: semua role, hanya user aktif, tiada medan sensitif', () => {
  const { env, admin, umai } = setup();
  const r = api(env, umai.token, 'users.directory');
  assert.equal(r.ok, true);
  assert.ok(r.data.users.length >= 3);
  r.data.users.forEach((u) => assert.deepEqual(Object.keys(u).sort(), ['name', 'user_id']));
  assert.equal(api(env, umai.token, 'users.list').error.code, 'FORBIDDEN');
});
