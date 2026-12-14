/**
 * Kpi.gs: paparan KPI bulanan dan upload Master List. (F-08, F-09, S-07)
 *
 * MCAT dan FTR dikira automatik daripada Master List. Browser membaca fail dan menghantar
 * KIRAAN BERAGREGAT sebulan (bukan ribuan row), server mengesahkan dan mengira peratus.
 * KPI lain diisi manual (admin). Nilai manual menang atas nilai auto.
 * Sasaran dibekukan (snapshot) dalam KPI_Monthly supaya perubahan sasaran kemudian tak
 * mengubah bulan lepas.
 *
 * Penting: peraturan kiraan MCAT/FTR dalam PRD masih ada angka terbuka (lihat
 * docs/KPI-RECONCILIATION.md). Kod ini melaksanakan mekanisme; angka perlu disahkan dengan
 * fail Master List sebenar.
 */

const KPI_AUTO_ = ['mcat', 'ftr'];

function validMonth_(v) {
  const m = String(v === undefined || v === null ? '' : v).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw fail_('BAD_INPUT', 'Bulan mesti format YYYY-MM.');
  const y = +m.slice(0, 4);
  if (y < 2020 || y > 2100) throw fail_('BAD_INPUT', 'Tahun tak munasabah.');
  return m;
}

function numOrBlank_(v) {
  return v === '' || v === null || v === undefined ? null : Number(v);
}

function kpiMonthlyRead_() {
  return readTable_(sheet_(TAB_.KPI_MONTHLY), HEADERS_.KPI_Monthly.length)
    .filter(function (r) { return String(r[0]) !== ''; })
    .map(function (r) {
      return {
        month: String(r[0]), kpi_id: String(r[1]), target: numOrBlank_(r[2]), auto_value: numOrBlank_(r[3]),
        manual_value: numOrBlank_(r[4]), population: numOrBlank_(r[5]), updated_at: String(r[6] || '')
      };
    });
}

function kpiMonthlyWrite_(list) {
  const rows = list.map(function (m) {
    return [m.month, m.kpi_id, m.target === null ? '' : m.target, m.auto_value === null ? '' : m.auto_value,
      m.manual_value === null ? '' : m.manual_value, m.population === null ? '' : m.population, m.updated_at];
  });
  const sh = sheet_(TAB_.KPI_MONTHLY);
  writeBlock_(sh, rows, HEADERS_.KPI_Monthly.length, Math.max(sh.getLastRow() - 1, 0), [1, 2, 7]);
}

/** Cari atau cipta row bulan+kpi dalam list (target dibekukan daripada master semasa). */
function kpiMonthlyRow_(list, master, month, kpiId) {
  let row = list.filter(function (m) { return m.month === month && m.kpi_id === kpiId; })[0];
  if (!row) {
    const k = master.filter(function (x) { return x.kpi_id === kpiId; })[0];
    row = { month: month, kpi_id: kpiId, target: k ? k.target : null, auto_value: null, manual_value: null,
      population: null, updated_at: '' };
    list.push(row);
  }
  return row;
}

function meets_(actual, direction, target) {
  switch (direction) {
    case '>': return actual > target;
    case '>=': return actual >= target;
    case '<': return actual < target;
    case '<=': return actual <= target;
    default: return false;
  }
}

function kpiMonth_(ctx, p) {
  const month = validMonth_(p.month);
  const master = kpiRead_();
  const monthly = kpiMonthlyRead_();
  const months = {};
  monthly.forEach(function (m) { months[m.month] = true; });
  let totalWeight = 0;
  let score = 0;
  let missing = 0;
  const rows = master.filter(function (k) { return k.active; }).map(function (k) {
    const m = monthly.filter(function (x) { return x.month === month && x.kpi_id === k.kpi_id; })[0];
    const target = m && m.target !== null ? m.target : k.target;
    const auto = m ? m.auto_value : null;
    const manual = m ? m.manual_value : null;
    const actual = manual !== null ? manual : auto;
    let status = 'tiada';
    if (actual !== null && target !== null) status = meets_(actual, k.direction, target) ? 'capai' : 'tak capai';
    totalWeight += k.weightage;
    if (status === 'capai') score += k.weightage;
    if (status === 'tiada') missing++;
    return {
      kpi_id: k.kpi_id, name: k.name, direction: k.direction, target: target, weightage: k.weightage,
      source: k.source, auto_value: auto, manual_value: manual, actual: actual,
      actual_from: manual !== null ? 'manual' : (auto !== null ? 'auto' : ''), population: m ? m.population : null,
      status: status
    };
  });
  return {
    month: month, rows: rows, total_weightage: Math.round(totalWeight * 100) / 100,
    score: Math.round(score * 100) / 100, missing: missing, months: Object.keys(months).sort()
  };
}

