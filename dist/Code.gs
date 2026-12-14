// ===================== Config.gs =====================
/**
 * Order & KPI Dashboard
 * Config.gs: konstanta sahaja.
 *
 * PERATURAN PROJEK (penting untuk Apps Script):
 * 1. Fungsi top-level yang TIDAK berakhir dengan "_" boleh dipanggil sesiapa melalui
 *    google.script.run (web app "Anyone"). Sebab tu semua helper berakhir "_".
 *    Fungsi awam yang dibenarkan hanya: doGet, api, setupSystem, purgeOldAddresses,
 *    resetAdminPin. Test (test/exposure.test.js) gagal kalau ada fungsi awam lain.
 * 2. Jangan panggil fungsi dari fail lain di top-level. Urutan load fail tak dijamin.
 *    Konstanta di sini hanya literal.
 */

const VERSION_ = '0.7.0 (Fasa 0-7)';
const TZ_ = 'Asia/Kuala_Lumpur';
const TZ_OFFSET_MS_ = 8 * 3600 * 1000; // Malaysia tiada DST

const ROLE_ = { ADMIN: 'admin', COORD: 'coordinator' };
const ROLE_LABEL_ = { admin: 'Admin (R-01)', coordinator: 'Coordinator (R-02)' };

const LIMITS_ = {
  MAX_USERS: 5,                // PRD: maksimum 5 user (aktif)
  PIN_MIN: 6,                  // TRD: PIN min 6 digit
  PIN_MAX: 12,
  LOCK_AFTER: 5,               // PRD F-01
  LOCK_MINUTES: 15,
  TOKEN_TTL_S: 21600,          // 6 jam, had maksimum CacheService
  BATCH_MAX: 1000,             // TRD: 1,000 row setiap batch
  ADDRESS_RETENTION_DAYS: 90,  // PRD andaian 2
  DATE_BACK_DAYS: 400,         // tarikh order di luar julat ini ditolak (elak tab sampah)
  DATE_FWD_DAYS: 120,
  CELL_MAX: 500,
  ERROR_DETAIL_MAX: 50,
  LOCK_WAIT_MS: 30000
};

const TAB_ = {
  USERS: 'Users',
  DAILY: 'DailySummary',
  DEVICES: 'Devices',
  KPI_MASTER: 'KPI_Master',
  KPI_MONTHLY: 'KPI_Monthly',
  STATUS_MAP: 'StatusMap',
  AUDIT: 'AuditLog',
  CALLBY: 'CallByMap',
  ORD_PREFIX: 'ORD_'
};

// Header tab ikut 05-BSD.md. Tambahan kecil di luar BSD ditanda "(+)":
//  Users.must_change_pin (+): paksa tukar PIN sementara
//  ORD.call_by (+): simpan nilai CALL BY untuk dipetakan ke user di Fasa 3
const HEADERS_ = {
  Users: ['user_id', 'name', 'username', 'role', 'pin_hash', 'salt', 'active', 'failed_count', 'locked_until', 'must_change_pin'],
  ORD: ['key', 'wot', 'order_id', 'date', 'time', 'isp_name', 'order_type', 'sub_order_type', 'customer_type',
    'category', 'state', 'zone', 'address', 'maxpert', 'status_raw', 'status', 'return_reason', 'call_by',
    'coordinator_id', 'source', 'edited_fields', 'updated_at', 'updated_by'],
  DailySummary: ['date', 'coordinator_id', 'category', 'total', 'complete', 'returned', 'wip'],
  Devices: ['device_id', 'order_key', 'wot', 'device_type', 'coordinator_id', 'start_date', 'status', 'done_date', 'note'],
  KPI_Master: ['kpi_id', 'name', 'target', 'direction', 'weightage', 'source', 'active'],
  KPI_Monthly: ['month', 'kpi_id', 'target', 'auto_value', 'manual_value', 'population', 'updated_at'],
  StatusMap: ['prefix', 'status'],
  AuditLog: ['time', 'user_id', 'action', 'detail'],
  CallByMap: ['call_by', 'user_id'] // (+) pemetaan CALL BY -> user (Fasa 3)
};

const STATUS_VALUES_ = ['Complete', 'Return', 'WIP'];

// Seed StatusMap (05-BSD.md: completed, return, work in progress). Selain ini = WIP.
const STATUS_MAP_SEED_ = [
  ['completed', 'Complete'],
  ['return', 'Return'],
  ['work in progress', 'WIP']
];

// Seed 8 KPI ikut 01-PRD.md. target kosong = belum diberi (Max-WiFi).
// weightage dalam mata peratus (0.5 = 0.50%). direction: '>' '>=' '<' '<='.
// NPS "80" tiada arah dalam PRD: diandaikan '>=' (sahkan dengan client).
const KPI_SEED_ = [
  ['mcat', 'MCAT', 90, '>', 0.5, 'auto', true],
  ['ftr', 'FTR', 87, '>', 0.5, 'auto', true],
  ['nps', 'NPS', 80, '>=', 0.5, 'manual', true],
  ['mwise', 'MWise', 80, '>', 1, 'manual', true],
  ['maxwifi', 'Max-WiFi', '', '>', 1.25, 'manual', true],
  ['qa', 'Quality Assurance', 95, '>', 0.5, 'manual', true],
  ['infant_failure', 'Infant Failure', 2, '<', 0.5, 'manual', true],
  ['certification', 'Certification', 95, '>', 0.25, 'manual', true]
];
const KPI_DIRECTIONS_ = ['>', '>=', '<', '<='];

// Peta field laporan (hantar dari browser) -> had panjang. Selain senarai ini DIBUANG di server.
const REPORT_FIELDS_ = ['wot', 'order_id', 'date', 'time', 'isp_name', 'order_type', 'sub_order_type',
  'customer_type', 'state', 'zone', 'address', 'maxpert', 'status_raw', 'return_reason', 'call_by'];

// AA = order type ini (PRD Peraturan kiraan). FF = selain itu.
const AA_ORDER_TYPE_ = 'FTTX ASSURANCE';

// Fasa 3: medan yang boleh diedit manual (kunci WOT/ORDER ID tak boleh diubah)
const EDITABLE_ = ['date', 'time', 'isp_name', 'order_type', 'sub_order_type', 'customer_type', 'state', 'zone',
  'address', 'maxpert', 'status_raw', 'return_reason', 'call_by', 'status'];
const ORDER_PAGE_SIZE_ = 50;
const ORDER_RANGE_MAX_DAYS_ = 93;
const ASSIGN_MAX_ = 2000;

// Fasa 5: device
const DEVICE_TYPES_ = ['Router', 'Modem', 'SIM card', 'Dongle'];
const DEVICE_STATUS_ = ['Belum bagi', 'Dah bagi', 'Batal'];
const DEVICE_OVERDUE_DAYS_ = 7;                          // DBD: lebih 7 hari = merah
const DEVICE_SUBTYPES_ = ['device delivery', 'loaner dongle']; // BSD: sub order type mengandungi ini

// Fasa 6: KPI. MCAT dan FTR hanya untuk order type ini (PRD).
const KPI_SCOPE_TYPES_ = ['FTTX ASSURANCE', 'NEW REGISTRATION', 'RELOCATION'];

// ===================== Util.gs =====================
/**
 * Util.gs: helper umum. Semua dalaman (akhiran "_").
 */

class AppError_ extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function fail_(code, message) {
  return new AppError_(code, message);
}

/* ---------- Masa (Asia/Kuala_Lumpur, UTC+8 tetap) ---------- */

function nowMs_() {
  return Date.now();
}

/** ms -> 'YYYY-MM-DD' ikut waktu Malaysia */
function klDate_(ms) {
  return new Date(ms + TZ_OFFSET_MS_).toISOString().slice(0, 10);
}

function todayKl_() {
  return klDate_(nowMs_());
}

/** ms -> '2026-12-13T10:15:00+08:00' */
function isoKl_(ms) {
  return new Date(ms + TZ_OFFSET_MS_).toISOString().slice(0, 19) + '+08:00';
}

function nowIso_() {
  return isoKl_(nowMs_());
}

function parseIso_(s) {
  if (!s) return NaN;
  const t = Date.parse(String(s));
  return isNaN(t) ? NaN : t;
}

function ymdToUtcMs_(ymd) {
  const p = String(ymd).split('-');
  return Date.UTC(+p[0], +p[1] - 1, +p[2]);
}

function addDays_(ymd, n) {
  return new Date(ymdToUtcMs_(ymd) + n * 86400000).toISOString().slice(0, 10);
}

function monthOf_(ymd) {
  return String(ymd).slice(0, 7); // 'YYYY-MM'
}

function ordTabName_(ymd) {
  return TAB_.ORD_PREFIX + monthOf_(ymd).replace('-', '_');
}

/**
 * Terima tarikh dalam pelbagai bentuk dan pulangkan 'YYYY-MM-DD', atau null kalau tak sah.
 * Sentiasa baca DD/MM/YYYY (tak pernah MM/DD). Nombor = serial Excel.
 */
function parseDateInput_(v) {
  if (v === null || v === undefined || v === '') return null;
  let y, m, d;
  if (typeof v === 'number') {
    if (!isFinite(v) || v < 20000 || v > 80000) return null; // ~1954 hingga ~2119
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    y = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate();
  } else if (typeof v === 'string') {
    const s = v.trim();
    let mt;
    if ((mt = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})(?:[ T,].*)?$/.exec(s))) {
      d = +mt[1]; m = +mt[2]; y = +mt[3];
      if (mt[3].length === 2) y += 2000;
    } else if ((mt = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/.exec(s))) {
      y = +mt[1]; m = +mt[2]; d = +mt[3];
    } else if ((mt = /^(\d{1,2})[ \-]([A-Za-z]{3})[A-Za-z]*[ \-,]+(\d{4})$/.exec(s))) {
      const idx = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(mt[2].toLowerCase());
      if (idx < 0) return null;
      d = +mt[1]; m = idx + 1; y = +mt[3];
    } else if (/^\d{5}(\.\d+)?$/.test(s)) {
      return parseDateInput_(parseFloat(s));
    } else {
      return null;
    }
  } else {
    return null;
  }
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const chk = new Date(Date.UTC(y, m - 1, d));
  if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) return null; // 31/02
  return chk.toISOString().slice(0, 10);
}

/** Masa: pecahan hari Excel (0..1) -> 'HH:MM'; selain itu teks asal. */
function normTime_(v) {
  if (typeof v === 'number' && v >= 0 && v < 1) {
    const mins = Math.round(v * 1440);
    const h = Math.floor(mins / 60) % 24, mi = mins % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
  }
  return cleanStr_(v, 60);
}

/* ---------- Teks & sanitasi ---------- */

/** Apa-apa -> string ringkas (trim, buang control char, had panjang). */
function cleanStr_(v, max) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') v = isFinite(v) ? String(v) : '';
  else if (typeof v === 'boolean') return '';
  else if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  v = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ').replace(/[\t\r\n]+/g, ' ').trim();
  const cap = max || LIMITS_.CELL_MAX;
  return v.length > cap ? v.slice(0, cap) : v;
}

/**
 * Elak formula injection: nilai yang bermula = + - @ diawali petik tunggal.
 * Idempotent: nilai yang sudah diawali ' tak diubah lagi.
 */
function sanitizeCell_(v) {
  if (typeof v !== 'string' || v === '') return v;
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function isTrue_(v) {
  return v === true || String(v).toLowerCase() === 'true';
}

/* ---------- Crypto ---------- */

function bytesToHex_(bytes) {
  // computeDigest/HMAC pulang byte bertanda (-128..127): mesti & 0xff
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0xff;
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

function sha256Hex_(str) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8));
}

function hmacHex_(message, key) {
  return bytesToHex_(Utilities.computeHmacSha256Signature(message, key));
}

function timingSafeEqual_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function randomHex_(nUuids) {
  let s = '';
  for (let i = 0; i < nUuids; i++) s += Utilities.getUuid().replace(/-/g, '');
  return s;
}

/** PIN sementara 6 digit yang lulus polisi. */
function randomPin_() {
  for (let i = 0; i < 50; i++) {
    const n = parseInt(randomHex_(1).slice(0, 8), 16) % 1000000;
    const pin = ('000000' + n).slice(-6);
    if (pinPolicyError_(pin) === null) return pin;
  }
  return '482915';
}

