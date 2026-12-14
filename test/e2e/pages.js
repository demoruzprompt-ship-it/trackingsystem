'use strict';
/**
 * E2E mod GitHub Pages dalam Chromium: pages/index.html dihidang dari origin lain, panggilan API ialah
 * fetch POST ke URL /exec (dipintas dan dijawab oleh doPost dalam mock Apps Script, dengan CORS seperti Google).
 * Tujuan: pastikan CSP tak menyekat apa-apa yang diperlukan (termasuk SheetJS) dan aliran utama jalan.
 * NOTA: tingkah laku CORS/redirect Google sebenar tak boleh dibuktikan di sini.
 *
 *   node test/e2e/pages.js
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const XLSX = require('../vendor/xlsx.full.min.js');

const API = 'https://script.google.com/macros/s/AKfycbTESTPAGES/exec';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'okd-pages-'));
// fail konfigurasi kosong supaya build tak jatuh balik ke pages.config.json sebenar (URL deployment sebenar tak boleh disentuh ujian)
const emptyCfg = path.join(tmp, 'empty.json');
fs.writeFileSync(emptyCfg, '{ "apiUrl": "" }');
const buildTo = (name, url) => {
  const out = path.join(tmp, name);
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'tools', 'build.js')], {
    env: Object.assign({}, process.env, { BUILD_OUT: out, APPS_SCRIPT_URL: url, PAGES_CONFIG: emptyCfg }), stdio: 'pipe'
  });
  return out;
};
const good = buildTo('good', API);
const noCfg = buildTo('nocfg', '');
process.env.OKD_SRC = path.join(good, 'dist');
const { createEnv } = require('../gas-mock');
const { makeReport } = require('../helpers');

let failures = 0;
const check = (n, c, x) => { if (c) console.log('  PASS ' + n); else { failures++; console.log('  FAIL ' + n + (x ? ' :: ' + x : '')); } };

function serve(dir) {
  const server = http.createServer((req, res) => {
    const f = req.url === '/config.js' ? 'config.js' : 'index.html';
    res.setHeader('content-type', f.endsWith('.js') ? 'application/javascript' : 'text/html');
    res.end(fs.readFileSync(path.join(dir, 'pages', f)));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, url: 'http://127.0.0.1:' + server.address().port + '/' })));
}

(async () => {
  const env = createEnv();
  const { adminPin } = env.setup();
  const s1 = await serve(good);
  const s2 = await serve(noCfg);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const apiCalls = [];
  let mode = 'ok';
  await page.route('https://cdn.sheetjs.com/**', (r) => r.fulfill({ path: path.join(__dirname, '..', 'vendor', 'xlsx.full.min.js'), contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' } }));
  // pengawal: sebarang permintaan ke script.google.com selain URL ujian digagalkan, bukan dihantar ke Internet
  const guard = (route) => { failures++; console.log('  FAIL permintaan tak dijangka ke ' + route.request().url()); return route.abort(); };
  await ctx.route(/^https:\/\/script\.google(usercontent)?\.com\//, guard);
  await page.route(API, (route) => {
    const req = route.request();
    apiCalls.push({ method: req.method(), ct: req.headers()['content-type'], cred: req.headers()['cookie'] || '' });
    if (mode === 'html') return route.fulfill({ status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html>Sign in</html>' });
    const out = env.call('doPost', { postData: { contents: req.postData() } });
    let body = out.text;
    if (mode === 'old') { // meniru Apps Script lama: dashboard.summary tanpa data chart
      const j = JSON.parse(body);
      if (j.data && j.data.series) { delete j.data.series; delete j.data.by_coordinator; }
      body = JSON.stringify(j);
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: body });
  });

  console.log('Mod Pages');
  await page.goto(s1.url);
  await page.waitForSelector('input[type=password]');
  await page.fill('input[type=text]', 'admin');
  await page.fill('input[type=password]', adminPin);
  await page.click('button[type=submit]');
  await page.waitForSelector('text=Tukar PIN sementara');
  const pw = page.locator('input[type=password]');
  await pw.nth(0).fill(adminPin); await pw.nth(1).fill('731946'); await pw.nth(2).fill('731946');
  await page.click('button[type=submit]');
  await page.waitForSelector('.sidenav');
  check('login + tukar PIN melalui fetch', (await page.textContent('h1')).includes('Hai, Admin'));
  check('permintaan POST text/plain, tanpa cookie', apiCalls.length > 0 && apiCalls.every((c) => c.method === 'POST' && /^text\/plain/.test(c.ct) && c.cred === ''));

  const f = path.join(tmp, 'ff.xlsx');
  const rows = makeReport({ kind: 'FF', date: '2026-12-09', count: 30, callBy: ['Umai'] });
  const aoa = [['WOT', 'ORDER ID', 'DATE', 'TIME', 'ORDER TYPE', 'SUB ORDER TYPE', 'STATE', 'ZONE', 'STATUS', 'CALL BY', 'CONTACT NO']]
    .concat(rows.map((r) => [r.wot, r.order_id, r.date, r.time, r.order_type, r.sub_order_type, r.state, r.zone, r.status_raw, r.call_by, '0123456789']));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'FF');
  fs.writeFileSync(f, Buffer.from(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
  await page.click('.sidenav [data-route="upload"]');
  await page.setInputFiles('input[type=file]', f);
  await page.waitForSelector('text=Semak (preview)');
  await page.click('text=Semak (preview)');
  await page.waitForSelector('text=Ringkasan sebelum simpan');
  await page.click('button:has-text("Simpan")');
  await page.waitForSelector('text=Siap disimpan');
  check('upload melalui fetch (SheetJS jalan di bawah CSP)', env.table('ORD_2026_12').length === 30);
  check('PII tak sampai ke sheet', !JSON.stringify(env.table('ORD_2026_12')).includes('0123456789'));
  await page.click('.sidenav [data-route="order"]');
  await page.waitForSelector('table');
  check('skrin Order muat data', (await page.textContent('main')).includes('30 order'));

  console.log('Backend lama (tiada data chart)');
  mode = 'old';
  await page.click('.sidenav [data-route="dashboard"]');
  await page.waitForSelector('.stat');
  await page.waitForSelector('.alert.warn');
  check('backend lama: kad angka tetap keluar, chart beri mesej deploy semula',
    (await page.locator('.cards .stat').count()) >= 6 && (await page.textContent('.alert.warn')).includes('Deploy semula'));
  check('backend lama: tiada mesej ralat merah', (await page.locator('.alert.err').count()) === 0);
  mode = 'ok';

  console.log('URL salah / tiada config');
  mode = 'html';
  await page.click('.sidenav [data-route="dashboard"]');
  await page.waitForSelector('.alert.err');
  check('respons bukan JSON: mesej jelas', (await page.textContent('.alert.err')).includes('bukan daripada sistem'));
  mode = 'ok';
  const p2 = await ctx.newPage();
  await p2.goto(s2.url);
  await p2.waitForSelector('input[type=password]');
  await p2.fill('input[type=text]', 'admin'); await p2.fill('input[type=password]', '731946');
  await p2.click('button[type=submit]');
  await p2.waitForSelector('.alert.err:not(.hidden)');
  const t2 = await p2.textContent('.alert.err'); check('tiada URL dikonfigur: mesej jelas', t2.includes('belum ditetapkan'), t2);

  const csp = errors.filter((e) => /Content Security Policy|Refused to/i.test(e));
  check('tiada pelanggaran CSP', csp.length === 0, csp.join(' | '));
  const other = errors.filter((e) => !/Content Security Policy|Refused to|Failed to load resource/i.test(e));
  check('tiada ralat JS lain', other.length === 0, other.join(' | '));
  await browser.close(); s1.server.close(); s2.server.close();
  console.log(failures ? `\n${failures} GAGAL` : '\nSemua semakan E2E Pages lulus');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
