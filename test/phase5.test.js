'use strict';
/**
 * Fasa 5 (06-IPD): Device pending (S-06, F-07).
 * Auto-cipta untuk sub order type "Device Delivery"/"Loaner Dongle" yang belum Complete; tiada duplicate;
 * "Dah bagi" wajib jenis device; lebih 7 hari = overdue; R-02 hanya device sendiri.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, addReadyUser, makeReport, uploadAll } = require('./helpers');

const WIPS = (date, extra) => makeReport(Object.assign({ kind: 'FF', date, count: 80, complete: 0, ret: 0, wip: 80, callBy: ['Umai', 'Luqman'] }, extra));
const one = (o) => Object.assign({
  wot: 'D1', order_id: 'O-D1', date: '12/12/2026', time: '9AM', isp_name: 'ISP', order_type: 'New Registration',
  sub_order_type: 'Device Delivery', customer_type: 'SME', state: 'Selangor', zone: 'Z1', address: 'A', maxpert: 'M',
  status_raw: 'Work In Progress', return_reason: '', call_by: ''
}, o);

function setup() {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  const luqman = addReadyUser(env, admin.token, 'luqman');
  env.api('callby.save', admin.token, { map: [{ call_by: 'Umai', user_id: umai.user.user_id }, { call_by: 'Luqman', user_id: luqman.user.user_id }] });
  return { env, admin, umai, luqman };
}
const list = (env, tok, p) => env.api('devices.list', tok, p || {});

test('upload auto-cipta device untuk order layak sahaja, tiada duplicate bila upload ulang', () => {
  const { env, admin } = setup();
  uploadAll(env, admin.token, WIPS('2026-12-09'));
  const d = env.table('Devices');
  assert.equal(d.length, 8, '1 daripada 10 row ialah Device Delivery');
  assert.ok(d.every((x) => x.status === 'Belum bagi' && x.device_type === '' && x.start_date === '2026-12-09'));
  assert.ok(d.every((x) => x.coordinator_id !== ''), 'coordinator ikut order (CALL BY)');
  assert.equal(new Set(d.map((x) => x.device_id)).size, 8);
  assert.equal(d[0].device_id, 'D0001');
  uploadAll(env, admin.token, WIPS('2026-12-09'));
  uploadAll(env, admin.token, WIPS('2026-12-09'), { overwrite: true });
  assert.equal(env.table('Devices').length, 8);
});

test('order Complete tak cipta device; "Loaner Dongle" dikira; sub type lain tak', () => {
  const { env, admin } = setup();
  uploadAll(env, admin.token, [one({ wot: 'A1', order_id: 'A1', status_raw: 'Completed' }), one({ wot: 'A2', order_id: 'A2', sub_order_type: 'LOANER DONGLE - 3 bulan' }),
    one({ wot: 'A3', order_id: 'A3', sub_order_type: 'Standard' })].map((r, i) => Object.assign(r, { n: i + 2 })));
  const d = env.table('Devices');
  assert.deepEqual(d.map((x) => x.wot), ['A2']);
});

test('edit order jadi layak (sub type diubah) cipta device; edit ulang tak gandakan', () => {
  const { env, admin } = setup();
  const k = env.api('orders.create', admin.token, { order: one({ sub_order_type: 'Standard' }) }).data.order.key;
  assert.equal(env.table('Devices').length, 0);
  env.api('orders.update', admin.token, { key: k, fields: { sub_order_type: 'Device Delivery' } });
  env.api('orders.update', admin.token, { key: k, fields: { state: 'Johor' } });
  assert.equal(env.table('Devices').length, 1);
  assert.equal(env.table('Devices')[0].order_key, k);
});

test('devices.list: hari tertunggak dan overdue >7 hari; susunan paling lama dahulu', () => {
  const { env, admin, umai } = setup();
  uploadAll(env, admin.token, [one({ wot: 'O1', order_id: 'O1', date: '04/12/2026', call_by: 'umai', n: 2 }),   // 9 hari
    one({ wot: 'O2', order_id: 'O2', date: '06/12/2026', call_by: 'umai', n: 3 }),   // 7 hari: belum overdue
    one({ wot: 'O3', order_id: 'O3', date: '12/12/2026', call_by: 'umai', n: 4 })]); // 1 hari
  const r = list(env, umai.token).data;
  assert.deepEqual(r.devices.map((d) => [d.wot, d.days, d.overdue]), [['O1', 9, true], ['O2', 7, false], ['O3', 1, false]]);
  assert.equal(r.pending, 3);
  assert.equal(r.overdue, 1);
  assert.equal(env.api('dashboard.summary', umai.token, { period: 'day', date: '12/12/2026' }).data.device_overdue, 1);
});

test('"Dah bagi" wajib jenis device; Batal; tarikh selesai direkod; hilang daripada senarai pending', () => {
  const { env, admin, umai } = setup();
  uploadAll(env, admin.token, [one({ call_by: 'Umai' })]);
  const id = env.table('Devices')[0].device_id;
  assert.equal(env.api('devices.update', umai.token, { device_id: id, status: 'Dah bagi' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('devices.update', umai.token, { device_id: id, device_type: 'Laptop' }).error.code, 'BAD_INPUT');
  const ok = env.api('devices.update', umai.token, { device_id: id, device_type: 'Router', status: 'Dah bagi' });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.device.done_date, '2026-12-13');
  assert.equal(list(env, umai.token).data.devices.length, 0);
  assert.equal(list(env, umai.token, { status: 'Dah bagi' }).data.devices.length, 1);
  assert.equal(list(env, umai.token, { status: 'all' }).data.devices.length, 1);
  assert.equal(env.api('devices.update', umai.token, { device_id: id, status: 'Batal' }).data.device.done_date, '');
  assert.equal(list(env, umai.token, { status: 'Hebat' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('devices.update', umai.token, { device_id: 'D9999', status: 'Batal' }).error.code, 'NOT_FOUND');
});

test('R-02 hanya ubah device sendiri; admin tukar coordinator; assign order menyelaraskan device', () => {
  const { env, admin, umai, luqman } = setup();
  uploadAll(env, admin.token, [one({ call_by: 'Umai' })]);
  const dev = env.table('Devices')[0];
  assert.equal(env.api('devices.update', luqman.token, { device_id: dev.device_id, device_type: 'Router' }).error.code, 'FORBIDDEN');
  assert.equal(env.api('devices.update', umai.token, { device_id: dev.device_id, coordinator_id: luqman.user.user_id }).error.code, 'FORBIDDEN');
  env.api('orders.assign', admin.token, { keys: [dev.order_key], coordinator_id: luqman.user.user_id });
  assert.equal(env.table('Devices')[0].coordinator_id, luqman.user.user_id);
  assert.equal(env.api('devices.update', luqman.token, { device_id: dev.device_id, device_type: 'Modem' }).ok, true);
  assert.equal(env.api('devices.update', admin.token, { device_id: dev.device_id, coordinator_id: umai.user.user_id }).ok, true);
  assert.equal(env.api('devices.update', admin.token, { device_id: dev.device_id, coordinator_id: 'U999' }).error.code, 'BAD_INPUT');
  // device yang dah selesai tak ditukar coordinator oleh assign order
  env.api('devices.update', umai.token, { device_id: dev.device_id, status: 'Dah bagi' });
  env.api('orders.assign', admin.token, { keys: [dev.order_key], coordinator_id: luqman.user.user_id });
  assert.equal(env.table('Devices')[0].coordinator_id, umai.user.user_id);
});

test('devices.create manual: R-02 jadi milik sendiri; jenis wajib; pautan order pilihan', () => {
  const { env, admin, umai, luqman } = setup();
  assert.equal(env.api('devices.create', umai.token, { wot: 'X1' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('devices.create', umai.token, { device_type: 'SIM card' }).error.code, 'BAD_INPUT');
  const r = env.api('devices.create', umai.token, { device_type: 'SIM card', wot: 'x1', coordinator_id: luqman.user.user_id, note: '=1+1' });
  assert.equal(r.ok, true);
  assert.equal(r.data.device.coordinator_id, umai.user.user_id);
  assert.equal(r.data.device.start_date, '2026-12-13');
  assert.equal(env.table('Devices')[0].note, "'=1+1");
  assert.equal(env.table('Devices')[0].wot, 'X1');
  const k = env.api('orders.create', admin.token, { order: one({ sub_order_type: 'Standard', wot: 'P1', order_id: 'P1' }) }).data.order.key;
  const l = env.api('devices.create', admin.token, { device_type: 'Dongle', order_key: k, coordinator_id: luqman.user.user_id });
  assert.equal(l.data.device.wot, 'P1');
  assert.equal(l.data.device.coordinator_id, luqman.user.user_id);
  assert.equal(env.api('devices.create', admin.token, { device_type: 'Dongle', order_key: 'TIADA' }).error.code, 'NOT_FOUND');
  // order yang sudah ada device (auto) belum diberi: tak boleh cipta kali kedua
  const k2 = env.api('orders.create', admin.token, { order: one({ wot: 'P2', order_id: 'P2' }) }).data.order.key;
  assert.equal(env.table('Devices').filter((d) => d.order_key === k2).length, 1);
  assert.equal(env.api('devices.create', admin.token, { device_type: 'Router', order_key: k2 }).error.code, 'DUPLICATE');
});

test('nombor device berjalan tak bertindih selepas banyak cipta; tiada nombor SIM disimpan', () => {
  const { env, admin } = setup();
  uploadAll(env, admin.token, WIPS('2026-12-09'));
  env.api('devices.create', admin.token, { device_type: 'Router', wot: 'Z1' });
  const ids = env.table('Devices').map((d) => d.device_id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[ids.length - 1], 'D0009');
  assert.deepEqual(Object.keys(env.table('Devices')[0]).sort(),
    ['coordinator_id', 'device_id', 'device_type', 'done_date', 'note', 'order_key', 'start_date', 'status', 'wot']);
});
