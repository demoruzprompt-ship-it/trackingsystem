/**
 * Orders.gs: senarai order, tambah/edit manual, assign, peta CALL BY. (F-03, F-04, S-04)
 *
 * R-01 (admin): semua. R-02 (coordinator): lihat semua order, tambah order (auto jadi miliknya),
 * edit order miliknya sahaja. Assign = admin sahaja. Semua disemak di server (jadual ACTIONS_).
 */

/* ---------- CALL BY -> user ---------- */

function callByKey_(v) {
  return cleanStr_(v, 100).toLowerCase().replace(/\s+/g, ' ');
}

function callByRead_() {
  return readTable_(sheet_(TAB_.CALLBY), 2)
    .filter(function (r) { return callByKey_(r[0]) !== ''; })
    .map(function (r) { return { call_by: String(r[0]), user_id: String(r[1]) }; });
}

/** key CALL BY -> user_id, hanya user yang masih aktif. */
function callByLookup_() {
  const active = {};
  usersRead_().forEach(function (u) { if (u.active) active[u.user_id] = true; });
  const map = {};
  callByRead_().forEach(function (m) {
    if (active[m.user_id]) map[callByKey_(m.call_by)] = m.user_id;
  });
  return map;
}

function callByList_() {
  return { map: callByRead_() };
}

function callBySave_(ctx, p) {
  if (!Array.isArray(p.map) || p.map.length > 50) throw fail_('BAD_INPUT', 'Senarai CALL BY tak sah (maksimum 50 baris).');
  const seen = {};
  const clean = p.map.map(function (m) {
    const label = cleanStr_(m && m.call_by, 100);
    const key = callByKey_(label);
    if (!key) throw fail_('BAD_INPUT', 'Nama CALL BY kosong.');
    if (seen[key]) throw fail_('DUPLICATE', 'CALL BY berulang: ' + label);
    seen[key] = true;
    return [sanitizeCell_(label), validCoordinator_(m.user_id, false)];
  });
  const sh = sheet_(TAB_.CALLBY);
  const prev = Math.max(sh.getLastRow() - 1, 0);
  writeBlock_(sh, clean, 2, prev);
  let applied = 0;
  if (p.apply !== false) {
    const lookup = callByLookup_();
    const months = [];
    const sync = {};
    const now = nowIso_();
    ordTabNames_().forEach(function (name) {
      const t = ordTabLoad_(name);
      let dirty = false;
      t.rows.forEach(function (o) {
        if (o.coordinator_id !== '') return;
        const uid = lookup[callByKey_(o.call_by)];
        if (!uid) return;
        o.coordinator_id = uid;
        o.updated_at = now;
        o.updated_by = ctx.user.user_id;
        sync[o.key] = uid;
        dirty = true;
        applied++;
      });
      if (dirty) { ordTabSave_(t); months.push(monthOfTab_(name)); }
    });
    if (months.length) summaryRecompute_(months);
    if (applied) devicesSyncCoordinator_(sync);
  }
  audit_(ctx.user.user_id, 'callby_simpan', { rows: clean.length, assign_pada_order_sedia_ada: applied });
  return { map: callByRead_(), applied: applied };
}

/* ---------- Akses tab ORD ---------- */

function ordTabLoad_(name) {
  const sh = ss_().getSheetByName(name);
  const nc = HEADERS_.ORD.length;
  const data = sh ? readTable_(sh, nc) : [];
  return { name: name, sh: sh, prev: data.length, rows: data.map(ordRowToObj_) };
}

function ordTabSave_(t) {
  const nc = HEADERS_.ORD.length;
  const sh = t.sh || ensureOrdTab_(ss_(), t.name);
  const live = t.rows.filter(function (o) { return o !== null; });
  writeBlock_(sh, live.map(ordObjToRow_), nc, t.prev);
  t.sh = sh;
  t.prev = live.length;
  t.rows = live;
}

/** Cari satu order ikut key di semua tab. Pulang objek (+ _tab) atau null. */
function ordFindOne_(key) {
  const k = String(key);
  const names = ordTabNames_();
  for (let n = 0; n < names.length; n++) {
    const sh = ss_().getSheetByName(names[n]);
    const last = sh.getLastRow();
    if (last < 2) continue;
    const keys = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === k) {
        const o = ordRowToObj_(sh.getRange(i + 2, 1, 1, HEADERS_.ORD.length).getValues()[0]);
        o._tab = names[n];
        return o;
      }
    }
  }
  return null;
}

