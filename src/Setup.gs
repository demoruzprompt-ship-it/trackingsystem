/**
 * Setup.gs: setupSystem() (Fasa 0), purgeOldAddresses() (trigger harian), resetAdminPin().
 *
 * Tiga fungsi awam di sini boleh dipanggil melalui google.script.run oleh sesiapa yang
 * buka web app (access Anyone). Sebab itu:
 *  - setupSystem dan resetAdminPin menolak kalau pemanggil bukan owner (assertOwner_);
 *  - tiada satu pun memulangkan PIN. PIN sementara hanya ditulis ke Logger (execution log).
 *  - purgeOldAddresses tak berbahaya (hanya padam apa yang memang patut dipadam) dan
 *    dihadkan sekali setiap 10 minit supaya tak boleh dijadikan beban.
 */

function assertOwner_(fnName) {
  const active = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  const owner = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (!active || !owner || active !== owner) {
    throw new Error(fnName + '() hanya boleh dijalankan oleh owner dari Apps Script editor.');
  }
}

function setupSystem() {
  assertOwner_('setupSystem');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Tiada spreadsheet. Buka Google Sheet, kemudian Extensions > Apps Script, dan run di situ.');
  }
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SS_ID', ss.getId());
  ssMemo_ = ss;
  if (!props.getProperty('PEPPER')) props.setProperty('PEPPER', randomHex_(2));

  const report = { created: [], existed: [], seeded: [], admin_created: false, trigger_installed: false };
  const tabPlan = [
    [TAB_.USERS, HEADERS_.Users, [1, 2, 3, 4, 5, 6, 9]],
    [ordTabName_(todayKl_()), HEADERS_.ORD, 'all'],
    [TAB_.DAILY, HEADERS_.DailySummary, [1, 2, 3]],
    [TAB_.DEVICES, HEADERS_.Devices, 'all'],
    [TAB_.KPI_MASTER, HEADERS_.KPI_Master, [1, 2, 4, 6]],
    [TAB_.KPI_MONTHLY, HEADERS_.KPI_Monthly, [1, 2]],
    [TAB_.STATUS_MAP, HEADERS_.StatusMap, 'all'],
    [TAB_.AUDIT, HEADERS_.AuditLog, 'all'],
    [TAB_.CALLBY, HEADERS_.CallByMap, 'all']
  ];
  tabPlan.forEach(function (t) {
    const r = ensureSheet_(ss, t[0], t[1], t[2]);
    (r.created ? report.created : report.existed).push(t[0]);
  });

  // Buang tab kosong default (Sheet1) kalau masih ada.
  ['Sheet1', 'Sheet 1'].forEach(function (nm) {
    const s = ss.getSheetByName(nm);
    if (s && s.getLastRow() === 0 && s.getLastColumn() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });

  // Seed (hanya kalau tab kosong, supaya run kedua tak menimpa tetapan admin)
  const sm = sheet_(TAB_.STATUS_MAP);
  if (sm.getLastRow() < 2) {
    writeBlock_(sm, STATUS_MAP_SEED_, 2, 0);
    report.seeded.push(TAB_.STATUS_MAP);
  }
  const km = sheet_(TAB_.KPI_MASTER);
  if (km.getLastRow() < 2) {
    const rows = KPI_SEED_;
    ensureRows_(km, rows.length + 1);
    km.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    report.seeded.push(TAB_.KPI_MASTER);
  }

  // Admin pertama dengan PIN sementara (dipapar sekali dalam log, tak disimpan dalam bentuk asal)
  if (usersRead_().length === 0) {
    const tempPin = randomPin_();
    const admin = {
      user_id: 'U001', name: 'Admin', username: 'admin', role: ROLE_.ADMIN, pin_hash: '', salt: '',
      active: true, failed_count: 0, locked_until: '', must_change_pin: true
    };
    setUserPin_(admin, tempPin, true);
    userSave_(admin);
    report.admin_created = true;
    audit_('system', 'setup', 'admin dicipta');
    Logger.log('=== ADMIN DICIPTA ===\nUsername: admin\nPIN sementara: ' + tempPin +
      '\nPIN ini dipapar SEKALI sahaja. Login dan tukar PIN serta-merta.');
  }

  // Trigger harian purgeOldAddresses (tak pasang dua kali)
  const hasTrigger = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'purgeOldAddresses';
  });
  if (!hasTrigger) {
    ScriptApp.newTrigger('purgeOldAddresses').timeBased().everyDays(1).atHour(3).create();
    report.trigger_installed = true;
  }
  Logger.log('setupSystem selesai: ' + JSON.stringify(report));
  return report;
}

/** Padam alamat order lebih 90 hari (ikut tarikh appointment). Dipanggil trigger harian. */
function purgeOldAddresses() {
  const cache = CacheService.getScriptCache();
  if (cache.get('purge_recent')) return { skipped: true };
  cache.put('purge_recent', '1', 600);
  const cleared = withLock_(purgeAddressesCore_);
  if (cleared > 0) audit_('system', 'purge_alamat', { dipadam: cleared });
  return { cleared: cleared };
}

/**
 * Pecah-kaca: admin terkunci/lupa PIN, atau Script Properties hilang. Run dari editor.
 * Set PIN sementara baru untuk admin aktif pertama (cipta pepper baru kalau hilang;
 * dalam kes itu PIN SEMUA user lain tak sah sehingga admin reset mereka).
 */
function resetAdminPin() {
  assertOwner_('resetAdminPin');
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SS_ID')) throw new Error('Run setupSystem() dahulu.');
  if (!props.getProperty('PEPPER')) props.setProperty('PEPPER', randomHex_(2));
  const users = usersRead_();
  const admin = users.filter(function (u) { return u.role === ROLE_.ADMIN && u.active; })[0] ||
    users.filter(function (u) { return u.role === ROLE_.ADMIN; })[0];
  if (!admin) throw new Error('Tiada user Admin dalam tab Users.');
  const tempPin = randomPin_();
  admin.active = true;
  setUserPin_(admin, tempPin, true);
  userSave_(admin);
  audit_('system', 'reset_admin_pin', admin.user_id);
  Logger.log('PIN sementara untuk ' + admin.username + ': ' + tempPin + '\nDipapar SEKALI. Login dan tukar PIN.');
  return { reset: admin.username };
}
