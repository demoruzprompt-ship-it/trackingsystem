'use strict';
/** Build menghasilkan 3 fail yang boleh di-paste; suite Fasa 0-6 lulus terhadap hasil build. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');

test('npm run build: dist/Code.gs, Index.html, appsscript.json; tiada include/scriptlet tertinggal', () => {
  execFileSync(process.execPath, [path.join(root, 'tools', 'build.js')], { stdio: 'pipe' });
  assert.deepEqual(fs.readdirSync(dist).sort(), ['Code.gs', 'Index.html', 'appsscript.json']);
  const html = fs.readFileSync(path.join(dist, 'Index.html'), 'utf8');
  assert.ok(!/<\?!?=?/.test(html));
  assert.match(html, /var ReportParse/);
  assert.match(html, /google\.script\.run/);
  const code = fs.readFileSync(path.join(dist, 'Code.gs'), 'utf8');
  ['function setupSystem', 'function api(', 'function doGet', 'function uploadProcess_'].forEach((s) => assert.ok(code.includes(s), s));
});

test('suite Fasa 0 hingga 6 lulus terhadap dist/ (bukan hanya src/)', () => {
  const env = Object.assign({}, process.env, { OKD_SRC: dist });
  delete env.NODE_TEST_CONTEXT; // child mewarisi mod runner luar dan tak cetak teks
  const out = execFileSync(process.execPath, ['--test', '--test-reporter=tap', 'test/phase0.test.js', 'test/phase1.test.js', 'test/phase2.test.js', 'test/phase3.test.js', 'test/phase4.test.js', 'test/phase5.test.js', 'test/phase6.test.js'], {
    cwd: root, env, stdio: 'pipe'
  }).toString();
  assert.match(out, /# fail 0/);
  assert.match(out, /# pass (\d+)/);
});
