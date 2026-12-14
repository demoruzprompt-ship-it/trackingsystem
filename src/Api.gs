/**
 * Api.gs: pintu masuk web app dan penghantar (dispatcher) API.
 *
 * SEMUA tindakan lalu api(). Setiap tindakan didaftar dalam ACTIONS_ dengan role yang
 * dibenarkan. Token dan role disemak DI SERVER pada setiap panggilan, jadi R-02 tak boleh
 * buat tindakan admin walaupun panggil google.script.run.api(...) terus tanpa UI.
 *
 * Peraturan: tindakan baru WAJIB didaftar di sini dengan `roles` eksplisit.
 */

const ALL_ROLES_ = ['admin', 'coordinator'];
const ADMIN_ONLY_ = ['admin'];

// Fungsi pembungkus (lazy) supaya tak bergantung pada urutan load fail.
function actions_() {
  return {
    // auth: login tak perlukan token
    'auth.login':      { auth: false, write: true, fn: function (c, p) { return authLogin_(c, p); } },
    'auth.logout':     { roles: ALL_ROLES_, allowPinChange: true, fn: function (c, p) { return authLogout_(c, p); } },
    'auth.me':         { roles: ALL_ROLES_, allowPinChange: true, fn: function (c, p) { return authMe_(c, p); } },
    'auth.changePin':  { roles: ALL_ROLES_, allowPinChange: true, write: true, fn: function (c, p) { return authChangePin_(c, p); } },
    // F-10 Setting (tulis = R-01 sahaja). KPI baca = semua role (BSD Access Control).
    'users.list':      { roles: ADMIN_ONLY_, fn: function (c, p) { return usersList_(c, p); } },
    'users.create':    { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return usersCreate_(c, p); } },
    'users.update':    { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return usersUpdate_(c, p); } },
    'users.resetPin':  { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return usersResetPin_(c, p); } },
    'kpi.list':        { roles: ALL_ROLES_, fn: function (c, p) { return kpiList_(c, p); } },
    'kpi.update':      { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return kpiUpdate_(c, p); } },
    'statusmap.list':  { roles: ADMIN_ONLY_, fn: function (c, p) { return statusMapList_(c, p); } },
    'statusmap.save':  { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return statusMapSave_(c, p); } },
    // F-02 Upload full report (R-01 dan R-02). Master List = R-01 sahaja (Fasa 6).
    'upload.preview':  { roles: ALL_ROLES_, fn: function (c, p) { return uploadPreview_(c, p); } },
    'upload.commit':   { roles: ALL_ROLES_, write: true, fn: function (c, p) { return uploadCommit_(c, p); } },
    // F-03/F-04 Order: lihat semua, tambah, edit (R-02 milik sendiri sahaja, disemak di server), assign = admin
    'orders.list':     { roles: ALL_ROLES_, fn: function (c, p) { return ordersList_(c, p); } },
    'orders.create':   { roles: ALL_ROLES_, write: true, fn: function (c, p) { return ordersCreate_(c, p); } },
    'orders.update':   { roles: ALL_ROLES_, write: true, fn: function (c, p) { return ordersUpdate_(c, p); } },
    'orders.assign':   { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return ordersAssign_(c, p); } },
    'users.directory': { roles: ALL_ROLES_, fn: function (c, p) { return usersDirectory_(c, p); } },
    'callby.list':     { roles: ADMIN_ONLY_, fn: function (c, p) { return callByList_(c, p); } },
    'callby.save':     { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return callBySave_(c, p); } },
    // F-05/F-06 Dashboard dan report harian
    'dashboard.summary': { roles: ALL_ROLES_, fn: function (c, p) { return dashboardSummary_(c, p); } },
    'report.daily':    { roles: ALL_ROLES_, fn: function (c, p) { return reportDaily_(c, p); } },
    // F-07 Device
    'devices.list':    { roles: ALL_ROLES_, fn: function (c, p) { return devicesList_(c, p); } },
    'devices.create':  { roles: ALL_ROLES_, write: true, fn: function (c, p) { return devicesCreate_(c, p); } },
    'devices.update':  { roles: ALL_ROLES_, write: true, fn: function (c, p) { return devicesUpdate_(c, p); } },
    // F-08/F-09 KPI: baca = semua; tulis dan Master List = admin
    'kpi.month':       { roles: ALL_ROLES_, fn: function (c, p) { return kpiMonth_(c, p); } },
    'kpi.setManual':   { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return kpiSetManual_(c, p); } },
    'master.preview':  { roles: ADMIN_ONLY_, fn: function (c, p) { return masterPreview_(c, p); } },
    'master.commit':   { roles: ADMIN_ONLY_, write: true, fn: function (c, p) { return masterCommit_(c, p); } }
  };
}

