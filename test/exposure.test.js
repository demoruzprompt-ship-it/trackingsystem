'use strict';
/**
 * Keselamatan struktur: fungsi top-level tanpa "_" boleh dipanggil sesiapa melalui
 * google.script.run, jadi senarainya mesti kecil dan diketahui.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createEnv, SRC } = require('./gas-mock');
const { boot, addReadyUser, makeReport, uploadAll } = require('./helpers');

const gsFiles = fs.readdirSync(SRC).filter((f) => f.endsWith('.gs')).sort();
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

test('fungsi awam (boleh dipanggil melalui google.script.run) hanya yang dibenarkan', () => {
  const pub = [];
  gsFiles.forEach((f) => {
    read(f).split('\n').forEach((line) => {
      const m = /^(?:async\s+)?function\s*\*?\s*([A-Za-z0-9_$]+)\s*\(/.exec(line);
      if (m && !m[1].endsWith('_')) pub.push(f + ':' + m[1]);
    });
  });
  assert.deepEqual(pub.map((x) => x.split(':')[1]).sort(),
    ['api', 'doGet', 'doPost', 'purgeOldAddresses', 'resetAdminPin', 'setupSystem']);
});

test('tiada fungsi top-level ditakrif melalui var/let/const = function/arrow tanpa "_"', () => {
  gsFiles.forEach((f) => {
    read(f).split('\n').forEach((line) => {
      const m = /^(?:var|let|const)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|[A-Za-z0-9_$]+\s*=>)/.exec(line);
      if (m) assert.ok(m[1].endsWith('_'), f + ': ' + m[1]);
    });
  });
});

test('fail dimuat dalam urutan terbalik pun berfungsi (urutan fail Apps Script tak dijamin)', () => {
  const env = createEnv({ reverseOrder: true });
  const { adminPin } = env.setup();
  const l = env.api('auth.login', undefined, { username: 'admin', pin: adminPin });
  assert.equal(l.ok, true);
  const c = env.api('auth.changePin', l.data.token, { old_pin: adminPin, new_pin: '731946' });
  const r = uploadAll(env, c.data.token, makeReport({ kind: 'FF', date: '2026-12-09', count: 10 }));
  assert.equal(r.new, 10);
});

test('setiap tindakan API berdaftar dengan role eksplisit; tindakan admin tak terbuka kepada coordinator', () => {
  const env = createEnv();
  const table = env.eval('actions_()');
  const names = Object.keys(table);
  assert.ok(names.length >= 14);
  names.forEach((n) => {
    if (n === 'auth.login') { assert.equal(table[n].auth, false); return; }
    assert.ok(Array.isArray(table[n].roles) && table[n].roles.length > 0, n + ' tiada senarai role');
  });
  const adminOnly = ['users.list', 'users.create', 'users.update', 'users.resetPin', 'statusmap.list', 'statusmap.save',
    'kpi.update', 'kpi.setManual', 'orders.assign', 'callby.list', 'callby.save', 'master.preview', 'master.commit'];
  adminOnly.forEach((n) => assert.ok(names.includes(n), n + ' tak berdaftar'));
  // sebarang tindakan yang menulis config/KPI/user mesti admin: tiada tindakan lain di luar senarai ini yang admin-only secara tak sengaja
  const nonAdmin = names.filter((n) => !adminOnly.includes(n) && n !== 'auth.login');
  nonAdmin.forEach((n) => assert.ok(table[n].roles.includes('coordinator'), n + ' sepatutnya terbuka kepada coordinator'));
  adminOnly.forEach((n) => assert.deepEqual(table[n].roles, ['admin'], n));
  // semua tindakan yang menulis data dilindungi lock
  names.filter((n) => /\.(create|update|resetPin|save|commit|changePin)$/.test(n)).forEach((n) => assert.equal(table[n].write, true, n + ' patut guna lock'));
});

test('tiada PIN dibalak: Logger.log hanya dalam Setup.gs (PIN sementara sekali) dan audit/ralat', () => {
  gsFiles.forEach((f) => {
    read(f).split('\n').forEach((line, i) => {
      if (/Logger\.log/.test(line) && /pin/i.test(line)) {
        assert.equal(f, 'Setup.gs', `${f}:${i + 1} balak PIN di luar Setup.gs`);
      }
    });
  });
});

test('Client.html dan Screens.html: tiada innerHTML/outerHTML/document.write/eval (semua nilai sebagai text node)', () => {
  const js = read('Client.html') + read('Screens.html') + read('Parse.html');
  ['innerHTML', 'outerHTML', 'document.write', 'insertAdjacentHTML', /\beval\s*\(/, /new Function/].forEach((bad) => {
    assert.ok(typeof bad === 'string' ? !js.includes(bad) : !bad.test(js), String(bad));
  });
  assert.ok(!/<\?/.test(js), 'tiada urutan "<?" yang akan disalah tafsir sebagai scriptlet template');
});

test('SheetJS dipin pada versi tetap dengan SRI yang sepadan dengan fail yang diuji', () => {
  const html = read('Index.html');
  const m = /src="(https:\/\/cdn\.sheetjs\.com\/xlsx-(\d+\.\d+\.\d+)\/[^"]+)"\s+integrity="(sha384-[^"]+)"/.exec(html);
  assert.ok(m, 'tag script SheetJS dengan versi dan integrity');
  const vendor = path.join(__dirname, 'vendor', 'xlsx.full.min.js');
  if (!fs.existsSync(vendor)) return;
  const hash = 'sha384-' + crypto.createHash('sha384').update(fs.readFileSync(vendor)).digest('base64');
  assert.equal(m[3], hash);
  assert.match(fs.readFileSync(vendor, 'utf8').slice(0, 300), /xlsx\.js/);
});

test('manifest: timezone KL, V8, web app Execute as Me + Anyone, skop minimum', () => {
  const m = JSON.parse(read('appsscript.json'));
  assert.equal(m.timeZone, 'Asia/Kuala_Lumpur');
  assert.equal(m.runtimeVersion, 'V8');
  assert.equal(m.webapp.executeAs, 'USER_DEPLOYING');
  assert.equal(m.webapp.access, 'ANYONE_ANONYMOUS');
  assert.deepEqual(m.oauthScopes.slice().sort(), [
    'https://www.googleapis.com/auth/script.scriptapp',
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/userinfo.email']);
});

/* ---------- resetAdminPin (pecah-kaca) ---------- */

