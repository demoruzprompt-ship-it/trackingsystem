'use strict';
const { createEnv } = require('./gas-mock');

const ADMIN_PIN = '731946';

function serialOf(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

function dmy(ymd) {
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Jana row report seperti yang dihantar browser (nama field kanonik).
 * kind: 'FF' | 'AA'. date: 'YYYY-MM-DD'.
 * AA: `naLoss` row dengan WOT "NA-LOSS" (order id berbeza); selebihnya WOT unik.
 * status: bilangan Complete/Return/WIP (jumlah mesti = count).
 */
function makeReport({ kind, date, count, naLoss = 0, complete, ret, wip, callBy, dateStyle = 'text', startAt = 1 }) {
  const rows = [];
  const total = count;
  const nC = complete !== undefined ? complete : Math.round(total * 0.8);
  const nR = ret !== undefined ? ret : Math.round(total * 0.1);
  const nW = wip !== undefined ? wip : total - nC - nR;
  if (nC + nR + nW !== total) throw new Error('status tak sepadan dengan count');
  const FF_TYPES = ['New Registration', 'Relocation', 'Service Request'];
  for (let i = 0; i < total; i++) {
    let status;
    if (i < nC) status = i % 3 === 0 ? 'Completed' : 'Completed - Verified';
    else if (i < nC + nR) status = 'Return - Customer Not Ready';
    else status = i % 2 ? 'Work In Progress' : 'Pending Customer';
    const seq = startAt + i;
    const isNA = kind === 'AA' && i >= total - naLoss;
    rows.push({
      n: i + 2,
      wot: isNA ? 'NA-LOSS' : `${kind}WOT${String(seq).padStart(6, '0')}`,
      order_id: `${kind}-${String(900000 + seq)}`,
      date: dateStyle === 'serial' ? serialOf(date) : dmy(date),
      time: i % 2 ? '9AM - 12PM' : '1PM - 5PM',
      isp_name: 'ISP-A',
      order_type: kind === 'AA' ? 'FTTX Assurance' : FF_TYPES[i % FF_TYPES.length],
      sub_order_type: i % 10 === 0 ? 'Device Delivery' : 'Standard',
      customer_type: i % 2 ? 'Residential' : 'SME',
      state: 'Selangor',
      zone: 'Z' + (1 + (i % 4)),
      address: `No ${i + 1}, Jalan Contoh ${i % 7}, Shah Alam`,
      maxpert: 'MAXPERT ' + (i % 5),
      status_raw: status,
      return_reason: status.startsWith('Return') ? 'Customer tiada di rumah' : '',
      call_by: callBy ? callBy[i % callBy.length] : ''
    });
  }
  return rows;
}

function boot(opts) {
  const env = createEnv(opts);
  const { adminPin } = env.setup();
  const l = env.api('auth.login', undefined, { username: 'admin', pin: adminPin });
  if (!l.ok) throw new Error('login admin gagal: ' + JSON.stringify(l));
  const c = env.api('auth.changePin', l.data.token, { old_pin: adminPin, new_pin: ADMIN_PIN });
  if (!c.ok) throw new Error('tukar PIN admin gagal: ' + JSON.stringify(c));
  return { env, admin: { token: c.data.token, pin: ADMIN_PIN, user: c.data.user } };
}

/** Cipta user sebagai admin, login dengan PIN sementara dan tukar PIN. Pulang token sedia guna. */
function addReadyUser(env, adminToken, username, role = 'coordinator', newPin = '582047') {
  const r = env.api('users.create', adminToken, { name: username.toUpperCase(), username, role });
  if (!r.ok) throw new Error('cipta user gagal: ' + JSON.stringify(r));
  const l = env.api('auth.login', undefined, { username, pin: r.data.temp_pin });
  const c = env.api('auth.changePin', l.data.token, { old_pin: r.data.temp_pin, new_pin: newPin });
  if (!c.ok) throw new Error('tukar PIN gagal: ' + JSON.stringify(c));
  return { token: c.data.token, pin: newPin, user: c.data.user, tempPin: r.data.temp_pin };
}

/** Hantar report dalam batch 1,000 macam browser. */
function uploadAll(env, token, rows, { overwrite = false, commit = true, file = 'test.xlsx' } = {}) {
  const agg = { received: 0, blank: 0, new: 0, updated: 0, skipped: 0, moved: 0, errors: 0, error_details: [], batches: 0 };
  for (let i = 0; i < rows.length; i += 1000) {
    const r = env.api(commit ? 'upload.commit' : 'upload.preview', token,
      { type: 'full', rows: rows.slice(i, i + 1000), overwrite, file_name: file, batch: i / 1000 + 1, batches: Math.ceil(rows.length / 1000) });
    if (!r.ok) throw new Error('upload gagal: ' + JSON.stringify(r.error));
    ['received', 'blank', 'new', 'updated', 'skipped', 'moved', 'errors'].forEach((k) => { agg[k] += r.data[k]; });
    agg.error_details.push(...r.data.error_details);
    agg.batches++;
  }
  return agg;
}

module.exports = { boot, addReadyUser, makeReport, uploadAll, serialOf, dmy, ADMIN_PIN };
