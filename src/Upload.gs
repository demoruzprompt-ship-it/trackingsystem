/**
 * Upload.gs: upload full report (FF dan AA) ke tab ORD_YYYY_MM. (F-02, S-03)
 *
 * Aliran: browser baca Excel (SheetJS), padam column ikut nama header, buang column yang
 * tak disenaraikan, hantar max 1,000 row sebatch. Server TIDAK percaya browser: field luar
 * senarai dibuang, setiap nilai dibersihkan dan disahkan semula di sini.
 *
 * Kunci order (TRD): WOT. Kalau WOT kosong atau bermula "NA" (cth NA-LOSS): ORDER ID + DATE.
 * Upload dua kali = tiada duplicate: kunci sama -> dikemas kini atau dilangkau.
 * Edit manual (lajur edited_fields) tak ditimpa kecuali overwrite dipilih.
 */

let ordIdxMemo_ = null;

function ordIdx_() {
  if (!ordIdxMemo_) {
    ordIdxMemo_ = {};
    HEADERS_.ORD.forEach(function (h, i) { ordIdxMemo_[h] = i; });
  }
  return ordIdxMemo_;
}

function ordRowToObj_(r) {
  const o = {};
  HEADERS_.ORD.forEach(function (h, i) {
    const v = r[i];
    o[h] = v === null || v === undefined ? '' : String(v);
  });
  return o;
}

function ordObjToRow_(o) {
  return HEADERS_.ORD.map(function (h) { return o[h] === undefined ? '' : o[h]; });
}

function editedSet_(s) {
  const set = {};
  String(s || '').split(',').forEach(function (x) { x = x.trim(); if (x) set[x] = true; });
  return set;
}

function isOrdTab_(name) {
  return /^ORD_\d{4}_\d{2}$/.test(name);
}

function ordTabNames_() {
  return ss_().getSheets().map(function (s) { return s.getName(); }).filter(isOrdTab_).sort();
}

function ensureOrdTab_(ss, name) {
  return ensureSheet_(ss, name, HEADERS_.ORD, 'all').sheet;
}

/* ---------- Normalisasi satu row ---------- */

function dateLimits_() {
  const today = todayKl_();
  return {
    dateMin: addDays_(today, -LIMITS_.DATE_BACK_DAYS),
    dateMax: addDays_(today, LIMITS_.DATE_FWD_DAYS),
    retentionCutoff: addDays_(today, -LIMITS_.ADDRESS_RETENTION_DAYS)
  };
}

function categoryOf_(orderType) {
  return String(orderType).trim().toUpperCase() === AA_ORDER_TYPE_ ? 'AA' : 'FF';
}

/**
 * Pulang {rec} atau {err}. rec = nilai bersih mengikut skema ORD (tanpa meta).
 * ctx: { today, dateMin, dateMax, retentionCutoff }
 */
function normalizeUploadRow_(raw, lim) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { err: 'Row tak sah.' };
  const rec = {};
  let any = false;
  REPORT_FIELDS_.forEach(function (f) {
    const has = Object.prototype.hasOwnProperty.call(raw, f);
    const v = has ? raw[f] : '';
    if (f === 'date') return;
    if (f === 'time') rec.time = normTime_(v);
    else rec[f] = cleanStr_(v, f === 'address' ? 500 : 200);
    if (rec[f] !== '' && rec[f] !== undefined) any = true;
  });
  const dateRaw = Object.prototype.hasOwnProperty.call(raw, 'date') ? raw.date : '';
  if (cleanStr_(dateRaw, 60) !== '') any = true;
  if (!any) return { blank: true };

  rec.date = parseDateInput_(dateRaw);
  if (!rec.date) return { err: 'DATE tak sah: "' + cleanStr_(dateRaw, 30) + '" (guna DD/MM/YYYY).' };
  if (rec.date < lim.dateMin || rec.date > lim.dateMax) {
    return { err: 'DATE di luar julat (' + rec.date + ').' };
  }
  if (!rec.order_type) return { err: 'ORDER TYPE kosong.' };

  const wot = rec.wot.toUpperCase();
  const oid = rec.order_id.toUpperCase();
  let key;
  if (wot && wot.indexOf('NA') !== 0) key = wot;
  else if (oid) key = oid + '|' + rec.date;
  else return { err: 'WOT dan ORDER ID kosong (tiada kunci).' };
  rec.key = sanitizeCell_(key);

  rec.category = categoryOf_(rec.order_type);
  if (rec.date < lim.retentionCutoff) rec.address = ''; // PDPA: tak simpan alamat lebih 90 hari
  REPORT_FIELDS_.forEach(function (f) {
    if (typeof rec[f] === 'string') rec[f] = sanitizeCell_(rec[f]);
  });
  return { rec: rec };
}

/* ---------- Gabung row baru dengan row sedia ada ---------- */