test('resetAdminPin: owner sahaja; PIN baru dalam log sahaja; PIN lama tak sah; kunci dibuka', () => {
  const { env, admin } = boot();
  for (let i = 0; i < 5; i++) env.api('auth.login', undefined, { username: 'admin', pin: '000999' });
  assert.equal(env.api('auth.login', undefined, { username: 'admin', pin: admin.pin }).error.code, 'LOCKED');
  env.identity.active = '';
  assert.throws(() => env.call('resetAdminPin'), /hanya boleh dijalankan oleh owner/);
  env.identity.active = env.identity.effective;
  const logsBefore = env.logs.length;
  const ret = env.call('resetAdminPin');
  assert.deepEqual(ret, { reset: 'admin' });
  const pin = /PIN sementara untuk admin: (\d{6})/.exec(env.logs.slice(logsBefore).join('\n'))[1];
  assert.equal(env.api('auth.login', undefined, { username: 'admin', pin: admin.pin }).ok, false);
  const l = env.api('auth.login', undefined, { username: 'admin', pin });
  assert.equal(l.ok, true);
  assert.equal(l.data.user.must_change_pin, true);
});

test('resetAdminPin bila Script Properties (pepper) hilang: admin pulih, user lain perlu direset admin', () => {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  env.props.delete('PEPPER');
  assert.equal(env.api('auth.login', undefined, { username: 'admin', pin: admin.pin }).error.code, 'NOT_SETUP');
  env.call('resetAdminPin');
  const pin = /PIN sementara untuk admin: (\d{6})/.exec(env.logs.join('\n'))[1];
  const l = env.api('auth.login', undefined, { username: 'admin', pin });
  assert.equal(l.ok, true);
  const c = env.api('auth.changePin', l.data.token, { old_pin: pin, new_pin: '246813' });
  assert.equal(env.api('auth.login', undefined, { username: 'umai', pin: umai.pin }).ok, false, 'user lama tak sah selepas pepper baru');
  const r = env.api('users.resetPin', c.data.token, { user_id: umai.user.user_id });
  assert.equal(env.api('auth.login', undefined, { username: 'umai', pin: r.data.temp_pin }).ok, true);
});
