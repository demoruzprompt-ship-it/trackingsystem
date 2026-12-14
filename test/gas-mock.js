'use strict';
/**
 * Mock runtime Apps Script untuk test dalam Node. Sengaja KETAT pada perkara yang
 * selalu memakan developer Apps Script:
 *  - grid sheet terhad (1000 baris x 26 lajur) dan setValues di luar grid melempar ralat
 *  - setValues pada sel yang BUKAN format teks: "=..." jadi formula, "0123" jadi nombor 123
 *  - computeDigest/HMAC pulang byte BERTANDA (-128..127)
 *  - CacheService: had nilai 100KB, had kunci 250 aksara, TTL maksimum 21600s, ikut jam palsu
 *  - LockService: tryLock kali kedua semasa lock dipegang = false (kesan lock bersarang)
 *  - hasil api() mesti boleh diserialkan (tiada Date/function)
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = process.env.OKD_SRC || path.join(__dirname, '..', 'src');

function signedBytes(buf) {
  return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
}

/** Hasil dari konteks vm ada prototype berbeza: klon supaya deepEqual berfungsi. */
function clone(v) {
  return v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
}

function isEmpty(v) { return v === '' || v === null || v === undefined; }

class MockSheet {
  constructor(ss, name) {
    this.ss = ss; this.name = name;
    this.maxRows = 1000; this.maxCols = 26;
    this.rows = []; // rows[r] = array(1-based col index -> value), r 1-based
    this.formats = new Map(); // "r,c" -> format
    this.frozen = 0;
  }
  getName() { return this.name; }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  insertRowsAfter(pos, n) { this.maxRows += n; }
  insertColumnsAfter(pos, n) { this.maxCols += n; }
  setFrozenRows(n) { this.frozen = n; }
  getLastRow() {
    for (let r = this.rows.length - 1; r >= 1; r--) {
      const row = this.rows[r];
      if (row && row.some((v) => !isEmpty(v))) return r;
    }
    return 0;
  }
  getLastColumn() {
    let max = 0;
    this.rows.forEach((row) => { if (row) row.forEach((v, c) => { if (!isEmpty(v) && c > max) max = c; }); });
    return max;
  }
  getRange(r, c, nr = 1, nc = 1) { return new MockRange(this, r, c, nr, nc); }
  fmt(r, c) { return this.formats.get(r + ',' + c) || 'General'; }
  cell(r, c) { return (this.rows[r] && this.rows[r][c] !== undefined) ? this.rows[r][c] : ''; }
  put(r, c, v) {
    if (!this.rows[r]) this.rows[r] = [];
    this.rows[r][c] = v;
  }
}

class MockRange {
  constructor(sheet, r, c, nr, nc) {
    if (r < 1 || c < 1 || nr < 1 || nc < 1 || r + nr - 1 > sheet.maxRows || c + nc - 1 > sheet.maxCols) {
      throw new Error('The coordinates or dimensions of the range are invalid: ' + sheet.name +
        ' r' + r + ' c' + c + ' nr' + nr + ' nc' + nc + ' (grid ' + sheet.maxRows + 'x' + sheet.maxCols + ')');
    }
    this.s = sheet; this.r = r; this.c = c; this.nr = nr; this.nc = nc;
  }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.s.cell(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  setValues(vals) {
    if (!Array.isArray(vals) || vals.length !== this.nr) throw new Error('Number of rows in data does not match range: ' + vals.length + ' vs ' + this.nr);
    for (let i = 0; i < this.nr; i++) {
      if (!Array.isArray(vals[i]) || vals[i].length !== this.nc) throw new Error('Number of columns in data does not match range: row ' + i + ' has ' + (vals[i] && vals[i].length) + ' vs ' + this.nc);
      for (let j = 0; j < this.nc; j++) this._set(this.r + i, this.c + j, vals[i][j]);
    }
    return this;
  }
  setValue(v) { this._set(this.r, this.c, v); return this; }
  _set(r, c, v) {
    if (v === undefined || (typeof v === 'object' && v !== null) || typeof v === 'function') {
      throw new Error('Cannot convert value to cell: ' + String(v));
    }
    if (v === null) v = '';
    let out = v;
    if (typeof v === 'string' && this.s.fmt(r, c) !== '@') {
      if (v.startsWith('=')) { this.s.ss.formulaCount++; out = '#FORMULA#' + v; }
      else if (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(v)) out = Number(v);
    }
    this.s.put(r, c, out);
  }
  setNumberFormat(f) {
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.s.formats.set((this.r + i) + ',' + (this.c + j), f);
    return this;
  }
  setFontWeight() { return this; }
  clearContent() {
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) if (this.s.rows[this.r + i]) this.s.rows[this.r + i][this.c + j] = '';
    return this;
  }
}

