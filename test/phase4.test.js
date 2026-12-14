'use strict';
/**
 * Fasa 4 (06-IPD): Dashboard (S-02, F-05) dan Report harian (S-05, F-06).
 * Ujian IPD: AA 12/12 Complete 121 / Return 15 / WIP 14; FF Umai 40, Luqman 40;
 * jumlah baris report + Unassigned = jumlah order.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, addReadyUser, makeReport, uploadAll } = require('./helpers');

const FF = () => makeReport({ kind: 'FF', date: '2026-12-09', count: 80, complete: 64, ret: 8, wip: 8, callBy: ['Umai', 'Luqman'] });
const AA = () => makeReport({ kind: 'AA', date: '2026-12-12', count: 150, naLoss: 37, complete: 121, ret: 15, wip: 14 });

function setup() {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  const luqman = addReadyUser(env, admin.token, 'luqman');
  env.api('callby.save', admin.token, { map: [{ call_by: 'Umai', user_id: umai.user.user_id }, { call_by: 'Luqman', user_id: luqman.user.user_id }] });
  uploadAll(env, admin.token, FF());
  uploadAll(env, admin.token, AA());
  return { env, admin, umai, luqman };
}
const rep = (env, tok, date) => env.api('report.daily', tok, { date });
const dash = (env, tok, p) => env.api('dashboard.summary', tok, p);

test('IPD: AA 12/12 = 150 order, Complete 121 / Return 15 / WIP 14', () => {
  const { env, admin } = setup();
  const r = dash(env, admin.token, { period: 'day', date: '12/12/2026' }).data;
  assert.deepEqual([r.total, r.aa, r.ff, r.complete, r.returned, r.wip], [150, 150, 0, 121, 15, 14]);
});

test('IPD: FF 09/12 Umai 40 dan Luqman 40; baris + Unassigned = jumlah order', () => {
  const { env, admin, umai, luqman } = setup();
  const r = rep(env, admin.token, '09/12/2026').data;
  const by = (id) => r.rows.find((x) => x.coordinator_id === id);
  assert.equal(by(umai.user.user_id).total, 40);
  assert.equal(by(luqman.user.user_id).total, 40);
  assert.equal(by('').name, 'Unassigned');
  assert.equal(by('').total, 0);
  assert.equal(r.totals.total, 80);
  assert.equal(r.consistent, true);
  const sum = r.rows.reduce((a, x) => a + x.total, 0);
  assert.equal(sum, 80);
  // 12/12: semua AA tak assign -> semua dalam Unassigned
  const r2 = rep(env, admin.token, '12/12/2026').data;
  assert.equal(r2.rows.find((x) => x.coordinator_id === '').total, 150);
  assert.equal(r2.rows.find((x) => x.coordinator_id === '').aa, 150);
  assert.equal(r2.consistent, true);
  assert.equal(r2.rows.reduce((a, x) => a + x.total, 0), 150);
});

test('assign mengemas kini report serta-merta (jumlah kekal)', () => {
  const { env, admin, umai } = setup();
  const keys = env.table('ORD_2026_12').filter((r) => r.date === '2026-12-12').slice(0, 30).map((r) => r.key);
  env.api('orders.assign', admin.token, { keys, coordinator_id: umai.user.user_id });
  const r = rep(env, admin.token, '12/12/2026').data;
  assert.equal(r.rows.find((x) => x.coordinator_id === umai.user.user_id).total, 30);
  assert.equal(r.rows.find((x) => x.coordinator_id === '').total, 120);
  assert.equal(r.totals.total, 150);
  assert.equal(r.consistent, true);
});

test('upload ulang tak gandakan kiraan; edit status/tarikh/tambah order dicerminkan', () => {
  const { env, admin, umai } = setup();
  uploadAll(env, admin.token, FF());
  uploadAll(env, admin.token, AA());
  assert.equal(dash(env, admin.token, { period: 'month', date: '01/12/2026' }).data.total, 230);
  const k = env.table('ORD_2026_12').find((r) => r.status === 'WIP').key;
  env.api('orders.update', admin.token, { key: k, fields: { status: 'Complete' } });
  const d1 = dash(env, admin.token, { period: 'month', date: '15/12/2026' }).data;
  assert.equal(d1.complete + d1.returned + d1.wip, 230);
  // pindah ke November
  env.api('orders.update', admin.token, { key: k, fields: { date: '20/11/2026' } });
  assert.equal(dash(env, admin.token, { period: 'month', date: '15/12/2026' }).data.total, 229);
  assert.equal(dash(env, admin.token, { period: 'month', date: '15/11/2026' }).data.total, 1);
  // tambah manual
  env.api('orders.create', umai.token, { order: { wot: 'MAN1', order_id: 'M1', date: '12/12/2026', order_type: 'Relocation', status_raw: 'Completed' } });
  const r = dash(env, admin.token, { period: 'day', date: '12/12/2026' }).data;
  assert.equal(r.total, 151);
  assert.equal(r.ff, 1);
});

test('tempoh minggu Isnin-Ahad dan bulan; input tak sah ditolak', () => {
  const { env, admin } = setup();
  // 09/12/2026 = Rabu; minggu 07/12 - 13/12 mengandungi FF (80) + AA (150)
  const w = dash(env, admin.token, { period: 'week', date: '09/12/2026' }).data;
  assert.deepEqual([w.from, w.to, w.total], ['2026-12-07', '2026-12-13', 230]);
  // 13/12 = Ahad masih minggu yang sama; 14/12 = Isnin minggu baru
  assert.equal(dash(env, admin.token, { period: 'week', date: '13/12/2026' }).data.from, '2026-12-07');
  assert.equal(dash(env, admin.token, { period: 'week', date: '14/12/2026' }).data.from, '2026-12-14');
  const m = dash(env, admin.token, { period: 'month', date: '15/02/2028' }).data;
  assert.deepEqual([m.from, m.to], ['2028-02-01', '2028-02-29']);
  assert.equal(dash(env, admin.token, { period: 'tahun' }).error.code, 'BAD_INPUT');
  assert.equal(dash(env, admin.token, { period: 'day', date: 'abc' }).error.code, 'BAD_INPUT');
  // lalai = hari ini (13/12/2026 dalam mock): tiada order
  assert.equal(dash(env, admin.token, {}).data.total, 0);
});

test('ubah pemetaan status mengira semula dashboard semua bulan', () => {
  const { env, admin } = setup();
  const before = dash(env, admin.token, { period: 'month', date: '01/12/2026' }).data;
  assert.equal(before.wip, 8 + 14);
  const map = [['completed', 'Complete'], ['return', 'Return'], ['work in progress', 'Complete'], ['pending', 'Return']]
    .map(([prefix, status]) => ({ prefix, status }));
  env.api('statusmap.save', admin.token, { map });
  const after = dash(env, admin.token, { period: 'month', date: '01/12/2026' }).data;
  assert.equal(after.wip, 0);
  assert.equal(after.complete + after.returned, 230);
  assert.equal(rep(env, admin.token, '09/12/2026').data.consistent, true);
});

test('coordinator juga boleh baca dashboard dan report (BSD); tanpa token ditolak', () => {
  const { env, umai } = setup();
  assert.equal(env.api('dashboard.summary', umai.token, { period: 'day', date: '12/12/2026' }).data.total, 150);
  assert.equal(env.api('report.daily', umai.token, { date: '12/12/2026' }).ok, true);
  assert.equal(env.api('report.daily', undefined, { date: '12/12/2026' }).ok, false);
});

test('user tak aktif yang masih ada order kekal dalam report supaya jumlah tepat', () => {
  const { env, admin, luqman } = setup();
  env.api('users.update', admin.token, { user_id: luqman.user.user_id, active: false });
  const r = rep(env, admin.token, '09/12/2026').data;
  const row = r.rows.find((x) => x.coordinator_id === luqman.user.user_id);
  assert.equal(row.total, 40);
  assert.match(row.name, /tak aktif/);
  assert.equal(r.consistent, true);
});

test('dashboard bagi data carta: trend harian dan ikut coordinator, jumlahnya sepadan', () => {
  const { env, admin } = setup();
  const day = dash(env, admin.token, { period: 'day', date: '12/12/2026' }).data;
  assert.equal(day.series.length, 7);
  assert.equal(day.series[6].date, '2026-12-12');
  assert.equal(day.series[6].total, 150);
  assert.equal(day.series[0].date, '2026-12-06');
  assert.equal(day.by_coordinator.reduce((a, x) => a + x.total, 0), 150);
  const month = dash(env, admin.token, { period: 'month', date: '01/12/2026' }).data;
  assert.equal(month.series.length, 31);
  assert.equal(month.series.reduce((a, x) => a + x.total, 0), month.total);
  assert.equal(month.series.reduce((a, x) => a + x.complete + x.returned + x.wip, 0), month.total);
  assert.equal(month.by_coordinator.reduce((a, x) => a + x.total, 0), month.total);
  const week = dash(env, admin.token, { period: 'week', date: '12/12/2026' }).data;
  assert.equal(week.series.length, 7);
  assert.equal(week.series[0].date, '2026-12-07'); // Isnin
  assert.ok(month.by_coordinator.every((x) => typeof x.name === 'string' && x.name));
});