/**
 * Pulang { row, changed:boolean }. Medan dalam edited_fields dikekalkan kecuali overwrite.
 * Medan terbitan (category, status) mengikut nilai selepas gabung, kecuali diedit manual.
 */
function mergeOrder_(old, rec, overwrite, mapper, who, nowIso) {
  const edited = editedSet_(old.edited_fields);
  const next = {};
  Object.keys(old).forEach(function (k) { next[k] = old[k]; });
  let changed = false;
  const set = function (f, v) {
    if (!overwrite && edited[f]) return;
    if (next[f] !== v) { next[f] = v; changed = true; }
  };
  REPORT_FIELDS_.forEach(function (f) { set(f, rec[f]); });
  set('category', categoryOf_(next.order_type));
  set('status', mapper(next.status_raw));
  if (overwrite && old.edited_fields) {
    // upload menang untuk semua medan laporan; edit manual pada medan itu dilepaskan
    const owned = {};
    REPORT_FIELDS_.concat(['category', 'status']).forEach(function (f) { owned[f] = true; });
    const keep = Object.keys(edited).filter(function (f) { return !owned[f]; }).join(',');
    if (keep !== old.edited_fields) { next.edited_fields = keep; changed = true; }
  }
  if (changed) {
    next.updated_at = nowIso;
    next.updated_by = who;
  }
  return { row: next, changed: changed };
}

/* ---------- Proses satu batch (preview = tanpa tulis) ---------- */

function uploadProcess_(ctx, p, commit) {
  const rowsIn = p && p.rows;
  if (!Array.isArray(rowsIn) || rowsIn.length === 0) throw fail_('BAD_INPUT', 'Tiada row untuk diproses.');
  if (rowsIn.length > LIMITS_.BATCH_MAX) {
    throw fail_('BAD_INPUT', 'Maksimum ' + LIMITS_.BATCH_MAX + ' row sebatch.');
  }
  if (p.type !== undefined && p.type !== 'full') {
    throw fail_('BAD_INPUT', 'Jenis upload belum disokong (Master List ialah Fasa 6).');
  }
  const overwrite = p.overwrite === true;
  const lim = dateLimits_();
  const mapper = makeStatusMapper_(statusMapRead_());
  const ss = ss_();
  const who = ctx.user.user_id;
  const nowIso = nowIso_();
  const nc = HEADERS_.ORD.length;
  const callMap = callByLookup_();
  const touchedOrders = []; // row akhir (baru/berubah) untuk auto-device

  const out = {
    mode: commit ? 'commit' : 'preview',
    received: rowsIn.length, blank: 0, new: 0, updated: 0, skipped: 0, moved: 0, errors: 0,
    error_details: [], by_category: { FF: 0, AA: 0 }, by_status: { Complete: 0, Return: 0, WIP: 0 },
    months: [], sample: []
  };

  // Indeks kunci -> tab, daripada lajur "key" semua tab ORD (baca satu lajur sahaja).
  const keyTab = {};
  const tabs = {}; // name -> { name, sh, rows, prev, keyIdx, dirty, isNew }
  ordTabNames_().forEach(function (name) {
    const sh = ss.getSheetByName(name);
    const last = sh.getLastRow();
    if (last < 2) return;
    sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
      const k = String(r[0]);
      if (k) keyTab[k] = name;
    });
  });

  function loadTab(name) {
    if (tabs[name]) return tabs[name];
    const sh = ss.getSheetByName(name);
    const t = { name: name, sh: sh, rows: [], prev: 0, keyIdx: {}, dirty: false, isNew: !sh, touched: { n: 0, u: 0 } };
    if (sh) {
      const data = readTable_(sh, nc);
      t.prev = data.length;
      t.rows = data.map(ordRowToObj_);
      t.rows.forEach(function (o, i) { if (o.key) t.keyIdx[o.key] = i; });
    }
    tabs[name] = t;
    return t;
  }

  rowsIn.forEach(function (raw, i) {
    const n = (raw && typeof raw === 'object' && isFinite(raw.n)) ? Number(raw.n) : i + 1;
    const res = normalizeUploadRow_(raw, lim);
    if (res.blank) { out.blank++; return; }
    if (res.err) {
      out.errors++;
      if (out.error_details.length < LIMITS_.ERROR_DETAIL_MAX) out.error_details.push({ n: n, msg: res.err });
      return;
    }
    const rec = res.rec;
    out.by_category[categoryOf_(rec.order_type)]++;
    out.by_status[mapper(rec.status_raw)]++;
    if (out.sample.length < 10) {
      out.sample.push({
        n: n, wot: rec.wot, order_id: rec.order_id, date: rec.date, order_type: rec.order_type,
        category: categoryOf_(rec.order_type), status_raw: rec.status_raw, status: mapper(rec.status_raw), call_by: rec.call_by
      });
    }

    const srcName = keyTab[rec.key];
    if (srcName) {
      const src = loadTab(srcName);
      const idx = src.keyIdx[rec.key];
      if (idx === undefined) { // indeks lapuk (tak patut berlaku): anggap baru
        delete keyTab[rec.key];
      } else {
        const old = src.rows[idx];
        const m = mergeOrder_(old, rec, overwrite, mapper, who, nowIso);
        if (!m.changed) { out.skipped++; return; }
        const destName = ordTabName_(m.row.date);
        touchedOrders.push(m.row);
        if (destName === srcName) {
          src.rows[idx] = m.row;
          src.dirty = true;
        } else { // tarikh bertukar bulan: pindah ke tab bulan baru
          const dest = loadTab(destName);
          src.rows[idx] = null;
          delete src.keyIdx[rec.key];
          src.dirty = true;
          dest.rows.push(m.row);
          dest.keyIdx[rec.key] = dest.rows.length - 1;
          dest.dirty = true;
          keyTab[rec.key] = destName;
          out.moved++;
        }
        out.updated++;
        return;
      }
    }
    // order baru
    const destName = ordTabName_(rec.date);
    const dest = loadTab(destName);
    const o = {};
    HEADERS_.ORD.forEach(function (h) { o[h] = ''; });
    REPORT_FIELDS_.forEach(function (f) { o[f] = rec[f]; });
    o.key = rec.key;
    o.category = categoryOf_(rec.order_type);
    o.status = mapper(rec.status_raw);
    o.source = 'upload';
    // CALL BY dipetakan ke coordinator hanya untuk order BARU (assign manual tak ditimpa upload)
    o.coordinator_id = callMap[callByKey_(rec.call_by)] || '';
    o.updated_at = nowIso;
    o.updated_by = who;
    dest.rows.push(o);
    dest.keyIdx[rec.key] = dest.rows.length - 1;
    dest.dirty = true;
    keyTab[rec.key] = destName;
    touchedOrders.push(o);
    out.new++;
  });

  Object.keys(tabs).sort().forEach(function (name) {
    const t = tabs[name];
    out.months.push({ tab: name, exists: !t.isNew, changed: t.dirty });
  });

  if (commit) {
    // tulis tab destinasi dahulu, kemudian tab sumber yang kehilangan row (kes pindah bulan)
    Object.keys(tabs).sort().forEach(function (name) {
      const t = tabs[name];
      if (!t.dirty) return;
      const sh = t.sh || ensureOrdTab_(ss, name);
      const live = t.rows.filter(function (o) { return o !== null; });
      writeBlock_(sh, live.map(ordObjToRow_), nc, t.prev);
    });
    audit_(who, 'upload', {
      file: cleanStr_(p.file_name, 120), batch: Number(p.batch) || 1, of: Number(p.batches) || 1, overwrite: overwrite,
      new: out.new, updated: out.updated, skipped: out.skipped, errors: out.errors, moved: out.moved
    });
    const months = out.months.filter(function (m) { return m.changed; }).map(function (m) { return monthOfTab_(m.tab); });
    if (months.length) summaryRecompute_(months);
    out.devices_created = devicesEnsure_(touchedOrders);
  }
  return out;
}

