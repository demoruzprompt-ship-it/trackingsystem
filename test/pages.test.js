'use strict';
/**
 * GitHub Pages + Apps Script API: doPost (JSON) dan build frontend statik.
 * NOTA: CORS/redirect sebenar Apps Script (/exec -> googleusercontent) hanya boleh disahkan pada deployment sebenar.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { boot, addReadyUser, ADMIN_PIN } = require('./helpers');

const post = (env, body) => env.call('doPost', { postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } });
const parse = (out) => JSON.parse(out.text);

test('doPost: login dan panggilan berautentikasi melalui JSON, mime JSON', () => {
  const { env, admin } = boot();
  const out = post(env, { action: 'auth.login', payload: { username: 'admin', pin: ADMIN_PIN } });
  assert.equal(out.mime, 'JSON');
  const r = parse(out);
  assert.equal(r.ok, true);
  const me = parse(post(env, { action: 'auth.me', token: r.data.token, payload: {} }));
  assert.equal(me.data.user.username, 'admin');
  assert.equal(parse(post(env, { action: 'orders.list', token: admin.token, payload: { from: '2026-12-01', to: '2026-12-13' } })).ok, true);
});

test('doPost: tiada token / token palsu / action tak dikenali ditolak; role dikuatkuasakan sama seperti google.script.run', () => {
  const { env, admin } = boot();
  const umai = addReadyUser(env, admin.token, 'umai');
  assert.equal(parse(post(env, { action: 'orders.list', payload: {} })).ok, false);
  assert.equal(parse(post(env, { action: 'orders.list', token: 'x'.repeat(64), payload: {} })).error.code !== undefined, true);
  assert.equal(parse(post(env, { action: 'padam.semua', token: umai.token })).error.code, 'BAD_REQUEST');
  assert.equal(parse(post(env, { action: 'constructor', token: umai.token })).error.code, 'BAD_REQUEST');
  assert.equal(parse(post(env, { action: 'users.create', token: umai.token, payload: { name: 'Hack', username: 'hacker', role: 'admin' } })).error.code, 'FORBIDDEN');
  assert.equal(env.table('Users').some((u) => u.username === 'hacker'), false);
});

test('doPost: badan rosak, kosong, bukan objek, terlalu besar: BAD_REQUEST tanpa ralat server', () => {
  const { env } = boot();
  const code = (b) => parse(env.call('doPost', b)).error.code;
  assert.equal(code(undefined), 'BAD_REQUEST');
  assert.equal(code({}), 'BAD_REQUEST');
  assert.equal(code({ postData: { contents: '' } }), 'BAD_REQUEST');
  assert.equal(code({ postData: { contents: '{bukan json' } }), 'BAD_REQUEST');
  assert.equal(code({ postData: { contents: '[1,2]' } }), 'BAD_REQUEST');
  assert.equal(code({ postData: { contents: 'null' } }), 'BAD_REQUEST');
  assert.equal(code({ postData: { contents: '{"action":"auth.login","payload":"' + 'a'.repeat(5 * 1024 * 1024) + '"}' } }), 'BAD_REQUEST');
  assert.equal(code({ postData: { contents: '{"payload":{}}' } }), 'BAD_REQUEST');
});

test('doGet: ?ping=1 pulang JSON tanpa data; tanpa param masih hidang HTML (mod Apps Script)', () => {
  const { env } = boot();
  const ping = env.call('doGet', { parameter: { ping: '1' } });
  assert.equal(ping.mime, 'JSON');
  assert.deepEqual(Object.keys(parse(ping).data).sort(), ['app', 'version']);
  const page = env.call('doGet');
  assert.match(page.html, /id="app"/);
  assert.match(env.call('doGet', { parameter: { ping: '0' } }).html, /id="app"/);
});

function build(env) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'okd-build-'));
  const run = () => execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'build.js')], {
    env: Object.assign({}, process.env, { BUILD_OUT: out }, env), stdio: 'pipe'
  }).toString();
  return { out, run };
}

test('build pages: CSP, config.js sebelum SheetJS, tiada scriptlet, URL disahkan', () => {
  const URL_OK = 'https://script.google.com/macros/s/AKfycbxTEST_abc-123/exec';
  const b = build({ APPS_SCRIPT_URL: URL_OK });
  b.run();
  const html = fs.readFileSync(path.join(b.out, 'pages', 'index.html'), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /connect-src https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com/);
  assert.ok(html.indexOf('src="config.js"') > 0 && html.indexOf('src="config.js"') < html.indexOf('src="https://cdn.sheetjs.com'));
  assert.ok(!/<\?/.test(html));
  assert.ok(!html.includes('<base '));
  assert.equal(fs.readFileSync(path.join(b.out, 'pages', 'config.js'), 'utf8').trim(), `window.OKD_API_URL = "${URL_OK}";`);
  assert.ok(fs.existsSync(path.join(b.out, 'pages', '.nojekyll')));
  // URL workspace domain pun sah
  build({ APPS_SCRIPT_URL: 'https://script.google.com/a/macros/syarikat.com.my/s/AKfycb_x/exec' }).run();
});

test('build pages: URL tak sah ditolak (bukan https, bukan script.google.com, suntikan skrip); kosong = amaran sahaja', () => {
  ['http://script.google.com/macros/s/ABC/exec', 'https://evil.example.com/macros/s/ABC/exec',
    'https://script.google.com/macros/s/ABC/exec"; alert(1);//', 'https://script.google.com/macros/s/ABC/dev',
    'https://script.google.com.evil.com/macros/s/ABC/exec'].forEach((u) => {
    assert.throws(() => build({ APPS_SCRIPT_URL: u }).run(), /tak sah/, u);
  });
  // fail konfigurasi kosong (bukan pages.config.json sebenar yang mungkin sudah ada URL)
  const empty = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'okd-cfg-')), 'c.json');
  fs.writeFileSync(empty, '{ "apiUrl": "" }');
  assert.match(build({ APPS_SCRIPT_URL: '', PAGES_CONFIG: empty }).run(), /KOSONG/);
  // tanpa pemboleh ubah, URL dibaca dari fail konfigurasi
  const filled = path.join(path.dirname(empty), 'f.json');
  fs.writeFileSync(filled, '{ "apiUrl": "https://script.google.com/macros/s/AKfy_FILE/exec" }');
  const b = build({ APPS_SCRIPT_URL: '', PAGES_CONFIG: filled });
  assert.match(b.run(), /pages\.config\.json/);
  assert.match(fs.readFileSync(path.join(b.out, 'pages', 'config.js'), 'utf8'), /AKfy_FILE/);
  // pemboleh ubah persekitaran diutamakan
  const c = build({ APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfy_ENV/exec', PAGES_CONFIG: filled });
  c.run();
  assert.match(fs.readFileSync(path.join(c.out, 'pages', 'config.js'), 'utf8'), /AKfy_ENV/);
});
