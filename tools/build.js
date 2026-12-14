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
const dist = path.join(root, 'dist');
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