/** Pulang mesej ralat, atau null kalau PIN lulus. */
function pinPolicyError_(pin) {
  if (typeof pin !== 'string') return 'PIN tak sah.';
  if (!/^\d+$/.test(pin)) return 'PIN mesti nombor sahaja.';
  if (pin.length < LIMITS_.PIN_MIN || pin.length > LIMITS_.PIN_MAX) {
    return 'PIN mesti ' + LIMITS_.PIN_MIN + ' hingga ' + LIMITS_.PIN_MAX + ' digit.';
  }
  if (/^(\d)\1+$/.test(pin)) return 'PIN terlalu mudah (digit sama semua).';
  const seq = '01234567890123456789', rev = '98765432109876543210';
  if (seq.indexOf(pin) >= 0 || rev.indexOf(pin) >= 0) return 'PIN terlalu mudah (nombor berturutan).';
  return null;
}

// ===================== Db.gs =====================
/**
 * Db.gs: akses Google Sheet (database).
 *
 * Semua tab data ditetapkan format "teks biasa" (@) SEBELUM nilai ditulis. Ini penting:
 *  - setValues() menganggap nilai macam kita taip sendiri. Tanpa format teks, "=HYPERLINK(..)"
 *    jadi formula, "0123" hilang sifar depan, hash hex "12e45..." jadi nombor.
 */

let ssMemo_ = null;

function ss_() {
  if (ssMemo_) return ssMemo_;
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  if (!id) throw fail_('NOT_SETUP', 'Sistem belum disediakan. Run setupSystem() dahulu.');
  ssMemo_ = SpreadsheetApp.openById(id);
  return ssMemo_;
}

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw fail_('NOT_SETUP', 'Tab ' + name + ' tiada. Run setupSystem() dahulu.');
  return sh;
}

/**
 * Cipta tab kalau belum ada (skip kalau wujud). textCols: array nombor lajur (1-based)
 * yang diformat teks, atau 'all'.
 */
function ensureSheet_(ss, name, headers, textCols) {
  let sh = ss.getSheetByName(name);
  let created = false;
  if (!sh) {
    sh = ss.insertSheet(name);
    created = true;
  }
  if (sh.getMaxColumns() < headers.length) {
    sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  }
  if (created || sh.getLastRow() === 0) {
    const cols = textCols === 'all' ? headers.map(function (_, i) { return i + 1; }) : (textCols || []);
    cols.forEach(function (c) {
      sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@');
    });
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return { sheet: sh, created: created };
}

/** Baca semua row data (tanpa header) sebagai array 2D. */
function readTable_(sh, ncols) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, ncols).getValues();
}

function ensureRows_(sh, needRows) {
  const max = sh.getMaxRows();
  if (max < needRows) sh.insertRowsAfter(max, needRows - max);
}

/**
 * Tulis seluruh blok data (row 2 ke bawah) dalam SATU panggilan. Row lama yang lebih
 * (prevCount > rows.length) dikosongkan. Tulis blok penuh jauh lebih laju daripada
 * kemas kini row demi row.
 */
function writeBlock_(sh, rows, ncols, prevCount, textCols) {
  ensureRows_(sh, rows.length + 1);
  if (rows.length) {
    const rg = sh.getRange(2, 1, rows.length, ncols);
    if (textCols) {
      // hanya lajur teks diformat "@" (lajur nombor kekal nombor)
      textCols.forEach(function (c) { sh.getRange(2, c, rows.length, 1).setNumberFormat('@'); });
    } else {
      rg.setNumberFormat('@');
    }
    rg.setValues(rows);
  }
  if (prevCount > rows.length) {
    sh.getRange(2 + rows.length, 1, prevCount - rows.length, ncols).clearContent();
  }
}

/** Tambah row di hujung (format teks dahulu, kemudian nilai). */
function appendTextRows_(sh, rows, ncols) {
  if (!rows.length) return;
  const start = Math.max(sh.getLastRow(), 1) + 1;
  ensureRows_(sh, start + rows.length - 1);
  const rg = sh.getRange(start, 1, rows.length, ncols);
  rg.setNumberFormat('@');
  rg.setValues(rows);
}