function monthsInRange_(from, to) {
  const out = [];
  let m = from.slice(0, 7);
  const last = to.slice(0, 7);
  while (m <= last) {
    out.push(m);
    const y = +m.slice(0, 4), mo = +m.slice(5, 7);
    m = mo === 12 ? (y + 1) + '-01' : y + '-' + ('0' + (mo + 1)).slice(-2);
  }
  return out;
}

/* ---------- Penapis ---------- */

function parseFilter_(f) {
  f = (f && typeof f === 'object') ? f : {};
  const today = todayKl_();
  const to = f.to ? validDate_(f.to) : today;
  const from = f.from ? validDate_(f.from) : addDays_(to, -6);
  if (from > to) throw fail_('BAD_INPUT', 'Tarikh mula selepas tarikh akhir.');
  if ((ymdToUtcMs_(to) - ymdToUtcMs_(from)) / 86400000 + 1 > ORDER_RANGE_MAX_DAYS_) {
    throw fail_('BAD_INPUT', 'Julat tarikh maksimum ' + ORDER_RANGE_MAX_DAYS_ + ' hari.');
  }
  const flt = {
    from: from, to: to,
    state: cleanStr_(f.state, 100), zone: cleanStr_(f.zone, 100),
    status: cleanStr_(f.status, 20), category: cleanStr_(f.category, 5).toUpperCase(),
    coordinator: f.coordinator === undefined || f.coordinator === null ? '' : cleanStr_(f.coordinator, 20),
    q: cleanStr_(f.q, 100).toLowerCase()
  };
  if (flt.status && STATUS_VALUES_.indexOf(flt.status) < 0) throw fail_('BAD_INPUT', 'Status tak sah.');
  if (flt.category && flt.category !== 'AA' && flt.category !== 'FF') throw fail_('BAD_INPUT', 'Kategori mesti AA atau FF.');
  return flt;
}

function matchOrder_(o, f, skipDimension) {
  if (o.date < f.from || o.date > f.to) return false;
  if (skipDimension !== 'state' && f.state && o.state !== f.state) return false;
  if (skipDimension !== 'zone' && f.zone && o.zone !== f.zone) return false;
  if (f.status && o.status !== f.status) return false;
  if (f.category && o.category !== f.category) return false;
  if (f.coordinator === 'none') { if (o.coordinator_id !== '') return false; }
  else if (f.coordinator && o.coordinator_id !== f.coordinator) return false;
  if (f.q) {
    const hay = (o.wot + ' ' + o.order_id + ' ' + o.maxpert + ' ' + o.address + ' ' + o.call_by).toLowerCase();
    if (hay.indexOf(f.q) < 0) return false;
  }
  return true;
}

/** Semua order (objek) dalam julat tarikh. */
function ordInRange_(from, to) {
  const out = [];
  monthsInRange_(from, to).forEach(function (m) {
    const name = tabOfMonth_(m);
    if (!ss_().getSheetByName(name)) return;
    ordTabLoad_(name).rows.forEach(function (o) { if (o.date >= from && o.date <= to) out.push(o); });
  });
  return out;
}

function orderView_(o) {
  const v = {};
  ['key', 'wot', 'order_id', 'date', 'time', 'isp_name', 'order_type', 'sub_order_type', 'customer_type', 'category',
    'state', 'zone', 'address', 'maxpert', 'status_raw', 'status', 'return_reason', 'call_by', 'coordinator_id', 'source']
    .forEach(function (k) { v[k] = o[k]; });
  v.edited = o.edited_fields === '' ? [] : o.edited_fields.split(',');
  return v;
}

function ordersList_(ctx, p) {
  const f = parseFilter_(p);
  const all = ordInRange_(f.from, f.to);
  const rows = all.filter(function (o) { return matchOrder_(o, f); });
  rows.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.time !== b.time) return a.time < b.time ? 1 : -1;
    return a.key < b.key ? -1 : 1;
  });
  const size = ORDER_PAGE_SIZE_;
  const pages = Math.max(Math.ceil(rows.length / size), 1);
  const page = Math.min(Math.max(parseInt(p.page, 10) || 1, 1), pages);
  const uniq = function (field, dim) {
    const set = {};
    all.forEach(function (o) { if (o[field] !== '' && matchOrder_(o, f, dim)) set[o[field]] = true; });
    return Object.keys(set).sort();
  };
  return {
    from: f.from, to: f.to, total: rows.length, page: page, pages: pages, page_size: size,
    rows: rows.slice((page - 1) * size, page * size).map(orderView_),
    options: { states: uniq('state', 'state'), zones: uniq('zone', 'zone') }
  };
}

