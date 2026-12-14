#!/usr/bin/env node
'use strict';
/**
 * Gabung src/ menjadi 3 fail untuk di-paste ke Apps Script (06-IPD "Deploy"):
 *   dist/Code.gs         semua .gs
 *   dist/Index.html      Index + Style + Parse + Client (include dibuka)
 *   dist/appsscript.json manifest
 * Juga semak syntax semua JS (server dan client) supaya ralat tak sampai ke deploy.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src');
// BUILD_OUT: folder lain untuk output (ujian guna ini supaya tak bertindih dengan dist/ sebenar)
const outRoot = process.env.BUILD_OUT || root;
const dist = path.join(outRoot, 'dist');
const ORDER = ['Config.gs', 'Util.gs', 'Db.gs', 'Auth.gs', 'Settings.gs', 'Upload.gs', 'Summary.gs', 'Devices.gs', 'Orders.gs', 'Kpi.gs', 'Setup.gs', 'Api.gs'];

const all = fs.readdirSync(src).filter((f) => f.endsWith('.gs')).sort();
const missing = all.filter((f) => ORDER.indexOf(f) < 0);
if (missing.length) throw new Error('Fail .gs belum disenaraikan dalam ORDER: ' + missing.join(', '));

fs.mkdirSync(dist, { recursive: true });

const code = ORDER.map((f) => `// ===================== ${f} =====================\n` + fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
new vm.Script(code, { filename: 'dist/Code.gs' }); // syntax check
fs.writeFileSync(path.join(dist, 'Code.gs'), code);

const html = fs.readFileSync(path.join(src, 'Index.html'), 'utf8')
  .replace(/<\?!=\s*include_\('(\w+)'\)\s*\?>/g, (_, n) => fs.readFileSync(path.join(src, n + '.html'), 'utf8'));
if (/<\?/.test(html.replace(/<\?xml/g, ''))) throw new Error('Tinggal scriptlet "<?" dalam Index.html selepas include');
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
if (scripts.length < 2) throw new Error('Skrip inline tak dijumpai');
scripts.forEach((js, i) => new vm.Script(js, { filename: 'Index.html#script' + i })); // syntax check
fs.writeFileSync(path.join(dist, 'Index.html'), html);

fs.copyFileSync(path.join(src, 'appsscript.json'), path.join(dist, 'appsscript.json'));
JSON.parse(fs.readFileSync(path.join(dist, 'appsscript.json'), 'utf8'));

const kb = (f) => (fs.statSync(path.join(dist, f)).size / 1024).toFixed(1) + ' KB';
console.log(`dist/Code.gs ${kb('Code.gs')} | dist/Index.html ${kb('Index.html')} | dist/appsscript.json ${kb('appsscript.json')}`);

/* ---------- GitHub Pages: frontend sahaja, backend = Apps Script web app (doPost) ---------- */
const pagesDir = path.join(outRoot, 'pages');
const API_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]+\/exec$/;
let apiUrl = String(process.env.APPS_SCRIPT_URL || '').trim();
let apiUrlFrom = 'APPS_SCRIPT_URL';
if (!apiUrl) {
  apiUrlFrom = 'pages.config.json';
  apiUrl = String(JSON.parse(fs.readFileSync(process.env.PAGES_CONFIG || path.join(root, 'pages.config.json'), 'utf8')).apiUrl || '').trim();
}
if (apiUrl && !API_URL_RE.test(apiUrl)) {
  throw new Error(`URL Apps Script dari ${apiUrlFrom} tak sah. Bentuk: https://script.google.com/macros/s/<ID>/exec`);
}
const CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline' https://cdn.sheetjs.com",
  "style-src 'unsafe-inline'",
  "font-src data:",
  "img-src 'self' data:",
  "connect-src https://script.google.com https://script.googleusercontent.com",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');
let pagesHtml = html.replace('<base target="_top">', '').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="' + CSP + '">');
if (pagesHtml === html) throw new Error('Tag meta charset tak dijumpai untuk suntik CSP');
const sheetTag = '<script src="https://cdn.sheetjs.com/';
if (pagesHtml.indexOf(sheetTag) < 0) throw new Error('Tag SheetJS tak dijumpai');
pagesHtml = pagesHtml.replace(sheetTag, '<script src="config.js"></script>\n  ' + sheetTag);
fs.rmSync(pagesDir, { recursive: true, force: true });
fs.mkdirSync(pagesDir, { recursive: true });
fs.writeFileSync(path.join(pagesDir, 'index.html'), pagesHtml);
fs.writeFileSync(path.join(pagesDir, 'config.js'), 'window.OKD_API_URL = ' + JSON.stringify(apiUrl) + ';\n');
fs.writeFileSync(path.join(pagesDir, '.nojekyll'), '');
console.log(`pages/index.html ${(fs.statSync(path.join(pagesDir, 'index.html')).size / 1024).toFixed(1)} KB | API URL: ` +
  (apiUrl ? `ditetapkan (${apiUrlFrom})` : 'KOSONG (isi pages.config.json atau pemboleh ubah APPS_SCRIPT_URL)'));