/** AuditLog: tak pernah simpan PIN/hash. Butiran dipotong 1000 aksara. */
function audit_(userId, action, detail) {
  try {
    const d = typeof detail === 'string' ? detail : JSON.stringify(detail === undefined ? '' : detail);
    appendTextRows_(sheet_(TAB_.AUDIT), [[
      nowIso_(),
      sanitizeCell_(cleanStr_(userId, 50)),
      sanitizeCell_(cleanStr_(action, 60)),
      sanitizeCell_(cleanStr_(d, 1000))
    ]], HEADERS_.AuditLog.length);
  } catch (e) {
    Logger.log('audit gagal: ' + e);
  }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LIMITS_.LOCK_WAIT_MS)) {
    throw fail_('BUSY', 'Sistem sibuk (ada orang lain sedang simpan). Cuba lagi sebentar.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ===================== Auth.gs =====================
/**
 * Auth.gs: login, token, lockout, tukar PIN. (F-01, S-01)
 *
 * - PIN disimpan sebagai HMAC-SHA256(salt:pin, pepper). Salt ada dalam sheet, pepper dalam
 *   Script Properties (tak dalam sheet), jadi kalau sheet bocor sahaja, PIN 6 digit
 *   tak boleh di-brute-force offline. Tiada PIN dalam log.
 * - Token rawak 256-bit, disimpan di CacheService (6 jam) dengan kunci = SHA-256(token).
 *   Token terikat pada cap jari hash PIN: tukar/reset PIN membatalkan semua token lama.
 * - Setiap request semak semula user dalam sheet (aktif? role?), jadi nyahaktif user
 *   berkuat kuasa serta-merta.
 */

const GENERIC_BAD_LOGIN_ = 'Username atau PIN salah.';

/* ---------- Users sheet ---------- */

function userFromRow_(r, rowNum) {
  const u = { _row: rowNum };
  HEADERS_.Users.forEach(function (h, i) { u[h] = r[i]; });
  ['user_id', 'name', 'username', 'role', 'pin_hash', 'salt', 'locked_until'].forEach(function (k) {
    u[k] = u[k] === null || u[k] === undefined ? '' : String(u[k]);
  });
  u.active = isTrue_(u.active);
  u.must_change_pin = isTrue_(u.must_change_pin);
  u.failed_count = Number(u.failed_count) || 0;
  return u;
}

function usersRead_() {
  const rows = readTable_(sheet_(TAB_.USERS), HEADERS_.Users.length);
  const out = [];
  rows.forEach(function (r, i) {
    const u = userFromRow_(r, i + 2);
    if (u.user_id) out.push(u);
  });
  return out;
}

function userToRow_(u) {
  return HEADERS_.Users.map(function (h) { return u[h]; });
}

function userSave_(u) {
  const sh = sheet_(TAB_.USERS);
  const n = HEADERS_.Users.length;
  if (!u._row) {
    u._row = Math.max(sh.getLastRow(), 1) + 1;
    ensureRows_(sh, u._row);
  }
  sh.getRange(u._row, 1, 1, n).setValues([userToRow_(u)]);
}

/** Paparan selamat untuk client: tiada hash/salt. */
function publicUser_(u) {
  const lockedUntil = parseIso_(u.locked_until);
  return {
    user_id: u.user_id,
    name: u.name,
    username: u.username,
    role: u.role,
    active: u.active,
    must_change_pin: u.must_change_pin,
    locked: !isNaN(lockedUntil) && lockedUntil > nowMs_()
  };
}

/* ---------- PIN ---------- */

function pepper_() {
  const p = PropertiesService.getScriptProperties().getProperty('PEPPER');
  if (!p) throw fail_('NOT_SETUP', 'Konfigurasi keselamatan hilang. Run resetAdminPin() daripada Apps Script editor.');
  return p;
}

function hashPin_(pin, salt) {
  return hmacHex_(salt + ':' + pin, pepper_());
}

function setUserPin_(u, pin, mustChange) {
  u.salt = randomHex_(1);
  u.pin_hash = hashPin_(pin, u.salt);
  u.failed_count = 0;
  u.locked_until = '';
  u.must_change_pin = !!mustChange;
}

/**
 * Semak PIN dengan lockout. Dipakai oleh login DAN tukar PIN (supaya token curi tak boleh
 * brute-force PIN lama melalui tukar PIN). Pulang 'ok' atau lempar ralat.
 */
function verifyPinWithLockout_(u, pin) {
  const now = nowMs_();
  const lockedUntil = parseIso_(u.locked_until);
  if (!isNaN(lockedUntil) && lockedUntil > now) {
    throw fail_('LOCKED', 'Akaun dikunci. Cuba lagi dalam ' + Math.ceil((lockedUntil - now) / 60000) + ' minit.');
  }
  if (timingSafeEqual_(hashPin_(pin, u.salt), u.pin_hash)) {
    if (u.failed_count || u.locked_until) {
      u.failed_count = 0;
      u.locked_until = '';
      userSave_(u);
    }
    return 'ok';
  }
  u.failed_count += 1;
  if (u.failed_count >= LIMITS_.LOCK_AFTER) {
    u.failed_count = 0;
    u.locked_until = isoKl_(now + LIMITS_.LOCK_MINUTES * 60000);
    userSave_(u);
    audit_(u.user_id, 'lockout', 'dikunci ' + LIMITS_.LOCK_MINUTES + ' minit');
    throw fail_('LOCKED', 'PIN salah ' + LIMITS_.LOCK_AFTER + ' kali. Akaun dikunci ' + LIMITS_.LOCK_MINUTES + ' minit.');
  }
  userSave_(u);
  audit_(u.user_id, 'pin_salah', 'gagal ke-' + u.failed_count);
  throw fail_('BAD_CREDENTIALS', 'PIN salah. Baki cubaan: ' + (LIMITS_.LOCK_AFTER - u.failed_count) + '.');
}

/* ---------- Token ---------- */

function tokenKey_(token) {
  return 'tok_' + sha256Hex_(token);
}

function issueToken_(u) {
  const token = randomHex_(2); // 64 hex = 256 bit
  CacheService.getScriptCache().put(
    tokenKey_(token),
    JSON.stringify({ uid: u.user_id, pf: u.pin_hash.slice(0, 16) }),
    LIMITS_.TOKEN_TTL_S
  );
  return token;
}

function revokeToken_(token) {
  if (typeof token === 'string' && /^[0-9a-f]{64}$/.test(token)) {
    CacheService.getScriptCache().remove(tokenKey_(token));
  }
}

/** Sahkan token dan pulang user semasa (dibaca semula dari sheet). */
function authenticate_(token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) {
    throw fail_('UNAUTHENTICATED', 'Sila login.');
  }
  const raw = CacheService.getScriptCache().get(tokenKey_(token));
  if (!raw) throw fail_('SESSION_EXPIRED', 'Sesi tamat. Sila login semula.');
  let sess;
  try { sess = JSON.parse(raw); } catch (e) { sess = null; }
  if (!sess) throw fail_('SESSION_EXPIRED', 'Sesi tamat. Sila login semula.');
  const u = usersRead_().filter(function (x) { return x.user_id === sess.uid; })[0];
  if (!u || !u.active || u.pin_hash.slice(0, 16) !== sess.pf) {
    revokeToken_(token);
    throw fail_('SESSION_EXPIRED', 'Sesi tamat. Sila login semula.');
  }
  return u;
}

/* ---------- Handler API ---------- */

function authLogin_(ctx, p) {
  const username = cleanStr_(p.username, 40).toLowerCase();
  const pin = typeof p.pin === 'string' ? p.pin : '';
  if (!username || !pin || pin.length > 64) throw fail_('BAD_CREDENTIALS', GENERIC_BAD_LOGIN_);
  const u = usersRead_().filter(function (x) { return x.username === username; })[0];
  if (!u || !u.active) {
    hashPin_(pin, 'x'); // samakan masa, elak bocor "user tak wujud"
    throw fail_('BAD_CREDENTIALS', GENERIC_BAD_LOGIN_);
  }
  verifyPinWithLockout_(u, pin); // lempar ralat kalau salah / dikunci
  audit_(u.user_id, 'login', '');
  return { token: issueToken_(u), user: publicUser_(u) };
}

function authLogout_(ctx) {
  revokeToken_(ctx.token);
  return { done: true };
}

function authMe_(ctx) {
  return {
    user: publicUser_(ctx.user),
    version: VERSION_,
    max_users: LIMITS_.MAX_USERS,
    pin_min: LIMITS_.PIN_MIN
  };
}

function authChangePin_(ctx, p) {
  const oldPin = typeof p.old_pin === 'string' ? p.old_pin : '';
  const newPin = typeof p.new_pin === 'string' ? p.new_pin : '';
  const u = ctx.user;
  verifyPinWithLockout_(u, oldPin);
  const err = pinPolicyError_(newPin);
  if (err) throw fail_('BAD_PIN', err);
  if (newPin === oldPin) throw fail_('BAD_PIN', 'PIN baru mesti berbeza daripada PIN lama.');
  setUserPin_(u, newPin, false);
  userSave_(u);
  audit_(u.user_id, 'pin_tukar', '');
  return { token: issueToken_(u), user: publicUser_(u) }; // token lama dah tak sah
}

// ===================== Settings.gs =====================
/**
 * Settings.gs: pengurusan user, target KPI, pemetaan status. (F-10, S-08)
 * Semua tulis = admin sahaja (dikuatkuasakan dalam jadual ACTIONS_ di Api.gs, di server).
 */

/* ---------- Users ---------- */

function usersList_() {
  return { users: usersRead_().map(publicUser_), max_users: LIMITS_.MAX_USERS };
}

function activeCount_(users) {
  return users.filter(function (u) { return u.active; }).length;
}

function activeAdminCount_(users) {
  return users.filter(function (u) { return u.active && u.role === ROLE_.ADMIN; }).length;
}

function validName_(v) {
  const s = cleanStr_(v, 60);
  if (s.length < 2) throw fail_('BAD_INPUT', 'Nama minimum 2 aksara.');
  return s;
}

function validRole_(v) {
  if (v !== ROLE_.ADMIN && v !== ROLE_.COORD) throw fail_('BAD_INPUT', 'Role tak sah.');
  return v;
}

function nextUserId_(users) {
  let max = 0;
  users.forEach(function (u) {
    const m = /^U(\d+)$/.exec(u.user_id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return 'U' + ('000' + (max + 1)).slice(-3);
}

function usersCreate_(ctx, p) {
  const name = validName_(p.name);
  const role = validRole_(p.role);
  const username = cleanStr_(p.username, 20).toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(username)) {
    throw fail_('BAD_INPUT', 'Username 3-20 aksara: huruf kecil, nombor, titik, sengkang.');
  }
  const users = usersRead_();
  if (users.some(function (u) { return u.username === username; })) {
    throw fail_('DUPLICATE', 'Username sudah digunakan.');
  }
  if (activeCount_(users) >= LIMITS_.MAX_USERS) {
    throw fail_('LIMIT', 'Maksimum ' + LIMITS_.MAX_USERS + ' user aktif. Nyahaktif user lain dahulu.');
  }
  const u = {
    user_id: nextUserId_(users), name: name, username: username, role: role,
    pin_hash: '', salt: '', active: true, failed_count: 0, locked_until: '', must_change_pin: true
  };
  const tempPin = randomPin_();
  setUserPin_(u, tempPin, true);
  userSave_(u);
  audit_(ctx.user.user_id, 'user_cipta', { user_id: u.user_id, username: username, role: role });
  return { user: publicUser_(u), temp_pin: tempPin }; // PIN sementara dipapar SEKALI
}

function usersUpdate_(ctx, p) {
  const users = usersRead_();
  const u = users.filter(function (x) { return x.user_id === p.user_id; })[0];
  if (!u) throw fail_('NOT_FOUND', 'User tak jumpa.');
  const before = { name: u.name, role: u.role, active: u.active };
  if (p.name !== undefined) u.name = validName_(p.name);
  if (p.role !== undefined) u.role = validRole_(p.role);
  if (p.active !== undefined) {
    if (typeof p.active !== 'boolean') throw fail_('BAD_INPUT', 'Nilai aktif tak sah.');
    if (p.active && !u.active && activeCount_(users) >= LIMITS_.MAX_USERS) {
      throw fail_('LIMIT', 'Maksimum ' + LIMITS_.MAX_USERS + ' user aktif.');
    }
    u.active = p.active;
  }
  if (activeAdminCount_(users) < 1) {
    throw fail_('LAST_ADMIN', 'Mesti ada sekurang-kurangnya seorang Admin aktif.');
  }
  userSave_(u);
  audit_(ctx.user.user_id, 'user_kemaskini', { user_id: u.user_id, before: before, after: { name: u.name, role: u.role, active: u.active } });
  return { user: publicUser_(u) };
}

function usersResetPin_(ctx, p) {
  const u = usersRead_().filter(function (x) { return x.user_id === p.user_id; })[0];
  if (!u) throw fail_('NOT_FOUND', 'User tak jumpa.');
  if (u.user_id === ctx.user.user_id) {
    throw fail_('BAD_INPUT', 'Guna "Tukar PIN" untuk PIN sendiri.');
  }
  const tempPin = randomPin_();
  setUserPin_(u, tempPin, true);
  userSave_(u);
  audit_(ctx.user.user_id, 'pin_reset', { user_id: u.user_id });
  return { user: publicUser_(u), temp_pin: tempPin };
}

/* ---------- KPI target ---------- */

function kpiRead_() {
  const rows = readTable_(sheet_(TAB_.KPI_MASTER), HEADERS_.KPI_Master.length);
  return rows.filter(function (r) { return r[0]; }).map(function (r, i) {
    return {
      kpi_id: String(r[0]), name: String(r[1]),
      target: r[2] === '' || r[2] === null ? null : Number(r[2]),
      direction: String(r[3]), weightage: Number(r[4]) || 0,
      source: String(r[5]), active: isTrue_(r[6])
    };
  });
}

function kpiList_() {
  return { kpis: kpiRead_() };
}

function kpiUpdate_(ctx, p) {
  const sh = sheet_(TAB_.KPI_MASTER);
  const rows = readTable_(sh, HEADERS_.KPI_Master.length);
  const idx = rows.findIndex(function (r) { return String(r[0]) === p.kpi_id; });
  if (idx < 0) throw fail_('NOT_FOUND', 'KPI tak jumpa.');
  const cur = rows[idx].slice();
  const next = cur.slice();
  if (p.target !== undefined) {
    if (p.target === null || p.target === '') next[2] = '';
    else {
      const t = Number(p.target);
      if (!isFinite(t) || Math.abs(t) > 1000000) throw fail_('BAD_INPUT', 'Target mesti nombor.');
      next[2] = t;
    }
  }
  if (p.direction !== undefined) {
    if (KPI_DIRECTIONS_.indexOf(p.direction) < 0) throw fail_('BAD_INPUT', 'Arah target tak sah.');
    next[3] = p.direction;
  }
  if (p.weightage !== undefined) {
    const w = Number(p.weightage);
    if (!isFinite(w) || w < 0 || w > 100) throw fail_('BAD_INPUT', 'Weightage mesti 0 hingga 100.');
    next[4] = w;
  }
  if (p.active !== undefined) {
    if (typeof p.active !== 'boolean') throw fail_('BAD_INPUT', 'Nilai aktif tak sah.');
    next[6] = p.active;
  }
  sh.getRange(idx + 2, 1, 1, next.length).setValues([next]);
  audit_(ctx.user.user_id, 'kpi_kemaskini', { kpi_id: p.kpi_id, before: cur.slice(2), after: next.slice(2) });
  return { kpis: kpiRead_() };
}

/* ---------- StatusMap ---------- */

function normPrefix_(v) {
  return cleanStr_(v, 60).toLowerCase().replace(/\s+/g, ' ');
}

function statusMapRead_() {
  return readTable_(sheet_(TAB_.STATUS_MAP), 2)
    .filter(function (r) { return String(r[0]).trim() !== ''; })
    .map(function (r) { return { prefix: normPrefix_(r[0]), status: String(r[1]) }; });
}

/** Pulang fungsi (statusRaw) -> 'Complete' | 'Return' | 'WIP'. Prefix paling panjang menang; lain = WIP. */
function makeStatusMapper_(map) {
  const sorted = map.slice().sort(function (a, b) { return b.prefix.length - a.prefix.length; });
  return function (raw) {
    const s = String(raw === null || raw === undefined ? '' : raw).toLowerCase().replace(/\s+/g, ' ').trim();
    for (let i = 0; i < sorted.length; i++) {
      if (s.indexOf(sorted[i].prefix) === 0) return sorted[i].status;
    }
    return 'WIP';
  };
}

function statusMapList_() {
  return { map: statusMapRead_(), statuses: STATUS_VALUES_ };
}

function statusMapSave_(ctx, p) {
  if (!Array.isArray(p.map) || p.map.length > 50) throw fail_('BAD_INPUT', 'Senarai pemetaan tak sah (maksimum 50 baris).');
  const seen = {};
  const clean = p.map.map(function (m) {
    const prefix = normPrefix_(m && m.prefix);
    if (!prefix) throw fail_('BAD_INPUT', 'Prefix kosong.');
    if (STATUS_VALUES_.indexOf(m.status) < 0) throw fail_('BAD_INPUT', 'Status mesti Complete, Return atau WIP.');
    if (seen[prefix]) throw fail_('DUPLICATE', 'Prefix berulang: ' + prefix);
    seen[prefix] = true;
    return [prefix, m.status];
  });
  const sh = sheet_(TAB_.STATUS_MAP);
  const prev = Math.max(sh.getLastRow() - 1, 0);
  writeBlock_(sh, clean, 2, prev);
  // Row sedia ada dikira semula supaya dashboard ikut peraturan baru (kecuali status yang diedit manual).
  const changed = reclassifyOrders_(makeStatusMapper_(clean.map(function (r) { return { prefix: r[0], status: r[1] }; })));
  if (changed) summaryRecompute_(allOrdMonths_());
  audit_(ctx.user.user_id, 'statusmap_simpan', { rows: clean.length, order_dikira_semula: changed });
  return { map: statusMapRead_(), statuses: STATUS_VALUES_, reclassified: changed };
}

// ===================== Upload.gs =====================
/**
 * Upload.gs: upload full report (FF dan AA) ke tab ORD_YYYY_MM. (F-02, S-03)
 *
 * Aliran: browser baca Excel (SheetJS), padam column ikut nama header, buang column yang
 * tak disenaraikan, hantar max 1,000 row sebatch. Server TIDAK percaya browser: field luar
 * senarai dibuang, setiap nilai dibersihkan dan disahkan semula di sini.
 *
 * Kunci order (TRD): WOT. Kalau WOT kosong atau bermula "NA" (cth NA-LOSS): ORDER ID + DATE.
 * Upload dua kali = tiada duplicate: kunci sama -> dikemas kini atau dilangkau.
 * Edit manual (lajur edited_fields) tak ditimpa kecuali overwrite dipilih.
 */

let ordIdxMemo_ = null;

function ordIdx_() {
  if (!ordIdxMemo_) {
    ordIdxMemo_ = {};
    HEADERS_.ORD.forEach(function (h, i) { ordIdxMemo_[h] = i; });
  }
  return ordIdxMemo_;
}

function ordRowToObj_(r) {
  const o = {};
  HEADERS_.ORD.forEach(function (h, i) {
    const v = r[i];
    o[h] = v === null || v === undefined ? '' : String(v);
  });
  return o;
}

function ordObjToRow_(o) {
  return HEADERS_.ORD.map(function (h) { return o[h] === undefined ? '' : o[h]; });
}

function editedSet_(s) {
  const set = {};
  String(s || '').split(',').forEach(function (x) { x = x.trim(); if (x) set[x] = true; });
  return set;
}

function isOrdTab_(name) {
  return /^ORD_\d{4}_\d{2}$/.test(name);
}

function ordTabNames_() {
  return ss_().getSheets().map(function (s) { return s.getName(); }).filter(isOrdTab_).sort();
}

function ensureOrdTab_(ss, name) {
  return ensureSheet_(ss, name, HEADERS_.ORD, 'all').sheet;
}

/* ---------- Normalisasi satu row ---------- */

function dateLimits_() {
  const today = todayKl_();
  return {
    dateMin: addDays_(today, -LIMITS_.DATE_BACK_DAYS),
    dateMax: addDays_(today, LIMITS_.DATE_FWD_DAYS),
    retentionCutoff: addDays_(today, -LIMITS_.ADDRESS_RETENTION_DAYS)
  };
}

function categoryOf_(orderType) {
  return String(orderType).trim().toUpperCase() === AA_ORDER_TYPE_ ? 'AA' : 'FF';
}

/**
 * Pulang {rec} atau {err}. rec = nilai bersih mengikut skema ORD (tanpa meta).
 * ctx: { today, dateMin, dateMax, retentionCutoff }
 */
function normalizeUploadRow_(raw, lim) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { err: 'Row tak sah.' };
  const rec = {};
  let any = false;
  REPORT_FIELDS_.forEach(function (f) {
    const has = Object.prototype.hasOwnProperty.call(raw, f);
    const v = has ? raw[f] : '';
    if (f === 'date') return;
    if (f === 'time') rec.time = normTime_(v);
    else rec[f] = cleanStr_(v, f === 'address' ? 500 : 200);
    if (rec[f] !== '' && rec[f] !== undefined) any = true;
  });
  const dateRaw = Object.prototype.hasOwnProperty.call(raw, 'date') ? raw.date : '';
  if (cleanStr_(dateRaw, 60) !== '') any = true;
  if (!any) return { blank: true };

  rec.date = parseDateInput_(dateRaw);
  if (!rec.date) return { err: 'DATE tak sah: "' + cleanStr_(dateRaw, 30) + '" (guna DD/MM/YYYY).' };
  if (rec.date < lim.dateMin || rec.date > lim.dateMax) {
    return { err: 'DATE di luar julat (' + rec.date + ').' };
  }
  if (!rec.order_type) return { err: 'ORDER TYPE kosong.' };

  const wot = rec.wot.toUpperCase();
  const oid = rec.order_id.toUpperCase();
  let key;
  if (wot && wot.indexOf('NA') !== 0) key = wot;
  else if (oid) key = oid + '|' + rec.date;
  else return { err: 'WOT dan ORDER ID kosong (tiada kunci).' };
  rec.key = sanitizeCell_(key);

  rec.category = categoryOf_(rec.order_type);
  if (rec.date < lim.retentionCutoff) rec.address = ''; // PDPA: tak simpan alamat lebih 90 hari
  REPORT_FIELDS_.forEach(function (f) {
    if (typeof rec[f] === 'string') rec[f] = sanitizeCell_(rec[f]);
  });
  return { rec: rec };
}

/* ---------- Gabung row baru dengan row sedia ada ---------- */

/**
 * Pulang { row, changed:boolean }. Medan dalam edited_fields dikekalkan kecuali overwrite.
 * Medan terbitan (category, status) mengikut nilai selepas gabung, kecuali diedit manual.
 */
function mergeOrder_(old, rec, overwrite, mapper, who, nowIso) {
  const edited = editedSet_(old.edited_fields);
  const next = {};
  Object.keys(old).forEach(function (k) { next[k] = old[k]; });
  let changed = false;
  const set = function (f, v) {
    if (!overwrite && edited[f]) return;
    if (next[f] !== v) { next[f] = v; changed = true; }
  };
  REPORT_FIELDS_.forEach(function (f) { set(f, rec[f]); });
  set('category', categoryOf_(next.order_type));
  set('status', mapper(next.status_raw));
  if (overwrite && old.edited_fields) {
    // upload menang untuk semua medan laporan; edit manual pada medan itu dilepaskan
    const owned = {};
    REPORT_FIELDS_.concat(['category', 'status']).forEach(function (f) { owned[f] = true; });
    const keep = Object.keys(edited).filter(function (f) { return !owned[f]; }).join(',');
    if (keep !== old.edited_fields) { next.edited_fields = keep; changed = true; }
  }
  if (changed) {
    next.updated_at = nowIso;
    next.updated_by = who;
  }
  return { row: next, changed: changed };
}

/* ---------- Proses satu batch (preview = tanpa tulis) ---------- */

function uploadProcess_(ctx, p, commit) {
  const rowsIn = p && p.rows;
  if (!Array.isArray(rowsIn) || rowsIn.length === 0) throw fail_('BAD_INPUT', 'Tiada row untuk diproses.');
  if (rowsIn.length > LIMITS_.BATCH_MAX) {
    throw fail_('BAD_INPUT', 'Maksimum ' + LIMITS_.BATCH_MAX + ' row sebatch.');
  }
  if (p.type !== undefined && p.type !== 'full') {
    throw fail_('BAD_INPUT', 'Jenis upload belum disokong (Master List ialah Fasa 6).');
  }
  const overwrite = p.overwrite === true;
  const lim = dateLimits_();
  const mapper = makeStatusMapper_(statusMapRead_());
  const ss = ss_();
  const who = ctx.user.user_id;
  const nowIso = nowIso_();
  const nc = HEADERS_.ORD.length;
  const callMap = callByLookup_();
  const touchedOrders = []; // row akhir (baru/berubah) untuk auto-device

  const out = {
    mode: commit ? 'commit' : 'preview',
    received: rowsIn.length, blank: 0, new: 0, updated: 0, skipped: 0, moved: 0, errors: 0,
    error_details: [], by_category: { FF: 0, AA: 0 }, by_status: { Complete: 0, Return: 0, WIP: 0 },
    months: [], sample: []
  };

  // Indeks kunci -> tab, daripada lajur "key" semua tab ORD (baca satu lajur sahaja).
  const keyTab = {};
  const tabs = {}; // name -> { name, sh, rows, prev, keyIdx, dirty, isNew }
  ordTabNames_().forEach(function (name) {
    const sh = ss.getSheetByName(name);
    const last = sh.getLastRow();
    if (last < 2) return;
    sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
      const k = String(r[0]);
      if (k) keyTab[k] = name;
    });
  });

  function loadTab(name) {
    if (tabs[name]) return tabs[name];
    const sh = ss.getSheetByName(name);
    const t = { name: name, sh: sh, rows: [], prev: 0, keyIdx: {}, dirty: false, isNew: !sh, touched: { n: 0, u: 0 } };
    if (sh) {
      const data = readTable_(sh, nc);
      t.prev = data.length;
      t.rows = data.map(ordRowToObj_);
      t.rows.forEach(function (o, i) { if (o.key) t.keyIdx[o.key] = i; });
    }
    tabs[name] = t;
    return t;
  }

  rowsIn.forEach(function (raw, i) {
    const n = (raw && typeof raw === 'object' && isFinite(raw.n)) ? Number(raw.n) : i + 1;
    const res = normalizeUploadRow_(raw, lim);
    if (res.blank) { out.blank++; return; }
    if (res.err) {
      out.errors++;
      if (out.error_details.length < LIMITS_.ERROR_DETAIL_MAX) out.error_details.push({ n: n, msg: res.err });
      return;
    }
    const rec = res.rec;
    out.by_category[categoryOf_(rec.order_type)]++;
    out.by_status[mapper(rec.status_raw)]++;
    if (out.sample.length < 10) {
      out.sample.push({
        n: n, wot: rec.wot, order_id: rec.order_id, date: rec.date, order_type: rec.order_type,
        category: categoryOf_(rec.order_type), status_raw: rec.status_raw, status: mapper(rec.status_raw), call_by: rec.call_by
      });
    }

    const srcName = keyTab[rec.key];
    if (srcName) {
      const src = loadTab(srcName);
      const idx = src.keyIdx[rec.key];
      if (idx === undefined) { // indeks lapuk (tak patut berlaku): anggap baru
        delete keyTab[rec.key];
      } else {
        const old = src.rows[idx];
        const m = mergeOrder_(old, rec, overwrite, mapper, who, nowIso);
        if (!m.changed) { out.skipped++; return; }
        const destName = ordTabName_(m.row.date);
        touchedOrders.push(m.row);
        if (destName === srcName) {
          src.rows[idx] = m.row;
          src.dirty = true;
        } else { // tarikh bertukar bulan: pindah ke tab bulan baru
          const dest = loadTab(destName);
          src.rows[idx] = null;
          delete src.keyIdx[rec.key];
          src.dirty = true;
          dest.rows.push(m.row);
          dest.keyIdx[rec.key] = dest.rows.length - 1;
          dest.dirty = true;
          keyTab[rec.key] = destName;
          out.moved++;
        }
        out.updated++;
        return;
      }
    }
    // order baru
    const destName = ordTabName_(rec.date);
    const dest = loadTab(destName);
    const o = {};
    HEADERS_.ORD.forEach(function (h) { o[h] = ''; });
    REPORT_FIELDS_.forEach(function (f) { o[f] = rec[f]; });
    o.key = rec.key;
    o.category = categoryOf_(rec.order_type);
    o.status = mapper(rec.status_raw);
    o.source = 'upload';
    // CALL BY dipetakan ke coordinator hanya untuk order BARU (assign manual tak ditimpa upload)
    o.coordinator_id = callMap[callByKey_(rec.call_by)] || '';
    o.updated_at = nowIso;
    o.updated_by = who;
    dest.rows.push(o);
    dest.keyIdx[rec.key] = dest.rows.length - 1;
    dest.dirty = true;
    keyTab[rec.key] = destName;
    touchedOrders.push(o);
    out.new++;
  });

  Object.keys(tabs).sort().forEach(function (name) {
    const t = tabs[name];
    out.months.push({ tab: name, exists: !t.isNew, changed: t.dirty });
  });

  if (commit) {
    // tulis tab destinasi dahulu, kemudian tab sumber yang kehilangan row (kes pindah bulan)
    Object.keys(tabs).sort().forEach(function (name) {
      const t = tabs[name];
      if (!t.dirty) return;
      const sh = t.sh || ensureOrdTab_(ss, name);
      const live = t.rows.filter(function (o) { return o !== null; });
      writeBlock_(sh, live.map(ordObjToRow_), nc, t.prev);
    });
    audit_(who, 'upload', {
      file: cleanStr_(p.file_name, 120), batch: Number(p.batch) || 1, of: Number(p.batches) || 1, overwrite: overwrite,
      new: out.new, updated: out.updated, skipped: out.skipped, errors: out.errors, moved: out.moved
    });
    const months = out.months.filter(function (m) { return m.changed; }).map(function (m) { return monthOfTab_(m.tab); });
    if (months.length) summaryRecompute_(months);
    out.devices_created = devicesEnsure_(touchedOrders);
  }
  return out;
}

