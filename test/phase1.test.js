'use strict';
/**
 * Fasa 1 (06-IPD): Login, role, user (S-01, S-08).
 * Test IPD: R-02 tak boleh buat tindakan admin walaupun panggil API terus.
 * Test PRD F-01: PIN salah ditolak, 5 kali kunci 15 minit.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, addReadyUser } = require('./helpers');

const MIN = 60000;

/* ---------------- F-01 Login, lockout ---------------- */

test('PIN salah ditolak, username salah beri mesej yang sama (tak bocor user wujud)', () => {
  const { env } = boot();
  const bad = env.api('auth.login', undefined, { username: 'admin', pin: '000111' });
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'BAD_CREDENTIALS');
  assert.match(bad.error.message, /Baki cubaan: 4/);
  const nouser = env.api('auth.login', undefined, { username: 'tiada', pin: '000111' });
  assert.equal(nouser.error.code, 'BAD_CREDENTIALS');
  assert.equal(nouser.error.message, 'Username atau PIN salah.');
});

test('PIN salah 5 kali: akaun dikunci 15 minit, PIN betul pun ditolak, buka selepas 15 minit', () => {
  const { env, admin } = boot();
  const c = addReadyUser(env, admin.token, 'umai');
  for (let i = 1; i <= 4; i++) {
    const r = env.api('auth.login', undefined, { username: 'umai', pin: '111222' });
    assert.equal(r.error.code, 'BAD_CREDENTIALS', 'cubaan ' + i);
  }
  const fifth = env.api('auth.login', undefined, { username: 'umai', pin: '111222' });
  assert.equal(fifth.error.code, 'LOCKED');
  assert.match(fifth.error.message, /15 minit/);
  // PIN betul masa dikunci: tetap ditolak
  const right = env.api('auth.login', undefined, { username: 'umai', pin: c.pin });
  assert.equal(right.ok, false);
  assert.equal(right.error.code, 'LOCKED');
  // cubaan semasa kunci tak melanjutkan kunci
  env.advance(14 * MIN);
  assert.equal(env.api('auth.login', undefined, { username: 'umai', pin: c.pin }).error.code, 'LOCKED');
  env.advance(1 * MIN + 1000);
  const ok = env.api('auth.login', undefined, { username: 'umai', pin: c.pin });
  assert.equal(ok.ok, true, 'boleh login selepas 15 minit');
  // kiraan gagal dibersihkan selepas berjaya
  const u = env.table('Users').find((x) => x.username === 'umai');
  assert.equal(u.failed_count, 0);
  assert.equal(u.locked_until, '');
});

test('lockout ikut user: kunci umai tak kunci admin', () => {
  const { env, admin } = boot();
  addReadyUser(env, admin.token, 'umai');
  for (let i = 0; i < 5; i++) env.api('auth.login', undefined, { username: 'umai', pin: '111222' });
  assert.equal(env.api('auth.login', undefined, { username: 'admin', pin: admin.pin }).ok, true);
});

test('login berjaya pertengahan reset kiraan gagal', () => {
  const { env, admin } = boot();
  const c = addReadyUser(env, admin.token, 'umai');
  for (let i = 0; i < 4; i++) env.api('auth.login', undefined, { username: 'umai', pin: '111222' });
  assert.equal(env.api('auth.login', undefined, { username: 'umai', pin: c.pin }).ok, true);
  const r = env.api('auth.login', undefined, { username: 'umai', pin: '111222' });
  assert.match(r.error.message, /Baki cubaan: 4/);
});

test('input login pelik tak crash (bukan string, kosong, terlalu panjang)', () => {
  const { env } = boot();
  [{ username: 123, pin: 456 }, { username: '', pin: '' }, { username: 'admin', pin: 'x'.repeat(5000) },
    { username: { a: 1 }, pin: ['1'] }, {}, null].forEach((p) => {
    const r = env.api('auth.login', undefined, p);
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'BAD_CREDENTIALS');
  });
});

