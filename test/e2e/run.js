'use strict';
/**
 * E2E dalam Chromium sebenar. Frontend dari dist/Index.html, backend = kod .gs sebenar
 * yang berjalan dalam mock Apps Script (test/gas-mock.js). google.script.run digantikan
 * dengan shim fetch -> /rpc -> api(). SheetJS dimuat dari CDN (disekat dan dihidang dari
 * fail tempatan; SRI tetap disemak oleh browser).
 *
 *   node tools/build.js && node test/e2e/run.js [folder-screenshot]
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const XLSX = require('../vendor/xlsx.full.min.js');
process.env.OKD_SRC = path.join(__dirname, '..', '..', 'dist');
const { createEnv } = require('../gas-mock');
const { makeReport, serialOf } = require('../helpers');

const OUT = process.argv[2] || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

const SHIM = `<script>(function(){function mk(){var s,f;var o={withSuccessHandler:function(x){s=x;return o},withFailureHandler:function(x){f=x;return o},
api:function(a,t,p){fetch('/rpc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({a:a,t:t||null,p:p||{}})})
.then(function(r){return r.json()}).then(function(j){if(s)s(j)}).catch(function(e){if(f)f(e)})}};return o}
window.google={script:{get run(){return mk()}}}})();</script>`;

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('  PASS ' + name);
  else { failures++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
}

function writeXlsx(file, rows, { serial = true } = {}) {
  const head = ['No', 'WOT', 'ORDER ID', 'DATE', 'TIME', 'ISP NAME', 'ORDER TYPE', 'SUB ORDER TYPE', 'CUSTOMER TYPE', 'CUSTOMER NAME',
    'CONTACT NO', 'STATE', 'ZONE', 'ADDRESS', 'MAXPERT', 'ONT PASSWORD', 'STATE', 'STATUS', 'RETURN REASON', 'CALL BY'];
  const aoa = [head];
  rows.forEach((r, i) => aoa.push([i + 1, r.wot, r.order_id, r.date, r.time, r.isp_name, r.order_type, r.sub_order_type, r.customer_type,
    'Ali', '0123456789', r.state, r.zone, r.address, r.maxpert, 'pw' + i, 'X', r.status_raw, r.return_reason, r.call_by]));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (serial) {
    const dcol = head.indexOf('DATE');
    for (let r = 1; r < aoa.length; r++) ws[XLSX.utils.encode_cell({ r, c: dcol })] = { t: 'n', v: serialOf('2026-12-09'), z: 'dd/mm/yyyy' };
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'FF');
  fs.writeFileSync(file, Buffer.from(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
}

(async () => {
  const env = createEnv();
  const { adminPin } = env.setup();
  const html = env.call('doGet').html.replace('<body>', '<body>' + SHIM);
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/rpc') {
      let b = '';
      req.on('data', (c) => { b += c; });
      req.on('end', () => {
        const j = JSON.parse(b);
        const out = env.api(j.a, j.t, j.p);
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(out));
      });
    } else { res.setHeader('content-type', 'text/html'); res.end(html); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port + '/';

  const ffFile = path.join(OUT, 'ff-09-12.xlsx');
  writeXlsx(ffFile, makeReport({ kind: 'FF', date: '2026-12-09', count: 80, complete: 64, ret: 8, wip: 8, callBy: ['Umai', 'Luqman'] }));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') pageErrors.push('console: ' + m.text()); });
  await page.route('https://cdn.sheetjs.com/**', (route) => route.fulfill({
    path: path.join(__dirname, '..', 'vendor', 'xlsx.full.min.js'), contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }
  }));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });

  console.log('S-01 Login');
  await page.goto(url);
  await page.waitForSelector('input[type=password]');
  check('SheetJS dimuat dengan SRI', await page.evaluate(() => typeof XLSX !== 'undefined'));
  await shot('01-login');
  await page.fill('input[type=text]', 'admin');
  await page.fill('input[type=password]', '000999');
  await page.click('button[type=submit]');
  await page.waitForSelector('.alert.err:not(.hidden)');
  check('PIN salah dipaparkan', (await page.textContent('.alert.err')).includes('Baki cubaan: 4'));
  await page.fill('input[type=password]', adminPin);
  await page.click('button[type=submit]');
  await page.waitForSelector('text=Tukar PIN sementara');
  check('PIN sementara dipaksa tukar', true);
  const pw = page.locator('input[type=password]');
  await pw.nth(0).fill(adminPin); await pw.nth(1).fill('123456'); await pw.nth(2).fill('123456');
  await page.click('button[type=submit]');
  await page.waitForSelector('.alert.err:not(.hidden)');
  check('PIN lemah ditolak', (await page.textContent('.alert.err')).includes('berturutan'));
  await pw.nth(1).fill('731946'); await pw.nth(2).fill('731946');
  await page.click('button[type=submit]');
  await page.waitForSelector('.bottomnav');
  check('masuk dashboard', (await page.textContent('h1')).includes('Hai, Admin'));
  await shot('02-dashboard-phone');
  await page.waitForSelector('.charts .donut');
  await page.screenshot({ path: path.join(OUT, '02b-dashboard-phone-full.png'), fullPage: true });

  console.log('S-03 Upload');
  await page.click('.bottomnav >> text=Menu');
  await page.click('main >> text=Upload report');
  await page.setInputFiles('input[type=file]', ffFile);
  await page.waitForSelector('text=Semak (preview)');
  const info = await page.textContent('main');
  check('80 row dikesan', info.includes('80 row data'));
  check('header ikut nama; column peribadi dibuang', info.includes('Column dibuang') && !info.includes('CONTACT NO') );
  await shot('03-upload-parsed');
  await page.click('text=Semak (preview)');
  await page.waitForSelector('text=Ringkasan sebelum simpan');
  const cards = await page.$$eval('.stat', (els) => els.map((e) => e.textContent));
  check('preview: Baru 80', cards[0].startsWith('80'), cards.join('|'));
  check('preview: tiada tulis lagi', env.table('ORD_2026_12').length === 0);
  await shot('04-upload-preview');
  await page.click('button:has-text("Simpan")');
  await page.waitForSelector('text=Siap disimpan');
  check('commit: 80 order dalam sheet', env.table('ORD_2026_12').length === 80);
  check('PII tak sampai ke sheet', !JSON.stringify(env.table('ORD_2026_12')).match(/0123456789|pw\d/));
  check('tarikh serial Excel -> 2026-12-09', env.table('ORD_2026_12').every((r) => r.date === '2026-12-09'));
  await shot('05-upload-done');

  await page.click('text=Upload fail lain');
  await page.setInputFiles('input[type=file]', ffFile);
  await page.waitForSelector('text=Semak (preview)');
  await page.click('text=Semak (preview)');
  await page.waitForSelector('text=Ringkasan sebelum simpan');
  const cards2 = await page.$$eval('.stat', (els) => els.map((e) => e.textContent));
  check('upload ulang: Baru 0, Dilangkau 80', cards2[0].startsWith('0') && cards2[2].startsWith('80'), cards2.join('|'));
  check('butang Simpan dimatikan bila tiada perubahan', await page.locator('button:has-text("Simpan")').isDisabled());

  console.log('S-03 fail rosak');
  const badFile = path.join(OUT, 'bukan-report.xlsx');
  const wb2 = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb2, XLSX.utils.aoa_to_sheet([['NAMA', 'UMUR'], ['Ali', 3]]), 'S');
  fs.writeFileSync(badFile, Buffer.from(XLSX.write(wb2, { type: 'array', bookType: 'xlsx' })));
  await page.setInputFiles('input[type=file]', badFile);
  await page.waitForSelector('.alert.err');
  check('fail bukan report: mesej jelas', (await page.textContent('.alert.err')).includes('Header tak dijumpai'));
  const halfFile = path.join(OUT, 'tiada-status.xlsx');
  const wb3 = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb3, XLSX.utils.aoa_to_sheet([['WOT', 'ORDER ID', 'DATE', 'ORDER TYPE'], ['W1', 'O1', '09/12/2026', 'Relocation']]), 'S');
  fs.writeFileSync(halfFile, Buffer.from(XLSX.write(wb3, { type: 'array', bookType: 'xlsx' })));
  await page.setInputFiles('input[type=file]', halfFile);
  await page.waitForSelector('text=Column wajib tak dijumpai');
  check('column wajib hilang: disenaraikan', (await page.textContent('.alert.err')).includes('STATUS'));

  console.log('S-08 Setting (admin)');
  await page.click('.bottomnav >> text=Menu');
  await page.click('main >> text=Setting');
  await page.click('[role=tab]:has-text("Pengguna")');
  await page.waitForSelector('text=Tambah user');
  const addInputs = page.locator('form.card input[type=text]');
  await addInputs.nth(0).fill('Umai Binti Ali');
  await addInputs.nth(1).fill('umai');
  await page.click('button:has-text("Tambah user")');
  await page.waitForSelector('.pin');
  const tempPin = (await page.textContent('.pin')).trim();
  check('PIN sementara dipapar dalam modal', /^\d{6}$/.test(tempPin));
  await shot('06-temp-pin-modal');
  await page.click('button:has-text("Dah salin")');
  check('user dicipta', env.table('Users').length === 2);
  await page.click('[role=tab]:has-text("Target KPI")');
  await page.waitForSelector('text=Max-WiFi');
  check('Max-WiFi: "Belum diberi"', (await page.textContent('main')).includes('Belum diberi'));
  await shot('07-kpi-setting');
  await page.click('[role=tab]:has-text("Status")');
  await page.waitForSelector('text=Tambah baris');
  await shot('08-status-setting');

  console.log('Desktop');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.click('.sidenav [data-route="upload"]');
  await shot('09-desktop-upload');
  await page.click('.sidenav [data-route="setting"][data-sub="akaun"]');
  await page.click('[role=tab]:has-text("Pengguna")');
  await page.waitForSelector('table');
  await shot('10-desktop-users');
  await page.setViewportSize({ width: 390, height: 844 });

  console.log('Fasa 3: CALL BY + Order (admin, desktop)');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.click('.sidenav [data-route="setting"][data-sub="akaun"]');
  await page.click('[role=tab]:has-text("CALL BY")');
  await page.waitForSelector('text=Tambah baris');
  await page.click('button:has-text("Tambah baris")');
  await page.fill('input[aria-label="CALL BY 1"]', 'Umai');
  await page.selectOption('select[aria-label="User untuk CALL BY 1"]', 'U002');
  await page.click('button:has-text("Simpan")');
  await page.waitForSelector('text=40 order Unassigned di-assign');
  check('CALL BY Umai -> Umai: 40 order di-assign', env.table('ORD_2026_12').filter((r) => r.coordinator_id === 'U002').length === 40);
  await shot('12-callby');

  await page.click('.sidenav [data-route="order"]');
  await page.waitForSelector('table');
  check('Order: halaman 1 / 2, 80 order', (await page.textContent('main')).includes('80 order · halaman 1 / 2'));
  check('Order: 50 baris di halaman 1', (await page.locator('tbody tr').count()) === 50);
  await shot('13-orders-desktop');
  // pilih 3 baris Unassigned dan assign kepada Umai
  await page.selectOption('.filters select >> nth=2', 'none');
  await page.click('button:has-text("Tapis")');
  await page.waitForSelector('text=40 order');
  const chk = page.locator('tbody input[type=checkbox]');
  await chk.nth(0).check(); await chk.nth(1).check(); await chk.nth(2).check();
  await page.selectOption('.assignbar select', 'U002');
  await page.click('button:has-text("Assign (3)")');
  await page.waitForSelector('text=3 order di-assign kepada');
  check('Assign 3 order: sheet dikemas kini', env.table('ORD_2026_12').filter((r) => r.coordinator_id === 'U002').length === 43);
  // edit
  await page.selectOption('.filters select >> nth=2', '');
  await page.click('button:has-text("Tapis")');
  await page.waitForSelector('table');
  await page.locator('tbody button:has-text("Edit")').first().click();
  await page.waitForSelector('.modal');
  await page.locator('.modal').getByLabel('STATE', { exact: true }).fill('Johor');
  await page.click('.modal button:has-text("Simpan")');
  await page.waitForSelector('text=Disimpan.');
  check('Edit order: state berubah dan ditanda diedit', env.table('ORD_2026_12').filter((r) => r.state === 'Johor' && r.edited_fields === 'state').length === 1);
  // tambah order
  await page.click('button:has-text("Tambah order")');
  await page.waitForSelector('.modal');
  await page.locator('.modal').getByLabel('WOT', { exact: true }).fill('E2E-0001');
  await page.locator('.modal').getByLabel('ORDER ID', { exact: true }).fill('E2E-ORD-1');
  await page.locator('.modal').getByLabel('ORDER TYPE', { exact: true }).fill('Relocation');
  await page.locator('.modal').getByLabel('STATUS (asal)', { exact: true }).fill('Completed');
  await shot('14-order-form');
  await page.click('.modal button:has-text("Simpan")');
  await page.waitForSelector('text=Disimpan.');
  check('Tambah order manual', env.table('ORD_2026_12').some((r) => r.wot === 'E2E-0001' && r.source === 'manual'));

  console.log('Fasa 4: Dashboard + Report');
  await page.click('.sidenav [data-route="dashboard"]');
  await page.waitForSelector('.stat');
  await page.locator('input[type=date]').fill('2026-12-09');
  await page.waitForFunction(() => document.querySelector('.stat .num') && document.querySelector('.stat .num').textContent === '80');
  const dnums = await page.$$eval('.cards .stat .num', (e) => e.map((x) => x.textContent));
  check('Dashboard 09/12: Total 80, FF 80, AA 0, Complete 64, Return 8, WIP 8', dnums.join(',') === '80,80,0,64,8,8', dnums.join(','));
  await page.waitForSelector('.charts .donut');
  const donutTxt = await page.textContent('.charts .donut');
  check('Carta: donut status papar jumlah 80', /80order$/.test(donutTxt.trim()), donutTxt);
  check('Carta: trend ada 7 lajur dan bar ikut coordinator wujud',
    (await page.locator('.trend .col').count()) === 7 && (await page.locator('.hbars .hrow').count()) >= 1);
  const legendTxt = (await page.locator('.donutwrap .legend').textContent()).replace(/\s+/g, ' ');
  check('Carta: legend Complete 64, WIP 8, Return 8', /Complete64/.test(legendTxt.replace(/ /g, '')) && /WIP8/.test(legendTxt.replace(/ /g, '')) && /Return8/.test(legendTxt.replace(/ /g, '')), legendTxt);
  await shot('15-dashboard-desktop');
  await page.screenshot({ path: path.join(OUT, '15c-dashboard-charts.png'), fullPage: true });
  await page.click('.tabs >> text=Bulanan');
  await page.waitForFunction(() => document.querySelector('.stat .num').textContent === '81');
  check('Dashboard bulanan termasuk order manual (81)', true);
  await page.waitForFunction(() => document.querySelectorAll('.trend .col').length === 31);
  check('Carta bulanan ada 31 lajur', true);

  console.log('Menu kiri: kumpulan boleh minimize/maximize');
  const grp = page.locator('.navhead[aria-controls="nav-order"]');
  check('Kumpulan Order terbuka secara lalai', (await grp.getAttribute('aria-expanded')) === 'true' && await page.locator('#nav-order').isVisible());
  await grp.click();
  check('Klik kumpulan Order: dilipat (sub-menu tersembunyi)', (await grp.getAttribute('aria-expanded')) === 'false' && !(await page.locator('#nav-order').isVisible()));
  await page.click('.sidenav [data-route="kpi"]');
  await page.waitForSelector('h1');
  check('Selepas pindah skrin, kumpulan yang dilipat kekal dilipat', !(await page.locator('#nav-order').isVisible()));
  await page.click('.navhead[aria-controls="nav-order"]');
  check('Klik semula: dibuka semula', await page.locator('#nav-order').isVisible());
  await page.click('.sidenav [data-route="setting"][data-sub="callby"]');
  await page.waitForSelector('.tabs [aria-selected="true"]:has-text("CALL BY")');
  check('Sub-menu Setting > CALL BY terus buka tab CALL BY', true);
  await shot('15b-sidebar');
  await page.click('.navtoggle');
  check('Butang hamburger sembunyikan menu kiri', !(await page.locator('.sidebar').isVisible()));
  await page.click('.navtoggle');
  check('Butang hamburger tunjuk menu kiri semula', await page.locator('.sidebar').isVisible());
  await page.click('.sidenav [data-route="dashboard"]');
  await page.waitForSelector('.charts .donut');
  await page.click('.sidenav [data-route="report"]');
  await page.waitForSelector('table');
  await page.locator('input[type=date]').fill('2026-12-09');
  await page.waitForFunction(() => /Umai/i.test(document.querySelector('tbody').textContent));
  const rep = await page.$$eval('tbody tr', (rows) => rows.map((r) => r.textContent));
  check('Report 09/12: baris Umai + Unassigned ada', rep.some((r) => r.startsWith('UMAI BINTI ALI') || r.startsWith('Umai')) && rep.some((r) => r.startsWith('Unassigned')), rep.join('|'));
  check('Report: jumlah = 80', (await page.textContent('tfoot')).includes('80'));
  await shot('16-report-desktop');

  console.log('Fasa 5: Device');
  await page.click('.sidenav [data-route="device"]');
  await page.waitForSelector('table');
  check('Device auto-cipta untuk order Device Delivery', env.table('Devices').length >= 1);
  await page.locator('tbody select').first().selectOption('Router');
  await page.locator('tbody button:has-text("Dah bagi")').first().click();
  await page.waitForSelector('text=Ditanda dah bagi.');
  check('Device ditanda Dah bagi dengan jenis Router', env.table('Devices').some((d) => d.status === 'Dah bagi' && d.device_type === 'Router'));
  await shot('17-device-desktop');

  console.log('Fasa 6: Master List + KPI');
  const masterFile = path.join(OUT, 'master.xlsx');
  const mAoa = [['MONTH', 'ORDER TYPE', 'WOT', 'FROM MCAT', 'DERUPDATED VERSION 2', 'NAMA']];
  for (let i = 0; i < 100; i++) mAoa.push(['Aug 2026', 'FTTX Assurance', 'W' + i, i < 92 ? 'On Time' : 'Delayed>30', i < 88 ? 'Completed' : 'Returned', 'Ali']);
  mAoa.push(['Aug 2026', 'Service Request', 'X1', 'On Time', 'Completed', 'Ali']);
  const wbm = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbm, XLSX.utils.aoa_to_sheet(mAoa), 'Master');
  fs.writeFileSync(masterFile, Buffer.from(XLSX.write(wbm, { type: 'array', bookType: 'xlsx' })));
  await page.click('.sidenav [data-route="upload"]');
  await page.selectOption('main select', 'master');
  await page.waitForSelector('text=Upload Master List');
  await page.setInputFiles('input[type=file]', masterFile);
  await page.waitForSelector('text=Semak setiap nilai');
  check('Master: row luar skop dibuang (1)', (await page.textContent('main')).includes('Luar skop dibuang: 1'));
  await shot('18-master-classify');
  await page.click('button:has-text("Kira dan semak")');
  await page.waitForSelector('text=Ringkasan sebelum simpan');
  check('Master: preview tak tulis', env.table('KPI_Monthly').length === 0);
  const mt = await page.textContent('main');
  check('Master preview: MCAT 92% dan FTR 88%', mt.includes('92%') && mt.includes('88%'));
  await page.click('button:has-text("Simpan")');
  await page.waitForSelector('text=Skor berwajaran');
  check('Master: KPI_Monthly ditulis (2 baris)', env.table('KPI_Monthly').length === 2);
  await page.locator('input[type=month]').fill('2026-08');
  await page.waitForFunction(() => /92/.test(document.querySelector('tbody').textContent));
  check('KPI Ogos: MCAT Capai, FTR Capai', (await page.$$eval('tbody tr', (r) => r.slice(0, 2).map((x) => x.textContent))).every((t) => t.includes('Capai')));
  await shot('19-kpi-desktop');
  await page.locator('tbody tr:has-text("NPS") button:has-text("Isi")').click();
  await page.locator('.modal input[type=number]').fill('82');
  await page.click('.modal button:has-text("Simpan")');
  await page.waitForSelector('text=Disimpan.');
  check('KPI manual NPS 82 disimpan', env.table('KPI_Monthly').some((r) => r.kpi_id === 'nps' && Number(r.manual_value) === 82));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('.bottomnav >> text=Order');
  await page.waitForSelector('.tablewrap');
  await shot('20-orders-phone');
  await page.click('.bottomnav >> text=Device');
  await page.waitForSelector('text=Device pending');
  await shot('21-device-phone');

  console.log('R-02 (coordinator)');
  await page.click('button:has-text("Keluar")');
  await page.waitForSelector('input[type=password]');
  await page.fill('input[type=text]', 'umai');
  await page.fill('input[type=password]', tempPin);
  await page.click('button[type=submit]');
  await page.waitForSelector('text=Tukar PIN sementara');
  await pw.nth(0).fill(tempPin); await pw.nth(1).fill('582047'); await pw.nth(2).fill('582047');
  await page.click('button[type=submit]');
  await page.waitForSelector('.bottomnav');
  await page.click('.bottomnav >> text=Menu');
  await page.click('main >> text=Setting');
  check('R-02 hanya nampak tab Akaun', (await page.locator('[role=tab]').allTextContents()).join() === 'Akaun');
  const direct = await page.evaluate(() => new Promise((res) => {
    const t = sessionStorage.getItem('okd_token');
    google.script.run.withSuccessHandler(res).api('users.create', t, { name: 'Hack', username: 'hacker', role: 'admin' });
  }));
  check('R-02 panggil users.create terus: FORBIDDEN', direct.ok === false && direct.error.code === 'FORBIDDEN');
  check('tiada user hacker', !env.table('Users').some((u) => u.username === 'hacker'));
  await shot('11-coordinator-setting');

  console.log('Sesi tamat');
  env.advance(6 * 3600 * 1000 + 5000);
  await page.click('.bottomnav >> text=Menu');
  await page.click('main >> text=Upload report');
  await page.setInputFiles('input[type=file]', ffFile);
  await page.waitForSelector('text=Semak (preview)');
  await page.click('text=Semak (preview)');
  await page.waitForSelector('input[type=password]');
  check('sesi tamat: kembali ke login dengan mesej', (await page.textContent('.alert.err')).includes('Sesi tamat'));

  check('tiada ralat JS/console dalam halaman', pageErrors.length === 0, pageErrors.join(' | '));
  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} GAGAL` : '\nSemua semakan E2E lulus');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