function uploadPreview_(ctx, p) { return uploadProcess_(ctx, p, false); }
function uploadCommit_(ctx, p) { return uploadProcess_(ctx, p, true); }

/* ---------- Kira semula status (selepas StatusMap diubah) ---------- */

function reclassifyOrders_(mapper) {
  const ss = ss_();
  const nc = HEADERS_.ORD.length;
  const idx = ordIdx_();
  const now = nowIso_();
  let changed = 0;
  ordTabNames_().forEach(function (name) {
    const sh = ss.getSheetByName(name);
    const data = readTable_(sh, nc);
    let dirty = false;
    data.forEach(function (r) {
      const edited = editedSet_(r[idx.edited_fields]);
      if (edited.status) return;
      const want = mapper(r[idx.status_raw]);
      if (String(r[idx.status]) !== want) {
        r[idx.status] = want;
        r[idx.updated_at] = now;
        r[idx.updated_by] = 'system';
        dirty = true;
        changed++;
      }
    });
    if (dirty) writeBlock_(sh, data, nc, data.length);
  });
  return changed;
}

/* ---------- PDPA: padam alamat lebih 90 hari ---------- */

function purgeAddressesCore_() {
  const ss = ss_();
  const nc = HEADERS_.ORD.length;
  const idx = ordIdx_();
  const cutoff = addDays_(todayKl_(), -LIMITS_.ADDRESS_RETENTION_DAYS);
  let cleared = 0;
  ordTabNames_().forEach(function (name) {
    const sh = ss.getSheetByName(name);
    const data = readTable_(sh, nc);
    let dirty = false;
    data.forEach(function (r) {
      if (String(r[idx.address]) !== '' && String(r[idx.date]) < cutoff) {
        r[idx.address] = '';
        dirty = true;
        cleared++;
      }
    });
    if (dirty) writeBlock_(sh, data, nc, data.length);
  });
  return cleared;
}

