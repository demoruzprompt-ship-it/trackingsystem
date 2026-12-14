/**
 * Summary.gs: DailySummary (dikira semula), dashboard dan report harian. (F-05, F-06, S-02, S-05)
 *
 * TRD: dashboard baca DailySummary sahaja. Selepas upload, edit, assign atau perubahan
 * pemetaan status, bulan yang terlibat dikira semula daripada tab ORD_YYYY_MM.
 * Semua dikira ikut lajur DATE (tarikh appointment). Minggu Isnin-Ahad.
 */

function monthOfTab_(name) { return name.slice(4).replace('_', '-'); }
function tabOfMonth_(m) { return TAB_.ORD_PREFIX + String(m).replace('-', '_'); }

function allOrdMonths_() { return ordTabNames_().map(monthOfTab_); }

/** Kira semula DailySummary untuk bulan-bulan diberi (array 'YYYY-MM'). */
function summaryRecompute_(months) {
  const want = {};
  months.forEach(function (m) { if (m) want[m] = true; });
  if (!Object.keys(want).length) return;
  const sh = sheet_(TAB_.DAILY);
  const old = readTable_(sh, HEADERS_.DailySummary.length);
  const keep = old.filter(function (r) {
    const d = String(r[0]);
    return d !== '' && !want[d.slice(0, 7)];
  });
  const idx = ordIdx_();
  const nc = HEADERS_.ORD.length;
  const agg = {};
  Object.keys(want).forEach(function (m) {
    const s = ss_().getSheetByName(tabOfMonth_(m));
    if (!s) return;
    readTable_(s, nc).forEach(function (r) {
      const date = String(r[idx.date]);
      if (!date) return;
      const co = String(r[idx.coordinator_id]);
      const cat = String(r[idx.category]);
      const st = String(r[idx.status]);
      const k = date + '|' + co + '|' + cat;
      const a = agg[k] || (agg[k] = { date: date, co: co, cat: cat, total: 0, complete: 0, returned: 0, wip: 0 });
      a.total++;
      if (st === 'Complete') a.complete++;
      else if (st === 'Return') a.returned++;
      else a.wip++;
    });
  });
  const fresh = Object.keys(agg).sort().map(function (k) {
    const a = agg[k];
    return [a.date, a.co, a.cat, a.total, a.complete, a.returned, a.wip];
  });
  writeBlock_(sh, keep.concat(fresh), HEADERS_.DailySummary.length, old.length, [1, 2, 3]);
}

function summaryRows_(from, to) {
  return readTable_(sheet_(TAB_.DAILY), HEADERS_.DailySummary.length).filter(function (r) {
    const d = String(r[0]);
    return d >= from && d <= to;
  }).map(function (r) {
    return { date: String(r[0]), coordinator_id: String(r[1]), category: String(r[2]),
      total: Number(r[3]) || 0, complete: Number(r[4]) || 0, returned: Number(r[5]) || 0, wip: Number(r[6]) || 0 };
  });
}

function emptyCounts_() {
  return { total: 0, ff: 0, aa: 0, complete: 0, returned: 0, wip: 0 };
}

function addCounts_(c, r) {
  c.total += r.total;
  if (r.category === 'AA') c.aa += r.total; else c.ff += r.total;
  c.complete += r.complete; c.returned += r.returned; c.wip += r.wip;
}

/** 'day' | 'week' (Isnin-Ahad) | 'month' -> {from, to} */
function periodRange_(period, date) {
  if (period === 'day') return { from: date, to: date };
  if (period === 'week') {
    const dow = new Date(ymdToUtcMs_(date)).getUTCDay(); // 0 = Ahad
    const monday = addDays_(date, -((dow + 6) % 7));
    return { from: monday, to: addDays_(monday, 6) };
  }
  if (period === 'month') {
    const first = date.slice(0, 7) + '-01';
    const next = new Date(ymdToUtcMs_(first));
    next.setUTCMonth(next.getUTCMonth() + 1);
    return { from: first, to: addDays_(next.toISOString().slice(0, 10), -1) };
  }
  throw fail_('BAD_INPUT', 'Tempoh mesti day, week atau month.');
}

