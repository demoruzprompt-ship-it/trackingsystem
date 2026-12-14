/**
 * Devices.gs: device pending tracker (Router, Modem, SIM card, Dongle). (F-07, S-06)
 *
 * Auto dicipta untuk order yang sub_order_type mengandungi "Device Delivery" atau
 * "Loaner Dongle" dan belum Complete. device_type kosong, coordinator pilih. Satu order
 * tak dicipta dua kali. Tiada nombor SIM disimpan (PRD andaian 2).
 */

function deviceFromRow_(r, rowNum) {
  const o = { _row: rowNum };
  HEADERS_.Devices.forEach(function (h, i) { o[h] = r[i] === null || r[i] === undefined ? '' : String(r[i]); });
  return o;
}

function devicesRead_() {
  const rows = readTable_(sheet_(TAB_.DEVICES), HEADERS_.Devices.length);
  const out = [];
  rows.forEach(function (r, i) {
    const d = deviceFromRow_(r, i + 2);
    if (d.device_id) out.push(d);
  });
  return out;
}

function deviceToRow_(d) {
  return HEADERS_.Devices.map(function (h) { return d[h] === undefined ? '' : d[h]; });
}

function devicesWriteAll_(list) {
  writeBlock_(sheet_(TAB_.DEVICES), list.map(deviceToRow_), HEADERS_.Devices.length, list.length);
}

function daysBetween_(fromYmd, toYmd) {
  return Math.round((ymdToUtcMs_(toYmd) - ymdToUtcMs_(fromYmd)) / 86400000);
}

function deviceView_(d, today) {
  const pending = d.status === 'Belum bagi';
  let days = 0;
  if (d.start_date) {
    days = pending ? daysBetween_(d.start_date, today)
      : (d.done_date ? daysBetween_(d.start_date, d.done_date) : 0);
  }
  return {
    device_id: d.device_id, order_key: d.order_key, wot: d.wot, device_type: d.device_type,
    coordinator_id: d.coordinator_id, start_date: d.start_date, status: d.status, done_date: d.done_date,
    note: d.note, days: Math.max(days, 0), overdue: pending && days > DEVICE_OVERDUE_DAYS_
  };
}

function devicePendingStats_() {
  const today = todayKl_();
  const stats = { pending: 0, overdue: 0, byCoordinator: {} };
  devicesRead_().forEach(function (d) {
    if (d.status !== 'Belum bagi') return;
    stats.pending++;
    if (d.start_date && daysBetween_(d.start_date, today) > DEVICE_OVERDUE_DAYS_) stats.overdue++;
    stats.byCoordinator[d.coordinator_id] = (stats.byCoordinator[d.coordinator_id] || 0) + 1;
  });
  return stats;
}

function deviceEligible_(o) {
  const sub = String(o.sub_order_type || '').toLowerCase();
  if (o.status === 'Complete') return false;
  return DEVICE_SUBTYPES_.some(function (s) { return sub.indexOf(s) >= 0; });
}