function kpiSetManual_(ctx, p) {
  const month = validMonth_(p.month);
  const master = kpiRead_();
  if (!master.some(function (k) { return k.kpi_id === p.kpi_id; })) throw fail_('NOT_FOUND', 'KPI tak jumpa.');
  let val = null;
  if (p.value !== null && p.value !== '' && p.value !== undefined) {
    val = Number(p.value);
    if (!isFinite(val) || Math.abs(val) > 1000000) throw fail_('BAD_INPUT', 'Nilai mesti nombor.');
    val = Math.round(val * 100) / 100;
  }
  const list = kpiMonthlyRead_();
  const row = kpiMonthlyRow_(list, master, month, p.kpi_id);
  const before = row.manual_value;
  row.manual_value = val;
  row.updated_at = nowIso_();
  kpiMonthlyWrite_(list);
  audit_(ctx.user.user_id, 'kpi_manual', { month: month, kpi_id: p.kpi_id, before: before, after: val });
  return kpiMonth_(ctx, { month: month });
}

/* ---------- Master List (kiraan beragregat dari browser) ---------- */

function masterValidate_(p) {
  if (!Array.isArray(p.months) || p.months.length === 0 || p.months.length > 24) {
    throw fail_('BAD_INPUT', 'Hantar 1 hingga 24 bulan.');
  }
  const seen = {};
  return p.months.map(function (m) {
    const month = validMonth_(m && m.month);
    if (seen[month]) throw fail_('DUPLICATE', 'Bulan berulang: ' + month);
    seen[month] = true;
    const n = {};
    ['mcat_total', 'mcat_ok', 'ftr_completed', 'ftr_returned'].forEach(function (f) {
      const v = Number(m[f]);
      if (!isFinite(v) || v < 0 || v !== Math.floor(v) || v > 10000000) throw fail_('BAD_INPUT', 'Kiraan ' + f + ' tak sah untuk ' + month + '.');
      n[f] = v;
    });
    if (n.mcat_ok > n.mcat_total) throw fail_('BAD_INPUT', 'MCAT lulus melebihi jumlah untuk ' + month + '.');
    const mcat = n.mcat_total > 0 ? Math.round(n.mcat_ok / n.mcat_total * 10000) / 100 : null;
    const ftrBase = n.ftr_completed + n.ftr_returned;
    const ftr = ftrBase > 0 ? Math.round(n.ftr_completed / ftrBase * 10000) / 100 : null;
    return { month: month, counts: n, mcat: mcat, mcat_population: n.mcat_total, ftr: ftr, ftr_population: ftrBase };
  });
}

function masterPreview_(ctx, p) {
  const calc = masterValidate_(p);
  const monthly = kpiMonthlyRead_();
  return {
    months: calc.map(function (c) {
      const cur = function (id) {
        const r = monthly.filter(function (m) { return m.month === c.month && m.kpi_id === id; })[0];
        return r ? r.auto_value : null;
      };
      return Object.assign({}, c, { current_mcat: cur('mcat'), current_ftr: cur('ftr') });
    })
  };
}

function masterCommit_(ctx, p) {
  const calc = masterValidate_(p);
  const master = kpiRead_();
  const list = kpiMonthlyRead_();
  const now = nowIso_();
  calc.forEach(function (c) {
    const mc = kpiMonthlyRow_(list, master, c.month, 'mcat');
    mc.auto_value = c.mcat; mc.population = c.mcat_population; mc.updated_at = now;
    const fr = kpiMonthlyRow_(list, master, c.month, 'ftr');
    fr.auto_value = c.ftr; fr.population = c.ftr_population; fr.updated_at = now;
  });
  list.sort(function (a, b) { return a.month === b.month ? (a.kpi_id < b.kpi_id ? -1 : 1) : (a.month < b.month ? -1 : 1); });
  kpiMonthlyWrite_(list);
  audit_(ctx.user.user_id, 'master_upload', {
    file: cleanStr_(p.file_name, 120),
    bulan: calc.map(function (c) { return { month: c.month, mcat: c.mcat, ftr: c.ftr }; })
  });
  return { saved: calc.length, months: calc };
}