// ===================== Summary.gs =====================
/**
 * Summary.gs: DailySummary (dikira semula), dashboard dan report harian. (F-05, F-06, S-02, S-05)
 *
 * TRD: dashboard baca DailySummary sahaja. Selepas upload, edit, assign atau perubahan
 * pemetaan status, bulan yang terlibat dikira semula daripada tab ORD_YYYY_MM.
 * Semua dikira ikut lajur DATE (tarikh appointment). Minggu Isnin-Ahad.
 */

function monthOfTab_(name) { return name.slice(4).replace('_', '-'); }
function tabOfMonth_(m) { return TAB_.ORD_PREFIX + String(m).replace('-', '_'); }

function allOrdMonths_() { return ordTabNames_().map(monthOfTab_); }

/** Kira semula DailySummary untuk bulan-bulan diberi (array 'YYYY-MM'). */
function summaryRecompute_(months) {
  const want = {};
  months.forEach(function (m) { if (m) want[m] = true; });
  if (!Object.keys(want).length) return;
  const sh = sheet_(TAB_.DAILY);
  const old = readTable_(sh, HEADERS_.DailySummary.length);
  const keep = old.filter(function (r) {
    const d = String(r[0]);
    return d !== '' && !want[d.slice(0, 7)];
  });
  const idx = ordIdx_();
  const nc = HEADERS_.ORD.length;
  const agg = {};
  Object.keys(want).forEach(function (m) {
    const s = ss_().getSheetByName(tabOfMonth_(m));
    if (!s) return;
    readTable_(s, nc).forEach(function (r) {
      const date = String(r[idx.date]);
      if (!date) return;
      const co = String(r[idx.coordinator_id]);
      const cat = String(r[idx.category]);
      const st = String(r[idx.status]);
      const k = date + '|' + co + '|' + cat;
      const a = agg[k] || (agg[k] = { date: date, co: co, cat: cat, total: 0, complete: 0, returned: 0, wip: 0 });
      a.total++;
      if (st === 'Complete') a.complete++;
      else if (st === 'Return') a.returned++;
      else a.wip++;
    });
  });
  const fresh = Object.keys(agg).sort().map(function (k) {
    const a = agg[k];
    return [a.date, a.co, a.cat, a.total, a.complete, a.returned, a.wip];
  });
  writeBlock_(sh, keep.concat(fresh), HEADERS_.DailySummary.length, old.length, [1, 2, 3]);
}

function summaryRows_(from, to) {
  return readTable_(sheet_(TAB_.DAILY), HEADERS_.DailySummary.length).filter(function (r) {
    const d = String(r[0]);
    return d >= from && d <= to;
  }).map(function (r) {
    return { date: String(r[0]), coordinator_id: String(r[1]), category: String(r[2]),
      total: Number(r[3]) || 0, complete: Number(r[4]) || 0, returned: Number(r[5]) || 0, wip: Number(r[6]) || 0 };
  });
}

function emptyCounts_() {
  return { total: 0, ff: 0, aa: 0, complete: 0, returned: 0, wip: 0 };
}

function addCounts_(c, r) {
  c.total += r.total;
  if (r.category === 'AA') c.aa += r.total; else c.ff += r.total;
  c.complete += r.complete; c.returned += r.returned; c.wip += r.wip;
}

/** 'day' | 'week' (Isnin-Ahad) | 'month' -> {from, to} */
function periodRange_(period, date) {
  if (period === 'day') return { from: date, to: date };
  if (period === 'week') {
    const dow = new Date(ymdToUtcMs_(date)).getUTCDay(); // 0 = Ahad
    const monday = addDays_(date, -((dow + 6) % 7));
    return { from: monday, to: addDays_(monday, 6) };
  }
  if (period === 'month') {
    const first = date.slice(0, 7) + '-01';
    const next = new Date(ymdToUtcMs_(first));
    next.setUTCMonth(next.getUTCMonth() + 1);
    return { from: first, to: addDays_(next.toISOString().slice(0, 10), -1) };
  }
  throw fail_('BAD_INPUT', 'Tempoh mesti day, week atau month.');
}

function validDate_(v) {
  const d = parseDateInput_(v);
  if (!d) throw fail_('BAD_INPUT', 'Tarikh tak sah (guna DD/MM/YYYY).');
  return d;
}

function dashboardSummary_(ctx, p) {
  const date = p.date ? validDate_(p.date) : todayKl_();
  const period = String(p.period || 'day');
  const r = periodRange_(period, date);
  const c = emptyCounts_();
  // Trend: tempoh harian papar 7 hari berakhir pada tarikh dipilih; minggu dan bulan ikut julat masing-masing.
  const sFrom = period === 'day' ? addDays_(date, -6) : r.from;
  const byDay = {};
  const byCo = {};
  summaryRows_(sFrom, r.to).forEach(function (row) {
    const d = byDay[row.date] || (byDay[row.date] = emptyCounts_());
    addCounts_(d, row);
    if (row.date >= r.from && row.date <= r.to) {
      addCounts_(c, row);
      addCounts_(byCo[row.coordinator_id] || (byCo[row.coordinator_id] = emptyCounts_()), row);
    }
  });
  const series = [];
  for (let d = sFrom, n = 0; d <= r.to && n < 31; d = addDays_(d, 1), n++) {
    const v = byDay[d] || emptyCounts_();
    series.push({ date: d, total: v.total, complete: v.complete, returned: v.returned, wip: v.wip });
  }
  const names = {};
  usersRead_().forEach(function (u) { names[u.user_id] = u.name; });
  const byCoordinator = Object.keys(byCo).map(function (id) {
    const v = byCo[id];
    return { name: id === '' ? 'Unassigned' : (names[id] || id), total: v.total, complete: v.complete, returned: v.returned, wip: v.wip };
  }).sort(function (a, b) { return b.total - a.total; });
  const dev = devicePendingStats_();
  c.from = r.from; c.to = r.to; c.period = period;
  c.device_pending = dev.pending; c.device_overdue = dev.overdue;
  c.series = series; c.by_coordinator = byCoordinator;
  return c;
}

function reportDaily_(ctx, p) {
  const date = p.date ? validDate_(p.date) : todayKl_();
  const rows = summaryRows_(date, date);
  const users = usersRead_();
  const dev = devicePendingStats_();
  const byCo = {};
  rows.forEach(function (r) {
    const c = byCo[r.coordinator_id] || (byCo[r.coordinator_id] = emptyCounts_());
    addCounts_(c, r);
  });
  const out = [];
  users.forEach(function (u) {
    if (!u.active && !byCo[u.user_id]) return;
    out.push(Object.assign({ coordinator_id: u.user_id, name: u.name + (u.active ? '' : ' (tak aktif)') },
      byCo[u.user_id] || emptyCounts_(), { pending_device: dev.byCoordinator[u.user_id] || 0 }));
    delete byCo[u.user_id];
  });
  // coordinator_id yang tak wujud dalam Users (tak sepatutnya berlaku) dikumpul supaya jumlah kekal tepat
  Object.keys(byCo).forEach(function (id) {
    if (id === '') return;
    out.push(Object.assign({ coordinator_id: id, name: id + ' (tak dikenali)' }, byCo[id], { pending_device: dev.byCoordinator[id] || 0 }));
    delete byCo[id];
  });
  out.push(Object.assign({ coordinator_id: '', name: 'Unassigned' }, byCo[''] || emptyCounts_(),
    { pending_device: dev.byCoordinator[''] || 0 }));
  const totals = emptyCounts_();
  out.forEach(function (r) {
    ['total', 'ff', 'aa', 'complete', 'returned', 'wip'].forEach(function (k) { totals[k] += r[k]; });
  });
  totals.pending_device = dev.pending;
  const orderTotal = rows.reduce(function (a, r) { return a + r.total; }, 0);
  return { date: date, rows: out, totals: totals, consistent: totals.total === orderTotal };
}

// ===================== Devices.gs =====================
/**
 * Devices.gs: device pending tracker (Router, Modem, SIM card, Dongle). (F-07, S-06)
 *
 * Auto dicipta untuk order yang sub_order_type mengandungi "Device Delivery" atau
 * "Loaner Dongle" dan belum Complete. device_type kosong, coordinator pilih. Satu order
 * tak dicipta dua kali. Tiada nombor SIM disimpan (PRD andaian 2).
 */

function deviceFromRow_(r, rowNum) {
  const o = { _row: rowNum };
  HEADERS_.Devices.forEach(function (h, i) { o[h] = r[i] === null || r[i] === undefined ? '' : String(r[i]); });
  return o;
}

function devicesRead_() {
  const rows = readTable_(sheet_(TAB_.DEVICES), HEADERS_.Devices.length);
  const out = [];
  rows.forEach(function (r, i) {
    const d = deviceFromRow_(r, i + 2);
    if (d.device_id) out.push(d);
  });
  return out;
}

function deviceToRow_(d) {
  return HEADERS_.Devices.map(function (h) { return d[h] === undefined ? '' : d[h]; });
}

function devicesWriteAll_(list) {
  writeBlock_(sheet_(TAB_.DEVICES), list.map(deviceToRow_), HEADERS_.Devices.length, list.length);
}

function daysBetween_(fromYmd, toYmd) {
  return Math.round((ymdToUtcMs_(toYmd) - ymdToUtcMs_(fromYmd)) / 86400000);
}

function deviceView_(d, today) {
  const pending = d.status === 'Belum bagi';
  let days = 0;
  if (d.start_date) {
    days = pending ? daysBetween_(d.start_date, today)
      : (d.done_date ? daysBetween_(d.start_date, d.done_date) : 0);
  }
  return {
    device_id: d.device_id, order_key: d.order_key, wot: d.wot, device_type: d.device_type,
    coordinator_id: d.coordinator_id, start_date: d.start_date, status: d.status, done_date: d.done_date,
    note: d.note, days: Math.max(days, 0), overdue: pending && days > DEVICE_OVERDUE_DAYS_
  };
}

function devicePendingStats_() {
  const today = todayKl_();
  const stats = { pending: 0, overdue: 0, byCoordinator: {} };
  devicesRead_().forEach(function (d) {
    if (d.status !== 'Belum bagi') return;
    stats.pending++;
    if (d.start_date && daysBetween_(d.start_date, today) > DEVICE_OVERDUE_DAYS_) stats.overdue++;
    stats.byCoordinator[d.coordinator_id] = (stats.byCoordinator[d.coordinator_id] || 0) + 1;
  });
  return stats;
}

function deviceEligible_(o) {
  const sub = String(o.sub_order_type || '').toLowerCase();
  if (o.status === 'Complete') return false;
  return DEVICE_SUBTYPES_.some(function (s) { return sub.indexOf(s) >= 0; });
}