test('hash PIN: salt berbeza untuk PIN sama, hash 64 hex, PIN tak ada dalam sheet atau AuditLog', () => {
  const { env, admin } = boot();
  const a = addReadyUser(env, admin.token, 'umai', 'coordinator', '582047');
  const b = addReadyUser(env, admin.token, 'luqman', 'coordinator', '582047');
  const users = env.table('Users');
  const ua = users.find((u) => u.username === 'umai'), ub = users.find((u) => u.username === 'luqman');
  assert.notEqual(ua.salt, ub.salt);
  assert.notEqual(ua.pin_hash, ub.pin_hash, 'PIN sama, hash berbeza');
  [ua, ub, users[0]].forEach((u) => assert.match(u.pin_hash, /^[0-9a-f]{64}$/));
  const dump = JSON.stringify(env.ss.getSheets().map((s) => s.rows));
  [a.pin, a.tempPin, admin.pin].forEach((p) => assert.ok(!dump.includes('"' + p + '"'), 'PIN ' + p + ' tak ada dalam sheet'));
  assert.ok(!env.logs.join('\n').includes(a.pin));
});

test('pepper dalam Script Properties: sheet sahaja tak cukup untuk sahkan PIN', () => {
  const { env, admin } = boot();
  const hashBefore = env.table('Users')[0].pin_hash;
  env.props.set('PEPPER', 'pepper-lain');
  const r = env.api('auth.login', undefined, { username: 'admin', pin: admin.pin });
  assert.equal(r.ok, false, 'hash dalam sheet tak boleh disahkan tanpa pepper asal');
  assert.equal(env.table('Users')[0].pin_hash, hashBefore);
});

/* ---------------- Token / sesi ---------------- */

test('tiada token / token palsu / token format salah: UNAUTHENTICATED atau SESSION_EXPIRED', () => {
  const { env } = boot();
  assert.equal(env.api('users.list', undefined, {}).error.code, 'UNAUTHENTICATED');
  assert.equal(env.api('users.list', 'abc', {}).error.code, 'UNAUTHENTICATED');
  assert.equal(env.api('users.list', 'a'.repeat(64), {}).error.code, 'SESSION_EXPIRED');
  assert.equal(env.api('users.list', { x: 1 }, {}).error.code, 'UNAUTHENTICATED');
});

test('token tamat selepas 6 jam, dan logout membatalkan token', () => {
  const { env, admin } = boot();
  assert.equal(env.api('auth.me', admin.token, {}).ok, true);
  env.api('auth.logout', admin.token, {});
  assert.equal(env.api('auth.me', admin.token, {}).error.code, 'SESSION_EXPIRED');
  const l = env.api('auth.login', undefined, { username: 'admin', pin: admin.pin });
  env.advance(6 * 60 * MIN - 1000);
  assert.equal(env.api('auth.me', l.data.token, {}).ok, true);
  env.advance(2000);
  assert.equal(env.api('auth.me', l.data.token, {}).error.code, 'SESSION_EXPIRED');
});

test('token tak disimpan mentah dalam cache (kunci = hash)', () => {
  const { env, admin } = boot();
  const keys = [...env.cacheStore.keys()];
  assert.ok(keys.length > 0);
  keys.forEach((k) => assert.ok(!k.includes(admin.token)));
});

test('nyahaktif user: token sedia ada terbatal serta-merta', () => {
  const { env, admin } = boot();
  const c = addReadyUser(env, admin.token, 'umai');
  assert.equal(env.api('auth.me', c.token, {}).ok, true);
  assert.equal(env.api('users.update', admin.token, { user_id: c.user.user_id, active: false }).ok, true);
  assert.equal(env.api('auth.me', c.token, {}).error.code, 'SESSION_EXPIRED');
  assert.equal(env.api('auth.login', undefined, { username: 'umai', pin: c.pin }).error.code, 'BAD_CREDENTIALS');
});

test('tukar role semasa sesi: role baru berkuat kuasa pada request seterusnya', () => {
  const { env, admin } = boot();
  const c = addReadyUser(env, admin.token, 'umai');
  const adm2 = addReadyUser(env, admin.token, 'second', 'admin');
  assert.equal(env.api('users.list', adm2.token, {}).ok, true);
  env.api('users.update', admin.token, { user_id: adm2.user.user_id, role: 'coordinator' });
  assert.equal(env.api('users.list', adm2.token, {}).error.code, 'FORBIDDEN', 'token lama tak kekalkan role admin');
  assert.ok(c);
});

