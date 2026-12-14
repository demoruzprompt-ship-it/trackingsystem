/**
 * Db.gs: akses Google Sheet (database).
 *
 * Semua tab data ditetapkan format "teks biasa" (@) SEBELUM nilai ditulis. Ini penting:
 *  - setValues() menganggap nilai macam kita taip sendiri. Tanpa format teks, "=HYPERLINK(..)"
 *    jadi formula, "0123" hilang sifar depan, hash hex "12e45..." jadi nombor.
 */

let ssMemo_ = null;

function ss_() {
  if (ssMemo_) return ssMemo_;
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  if (!id) throw fail_('NOT_SETUP', 'Sistem belum disediakan. Run setupSystem() dahulu.');
  ssMemo_ = SpreadsheetApp.openById(id);
  return ssMemo_;
}

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw fail_('NOT_SETUP', 'Tab ' + name + ' tiada. Run setupSystem() dahulu.');
  return sh;
}

/**
 * Cipta tab kalau belum ada (skip kalau wujud). textCols: array nombor lajur (1-based)
 * yang diformat teks, atau 'all'.
 */
function ensureSheet_(ss, name, headers, textCols) {
  let sh = ss.getSheetByName(name);
  let created = false;
  if (!sh) {
    sh = ss.insertSheet(name);
    created = true;
  }
  if (sh.getMaxColumns() < headers.length) {
    sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  }
  if (created || sh.getLastRow() === 0) {
    const cols = textCols === 'all' ? headers.map(function (_, i) { return i + 1; }) : (textCols || []);
    cols.forEach(function (c) {
      sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@');
    });
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return { sheet: sh, created: created };
}

/** Baca semua row data (tanpa header) sebagai array 2D. */
function readTable_(sh, ncols) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, ncols).getValues();
}

function ensureRows_(sh, needRows) {
  const max = sh.getMaxRows();
  if (max < needRows) sh.insertRowsAfter(max, needRows - max);
}

/**
 * Tulis seluruh blok data (row 2 ke bawah) dalam SATU panggilan. Row lama yang lebih
 * (prevCount > rows.length) dikosongkan. Tulis blok penuh jauh lebih laju daripada
 * kemas kini row demi row.
 */
function writeBlock_(sh, rows, ncols, prevCount, textCols) {
  ensureRows_(sh, rows.length + 1);
  if (rows.length) {
    const rg = sh.getRange(2, 1, rows.length, ncols);
    if (textCols) {
      // hanya lajur teks diformat "@" (lajur nombor kekal nombor)
      textCols.forEach(function (c) { sh.getRange(2, c, rows.length, 1).setNumberFormat('@'); });
    } else {
      rg.setNumberFormat('@');
    }
    rg.setValues(rows);
  }
  if (prevCount > rows.length) {
    sh.getRange(2 + rows.length, 1, prevCount - rows.length, ncols).clearContent();
  }
}

/** Tambah row di hujung (format teks dahulu, kemudian nilai). */
function appendTextRows_(sh, rows, ncols) {
  if (!rows.length) return;
  const start = Math.max(sh.getLastRow(), 1) + 1;
  ensureRows_(sh, start + rows.length - 1);
  const rg = sh.getRange(start, 1, rows.length, ncols);
  rg.setNumberFormat('@');
  rg.setValues(rows);
}

/** AuditLog: tak pernah simpan PIN/hash. Butiran dipotong 1000 aksara. */
function audit_(userId, action, detail) {
  try {
    const d = typeof detail === 'string' ? detail : JSON.stringify(detail === undefined ? '' : detail);
    appendTextRows_(sheet_(TAB_.AUDIT), [[
      nowIso_(),
      sanitizeCell_(cleanStr_(userId, 50)),
      sanitizeCell_(cleanStr_(action, 60)),
      sanitizeCell_(cleanStr_(d, 1000))
    ]], HEADERS_.AuditLog.length);
  } catch (e) {
    Logger.log('audit gagal: ' + e);
  }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LIMITS_.LOCK_WAIT_MS)) {
    throw fail_('BUSY', 'Sistem sibuk (ada orang lain sedang simpan). Cuba lagi sebentar.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