function nextDeviceId_(list) {
  let max = 0;
  list.forEach(function (d) {
    const m = /^D(\d+)$/.exec(d.device_id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return max;
}

/** Cipta device auto untuk order layak yang belum ada device. Pulang bilangan dicipta. */
function devicesEnsure_(orders) {
  const elig = orders.filter(deviceEligible_);
  if (!elig.length) return 0;
  const list = devicesRead_();
  const have = {};
  list.forEach(function (d) { if (d.order_key) have[d.order_key] = true; });
  let n = nextDeviceId_(list);
  const fresh = [];
  elig.forEach(function (o) {
    if (have[o.key]) return;
    have[o.key] = true;
    n++;
    fresh.push([('D' + ('0000' + n).slice(-4)), o.key, o.wot, '', o.coordinator_id || '', o.date, 'Belum bagi', '', '']);
  });
  if (fresh.length) appendTextRows_(sheet_(TAB_.DEVICES), fresh, HEADERS_.Devices.length);
  return fresh.length;
}

/** Selaraskan coordinator device (Belum bagi) dengan coordinator order. map: order_key -> coordinator_id */
function devicesSyncCoordinator_(map) {
  const list = devicesRead_();
  let changed = 0;
  list.forEach(function (d) {
    if (d.status !== 'Belum bagi' || !Object.prototype.hasOwnProperty.call(map, d.order_key)) return;
    if (d.coordinator_id !== map[d.order_key]) { d.coordinator_id = map[d.order_key]; changed++; }
  });
  if (changed) devicesWriteAll_(list);
  return changed;
}

/* ---------- API ---------- */

function canTouchDevice_(user, d) {
  return user.role === ROLE_.ADMIN || (d.coordinator_id !== '' && d.coordinator_id === user.user_id);
}

function devicesList_(ctx, p) {
  const today = todayKl_();
  const want = p.status === undefined ? 'Belum bagi' : String(p.status);
  if (want !== 'all' && DEVICE_STATUS_.indexOf(want) < 0) throw fail_('BAD_INPUT', 'Status device tak sah.');
  const co = p.coordinator_id === undefined ? 'all' : String(p.coordinator_id);
  let rows = devicesRead_().filter(function (d) {
    if (want !== 'all' && d.status !== want) return false;
    if (co === 'all') return true;
    if (co === 'none') return d.coordinator_id === '';
    return d.coordinator_id === co;
  }).map(function (d) { return deviceView_(d, today); });
  rows.sort(function (a, b) { return b.days - a.days || (a.device_id < b.device_id ? -1 : 1); });
  const stats = devicePendingStats_();
  return { devices: rows, types: DEVICE_TYPES_, statuses: DEVICE_STATUS_, pending: stats.pending, overdue: stats.overdue,
    overdue_days: DEVICE_OVERDUE_DAYS_ };
}

function validDeviceType_(v) {
  if (DEVICE_TYPES_.indexOf(v) < 0) throw fail_('BAD_INPUT', 'Jenis device mesti ' + DEVICE_TYPES_.join(', ') + '.');
  return v;
}

function validCoordinator_(id, allowEmpty) {
  if (id === '' || id === null || id === undefined) {
    if (allowEmpty) return '';
    throw fail_('BAD_INPUT', 'Coordinator diperlukan.');
  }
  const u = usersRead_().filter(function (x) { return x.user_id === id; })[0];
  if (!u || !u.active) throw fail_('BAD_INPUT', 'Coordinator tak sah atau tak aktif.');
  return u.user_id;
}

function devicesCreate_(ctx, p) {
  const user = ctx.user;
  const type = validDeviceType_(p.device_type);
  let order = null;
  let wot = cleanStr_(p.wot, 100).toUpperCase();
  let start = p.start_date ? validDate_(p.start_date) : todayKl_();
  const orderKey = cleanStr_(p.order_key, 200);
  if (orderKey) {
    order = ordFindOne_(orderKey);
    if (!order) throw fail_('NOT_FOUND', 'Order tak jumpa.');
    wot = order.wot;
    if (!p.start_date) start = order.date;
  }
  if (!wot && !orderKey) throw fail_('BAD_INPUT', 'WOT atau order diperlukan.');
  const co = user.role === ROLE_.ADMIN
    ? validCoordinator_(p.coordinator_id !== undefined ? p.coordinator_id : (order ? order.coordinator_id : ''), true)
    : user.user_id;
  const list = devicesRead_();
  if (orderKey && list.some(function (d) { return d.order_key === orderKey && d.status === 'Belum bagi'; })) {
    throw fail_('DUPLICATE', 'Order ini sudah ada device belum diberi. Edit device itu.');
  }
  const id = 'D' + ('0000' + (nextDeviceId_(list) + 1)).slice(-4);
  const row = [id, sanitizeCell_(orderKey), sanitizeCell_(wot), type, co, start, 'Belum bagi', '', sanitizeCell_(cleanStr_(p.note, 200))];
  appendTextRows_(sheet_(TAB_.DEVICES), [row], HEADERS_.Devices.length);
  audit_(user.user_id, 'device_cipta', { device_id: id, type: type });
  return { device: deviceView_(deviceFromRow_(row, 0), todayKl_()) };
}

function devicesUpdate_(ctx, p) {
  const user = ctx.user;
  const list = devicesRead_();
  const d = list.filter(function (x) { return x.device_id === p.device_id; })[0];
  if (!d) throw fail_('NOT_FOUND', 'Device tak jumpa.');
  if (!canTouchDevice_(user, d)) throw fail_('FORBIDDEN', 'Anda hanya boleh ubah device milik sendiri.');
  const before = { type: d.device_type, status: d.status, co: d.coordinator_id };
  if (p.device_type !== undefined) d.device_type = validDeviceType_(p.device_type);
  if (p.note !== undefined) d.note = sanitizeCell_(cleanStr_(p.note, 200));
  if (p.coordinator_id !== undefined) {
    if (user.role !== ROLE_.ADMIN) throw fail_('FORBIDDEN', 'Hanya Admin boleh tukar coordinator device.');
    d.coordinator_id = validCoordinator_(p.coordinator_id, true);
  }
  if (p.status !== undefined) {
    if (DEVICE_STATUS_.indexOf(p.status) < 0) throw fail_('BAD_INPUT', 'Status device tak sah.');
    if (p.status === 'Dah bagi' && !d.device_type) throw fail_('BAD_INPUT', 'Pilih jenis device sebelum tanda "Dah bagi".');
    d.status = p.status;
    d.done_date = p.status === 'Dah bagi' ? todayKl_() : '';
  }
  devicesWriteAll_(list);
  audit_(user.user_id, 'device_kemaskini', { device_id: d.device_id, before: before, after: { type: d.device_type, status: d.status, co: d.coordinator_id } });
  return { device: deviceView_(d, todayKl_()) };
}

// ===================== Orders.gs =====================
/**
 * Orders.gs: senarai order, tambah/edit manual, assign, peta CALL BY. (F-03, F-04, S-04)
 *
 * R-01 (admin): semua. R-02 (coordinator): lihat semua order, tambah order (auto jadi miliknya),
 * edit order miliknya sahaja. Assign = admin sahaja. Semua disemak di server (jadual ACTIONS_).
 */

/* ---------- CALL BY -> user ---------- */

function callByKey_(v) {
  return cleanStr_(v, 100).toLowerCase().replace(/\s+/g, ' ');
}

function callByRead_() {
  return readTable_(sheet_(TAB_.CALLBY), 2)
    .filter(function (r) { return callByKey_(r[0]) !== ''; })
    .map(function (r) { return { call_by: String(r[0]), user_id: String(r[1]) }; });
}

/** key CALL BY -> user_id, hanya user yang masih aktif. */
function callByLookup_() {
  const active = {};
  usersRead_().forEach(function (u) { if (u.active) active[u.user_id] = true; });
  const map = {};
  callByRead_().forEach(function (m) {
    if (active[m.user_id]) map[callByKey_(m.call_by)] = m.user_id;
  });
  return map;
}

function callByList_() {
  return { map: callByRead_() };
}

function callBySave_(ctx, p) {
  if (!Array.isArray(p.map) || p.map.length > 50) throw fail_('BAD_INPUT', 'Senarai CALL BY tak sah (maksimum 50 baris).');
  const seen = {};
  const clean = p.map.map(function (m) {
    const label = cleanStr_(m && m.call_by, 100);
    const key = callByKey_(label);
    if (!key) throw fail_('BAD_INPUT', 'Nama CALL BY kosong.');
    if (seen[key]) throw fail_('DUPLICATE', 'CALL BY berulang: ' + label);
    seen[key] = true;
    return [sanitizeCell_(label), validCoordinator_(m.user_id, false)];
  });
  const sh = sheet_(TAB_.CALLBY);
  const prev = Math.max(sh.getLastRow() - 1, 0);
  writeBlock_(sh, clean, 2, prev);
  let applied = 0;
  if (p.apply !== false) {
    const lookup = callByLookup_();
    const months = [];
    const sync = {};
    const now = nowIso_();
    ordTabNames_().forEach(function (name) {
      const t = ordTabLoad_(name);
      let dirty = false;
      t.rows.forEach(function (o) {
        if (o.coordinator_id !== '') return;
        const uid = lookup[callByKey_(o.call_by)];
        if (!uid) return;
        o.coordinator_id = uid;
        o.updated_at = now;
        o.updated_by = ctx.user.user_id;
        sync[o.key] = uid;
        dirty = true;
        applied++;
      });
      if (dirty) { ordTabSave_(t); months.push(monthOfTab_(name)); }
    });
    if (months.length) summaryRecompute_(months);
    if (applied) devicesSyncCoordinator_(sync);
  }
  audit_(ctx.user.user_id, 'callby_simpan', { rows: clean.length, assign_pada_order_sedia_ada: applied });
  return { map: callByRead_(), applied: applied };
}

/* ---------- Akses tab ORD ---------- */

function ordTabLoad_(name) {
  const sh = ss_().getSheetByName(name);
  const nc = HEADERS_.ORD.length;
  const data = sh ? readTable_(sh, nc) : [];
  return { name: name, sh: sh, prev: data.length, rows: data.map(ordRowToObj_) };
}

function ordTabSave_(t) {
  const nc = HEADERS_.ORD.length;
  const sh = t.sh || ensureOrdTab_(ss_(), t.name);
  const live = t.rows.filter(function (o) { return o !== null; });
  writeBlock_(sh, live.map(ordObjToRow_), nc, t.prev);
  t.sh = sh;
  t.prev = live.length;
  t.rows = live;
}

/** Cari satu order ikut key di semua tab. Pulang objek (+ _tab) atau null. */
function ordFindOne_(key) {
  const k = String(key);
  const names = ordTabNames_();
  for (let n = 0; n < names.length; n++) {
    const sh = ss_().getSheetByName(names[n]);
    const last = sh.getLastRow();
    if (last < 2) continue;
    const keys = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === k) {
        const o = ordRowToObj_(sh.getRange(i + 2, 1, 1, HEADERS_.ORD.length).getValues()[0]);
        o._tab = names[n];
        return o;
      }
    }
  }
  return null;
}

function monthsInRange_(from, to) {
  const out = [];
  let m = from.slice(0, 7);
  const last = to.slice(0, 7);
  while (m <= last) {
    out.push(m);
    const y = +m.slice(0, 4), mo = +m.slice(5, 7);
    m = mo === 12 ? (y + 1) + '-01' : y + '-' + ('0' + (mo + 1)).slice(-2);
  }
  return out;
}

/* ---------- Penapis ---------- */

function parseFilter_(f) {
  f = (f && typeof f === 'object') ? f : {};
  const today = todayKl_();
  const to = f.to ? validDate_(f.to) : today;
  const from = f.from ? validDate_(f.from) : addDays_(to, -6);
  if (from > to) throw fail_('BAD_INPUT', 'Tarikh mula selepas tarikh akhir.');
  if ((ymdToUtcMs_(to) - ymdToUtcMs_(from)) / 86400000 + 1 > ORDER_RANGE_MAX_DAYS_) {
    throw fail_('BAD_INPUT', 'Julat tarikh maksimum ' + ORDER_RANGE_MAX_DAYS_ + ' hari.');
  }
  const flt = {
    from: from, to: to,
    state: cleanStr_(f.state, 100), zone: cleanStr_(f.zone, 100),
    status: cleanStr_(f.status, 20), category: cleanStr_(f.category, 5).toUpperCase(),
    coordinator: f.coordinator === undefined || f.coordinator === null ? '' : cleanStr_(f.coordinator, 20),
    q: cleanStr_(f.q, 100).toLowerCase()
  };
  if (flt.status && STATUS_VALUES_.indexOf(flt.status) < 0) throw fail_('BAD_INPUT', 'Status tak sah.');
  if (flt.category && flt.category !== 'AA' && flt.category !== 'FF') throw fail_('BAD_INPUT', 'Kategori mesti AA atau FF.');
  return flt;
}

function matchOrder_(o, f, skipDimension) {
  if (o.date < f.from || o.date > f.to) return false;
  if (skipDimension !== 'state' && f.state && o.state !== f.state) return false;
  if (skipDimension !== 'zone' && f.zone && o.zone !== f.zone) return false;
  if (f.status && o.status !== f.status) return false;
  if (f.category && o.category !== f.category) return false;
  if (f.coordinator === 'none') { if (o.coordinator_id !== '') return false; }
  else if (f.coordinator && o.coordinator_id !== f.coordinator) return false;
  if (f.q) {
    const hay = (o.wot + ' ' + o.order_id + ' ' + o.maxpert + ' ' + o.address + ' ' + o.call_by).toLowerCase();
    if (hay.indexOf(f.q) < 0) return false;
  }
  return true;
}

/** Semua order (objek) dalam julat tarikh. */
function ordInRange_(from, to) {
  const out = [];
  monthsInRange_(from, to).forEach(function (m) {
    const name = tabOfMonth_(m);
    if (!ss_().getSheetByName(name)) return;
    ordTabLoad_(name).rows.forEach(function (o) { if (o.date >= from && o.date <= to) out.push(o); });
  });
  return out;
}

function orderView_(o) {
  const v = {};
  ['key', 'wot', 'order_id', 'date', 'time', 'isp_name', 'order_type', 'sub_order_type', 'customer_type', 'category',
    'state', 'zone', 'address', 'maxpert', 'status_raw', 'status', 'return_reason', 'call_by', 'coordinator_id', 'source']
    .forEach(function (k) { v[k] = o[k]; });
  v.edited = o.edited_fields === '' ? [] : o.edited_fields.split(',');
  return v;
}

function ordersList_(ctx, p) {
  const f = parseFilter_(p);
  const all = ordInRange_(f.from, f.to);
  const rows = all.filter(function (o) { return matchOrder_(o, f); });
  rows.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.time !== b.time) return a.time < b.time ? 1 : -1;
    return a.key < b.key ? -1 : 1;
  });
  const size = ORDER_PAGE_SIZE_;
  const pages = Math.max(Math.ceil(rows.length / size), 1);
  const page = Math.min(Math.max(parseInt(p.page, 10) || 1, 1), pages);
  const uniq = function (field, dim) {
    const set = {};
    all.forEach(function (o) { if (o[field] !== '' && matchOrder_(o, f, dim)) set[o[field]] = true; });
    return Object.keys(set).sort();
  };
  return {
    from: f.from, to: f.to, total: rows.length, page: page, pages: pages, page_size: size,
    rows: rows.slice((page - 1) * size, page * size).map(orderView_),
    options: { states: uniq('state', 'state'), zones: uniq('zone', 'zone') }
  };
}