test('tukar PIN: perlu PIN lama, polisi PIN, token lama terbatal, token baru berfungsi', () => {
  const { env, admin } = boot();
  const old = admin.token;
  assert.equal(env.api('auth.changePin', old, { old_pin: '999888', new_pin: '246813' }).error.code, 'BAD_CREDENTIALS');
  ['12345', '123456', '111111', '654321', 'abcdef', '12345678901234', '', '12 345 6'].forEach((bad) => {
    const r = env.api('auth.changePin', old, { old_pin: admin.pin, new_pin: bad });
    assert.equal(r.error.code, 'BAD_PIN', 'PIN "' + bad + '" mesti ditolak');
  });
  assert.equal(env.api('auth.changePin', old, { old_pin: admin.pin, new_pin: admin.pin }).error.code, 'BAD_PIN');
  const ok = env.api('auth.changePin', old, { old_pin: admin.pin, new_pin: '246813' });
  assert.equal(ok.ok, true);
  assert.equal(env.api('auth.me', old, {}).error.code, 'SESSION_EXPIRED', 'token lama terbatal');
  assert.equal(env.api('auth.me', ok.data.token, {}).ok, true);
  assert.equal(env.api('auth.login', undefined, { username: 'admin', pin: '246813' }).ok, true);
  assert.equal(env.api('auth.login', undefined, { username: 'admin', pin: admin.pin }).ok, false);
});

test('tukar PIN dengan token curi tak boleh brute-force PIN lama: lockout turut terpakai', () => {
  const { env, admin } = boot();
  let last;
  for (let i = 0; i < 5; i++) last = env.api('auth.changePin', admin.token, { old_pin: '000999', new_pin: '246813' });
  assert.equal(last.error.code, 'LOCKED');
  // PIN lama betul pun tak boleh semasa dikunci
  assert.equal(env.api('auth.changePin', admin.token, { old_pin: admin.pin, new_pin: '246813' }).error.code, 'LOCKED');
});

test('PIN sementara: wajib tukar. Semua tindakan lain disekat di server sehingga PIN ditukar', () => {
  const { env, admin } = boot();
  const r = env.api('users.create', admin.token, { name: 'Umai', username: 'umai', role: 'coordinator' });
  assert.match(r.data.temp_pin, /^\d{6}$/);
  const l = env.api('auth.login', undefined, { username: 'umai', pin: r.data.temp_pin });
  assert.equal(l.data.user.must_change_pin, true);
  for (const a of ['upload.preview', 'upload.commit', 'kpi.list']) {
    assert.equal(env.api(a, l.data.token, { rows: [{}] }).error.code, 'PIN_CHANGE_REQUIRED', a);
  }
  assert.equal(env.api('auth.me', l.data.token, {}).ok, true);
  const c = env.api('auth.changePin', l.data.token, { old_pin: r.data.temp_pin, new_pin: '582047' });
  assert.equal(c.data.user.must_change_pin, false);
  assert.equal(env.api('kpi.list', c.data.token, {}).ok, true);
});

/* ---------------- Role: R-02 tak boleh buat tindakan admin walaupun panggil API terus ---------------- */

