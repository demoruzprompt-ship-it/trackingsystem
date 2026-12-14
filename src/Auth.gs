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
