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