test('R-02 panggil API admin terus (tanpa UI): semua ditolak FORBIDDEN dan tiada data berubah', () => {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  const target = addReadyUser(env, admin.token, 'luqman');
  const snapshot = () => JSON.stringify(['Users', 'KPI_Master', 'StatusMap'].map((t) => env.table(t)));
  const before = snapshot();

  const attempts = [
    ['users.list', {}],
    ['users.create', { name: 'Hacker', username: 'hacker', role: 'admin' }],
    ['users.update', { user_id: target.user.user_id, role: 'admin' }],
    ['users.update', { user_id: umai.user.user_id, role: 'admin' }],   // naikkan pangkat sendiri
    ['users.update', { user_id: target.user.user_id, active: false }],
    ['users.resetPin', { user_id: target.user.user_id }],
    ['users.resetPin', { user_id: admin.user.user_id }],
    ['kpi.update', { kpi_id: 'mcat', target: 1 }],
    ['statusmap.list', {}],
    ['statusmap.save', { map: [{ prefix: 'x', status: 'Complete' }] }]
  ];
  attempts.forEach(([a, p]) => {
    const r = env.api(a, umai.token, p);
    assert.equal(r.ok, false, a);
    assert.equal(r.error.code, 'FORBIDDEN', a + ' mesti FORBIDDEN');
  });
  assert.equal(snapshot(), before, 'Users, KPI_Master, StatusMap tak berubah');
  // masih boleh login, role masih coordinator
  assert.equal(env.table('Users').find((u) => u.username === 'umai').role, 'coordinator');
  // percubaan direkod dalam AuditLog
  const denied = env.table('AuditLog').filter((a) => a.action === 'ditolak' && a.user_id === umai.user.user_id);
  assert.equal(denied.length, attempts.length);
});

test('R-02 boleh: baca KPI, tukar PIN sendiri, upload. Tak boleh jadi admin dengan payload role dalam changePin', () => {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  assert.equal(env.api('kpi.list', umai.token, {}).ok, true);
  assert.equal(env.api('kpi.list', umai.token, {}).data.kpis.length, 8);
  const r = env.api('auth.changePin', umai.token, { old_pin: umai.pin, new_pin: '246813', role: 'admin', user_id: 'U001' });
  assert.equal(r.ok, true);
  assert.equal(r.data.user.role, 'coordinator');
  assert.equal(env.table('Users').find((u) => u.user_id === 'U001').role, 'admin');
  assert.equal(env.table('Users').find((u) => u.username === 'umai').role, 'coordinator');
});

test('tindakan tak wujud / nama pelik / prototype key ditolak', () => {
  const { env, admin } = boot();
  ['nope', '', '__proto__', 'constructor', 'toString', 'hasOwnProperty', null, 123, { a: 1 }].forEach((a) => {
    const r = env.api(a, admin.token, {});
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'BAD_REQUEST');
  });
});

test('ralat dalaman tak bocor stack ke client', () => {
  const { env, admin } = boot();
  env.ss.getSheetByName('KPI_Master').rows = null; // rosakkan sheet
  const r = env.api('kpi.list', admin.token, {});
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'SERVER');
  assert.equal(r.error.message, 'Ralat sistem. Cuba lagi; kalau berulang, hubungi admin.');
});

/* ---------------- Pengurusan user (S-08) ---------------- */

test('cipta user: PIN sementara dipulang sekali, tak dalam users.list, audit tanpa PIN', () => {
  const { env, admin } = boot();
  const r = env.api('users.create', admin.token, { name: 'Umai', username: 'Umai', role: 'coordinator' });
  assert.equal(r.ok, true);
  assert.equal(r.data.user.username, 'umai', 'username dinormalkan huruf kecil');
  assert.equal(r.data.user.user_id, 'U002');
  const list = env.api('users.list', admin.token, {});
  assert.equal(list.data.users.length, 2);
  const text = JSON.stringify(list);
  assert.ok(!text.includes(r.data.temp_pin));
  assert.ok(!/pin_hash|salt/.test(text), 'hash dan salt tak dihantar ke client');
  assert.ok(!JSON.stringify(env.table('AuditLog')).includes(r.data.temp_pin));
});

test('maksimum 5 user aktif; nyahaktif bebaskan slot; aktifkan semula ikut had', () => {
  const { env, admin } = boot();
  const ids = [];
  for (const n of ['user1', 'user2', 'user3', 'user4']) {
    const r = env.api('users.create', admin.token, { name: 'User ' + n, username: n, role: 'coordinator' });
    assert.equal(r.ok, true, n);
    ids.push(r.data.user.user_id);
  }
  const sixth = env.api('users.create', admin.token, { name: 'Enam', username: 'enam', role: 'coordinator' });
  assert.equal(sixth.error.code, 'LIMIT');
  assert.equal(env.api('users.update', admin.token, { user_id: ids[0], active: false }).ok, true);
  assert.equal(env.api('users.create', admin.token, { name: 'Enam', username: 'enam', role: 'coordinator' }).ok, true);
  assert.equal(env.api('users.update', admin.token, { user_id: ids[0], active: true }).error.code, 'LIMIT');
});

