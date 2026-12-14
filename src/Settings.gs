/**
 * Settings.gs: pengurusan user, target KPI, pemetaan status. (F-10, S-08)
 * Semua tulis = admin sahaja (dikuatkuasakan dalam jadual ACTIONS_ di Api.gs, di server).
 */

/* ---------- Users ---------- */

function usersList_() {
  return { users: usersRead_().map(publicUser_), max_users: LIMITS_.MAX_USERS };
}

function activeCount_(users) {
  return users.filter(function (u) { return u.active; }).length;
}

function activeAdminCount_(users) {
  return users.filter(function (u) { return u.active && u.role === ROLE_.ADMIN; }).length;
}

function validName_(v) {
  const s = cleanStr_(v, 60);
  if (s.length < 2) throw fail_('BAD_INPUT', 'Nama minimum 2 aksara.');
  return s;
}

function validRole_(v) {
  if (v !== ROLE_.ADMIN && v !== ROLE_.COORD) throw fail_('BAD_INPUT', 'Role tak sah.');
  return v;
}

function nextUserId_(users) {
  let max = 0;
  users.forEach(function (u) {
    const m = /^U(\d+)$/.exec(u.user_id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return 'U' + ('000' + (max + 1)).slice(-3);
}

function usersCreate_(ctx, p) {
  const name = validName_(p.name);
  const role = validRole_(p.role);
  const username = cleanStr_(p.username, 20).toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(username)) {
    throw fail_('BAD_INPUT', 'Username 3-20 aksara: huruf kecil, nombor, titik, sengkang.');
  }
  const users = usersRead_();
  if (users.some(function (u) { return u.username === username; })) {
    throw fail_('DUPLICATE', 'Username sudah digunakan.');
  }
  if (activeCount_(users) >= LIMITS_.MAX_USERS) {
    throw fail_('LIMIT', 'Maksimum ' + LIMITS_.MAX_USERS + ' user aktif. Nyahaktif user lain dahulu.');
  }
  const u = {
    user_id: nextUserId_(users), name: name, username: username, role: role,
    pin_hash: '', salt: '', active: true, failed_count: 0, locked_until: '', must_change_pin: true
  };
  const tempPin = randomPin_();
  setUserPin_(u, tempPin, true);
  userSave_(u);
  audit_(ctx.user.user_id, 'user_cipta', { user_id: u.user_id, username: username, role: role });
  return { user: publicUser_(u), temp_pin: tempPin }; // PIN sementara dipapar SEKALI
}

function usersUpdate_(ctx, p) {
  const users = usersRead_();
  const u = users.filter(function (x) { return x.user_id === p.user_id; })[0];
  if (!u) throw fail_('NOT_FOUND', 'User tak jumpa.');
  const before = { name: u.name, role: u.role, active: u.active };
  if (p.name !== undefined) u.name = validName_(p.name);
  if (p.role !== undefined) u.role = validRole_(p.role);
  if (p.active !== undefined) {
    if (typeof p.active !== 'boolean') throw fail_('BAD_INPUT', 'Nilai aktif tak sah.');
    if (p.active && !u.active && activeCount_(users) >= LIMITS_.MAX_USERS) {
      throw fail_('LIMIT', 'Maksimum ' + LIMITS_.MAX_USERS + ' user aktif.');
    }
    u.active = p.active;
  }
  if (activeAdminCount_(users) < 1) {
    throw fail_('LAST_ADMIN', 'Mesti ada sekurang-kurangnya seorang Admin aktif.');
  }
  userSave_(u);
  audit_(ctx.user.user_id, 'user_kemaskini', { user_id: u.user_id, before: before, after: { name: u.name, role: u.role, active: u.active } });
  return { user: publicUser_(u) };
}

function usersResetPin_(ctx, p) {
  const u = usersRead_().filter(function (x) { return x.user_id === p.user_id; })[0];
  if (!u) throw fail_('NOT_FOUND', 'User tak jumpa.');
  if (u.user_id === ctx.user.user_id) {
    throw fail_('BAD_INPUT', 'Guna "Tukar PIN" untuk PIN sendiri.');
  }
  const tempPin = randomPin_();
  setUserPin_(u, tempPin, true);
  userSave_(u);
  audit_(ctx.user.user_id, 'pin_reset', { user_id: u.user_id });
  return { user: publicUser_(u), temp_pin: tempPin };
}

/* ---------- KPI target ---------- */

function kpiRead_() {
  const rows = readTable_(sheet_(TAB_.KPI_MASTER), HEADERS_.KPI_Master.length);
  return rows.filter(function (r) { return r[0]; }).map(function (r, i) {
    return {
      kpi_id: String(r[0]), name: String(r[1]),
      target: r[2] === '' || r[2] === null ? null : Number(r[2]),
      direction: String(r[3]), weightage: Number(r[4]) || 0,
      source: String(r[5]), active: isTrue_(r[6])
    };
  });
}

function kpiList_() {
  return { kpis: kpiRead_() };
}

function kpiUpdate_(ctx, p) {
  const sh = sheet_(TAB_.KPI_MASTER);
  const rows = readTable_(sh, HEADERS_.KPI_Master.length);
  const idx = rows.findIndex(function (r) { return String(r[0]) === p.kpi_id; });
  if (idx < 0) throw fail_('NOT_FOUND', 'KPI tak jumpa.');
  const cur = rows[idx].slice();
  const next = cur.slice();
  if (p.target !== undefined) {
    if (p.target === null || p.target === '') next[2] = '';
    else {
      const t = Number(p.target);
      if (!isFinite(t) || Math.abs(t) > 1000000) throw fail_('BAD_INPUT', 'Target mesti nombor.');
      next[2] = t;
    }
  }
  if (p.direction !== undefined) {
    if (KPI_DIRECTIONS_.indexOf(p.direction) < 0) throw fail_('BAD_INPUT', 'Arah target tak sah.');
    next[3] = p.direction;
  }
  if (p.weightage !== undefined) {
    const w = Number(p.weightage);
    if (!isFinite(w) || w < 0 || w > 100) throw fail_('BAD_INPUT', 'Weightage mesti 0 hingga 100.');
    next[4] = w;
  }
  if (p.active !== undefined) {
    if (typeof p.active !== 'boolean') throw fail_('BAD_INPUT', 'Nilai aktif tak sah.');
    next[6] = p.active;
  }
  sh.getRange(idx + 2, 1, 1, next.length).setValues([next]);
  audit_(ctx.user.user_id, 'kpi_kemaskini', { kpi_id: p.kpi_id, before: cur.slice(2), after: next.slice(2) });
  return { kpis: kpiRead_() };
}

/* ---------- StatusMap ---------- */

function normPrefix_(v) {
  return cleanStr_(v, 60).toLowerCase().replace(/\s+/g, ' ');
}

function statusMapRead_() {
  return readTable_(sheet_(TAB_.STATUS_MAP), 2)
    .filter(function (r) { return String(r[0]).trim() !== ''; })
    .map(function (r) { return { prefix: normPrefix_(r[0]), status: String(r[1]) }; });
}

/** Pulang fungsi (statusRaw) -> 'Complete' | 'Return' | 'WIP'. Prefix paling panjang menang; lain = WIP. */
function makeStatusMapper_(map) {
  const sorted = map.slice().sort(function (a, b) { return b.prefix.length - a.prefix.length; });
  return function (raw) {
    const s = String(raw === null || raw === undefined ? '' : raw).toLowerCase().replace(/\s+/g, ' ').trim();
    for (let i = 0; i < sorted.length; i++) {
      if (s.indexOf(sorted[i].prefix) === 0) return sorted[i].status;
    }
    return 'WIP';
  };
}

function statusMapList_() {
  return { map: statusMapRead_(), statuses: STATUS_VALUES_ };
}

function statusMapSave_(ctx, p) {
  if (!Array.isArray(p.map) || p.map.length > 50) throw fail_('BAD_INPUT', 'Senarai pemetaan tak sah (maksimum 50 baris).');
  const seen = {};
  const clean = p.map.map(function (m) {
    const prefix = normPrefix_(m && m.prefix);
    if (!prefix) throw fail_('BAD_INPUT', 'Prefix kosong.');
    if (STATUS_VALUES_.indexOf(m.status) < 0) throw fail_('BAD_INPUT', 'Status mesti Complete, Return atau WIP.');
    if (seen[prefix]) throw fail_('DUPLICATE', 'Prefix berulang: ' + prefix);
    seen[prefix] = true;
    return [prefix, m.status];
  });
  const sh = sheet_(TAB_.STATUS_MAP);
  const prev = Math.max(sh.getLastRow() - 1, 0);
  writeBlock_(sh, clean, 2, prev);
  // Row sedia ada dikira semula supaya dashboard ikut peraturan baru (kecuali status yang diedit manual).
  const changed = reclassifyOrders_(makeStatusMapper_(clean.map(function (r) { return { prefix: r[0], status: r[1] }; })));
  if (changed) summaryRecompute_(allOrdMonths_());
  audit_(ctx.user.user_id, 'statusmap_simpan', { rows: clean.length, order_dikira_semula: changed });
  return { map: statusMapRead_(), statuses: STATUS_VALUES_, reclassified: changed };
}