function nextDeviceId_(list) {
  let max = 0;
  list.forEach(function (d) {
    const m = /^D(\d+)$/.exec(d.device_id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return max;
}

/** Cipta device auto untuk order layak yang belum ada device. Pulang bilangan dicipta. */
function devicesEnsure_(orders) {
  const elig = orders.filter(deviceEligible_);
  if (!elig.length) return 0;
  const list = devicesRead_();
  const have = {};
  list.forEach(function (d) { if (d.order_key) have[d.order_key] = true; });
  let n = nextDeviceId_(list);
  const fresh = [];
  elig.forEach(function (o) {
    if (have[o.key]) return;
    have[o.key] = true;
    n++;
    fresh.push([('D' + ('0000' + n).slice(-4)), o.key, o.wot, '', o.coordinator_id || '', o.date, 'Belum bagi', '', '']);
  });
  if (fresh.length) appendTextRows_(sheet_(TAB_.DEVICES), fresh, HEADERS_.Devices.length);
  return fresh.length;
}

/** Selaraskan coordinator device (Belum bagi) dengan coordinator order. map: order_key -> coordinator_id */
function devicesSyncCoordinator_(map) {
  const list = devicesRead_();
  let changed = 0;
  list.forEach(function (d) {
    if (d.status !== 'Belum bagi' || !Object.prototype.hasOwnProperty.call(map, d.order_key)) return;
    if (d.coordinator_id !== map[d.order_key]) { d.coordinator_id = map[d.order_key]; changed++; }
  });
  if (changed) devicesWriteAll_(list);
  return changed;
}

/* ---------- API ---------- */

function canTouchDevice_(user, d) {
  return user.role === ROLE_.ADMIN || (d.coordinator_id !== '' && d.coordinator_id === user.user_id);
}

function devicesList_(ctx, p) {
  const today = todayKl_();
  const want = p.status === undefined ? 'Belum bagi' : String(p.status);
  if (want !== 'all' && DEVICE_STATUS_.indexOf(want) < 0) throw fail_('BAD_INPUT', 'Status device tak sah.');
  const co = p.coordinator_id === undefined ? 'all' : String(p.coordinator_id);
  let rows = devicesRead_().filter(function (d) {
    if (want !== 'all' && d.status !== want) return false;
    if (co === 'all') return true;
    if (co === 'none') return d.coordinator_id === '';
    return d.coordinator_id === co;
  }).map(function (d) { return deviceView_(d, today); });
  rows.sort(function (a, b) { return b.days - a.days || (a.device_id < b.device_id ? -1 : 1); });
  const stats = devicePendingStats_();
  return { devices: rows, types: DEVICE_TYPES_, statuses: DEVICE_STATUS_, pending: stats.pending, overdue: stats.overdue,
    overdue_days: DEVICE_OVERDUE_DAYS_ };
}

function validDeviceType_(v) {
  if (DEVICE_TYPES_.indexOf(v) < 0) throw fail_('BAD_INPUT', 'Jenis device mesti ' + DEVICE_TYPES_.join(', ') + '.');
  return v;
}

function validCoordinator_(id, allowEmpty) {
  if (id === '' || id === null || id === undefined) {
    if (allowEmpty) return '';
    throw fail_('BAD_INPUT', 'Coordinator diperlukan.');
  }
  const u = usersRead_().filter(function (x) { return x.user_id === id; })[0];
  if (!u || !u.active) throw fail_('BAD_INPUT', 'Coordinator tak sah atau tak aktif.');
  return u.user_id;
}

function devicesCreate_(ctx, p) {
  const user = ctx.user;
  const type = validDeviceType_(p.device_type);
  let order = null;
  let wot = cleanStr_(p.wot, 100).toUpperCase();
  let start = p.start_date ? validDate_(p.start_date) : todayKl_();
  const orderKey = cleanStr_(p.order_key, 200);
  if (orderKey) {
    order = ordFindOne_(orderKey);
    if (!order) throw fail_('NOT_FOUND', 'Order tak jumpa.');
    wot = order.wot;
    if (!p.start_date) start = order.date;
  }
  if (!wot && !orderKey) throw fail_('BAD_INPUT', 'WOT atau order diperlukan.');
  const co = user.role === ROLE_.ADMIN
    ? validCoordinator_(p.coordinator_id !== undefined ? p.coordinator_id : (order ? order.coordinator_id : ''), true)
    : user.user_id;
  const list = devicesRead_();
  if (orderKey && list.some(function (d) { return d.order_key === orderKey && d.status === 'Belum bagi'; })) {
    throw fail_('DUPLICATE', 'Order ini sudah ada device belum diberi. Edit device itu.');
  }
  const id = 'D' + ('0000' + (nextDeviceId_(list) + 1)).slice(-4);
  const row = [id, sanitizeCell_(orderKey), sanitizeCell_(wot), type, co, start, 'Belum bagi', '', sanitizeCell_(cleanStr_(p.note, 200))];
  appendTextRows_(sheet_(TAB_.DEVICES), [row], HEADERS_.Devices.length);
  audit_(user.user_id, 'device_cipta', { device_id: id, type: type });
  return { device: deviceView_(deviceFromRow_(row, 0), todayKl_()) };
}

function devicesUpdate_(ctx, p) {
  const user = ctx.user;
  const list = devicesRead_();
  const d = list.filter(function (x) { return x.device_id === p.device_id; })[0];
  if (!d) throw fail_('NOT_FOUND', 'Device tak jumpa.');
  if (!canTouchDevice_(user, d)) throw fail_('FORBIDDEN', 'Anda hanya boleh ubah device milik sendiri.');
  const before = { type: d.device_type, status: d.status, co: d.coordinator_id };
  if (p.device_type !== undefined) d.device_type = validDeviceType_(p.device_type);
  if (p.note !== undefined) d.note = sanitizeCell_(cleanStr_(p.note, 200));
  if (p.coordinator_id !== undefined) {
    if (user.role !== ROLE_.ADMIN) throw fail_('FORBIDDEN', 'Hanya Admin boleh tukar coordinator device.');
    d.coordinator_id = validCoordinator_(p.coordinator_id, true);
  }
  if (p.status !== undefined) {
    if (DEVICE_STATUS_.indexOf(p.status) < 0) throw fail_('BAD_INPUT', 'Status device tak sah.');
    if (p.status === 'Dah bagi' && !d.device_type) throw fail_('BAD_INPUT', 'Pilih jenis device sebelum tanda "Dah bagi".');
    d.status = p.status;
    d.done_date = p.status === 'Dah bagi' ? todayKl_() : '';
  }
  devicesWriteAll_(list);
  audit_(user.user_id, 'device_kemaskini', { device_id: d.device_id, before: before, after: { type: d.device_type, status: d.status, co: d.coordinator_id } });
  return { device: deviceView_(d, todayKl_()) };
}