/* ---------- Tambah manual ---------- */

function ordersCreate_(ctx, p) {
  const user = ctx.user;
  const lim = dateLimits_();
  const res = normalizeUploadRow_(p.order, lim);
  if (res.blank) throw fail_('BAD_INPUT', 'Isi sekurang-kurangnya WOT atau ORDER ID, tarikh dan jenis order.');
  if (res.err) throw fail_('BAD_INPUT', res.err);
  const rec = res.rec;
  if (ordFindOne_(rec.key)) throw fail_('DUPLICATE', 'Order dengan WOT/ORDER ID ini sudah wujud.');
  const mapper = makeStatusMapper_(statusMapRead_());
  let co;
  if (user.role === ROLE_.ADMIN) {
    co = p.coordinator_id ? validCoordinator_(p.coordinator_id, false) : (callByLookup_()[callByKey_(rec.call_by)] || '');
  } else {
    co = user.user_id; // R-02: order baru sentiasa milik sendiri
  }
  const o = {};
  HEADERS_.ORD.forEach(function (h) { o[h] = ''; });
  REPORT_FIELDS_.forEach(function (f) { o[f] = rec[f]; });
  o.key = rec.key;
  o.category = categoryOf_(rec.order_type);
  o.status = mapper(rec.status_raw);
  o.coordinator_id = co;
  o.source = 'manual';
  o.updated_at = nowIso_();
  o.updated_by = user.user_id;
  const name = ordTabName_(o.date);
  const t = ordTabLoad_(name);
  t.rows.push(o);
  ordTabSave_(t);
  summaryRecompute_([monthOfTab_(name)]);
  devicesEnsure_([o]);
  audit_(user.user_id, 'order_cipta', { key: o.key, coordinator_id: co });
  return { order: orderView_(o) };
}

/* ---------- Edit ---------- */

function cleanFieldValue_(field, v, lim) {
  switch (field) {
    case 'date': {
      const d = parseDateInput_(v);
      if (!d) throw fail_('BAD_INPUT', 'DATE tak sah (guna DD/MM/YYYY).');
      if (d < lim.dateMin || d > lim.dateMax) throw fail_('BAD_INPUT', 'DATE di luar julat.');
      return d;
    }
    case 'time': return normTime_(v);
    case 'order_type': {
      const s = cleanStr_(v, 200);
      if (!s) throw fail_('BAD_INPUT', 'ORDER TYPE tak boleh kosong.');
      return sanitizeCell_(s);
    }
    case 'status': {
      if (STATUS_VALUES_.indexOf(v) < 0) throw fail_('BAD_INPUT', 'Status mesti Complete, Return atau WIP.');
      return v;
    }
    default:
      return sanitizeCell_(cleanStr_(v, field === 'address' ? 500 : 200));
  }
}

function ordersUpdate_(ctx, p) {
  const user = ctx.user;
  const key = cleanStr_(p.key, 200);
  const fields = p.fields;
  if (!key || !fields || typeof fields !== 'object' || Array.isArray(fields)) throw fail_('BAD_INPUT', 'Permintaan tak lengkap.');
  const names = Object.keys(fields);
  names.forEach(function (f) {
    if (EDITABLE_.indexOf(f) < 0) throw fail_('BAD_INPUT', 'Medan tak boleh diedit: ' + cleanStr_(f, 30));
  });
  const found = ordFindOne_(key);
  if (!found) throw fail_('NOT_FOUND', 'Order tak jumpa.');
  if (user.role !== ROLE_.ADMIN && (found.coordinator_id === '' || found.coordinator_id !== user.user_id)) {
    throw fail_('FORBIDDEN', 'Anda hanya boleh edit order milik sendiri.');
  }
  if (fields.date !== undefined && found.key.indexOf('|') >= 0) {
    throw fail_('BAD_INPUT', 'DATE order ini tak boleh ditukar kerana ia sebahagian daripada kunci (WOT kosong/NA).');
  }
  const lim = dateLimits_();
  const mapper = makeStatusMapper_(statusMapRead_());
  const next = Object.assign({}, found);
  const edited = editedSet_(found.edited_fields);
  const changedFields = [];
  names.forEach(function (f) {
    const val = cleanFieldValue_(f, fields[f], lim);
    if (next[f] !== val) { next[f] = val; changedFields.push(f); edited[f] = true; }
  });
  if (!changedFields.length) return { order: orderView_(found), changed: 0 };
  next.category = categoryOf_(next.order_type);
  if (changedFields.indexOf('status_raw') >= 0 && changedFields.indexOf('status') < 0 && !edited.status) {
    next.status = mapper(next.status_raw);
  }
  if (next.date < lim.retentionCutoff) next.address = ''; // PDPA
  delete next._tab;
  next.edited_fields = Object.keys(edited).join(',');
  next.updated_at = nowIso_();
  next.updated_by = user.user_id;

  const srcName = found._tab;
  const destName = ordTabName_(next.date);
  const src = ordTabLoad_(srcName);
  const si = src.rows.findIndex(function (o) { return o.key === key; });
  if (si < 0) throw fail_('NOT_FOUND', 'Order tak jumpa.');
  if (destName === srcName) {
    src.rows[si] = next;
    ordTabSave_(src);
  } else {
    const dest = ordTabLoad_(destName);
    dest.rows.push(next);
    ordTabSave_(dest);
    src.rows[si] = null;
    ordTabSave_(src);
  }
  summaryRecompute_([monthOfTab_(srcName), monthOfTab_(destName)]);
  devicesEnsure_([next]);
  audit_(user.user_id, 'order_edit', { key: key, medan: changedFields }); // tiada nilai (PII) dalam log
  return { order: orderView_(next), changed: changedFields.length };
}

/* ---------- Assign (admin) ---------- */

function ordersAssign_(ctx, p) {
  const co = p.coordinator_id === '' || p.coordinator_id === null ? '' : validCoordinator_(p.coordinator_id, false);
  const keySet = {};
  let byKeys = false;
  if (p.keys !== undefined) {
    if (!Array.isArray(p.keys)) throw fail_('BAD_INPUT', 'Senarai order tak sah.');
    p.keys.forEach(function (k) { keySet[String(k)] = true; });
    byKeys = true;
  }
  const hasFilter = p.filter && typeof p.filter === 'object';
  if (!byKeys && !hasFilter) throw fail_('BAD_INPUT', 'Pilih order atau beri penapis.');
  const f = hasFilter ? parseFilter_(p.filter) : null;

  const now = nowIso_();
  const sync = {};
  const months = [];
  let matched = 0;
  let assigned = 0;
  // Fasa 1: ubah dalam memori dan kira; tiada tulis sebelum had disemak (elak separuh siap).
  const loaded = ordTabNames_().map(function (name) {
    const t = ordTabLoad_(name);
    t.dirty = false;
    t.rows.forEach(function (o) {
      const hit = byKeys ? keySet[o.key] === true : matchOrder_(o, f);
      if (!hit) return;
      matched++;
      if (o.coordinator_id === co) return;
      o.coordinator_id = co;
      o.updated_at = now;
      o.updated_by = ctx.user.user_id;
      sync[o.key] = co;
      assigned++;
      t.dirty = true;
    });
    return t;
  });
  if (matched > ASSIGN_MAX_) throw fail_('LIMIT', 'Terlalu banyak order (maksimum ' + ASSIGN_MAX_ + '). Sempitkan penapis.');
  loaded.forEach(function (t) {
    if (t.dirty) { ordTabSave_(t); months.push(monthOfTab_(t.name)); }
  });
  if (months.length) summaryRecompute_(months);
  if (assigned) devicesSyncCoordinator_(sync);
  audit_(ctx.user.user_id, 'order_assign', { bilangan: assigned, kepada: co || '(unassign)' });
  return { matched: matched, assigned: assigned, coordinator_id: co };
}

/* ---------- Direktori user (semua role; tiada data sensitif) ---------- */

function usersDirectory_() {
  return { users: usersRead_().filter(function (u) { return u.active; })
    .map(function (u) { return { user_id: u.user_id, name: u.name }; }) };
}

// ===================== Kpi.gs =====================
/**
 * Kpi.gs: paparan KPI bulanan dan upload Master List. (F-08, F-09, S-07)
 *
 * MCAT dan FTR dikira automatik daripada Master List. Browser membaca fail dan menghantar
 * KIRAAN BERAGREGAT sebulan (bukan ribuan row), server mengesahkan dan mengira peratus.
 * KPI lain diisi manual (admin). Nilai manual menang atas nilai auto.
 * Sasaran dibekukan (snapshot) dalam KPI_Monthly supaya perubahan sasaran kemudian tak
 * mengubah bulan lepas.
 *
 * Penting: peraturan kiraan MCAT/FTR dalam PRD masih ada angka terbuka (lihat
 * docs/KPI-RECONCILIATION.md). Kod ini melaksanakan mekanisme; angka perlu disahkan dengan
 * fail Master List sebenar.
 */

const KPI_AUTO_ = ['mcat', 'ftr'];

function validMonth_(v) {
  const m = String(v === undefined || v === null ? '' : v).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw fail_('BAD_INPUT', 'Bulan mesti format YYYY-MM.');
  const y = +m.slice(0, 4);
  if (y < 2020 || y > 2100) throw fail_('BAD_INPUT', 'Tahun tak munasabah.');
  return m;
}

function numOrBlank_(v) {
  return v === '' || v === null || v === undefined ? null : Number(v);
}

function kpiMonthlyRead_() {
  return readTable_(sheet_(TAB_.KPI_MONTHLY), HEADERS_.KPI_Monthly.length)
    .filter(function (r) { return String(r[0]) !== ''; })
    .map(function (r) {
      return {
        month: String(r[0]), kpi_id: String(r[1]), target: numOrBlank_(r[2]), auto_value: numOrBlank_(r[3]),
        manual_value: numOrBlank_(r[4]), population: numOrBlank_(r[5]), updated_at: String(r[6] || '')
      };
    });
}

function kpiMonthlyWrite_(list) {
  const rows = list.map(function (m) {
    return [m.month, m.kpi_id, m.target === null ? '' : m.target, m.auto_value === null ? '' : m.auto_value,
      m.manual_value === null ? '' : m.manual_value, m.population === null ? '' : m.population, m.updated_at];
  });
  const sh = sheet_(TAB_.KPI_MONTHLY);
  writeBlock_(sh, rows, HEADERS_.KPI_Monthly.length, Math.max(sh.getLastRow() - 1, 0), [1, 2, 7]);
}