function validDate_(v) {
  const d = parseDateInput_(v);
  if (!d) throw fail_('BAD_INPUT', 'Tarikh tak sah (guna DD/MM/YYYY).');
  return d;
}

function dashboardSummary_(ctx, p) {
  const date = p.date ? validDate_(p.date) : todayKl_();
  const period = String(p.period || 'day');
  const r = periodRange_(period, date);
  const c = emptyCounts_();
  // Trend: tempoh harian papar 7 hari berakhir pada tarikh dipilih; minggu dan bulan ikut julat masing-masing.
  const sFrom = period === 'day' ? addDays_(date, -6) : r.from;
  const byDay = {};
  const byCo = {};
  summaryRows_(sFrom, r.to).forEach(function (row) {
    const d = byDay[row.date] || (byDay[row.date] = emptyCounts_());
    addCounts_(d, row);
    if (row.date >= r.from && row.date <= r.to) {
      addCounts_(c, row);
      addCounts_(byCo[row.coordinator_id] || (byCo[row.coordinator_id] = emptyCounts_()), row);
    }
  });
  const series = [];
  for (let d = sFrom, n = 0; d <= r.to && n < 31; d = addDays_(d, 1), n++) {
    const v = byDay[d] || emptyCounts_();
    series.push({ date: d, total: v.total, complete: v.complete, returned: v.returned, wip: v.wip });
  }
  const names = {};
  usersRead_().forEach(function (u) { names[u.user_id] = u.name; });
  const byCoordinator = Object.keys(byCo).map(function (id) {
    const v = byCo[id];
    return { name: id === '' ? 'Unassigned' : (names[id] || id), total: v.total, complete: v.complete, returned: v.returned, wip: v.wip };
  }).sort(function (a, b) { return b.total - a.total; });
  const dev = devicePendingStats_();
  c.from = r.from; c.to = r.to; c.period = period;
  c.device_pending = dev.pending; c.device_overdue = dev.overdue;
  c.series = series; c.by_coordinator = byCoordinator;
  return c;
}

function reportDaily_(ctx, p) {
  const date = p.date ? validDate_(p.date) : todayKl_();
  const rows = summaryRows_(date, date);
  const users = usersRead_();
  const dev = devicePendingStats_();
  const byCo = {};
  rows.forEach(function (r) {
    const c = byCo[r.coordinator_id] || (byCo[r.coordinator_id] = emptyCounts_());
    addCounts_(c, r);
  });
  const out = [];
  users.forEach(function (u) {
    if (!u.active && !byCo[u.user_id]) return;
    out.push(Object.assign({ coordinator_id: u.user_id, name: u.name + (u.active ? '' : ' (tak aktif)') },
      byCo[u.user_id] || emptyCounts_(), { pending_device: dev.byCoordinator[u.user_id] || 0 }));
    delete byCo[u.user_id];
  });
  // coordinator_id yang tak wujud dalam Users (tak sepatutnya berlaku) dikumpul supaya jumlah kekal tepat
  Object.keys(byCo).forEach(function (id) {
    if (id === '') return;
    out.push(Object.assign({ coordinator_id: id, name: id + ' (tak dikenali)' }, byCo[id], { pending_device: dev.byCoordinator[id] || 0 }));
    delete byCo[id];
  });
  out.push(Object.assign({ coordinator_id: '', name: 'Unassigned' }, byCo[''] || emptyCounts_(),
    { pending_device: dev.byCoordinator[''] || 0 }));
  const totals = emptyCounts_();
  out.forEach(function (r) {
    ['total', 'ff', 'aa', 'complete', 'returned', 'wip'].forEach(function (k) { totals[k] += r[k]; });
  });
  totals.pending_device = dev.pending;
  const orderTotal = rows.reduce(function (a, r) { return a + r.total; }, 0);
  return { date: date, rows: out, totals: totals, consistent: totals.total === orderTotal };
}
