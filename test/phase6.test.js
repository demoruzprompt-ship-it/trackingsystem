'use strict';
/**
 * Fasa 6 (06-IPD): KPI (S-07, F-08) dan upload Master List (F-09).
 * Mekanisme sahaja: angka MCAT/FTR sebenar bergantung pada fail Master List client (lihat docs/KPI-RECONCILIATION.md).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, addReadyUser } = require('./helpers');

function setup() {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  return { env, admin, umai };
}
const month = (env, tok, m) => env.api('kpi.month', tok, { month: m });
const row = (r, id) => r.data.rows.find((x) => x.kpi_id === id);

test('kpi.month tanpa data: semua "tiada", target dari master, jumlah weightage 5.00', () => {
  const { env, umai } = setup();
  const r = month(env, umai.token, '2026-08');
  assert.equal(r.ok, true);
  assert.equal(r.data.rows.length, 8);
  assert.equal(r.data.total_weightage, 5);
  assert.equal(r.data.score, 0);
  assert.ok(r.data.rows.every((x) => x.status === 'tiada' && x.actual === null));
  assert.equal(row(r, 'mcat').target, 90);
  assert.equal(row(r, 'maxwifi').target, null);
  assert.deepEqual(r.data.months, []);
  assert.equal(env.api('kpi.month', umai.token, { month: '2026-13' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('kpi.month', umai.token, {}).error.code, 'BAD_INPUT');
});

test('master.preview tak tulis; commit tulis auto MCAT/FTR; peratus dikira di server', () => {
  const { env, admin } = setup();
  const body = { months: [{ month: '2026-08', mcat_total: 1000, mcat_ok: 856, ftr_completed: 800, ftr_returned: 130 }] };
  const pv = env.api('master.preview', admin.token, body);
  assert.equal(pv.ok, true);
  assert.equal(pv.data.months[0].mcat, 85.6);
  assert.equal(pv.data.months[0].ftr, 86.02);
  assert.equal(pv.data.months[0].ftr_population, 930);
  assert.equal(env.table('KPI_Monthly').length, 0, 'preview tak tulis');
  const c = env.api('master.commit', admin.token, Object.assign({ file_name: 'master.xlsx' }, body));
  assert.equal(c.ok, true);
  const r = month(env, admin.token, '2026-08');
  assert.deepEqual([row(r, 'mcat').auto_value, row(r, 'mcat').status, row(r, 'mcat').population], [85.6, 'tak capai', 1000]);
  assert.deepEqual([row(r, 'ftr').auto_value, row(r, 'ftr').status], [86.02, 'tak capai']);   // sasaran FTR > 87
  assert.equal(r.data.score, 0);
  assert.deepEqual(r.data.months, ['2026-08']);
  // upload semula menggantikan nilai auto, tak gandakan row
  env.api('master.commit', admin.token, { months: [{ month: '2026-08', mcat_total: 1000, mcat_ok: 910, ftr_completed: 900, ftr_returned: 100 }] });
  assert.equal(env.table('KPI_Monthly').length, 2);
  const r2 = month(env, admin.token, '2026-08');
  assert.deepEqual([row(r2, 'mcat').status, row(r2, 'ftr').status], ['capai', 'capai']);
  assert.equal(r2.data.score, 1);
});

test('nilai manual menang atas auto dan kekal selepas Master List dimuat semula; kosongkan manual kembali ke auto', () => {
  const { env, admin } = setup();
  env.api('master.commit', admin.token, { months: [{ month: '2026-08', mcat_total: 100, mcat_ok: 80, ftr_completed: 1, ftr_returned: 1 }] });
  assert.equal(env.api('kpi.setManual', admin.token, { month: '2026-08', kpi_id: 'mcat', value: 91.5 }).ok, true);
  env.api('master.commit', admin.token, { months: [{ month: '2026-08', mcat_total: 100, mcat_ok: 70, ftr_completed: 1, ftr_returned: 1 }] });
  let m = row(month(env, admin.token, '2026-08'), 'mcat');
  assert.deepEqual([m.auto_value, m.manual_value, m.actual, m.actual_from, m.status], [70, 91.5, 91.5, 'manual', 'capai']);
  env.api('kpi.setManual', admin.token, { month: '2026-08', kpi_id: 'mcat', value: null });
  m = row(month(env, admin.token, '2026-08'), 'mcat');
  assert.deepEqual([m.actual, m.actual_from, m.status], [70, 'auto', 'tak capai']);
});

test('KPI manual: arah target (>, >=, <) dan skor berwajaran', () => {
  const { env, admin } = setup();
  const set = (id, v) => env.api('kpi.setManual', admin.token, { month: '2026-09', kpi_id: id, value: v });
  set('nps', 80);          // >= 80 capai (0.5)
  set('mwise', 80);        // > 80 tak capai (1)
  set('qa', 96);           // capai (0.5)
  set('infant_failure', 1.5); // < 2 capai (0.5)
  set('certification', 95);   // > 95 tak capai
  set('maxwifi', 99);         // tiada target -> tiada
  const r = month(env, admin.token, '2026-09');
  const st = Object.fromEntries(r.data.rows.map((x) => [x.kpi_id, x.status]));
  assert.deepEqual(st, { mcat: 'tiada', ftr: 'tiada', nps: 'capai', mwise: 'tak capai', maxwifi: 'tiada', qa: 'capai', infant_failure: 'capai', certification: 'tak capai' });
  assert.equal(r.data.score, 1.5);
  assert.equal(r.data.missing, 3);
});

test('sasaran dibekukan: ubah sasaran master tak mengubah bulan yang sudah ada rekod', () => {
  const { env, admin } = setup();
  env.api('kpi.setManual', admin.token, { month: '2026-08', kpi_id: 'qa', value: 94 });
  assert.equal(row(month(env, admin.token, '2026-08'), 'qa').status, 'tak capai');
  env.api('kpi.update', admin.token, { kpi_id: 'qa', target: 90 });
  assert.equal(row(month(env, admin.token, '2026-08'), 'qa').target, 95, 'bulan lepas kekal 95');
  assert.equal(row(month(env, admin.token, '2026-08'), 'qa').status, 'tak capai');
  assert.equal(row(month(env, admin.token, '2026-10'), 'qa').target, 90, 'bulan tanpa rekod guna sasaran semasa');
});

test('kpi.setManual dan master.* admin sahaja; validasi input', () => {
  const { env, admin, umai } = setup();
  const ok = { months: [{ month: '2026-08', mcat_total: 10, mcat_ok: 9, ftr_completed: 1, ftr_returned: 1 }] };
  assert.equal(env.api('master.preview', umai.token, ok).error.code, 'FORBIDDEN');
  assert.equal(env.api('master.commit', umai.token, ok).error.code, 'FORBIDDEN');
  assert.equal(env.api('kpi.setManual', umai.token, { month: '2026-08', kpi_id: 'qa', value: 1 }).error.code, 'FORBIDDEN');
  assert.equal(env.table('KPI_Monthly').length, 0);
  assert.equal(env.api('kpi.month', umai.token, { month: '2026-08' }).ok, true);
  const bad = (m) => env.api('master.commit', admin.token, { months: [Object.assign({}, ok.months[0], m)] }).error.code;
  assert.equal(bad({ mcat_ok: 11 }), 'BAD_INPUT');
  assert.equal(bad({ mcat_total: -1 }), 'BAD_INPUT');
  assert.equal(bad({ ftr_completed: 1.5 }), 'BAD_INPUT');
  assert.equal(bad({ ftr_returned: 'abc' }), 'BAD_INPUT');
  assert.equal(bad({ month: '08/2026' }), 'BAD_INPUT');
  assert.equal(env.api('master.commit', admin.token, { months: [] }).error.code, 'BAD_INPUT');
  assert.equal(env.api('master.commit', admin.token, { months: [ok.months[0], ok.months[0]] }).error.code, 'DUPLICATE');
  assert.equal(env.api('kpi.setManual', admin.token, { month: '2026-08', kpi_id: 'xx', value: 1 }).error.code, 'NOT_FOUND');
  assert.equal(env.api('kpi.setManual', admin.token, { month: '2026-08', kpi_id: 'qa', value: 'abc' }).error.code, 'BAD_INPUT');
  assert.equal(env.table('KPI_Monthly').length, 0, 'input tak sah tak menulis apa-apa');
});

test('sifar penyebut: auto kosong (bukan 0%), status tiada; kuantiti besar diterima', () => {
  const { env, admin } = setup();
  env.api('master.commit', admin.token, { months: [{ month: '2026-07', mcat_total: 0, mcat_ok: 0, ftr_completed: 0, ftr_returned: 0 }] });
  const r = month(env, admin.token, '2026-07');
  assert.equal(row(r, 'mcat').auto_value, null);
  assert.equal(row(r, 'mcat').status, 'tiada');
  const many = [];
  for (let i = 1; i <= 12; i++) many.push({ month: `2025-${String(i).padStart(2, '0')}`, mcat_total: 90000, mcat_ok: 80000, ftr_completed: 70000, ftr_returned: 9000 });
  assert.equal(env.api('master.commit', admin.token, { months: many }).ok, true);
  assert.equal(env.api('kpi.month', admin.token, { month: '2025-12' }).data.months.length, 13);
});

test('KPI_Monthly: bulan kekal teks "YYYY-MM" (bukan tarikh) dan audit master tiada data pelanggan', () => {
  const { env, admin } = setup();
  env.api('master.commit', admin.token, { file_name: 'master.xlsx', months: [{ month: '2026-08', mcat_total: 10, mcat_ok: 9, ftr_completed: 1, ftr_returned: 1 }] });
  const t = env.table('KPI_Monthly');
  assert.deepEqual(t.map((x) => x.month), ['2026-08', '2026-08']);
  assert.ok(env.table('AuditLog').some((a) => a.action === 'master_upload'));
});