test('validasi user: username duplicate (tak kira huruf), format, role, nama', () => {
  const { env, admin } = boot();
  const mk = (p) => env.api('users.create', admin.token, p);
  assert.equal(mk({ name: 'Umai', username: 'umai', role: 'coordinator' }).ok, true);
  assert.equal(mk({ name: 'Umai 2', username: 'UMAI', role: 'coordinator' }).error.code, 'DUPLICATE');
  assert.equal(mk({ name: 'X', username: 'x1x1', role: 'coordinator' }).error.code, 'BAD_INPUT');
  assert.equal(mk({ name: 'Ok Nama', username: 'a b', role: 'coordinator' }).error.code, 'BAD_INPUT');
  assert.equal(mk({ name: 'Ok Nama', username: '=cmd', role: 'coordinator' }).error.code, 'BAD_INPUT');
  assert.equal(mk({ name: 'Ok Nama', username: 'okuser', role: 'superadmin' }).error.code, 'BAD_INPUT');
  assert.equal(mk({ name: 'Ok Nama', username: 'okuser', role: 'R-01' }).error.code, 'BAD_INPUT');
});

test('nama user formula disanitasi bila disimpan (elak formula injection)', () => {
  const { env, admin } = boot();
  const r = env.api('users.create', admin.token, { name: '=HYPERLINK("http://x","klik")', username: 'evil', role: 'coordinator' });
  assert.equal(r.ok, true);
  assert.equal(env.ss.formulaCount, 0, 'tiada sel jadi formula');
  assert.equal(env.table('Users').find((u) => u.username === 'evil').name, '=HYPERLINK("http://x","klik")', 'disimpan sebagai teks (format @)');
});

test('admin terakhir tak boleh dinyahaktif atau diturunkan role', () => {
  const { env, admin } = boot();
  const me = admin.user.user_id;
  assert.equal(env.api('users.update', admin.token, { user_id: me, active: false }).error.code, 'LAST_ADMIN');
  assert.equal(env.api('users.update', admin.token, { user_id: me, role: 'coordinator' }).error.code, 'LAST_ADMIN');
  assert.equal(env.table('Users')[0].active, true);
  assert.equal(env.table('Users')[0].role, 'admin');
  const second = addReadyUser(env, admin.token, 'second', 'admin');
  assert.equal(env.api('users.update', admin.token, { user_id: me, role: 'coordinator' }).ok, true, 'boleh bila ada admin lain');
  assert.equal(env.api('users.update', second.token, { user_id: second.user.user_id, active: false }).error.code, 'LAST_ADMIN');
});

test('reset PIN: PIN sementara baru, buka kunci, token lama terbatal, wajib tukar; tak boleh reset diri sendiri', () => {
  const { env, admin } = boot();
  const c = addReadyUser(env, admin.token, 'umai');
  for (let i = 0; i < 5; i++) env.api('auth.login', undefined, { username: 'umai', pin: '111222' });
  assert.equal(env.api('users.list', admin.token, {}).data.users.find((u) => u.username === 'umai').locked, true);
  const r = env.api('users.resetPin', admin.token, { user_id: c.user.user_id });
  assert.equal(r.ok, true);
  assert.equal(env.api('auth.me', c.token, {}).error.code, 'SESSION_EXPIRED');
  const l = env.api('auth.login', undefined, { username: 'umai', pin: r.data.temp_pin });
  assert.equal(l.ok, true, 'buka kunci dan boleh login dengan PIN sementara');
  assert.equal(l.data.user.must_change_pin, true);
  assert.equal(env.api('auth.login', undefined, { username: 'umai', pin: c.pin }).ok, false);
  assert.equal(env.api('users.resetPin', admin.token, { user_id: admin.user.user_id }).error.code, 'BAD_INPUT');
  assert.equal(env.api('users.resetPin', admin.token, { user_id: 'U999' }).error.code, 'NOT_FOUND');
});