/* ---------- Tambah manual ---------- */

function ordersCreate_(ctx, p) {
  const user = ctx.user;
  const lim = dateLimits_();
  const res = normalizeUploadRow_(p.order, lim);
  if (res.blank) throw fail_('BAD_INPUT', 'Isi sekurang-kurangnya WOT atau ORDER ID, tarikh dan jenis order.');
  if (res.err) throw fail_('BAD_INPUT', res.err);
  const rec = res.rec;
  if (ordFindOne_(rec.key)) throw fail_('DUPLICATE', 'Order dengan WOT/ORDER ID ini sudah wujud.');
  const mapper = makeStatusMapper_(statusMapRead_());
  let co;
  if (user.role === ROLE_.ADMIN) {
    co = p.coordinator_id ? validCoordinator_(p.coordinator_id, false) : (callByLookup_()[callByKey_(rec.call_by)] || '');
  } else {
    co = user.user_id; // R-02: order baru sentiasa milik sendiri
  }
  const o = {};
  HEADERS_.ORD.forEach(function (h) { o[h] = ''; });
  REPORT_FIELDS_.forEach(function (f) { o[f] = rec[f]; });
  o.key = rec.key;
  o.category = categoryOf_(rec.order_type);
  o.status = mapper(rec.status_raw);
  o.coordinator_id = co;
  o.source = 'manual';
  o.updated_at = nowIso_();
  o.updated_by = user.user_id;
  const name = ordTabName_(o.date);
  const t = ordTabLoad_(name);
  t.rows.push(o);
  ordTabSave_(t);
  summaryRecompute_([monthOfTab_(name)]);
  devicesEnsure_([o]);
  audit_(user.user_id, 'order_cipta', { key: o.key, coordinator_id: co });
  return { order: orderView_(o) };
}

/* ---------- Edit ---------- */

function cleanFieldValue_(field, v, lim) {
  switch (field) {
    case 'date': {
      const d = parseDateInput_(v);
      if (!d) throw fail_('BAD_INPUT', 'DATE tak sah (guna DD/MM/YYYY).');
      if (d < lim.dateMin || d > lim.dateMax) throw fail_('BAD_INPUT', 'DATE di luar julat.');
      return d;
    }
    case 'time': return normTime_(v);
    case 'order_type': {
      const s = cleanStr_(v, 200);
      if (!s) throw fail_('BAD_INPUT', 'ORDER TYPE tak boleh kosong.');
      return sanitizeCell_(s);
    }
    case 'status': {
      if (STATUS_VALUES_.indexOf(v) < 0) throw fail_('BAD_INPUT', 'Status mesti Complete, Return atau WIP.');
      return v;
    }
    default:
      return sanitizeCell_(cleanStr_(v, field === 'address' ? 500 : 200));
  }
}