class MockSpreadsheet {
  constructor(id) {
    this.id = id; this.sheets = [new MockSheet(this, 'Sheet1')]; this.formulaCount = 0;
  }
  getId() { return this.id; }
  getSheets() { return this.sheets.slice(); }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) {
    if (this.getSheetByName(n)) throw new Error('A sheet with the name "' + n + '" already exists.');
    const s = new MockSheet(this, n); this.sheets.push(s); return s;
  }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
}

/** Cipta persekitaran lengkap + muat kod src ke dalam konteks vm. */
function createEnv(opts = {}) {
  const clock = { now: opts.now || Date.parse('2026-12-13T10:00:00+08:00') };
  const ss = new MockSpreadsheet('ss-test-1');
  const props = new Map();
  const cacheStore = new Map();
  const logs = [];
  const triggers = [];
  const identity = { active: 'owner@example.com', effective: 'owner@example.com' };
  let lockHeld = false;
  let uuidCounter = 0;

  class FakeDate extends Date {
    constructor(...a) { if (a.length === 0) super(clock.now); else super(...a); }
    static now() { return clock.now; }
  }

  const sandbox = {
    console,
    Date: FakeDate,
    Logger: { log: (m) => logs.push(String(m)) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => { props.set(k, String(v)); }
      })
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => (opts.noActiveSpreadsheet ? null : ss),
      openById: (id) => { if (id !== ss.id) throw new Error('No spreadsheet ' + id); return ss; }
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => {
          const e = cacheStore.get(k);
          if (!e) return null;
          if (e.exp <= clock.now) { cacheStore.delete(k); return null; }
          return e.v;
        },
        put: (k, v, ttl) => {
          if (k.length > 250) throw new Error('Argument too large: key');
          if (String(v).length > 100 * 1024) throw new Error('Argument too large: value');
          const t = ttl === undefined ? 600 : ttl;
          if (t > 21600) throw new Error('Invalid argument: expirationInSeconds');
          cacheStore.set(k, { v: String(v), exp: clock.now + t * 1000 });
        },
        remove: (k) => { cacheStore.delete(k); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => { if (lockHeld) return false; lockHeld = true; return true; },
        releaseLock: () => { lockHeld = false; }
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (alg, str) => signedBytes(crypto.createHash('sha256').update(String(str), 'utf8').digest()),
      computeHmacSha256Signature: (msg, key) => signedBytes(crypto.createHmac('sha256', String(key)).update(String(msg), 'utf8').digest()),
      getUuid: () => (opts.deterministicUuid
        ? '00000000-0000-4000-8000-' + String(++uuidCounter).padStart(12, '0')
        : crypto.randomUUID())
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => identity.active }),
      getEffectiveUser: () => ({ getEmail: () => identity.effective })
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.map((t) => ({ getHandlerFunction: () => t.fn })),
      newTrigger: (fn) => {
        const b = {
          timeBased: () => b, everyDays: () => b, atHour: () => b,
          create: () => { triggers.push({ fn }); return {}; }
        };
        return b;
      }
    },
    ContentService: {
      MimeType: { JSON: 'JSON', TEXT: 'TEXT' },
      createTextOutput: (text) => {
        const o = { text, mime: 'TEXT', getContent: () => text, getMimeType: () => o.mime };
        o.setMimeType = (m) => { o.mime = m; return o; };
        return o;
      }
    },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT' },
      createTemplateFromFile: (name) => {
        const t = { version: '' };
        t.evaluate = () => {
          const out = { title: '', meta: {} };
          out.html = fs.readFileSync(path.join(SRC, name + '.html'), 'utf8')
            .replace(/<\?!=\s*include_\('(\w+)'\)\s*\?>/g, (_, n) => fs.readFileSync(path.join(SRC, n + '.html'), 'utf8'));
          out.setTitle = (x) => { out.title = x; return out; };
          out.addMetaTag = (k, v) => { out.meta[k] = v; return out; };
          out.setXFrameOptionsMode = () => out;
          return out;
        };
        return t;
      },
      createHtmlOutputFromFile: (name) => ({ getContent: () => fs.readFileSync(path.join(SRC, name + '.html'), 'utf8') })
    }
  };
  const ctx = vm.createContext(sandbox);

  const files = (opts.files || fs.readdirSync(SRC).filter((f) => f.endsWith('.gs')).sort());
  const order = opts.reverseOrder ? files.slice().reverse() : files;
  order.forEach((f) => {
    const code = fs.readFileSync(path.join(SRC, f), 'utf8');
    vm.runInContext(code, ctx, { filename: f });
  });

  function assertSerializable(v, where) {
    if (v === undefined) return;
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      if (typeof v === 'number' && !isFinite(v)) throw new Error('Nombor tak terhingga dalam respons: ' + where);
      return;
    }
    if (typeof v === 'function') throw new Error('Fungsi dalam respons: ' + where);
    if (v instanceof Date || Object.prototype.toString.call(v) === '[object Date]') throw new Error('Date dalam respons (google.script.run gagal): ' + where);
    if (Array.isArray(v)) { v.forEach((x, i) => assertSerializable(x, where + '[' + i + ']')); return; }
    Object.keys(v).forEach((k) => {
      if (v[k] === undefined) throw new Error('undefined dalam respons: ' + where + '.' + k);
      assertSerializable(v[k], where + '.' + k);
    });
  }

  const env = {
    ctx, ss, props, logs, triggers, identity, clock, cacheStore,
    eval: (code) => clone(vm.runInContext(code, ctx)),
    call(name, ...args) { return clone(vm.runInContext(name, ctx)(...args)); },
    /** google.script.run.api(action, token, payload) dengan serialisasi JSON dua hala */
    api(action, token, payload) {
      const arg = payload === undefined ? undefined : JSON.parse(JSON.stringify(payload));
      const res = vm.runInContext('api', ctx)(action, token, arg);
      assertSerializable(res, action);
      return JSON.parse(JSON.stringify(res));
    },
    advance(ms) { clock.now += ms; },
    setup() {
      env.call('setupSystem');
      const log = logs.join('\n');
      const m = /PIN sementara: (\d{6})/.exec(log);
      return { adminPin: m ? m[1] : null };
    },
    sheet(name) { return ss.getSheetByName(name); },
    /** baca tab sebagai array of objek (header = baris 1) */
    table(name) {
      const sh = ss.getSheetByName(name);
      if (!sh) return null;
      const last = sh.getLastRow();
      if (last < 1) return [];
      const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      const out = [];
      for (let r = 2; r <= last; r++) {
        const o = {};
        head.forEach((h, i) => { o[h] = sh.cell(r, i + 1); });
        out.push(o);
      }
      return out;
    },
    /** tulis terus ke sel (untuk sediakan keadaan ujian) */
    setCell(name, rowNum, header, value) {
      const sh = ss.getSheetByName(name);
      const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      sh.put(rowNum, head.indexOf(header) + 1, value);
    }
  };
  return env;
}

module.exports = { createEnv, SRC };