function uploadPreview_(ctx, p) { return uploadProcess_(ctx, p, false); }
function uploadCommit_(ctx, p) { return uploadProcess_(ctx, p, true); }

/* ---------- Kira semula status (selepas StatusMap diubah) ---------- */

function reclassifyOrders_(mapper) {
  const ss = ss_();
  const nc = HEADERS_.ORD.length;
  const idx = ordIdx_();
  const now = nowIso_();
  let changed = 0;
  ordTabNames_().forEach(function (name) {
    const sh = ss.getSheetByName(name);
    const data = readTable_(sh, nc);
    let dirty = false;
    data.forEach(function (r) {
      const edited = editedSet_(r[idx.edited_fields]);
      if (edited.status) return;
      const want = mapper(r[idx.status_raw]);
      if (String(r[idx.status]) !== want) {
        r[idx.status] = want;
        r[idx.updated_at] = now;
        r[idx.updated_by] = 'system';
        dirty = true;
        changed++;
      }
    });
    if (dirty) writeBlock_(sh, data, nc, data.length);
  });
  return changed;
}

/* ---------- PDPA: padam alamat lebih 90 hari ---------- */

function purgeAddressesCore_() {
  const ss = ss_();
  const nc = HEADERS_.ORD.length;
  const idx = ordIdx_();
  const cutoff = addDays_(todayKl_(), -LIMITS_.ADDRESS_RETENTION_DAYS);
  let cleared = 0;
  ordTabNames_().forEach(function (name) {
    const sh = ss.getSheetByName(name);
    const data = readTable_(sh, nc);
    let dirty = false;
    data.forEach(function (r) {
      if (String(r[idx.address]) !== '' && String(r[idx.date]) < cutoff) {
        r[idx.address] = '';
        dirty = true;
        cleared++;
      }
    });
    if (dirty) writeBlock_(sh, data, nc, data.length);
  });
  return cleared;
}