function api(action, token, payload) {
  try {
    const table = actions_();
    const name = typeof action === 'string' ? action : '';
    if (!Object.prototype.hasOwnProperty.call(table, name)) {
      throw fail_('BAD_REQUEST', 'Tindakan tak dikenali.');
    }
    const def = table[name];
    const p = (payload && typeof payload === 'object' && !Array.isArray(payload)) ? payload : {};
    const ctx = { user: null, token: token, action: name };

    if (def.auth !== false) {
      ctx.user = authenticate_(token);
      if (def.roles.indexOf(ctx.user.role) < 0) {
        audit_(ctx.user.user_id, 'ditolak', name + ' (role ' + ctx.user.role + ')');
        throw fail_('FORBIDDEN', 'Anda tiada kebenaran untuk tindakan ini.');
      }
      if (ctx.user.must_change_pin && !def.allowPinChange) {
        throw fail_('PIN_CHANGE_REQUIRED', 'Sila tukar PIN sementara dahulu.');
      }
    }
    const data = def.write ? withLock_(function () {
      // Selepas dapat lock, baca semula user supaya keputusan auth tak lapuk.
      if (def.auth !== false) ctx.user = authenticate_(token);
      return def.fn(ctx, p);
    }) : def.fn(ctx, p);
    return { ok: true, data: data };
  } catch (e) {
    if (e instanceof AppError_) return { ok: false, error: { code: e.code, message: e.message } };
    Logger.log('api ralat [' + action + ']: ' + (e && e.stack ? e.stack : e));
    return { ok: false, error: { code: 'SERVER', message: 'Ralat sistem. Cuba lagi; kalau berulang, hubungi admin.' } };
  }
}

const MAX_BODY_ = 4 * 1024 * 1024; // had badan permintaan POST (batch 1,000 row ~ <1 MB)

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Pintu API untuk frontend di GitHub Pages (atau mana-mana origin): POST teks JSON
 * {action, token, payload} ke URL /exec. Semua semakan (token, role, lock) dalam api() yang sama
 * seperti google.script.run. Tiada cookie digunakan, jadi tiada risiko CSRF; token ada dalam badan.
 * Frontend hantar Content-Type: text/plain supaya browser tak buat CORS preflight.
 */
function doPost(e) {
  const bad = { ok: false, error: { code: 'BAD_REQUEST', message: 'Permintaan tak sah.' } };
  const raw = e && e.postData && e.postData.contents;
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_BODY_) return jsonOut_(bad);
  let body;
  try { body = JSON.parse(raw); } catch (err) { return jsonOut_(bad); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return jsonOut_(bad);
  return jsonOut_(api(body.action, body.token, body.payload));
}

function doGet(e) {
  // ?ping=1: semakan URL deployment untuk frontend luar (tiada data)
  if (e && e.parameter && e.parameter.ping === '1') return jsonOut_({ ok: true, data: { app: 'order-kpi-dashboard', version: VERSION_ } });
  const t = HtmlService.createTemplateFromFile('Index');
  t.version = VERSION_;
  return t.evaluate()
    .setTitle('Order & KPI Dashboard')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Dipakai oleh template Index (di server, bukan google.script.run). */
function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}
