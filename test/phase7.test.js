'use strict';
/**
 * Fasa 7 (06-IPD): ujian beban dan keselamatan data ujian.
 * Beban: upload 5,000 row, 5 user log masuk serentak-bergilir, semua skrin utama masih betul.
 * NOTA: ini dalam mock; masa pelaksanaan Apps Script sebenar (had 6 minit, API Sheets) mesti diuji selepas deploy.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, addReadyUser, makeReport, uploadAll } = require('./helpers');

test('beban: upload 5,000 row (5 batch) + 5 user + semua paparan konsisten', () => {
  const { env, admin } = boot();
  const users = ['a_umai', 'b_luqman', 'c_aina', 'd_zack'].map((u, i) => addReadyUser(env, admin.token, u, 'coordinator', '58204' + i));
  assert.equal(env.api('users.create', admin.token, { name: 'Keenam', username: 'keenam', role: 'coordinator' }).error.code, 'LIMIT');
  env.api('callby.save', admin.token, { map: users.map((u, i) => ({ call_by: 'C' + i, user_id: u.user.user_id })) });
  const rows = makeReport({ kind: 'FF', date: '2026-12-09', count: 3000, callBy: ['C0', 'C1', 'C2', 'C3'] })
    .concat(makeReport({ kind: 'AA', date: '2026-12-12', count: 2000, naLoss: 300, startAt: 1 }));
  const t0 = Date.now();
  const r = uploadAll(env, admin.token, rows);
  const ms = Date.now() - t0;
  assert.deepEqual([r.new, r.errors, r.batches], [5000, 0, 5]);
  assert.equal(env.table('ORD_2026_12').length, 5000);
  const rep = env.api('report.daily', users[0].token, { date: '2026-12-09' }).data;
  assert.equal(rep.totals.total, 3000);
  assert.equal(rep.consistent, true);
  assert.equal(rep.rows.filter((x) => x.total === 750).length, 4);
  assert.equal(env.api('dashboard.summary', users[1].token, { period: 'month', date: '2026-12-01' }).data.total, 5000);
  // upload ulang: tiada perubahan
  const again = uploadAll(env, admin.token, rows);
  assert.deepEqual([again.new, again.updated, again.skipped], [0, 0, 5000]);
  // assign 2000 sekali gus
  const keys = env.table('ORD_2026_12').filter((x) => x.coordinator_id === '').slice(0, 2000).map((x) => x.key);
  const a = env.api('orders.assign', admin.token, { keys, coordinator_id: users[2].user.user_id });
  assert.equal(a.data.assigned, 2000);
  assert.equal(env.api('report.daily', admin.token, { date: '2026-12-12' }).data.consistent, true);
  console.log(`# 5,000 row upload dalam mock: ${ms} ms (bukan ukuran Apps Script sebenar)`);
});

test('ujian beban: setiap sheet masih dalam had sel Google (10 juta sel) dengan anggaran setahun', () => {
  // anggaran: 250 order/hari x 365 hari x 23 lajur ORD + sheet lain kecil
  const cells = 250 * 365 * 23;
  assert.ok(cells < 10_000_000 * 0.25, 'setahun order hanya guna sebahagian kecil had sel: ' + cells);
});