/** Cari atau cipta row bulan+kpi dalam list (target dibekukan daripada master semasa). */
function kpiMonthlyRow_(list, master, month, kpiId) {
  let row = list.filter(function (m) { return m.month === month && m.kpi_id === kpiId; })[0];
  if (!row) {
    const k = master.filter(function (x) { return x.kpi_id === kpiId; })[0];
    row = { month: month, kpi_id: kpiId, target: k ? k.target : null, auto_value: null, manual_value: null,
      population: null, updated_at: '' };
    list.push(row);
  }
  return row;
}

function meets_(actual, direction, target) {
  switch (direction) {
    case '>': return actual > target;
    case '>=': return actual >= target;
    case '<': return actual < target;
    case '<=': return actual <= target;
    default: return false;
  }
}

function kpiMonth_(ctx, p) {
  const month = validMonth_(p.month);
  const master = kpiRead_();
  const monthly = kpiMonthlyRead_();
  const months = {};
  monthly.forEach(function (m) { months[m.month] = true; });
  let totalWeight = 0;
  let score = 0;
  let missing = 0;
  const rows = master.filter(function (k) { return k.active; }).map(function (k) {
    const m = monthly.filter(function (x) { return x.month === month && x.kpi_id === k.kpi_id; })[0];
    const target = m && m.target !== null ? m.target : k.target;
    const auto = m ? m.auto_value : null;
    const manual = m ? m.manual_value : null;
    const actual = manual !== null ? manual : auto;
    let status = 'tiada';
    if (actual !== null && target !== null) status = meets_(actual, k.direction, target) ? 'capai' : 'tak capai';
    totalWeight += k.weightage;
    if (status === 'capai') score += k.weightage;
    if (status === 'tiada') missing++;
    return {
      kpi_id: k.kpi_id, name: k.name, direction: k.direction, target: target, weightage: k.weightage,
      source: k.source, auto_value: auto, manual_value: manual, actual: actual,
      actual_from: manual !== null ? 'manual' : (auto !== null ? 'auto' : ''), population: m ? m.population : null,
      status: status
    };
  });
  return {
    month: month, rows: rows, total_weightage: Math.round(totalWeight * 100) / 100,
    score: Math.round(score * 100) / 100, missing: missing, months: Object.keys(months).sort()
  };
}

function kpiSetManual_(ctx, p) {
  const month = validMonth_(p.month);
  const master = kpiRead_();
  if (!master.some(function (k) { return k.kpi_id === p.kpi_id; })) throw fail_('NOT_FOUND', 'KPI tak jumpa.');
  let val = null;
  if (p.value !== null && p.value !== '' && p.value !== undefined) {
    val = Number(p.value);
    if (!isFinite(val) || Math.abs(val) > 1000000) throw fail_('BAD_INPUT', 'Nilai mesti nombor.');
    val = Math.round(val * 100) / 100;
  }
  const list = kpiMonthlyRead_();
  const row = kpiMonthlyRow_(list, master, month, p.kpi_id);
  const before = row.manual_value;
  row.manual_value = val;
  row.updated_at = nowIso_();
  kpiMonthlyWrite_(list);
  audit_(ctx.user.user_id, 'kpi_manual', { month: month, kpi_id: p.kpi_id, before: before, after: val });
  return kpiMonth_(ctx, { month: month });
}

/* ---------- Master List (kiraan beragregat dari browser) ---------- */

function masterValidate_(p) {
  if (!Array.isArray(p.months) || p.months.length === 0 || p.months.length > 24) {
    throw fail_('BAD_INPUT', 'Hantar 1 hingga 24 bulan.');
  }
  const seen = {};
  return p.months.map(function (m) {
    const month = validMonth_(m && m.month);
    if (seen[month]) throw fail_('DUPLICATE', 'Bulan berulang: ' + month);
    seen[month] = true;
    const n = {};
    ['mcat_total', 'mcat_ok', 'ftr_completed', 'ftr_returned'].forEach(function (f) {
      const v = Number(m[f]);
      if (!isFinite(v) || v < 0 || v !== Math.floor(v) || v > 10000000) throw fail_('BAD_INPUT', 'Kiraan ' + f + ' tak sah untuk ' + month + '.');
      n[f] = v;
    });
    if (n.mcat_ok > n.mcat_total) throw fail_('BAD_INPUT', 'MCAT lulus melebihi jumlah untuk ' + month + '.');
    const mcat = n.mcat_total > 0 ? Math.round(n.mcat_ok / n.mcat_total * 10000) / 100 : null;
    const ftrBase = n.ftr_completed + n.ftr_returned;
    const ftr = ftrBase > 0 ? Math.round(n.ftr_completed / ftrBase * 10000) / 100 : null;
    return { month: month, counts: n, mcat: mcat, mcat_population: n.mcat_total, ftr: ftr, ftr_population: ftrBase };
  });
}

function masterPreview_(ctx, p) {
  const calc = masterValidate_(p);
  const monthly = kpiMonthlyRead_();
  return {
    months: calc.map(function (c) {
      const cur = function (id) {
        const r = monthly.filter(function (m) { return m.month === c.month && m.kpi_id === id; })[0];
        return r ? r.auto_value : null;
      };
      return Object.assign({}, c, { current_mcat: cur('mcat'), current_ftr: cur('ftr') });
    })
  };
}

function masterCommit_(ctx, p) {
  const calc = masterValidate_(p);
  const master = kpiRead_();
  const list = kpiMonthlyRead_();
  const now = nowIso_();
  calc.forEach(function (c) {
    const mc = kpiMonthlyRow_(list, master, c.month, 'mcat');
    mc.auto_value = c.mcat; mc.population = c.mcat_population; mc.updated_at = now;
    const fr = kpiMonthlyRow_(list, master, c.month, 'ftr');
    fr.auto_value = c.ftr; fr.population = c.ftr_population; fr.updated_at = now;
  });
  list.sort(function (a, b) { return a.month === b.month ? (a.kpi_id < b.kpi_id ? -1 : 1) : (a.month < b.month ? -1 : 1); });
  kpiMonthlyWrite_(list);
  audit_(ctx.user.user_id, 'master_upload', {
    file: cleanStr_(p.file_name, 120),
    bulan: calc.map(function (c) { return { month: c.month, mcat: c.mcat, ftr: c.ftr }; })
  });
  return { saved: calc.length, months: calc };
}

// ===================== Setup.gs =====================
/**
 * Setup.gs: setupSystem() (Fasa 0), purgeOldAddresses() (trigger harian), resetAdminPin().
 *
 * Tiga fungsi awam di sini boleh dipanggil melalui google.script.run oleh sesiapa yang
 * buka web app (access Anyone). Sebab itu:
 *  - setupSystem dan resetAdminPin menolak kalau pemanggil bukan owner (assertOwner_);
 *  - tiada satu pun memulangkan PIN. PIN sementara hanya ditulis ke Logger (execution log).
 *  - purgeOldAddresses tak berbahaya (hanya padam apa yang memang patut dipadam) dan
 *    dihadkan sekali setiap 10 minit supaya tak boleh dijadikan beban.
 */

function assertOwner_(fnName) {
  const active = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  const owner = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (!active || !owner || active !== owner) {
    throw new Error(fnName + '() hanya boleh dijalankan oleh owner dari Apps Script editor.');
  }
}

function setupSystem() {
  assertOwner_('setupSystem');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Tiada spreadsheet. Buka Google Sheet, kemudian Extensions > Apps Script, dan run di situ.');
  }
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SS_ID', ss.getId());
  ssMemo_ = ss;
  if (!props.getProperty('PEPPER')) props.setProperty('PEPPER', randomHex_(2));

  const report = { created: [], existed: [], seeded: [], admin_created: false, trigger_installed: false };
  const tabPlan = [
    [TAB_.USERS, HEADERS_.Users, [1, 2, 3, 4, 5, 6, 9]],
    [ordTabName_(todayKl_()), HEADERS_.ORD, 'all'],
    [TAB_.DAILY, HEADERS_.DailySummary, [1, 2, 3]],
    [TAB_.DEVICES, HEADERS_.Devices, 'all'],
    [TAB_.KPI_MASTER, HEADERS_.KPI_Master, [1, 2, 4, 6]],
    [TAB_.KPI_MONTHLY, HEADERS_.KPI_Monthly, [1, 2]],
    [TAB_.STATUS_MAP, HEADERS_.StatusMap, 'all'],
    [TAB_.AUDIT, HEADERS_.AuditLog, 'all'],
    [TAB_.CALLBY, HEADERS_.CallByMap, 'all']
  ];
  tabPlan.forEach(function (t) {
    const r = ensureSheet_(ss, t[0], t[1], t[2]);
    (r.created ? report.created : report.existed).push(t[0]);
  });

  // Buang tab kosong default (Sheet1) kalau masih ada.
  ['Sheet1', 'Sheet 1'].forEach(function (nm) {
    const s = ss.getSheetByName(nm);
    if (s && s.getLastRow() === 0 && s.getLastColumn() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });

  // Seed (hanya kalau tab kosong, supaya run kedua tak menimpa tetapan admin)
  const sm = sheet_(TAB_.STATUS_MAP);
  if (sm.getLastRow() < 2) {
    writeBlock_(sm, STATUS_MAP_SEED_, 2, 0);
    report.seeded.push(TAB_.STATUS_MAP);
  }
  const km = sheet_(TAB_.KPI_MASTER);
  if (km.getLastRow() < 2) {
    const rows = KPI_SEED_;
    ensureRows_(km, rows.length + 1);
    km.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    report.seeded.push(TAB_.KPI_MASTER);
  }

  // Admin pertama dengan PIN sementara (dipapar sekali dalam log, tak disimpan dalam bentuk asal)
  if (usersRead_().length === 0) {
    const tempPin = randomPin_();
    const admin = {
      user_id: 'U001', name: 'Admin', username: 'admin', role: ROLE_.ADMIN, pin_hash: '', salt: '',
      active: true, failed_count: 0, locked_until: '', must_change_pin: true
    };
    setUserPin_(admin, tempPin, true);
    userSave_(admin);
    report.admin_created = true;
    audit_('system', 'setup', 'admin dicipta');
    Logger.log('=== ADMIN DICIPTA ===\nUsername: admin\nPIN sementara: ' + tempPin +
      '\nPIN ini dipapar SEKALI sahaja. Login dan tukar PIN serta-merta.');
  }

  // Trigger harian purgeOldAddresses (tak pasang dua kali)
  const hasTrigger = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'purgeOldAddresses';
  });
  if (!hasTrigger) {
    ScriptApp.newTrigger('purgeOldAddresses').timeBased().everyDays(1).atHour(3).create();
    report.trigger_installed = true;
  }
  Logger.log('setupSystem selesai: ' + JSON.stringify(report));
  return report;
}

/** Padam alamat order lebih 90 hari (ikut tarikh appointment). Dipanggil trigger harian. */
function purgeOldAddresses() {
  const cache = CacheService.getScriptCache();
  if (cache.get('purge_recent')) return { skipped: true };
  cache.put('purge_recent', '1', 600);
  const cleared = withLock_(purgeAddressesCore_);
  if (cleared > 0) audit_('system', 'purge_alamat', { dipadam: cleared });
  return { cleared: cleared };
}

/**
 * Pecah-kaca: admin terkunci/lupa PIN, atau Script Properties hilang. Run dari editor.
 * Set PIN sementara baru untuk admin aktif pertama (cipta pepper baru kalau hilang;
 * dalam kes itu PIN SEMUA user lain tak sah sehingga admin reset mereka).
 */
function resetAdminPin() {
  assertOwner_('resetAdminPin');
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SS_ID')) throw new Error('Run setupSystem() dahulu.');
  if (!props.getProperty('PEPPER')) props.setProperty('PEPPER', randomHex_(2));
  const users = usersRead_();
  const admin = users.filter(function (u) { return u.role === ROLE_.ADMIN && u.active; })[0] ||
    users.filter(function (u) { return u.role === ROLE_.ADMIN; })[0];
  if (!admin) throw new Error('Tiada user Admin dalam tab Users.');
  const tempPin = randomPin_();
  admin.active = true;
  setUserPin_(admin, tempPin, true);
  userSave_(admin);
  audit_('system', 'reset_admin_pin', admin.user_id);
  Logger.log('PIN sementara untuk ' + admin.username + ': ' + tempPin + '\nDipapar SEKALI. Login dan tukar PIN.');
  return { reset: admin.username };
}

// ===================== Api.gs =====================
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