test('edit user: nama dan role; input tak sah ditolak; user tak wujud', () => {
  const { env, admin } = boot();
  const c = addReadyUser(env, admin.token, 'umai');
  assert.equal(env.api('users.update', admin.token, { user_id: c.user.user_id, name: 'Umai Binti X' }).data.user.name, 'Umai Binti X');
  assert.equal(env.api('users.update', admin.token, { user_id: c.user.user_id, name: 'U' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('users.update', admin.token, { user_id: c.user.user_id, active: 'false' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('users.update', admin.token, { user_id: 'U404', name: 'Siapa' }).error.code, 'NOT_FOUND');
});

/* ---------------- Setting: target KPI dan pemetaan status (F-10) ---------------- */

test('admin ubah target KPI tanpa sentuh code; input tak sah ditolak; Max-WiFi boleh diberi target', () => {
  const { env, admin } = boot();
  const r = env.api('kpi.update', admin.token, { kpi_id: 'maxwifi', target: 85, direction: '>=' });
  assert.equal(r.ok, true);
  const mw = r.data.kpis.find((k) => k.kpi_id === 'maxwifi');
  assert.equal(mw.target, 85);
  assert.equal(mw.direction, '>=');
  assert.equal(r.data.kpis.find((k) => k.kpi_id === 'mcat').target, 90, 'KPI lain tak berubah');
  assert.equal(env.api('kpi.update', admin.token, { kpi_id: 'maxwifi', target: null }).data.kpis.find((k) => k.kpi_id === 'maxwifi').target, null);
  assert.equal(env.api('kpi.update', admin.token, { kpi_id: 'mcat', target: 'abc' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('kpi.update', admin.token, { kpi_id: 'mcat', direction: '!=' }).error.code, 'BAD_INPUT');
  assert.equal(env.api('kpi.update', admin.token, { kpi_id: 'mcat', weightage: -1 }).error.code, 'BAD_INPUT');
  assert.equal(env.api('kpi.update', admin.token, { kpi_id: 'nope', target: 1 }).error.code, 'NOT_FOUND');
  assert.equal(env.table('KPI_Master').length, 8);
});

test('pemetaan status: simpan, normalisasi, validasi, tiada duplicate', () => {
  const { env, admin } = boot();
  const r = env.api('statusmap.save', admin.token, { map: [
    { prefix: '  COMPLETED ', status: 'Complete' }, { prefix: 'Return', status: 'Return' },
    { prefix: 'Cancelled by  customer', status: 'Return' }] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.map.map((m) => m.prefix), ['completed', 'return', 'cancelled by customer']);
  assert.equal(env.api('statusmap.save', admin.token, { map: [{ prefix: 'a', status: 'Done' }] }).error.code, 'BAD_INPUT');
  assert.equal(env.api('statusmap.save', admin.token, { map: [{ prefix: '', status: 'WIP' }] }).error.code, 'BAD_INPUT');
  assert.equal(env.api('statusmap.save', admin.token, { map: [{ prefix: 'a', status: 'WIP' }, { prefix: 'A', status: 'Return' }] }).error.code, 'DUPLICATE');
  assert.equal(env.api('statusmap.save', admin.token, { map: 'x' }).error.code, 'BAD_INPUT');
  assert.equal(env.table('StatusMap').length, 3, 'simpan gagal tak rosakkan data sedia ada');
});

/* ---------------- Serentak ---------------- */

test('tulis serentak: dapat lock, bukan nested lock; sistem sibuk dilapor dengan mesej jelas', () => {
  const { env, admin } = boot();
  // tahan lock seolah-olah request lain sedang menulis
  const lock = env.eval('LockService.getScriptLock()');
  assert.ok(lock);
  const held = env.eval('(function(){ const l = LockService.getScriptLock(); return l.tryLock(1); })()');
  assert.equal(held, true);
  const r = env.api('users.create', admin.token, { name: 'Umai', username: 'umai', role: 'coordinator' });
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'BUSY');
  env.eval('LockService.getScriptLock().releaseLock()');
  assert.equal(env.api('users.create', admin.token, { name: 'Umai', username: 'umai', role: 'coordinator' }).ok, true);
});