function ordersUpdate_(ctx, p) {
  const user = ctx.user;
  const key = cleanStr_(p.key, 200);
  const fields = p.fields;
  if (!key || !fields || typeof fields !== 'object' || Array.isArray(fields)) throw fail_('BAD_INPUT', 'Permintaan tak lengkap.');
  const names = Object.keys(fields);
  names.forEach(function (f) {
    if (EDITABLE_.indexOf(f) < 0) throw fail_('BAD_INPUT', 'Medan tak boleh diedit: ' + cleanStr_(f, 30));
  });
  const found = ordFindOne_(key);
  if (!found) throw fail_('NOT_FOUND', 'Order tak jumpa.');
  if (user.role !== ROLE_.ADMIN && (found.coordinator_id === '' || found.coordinator_id !== user.user_id)) {
    throw fail_('FORBIDDEN', 'Anda hanya boleh edit order milik sendiri.');
  }
  if (fields.date !== undefined && found.key.indexOf('|') >= 0) {
    throw fail_('BAD_INPUT', 'DATE order ini tak boleh ditukar kerana ia sebahagian daripada kunci (WOT kosong/NA).');
  }
  const lim = dateLimits_();
  const mapper = makeStatusMapper_(statusMapRead_());
  const next = Object.assign({}, found);
  const edited = editedSet_(found.edited_fields);
  const changedFields = [];
  names.forEach(function (f) {
    const val = cleanFieldValue_(f, fields[f], lim);
    if (next[f] !== val) { next[f] = val; changedFields.push(f); edited[f] = true; }
  });
  if (!changedFields.length) return { order: orderView_(found), changed: 0 };
  next.category = categoryOf_(next.order_type);
  if (changedFields.indexOf('status_raw') >= 0 && changedFields.indexOf('status') < 0 && !edited.status) {
    next.status = mapper(next.status_raw);
  }
  if (next.date < lim.retentionCutoff) next.address = ''; // PDPA
  delete next._tab;
  next.edited_fields = Object.keys(edited).join(',');
  next.updated_at = nowIso_();
  next.updated_by = user.user_id;

  const srcName = found._tab;
  const destName = ordTabName_(next.date);
  const src = ordTabLoad_(srcName);
  const si = src.rows.findIndex(function (o) { return o.key === key; });
  if (si < 0) throw fail_('NOT_FOUND', 'Order tak jumpa.');
  if (destName === srcName) {
    src.rows[si] = next;
    ordTabSave_(src);
  } else {
    const dest = ordTabLoad_(destName);
    dest.rows.push(next);
    ordTabSave_(dest);
    src.rows[si] = null;
    ordTabSave_(src);
  }
  summaryRecompute_([monthOfTab_(srcName), monthOfTab_(destName)]);
  devicesEnsure_([next]);
  audit_(user.user_id, 'order_edit', { key: key, medan: changedFields }); // tiada nilai (PII) dalam log
  return { order: orderView_(next), changed: changedFields.length };
}

/* ---------- Assign (admin) ---------- */

function ordersAssign_(ctx, p) {
  const co = p.coordinator_id === '' || p.coordinator_id === null ? '' : validCoordinator_(p.coordinator_id, false);
  const keySet = {};
  let byKeys = false;
  if (p.keys !== undefined) {
    if (!Array.isArray(p.keys)) throw fail_('BAD_INPUT', 'Senarai order tak sah.');
    p.keys.forEach(function (k) { keySet[String(k)] = true; });
    byKeys = true;
  }
  const hasFilter = p.filter && typeof p.filter === 'object';
  if (!byKeys && !hasFilter) throw fail_('BAD_INPUT', 'Pilih order atau beri penapis.');
  const f = hasFilter ? parseFilter_(p.filter) : null;

  const now = nowIso_();
  const sync = {};
  const months = [];
  let matched = 0;
  let assigned = 0;
  // Fasa 1: ubah dalam memori dan kira; tiada tulis sebelum had disemak (elak separuh siap).
  const loaded = ordTabNames_().map(function (name) {
    const t = ordTabLoad_(name);
    t.dirty = false;
    t.rows.forEach(function (o) {
      const hit = byKeys ? keySet[o.key] === true : matchOrder_(o, f);
      if (!hit) return;
      matched++;
      if (o.coordinator_id === co) return;
      o.coordinator_id = co;
      o.updated_at = now;
      o.updated_by = ctx.user.user_id;
      sync[o.key] = co;
      assigned++;
      t.dirty = true;
    });
    return t;
  });
  if (matched > ASSIGN_MAX_) throw fail_('LIMIT', 'Terlalu banyak order (maksimum ' + ASSIGN_MAX_ + '). Sempitkan penapis.');
  loaded.forEach(function (t) {
    if (t.dirty) { ordTabSave_(t); months.push(monthOfTab_(t.name)); }
  });
  if (months.length) summaryRecompute_(months);
  if (assigned) devicesSyncCoordinator_(sync);
  audit_(ctx.user.user_id, 'order_assign', { bilangan: assigned, kepada: co || '(unassign)' });
  return { matched: matched, assigned: assigned, coordinator_id: co };
}

/* ---------- Direktori user (semua role; tiada data sensitif) ---------- */

function usersDirectory_() {
  return { users: usersRead_().filter(function (u) { return u.active; })
    .map(function (u) { return { user_id: u.user_id, name: u.name }; }) };
}
