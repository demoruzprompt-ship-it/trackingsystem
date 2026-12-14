/**
 * Order & KPI Dashboard
 * Config.gs: konstanta sahaja.
 *
 * PERATURAN PROJEK (penting untuk Apps Script):
 * 1. Fungsi top-level yang TIDAK berakhir dengan "_" boleh dipanggil sesiapa melalui
 *    google.script.run (web app "Anyone"). Sebab tu semua helper berakhir "_".
 *    Fungsi awam yang dibenarkan hanya: doGet, api, setupSystem, purgeOldAddresses,
 *    resetAdminPin. Test (test/exposure.test.js) gagal kalau ada fungsi awam lain.
 * 2. Jangan panggil fungsi dari fail lain di top-level. Urutan load fail tak dijamin.
 *    Konstanta di sini hanya literal.
 */

const VERSION_ = '0.7.0 (Fasa 0-7)';
const TZ_ = 'Asia/Kuala_Lumpur';
const TZ_OFFSET_MS_ = 8 * 3600 * 1000; // Malaysia tiada DST

const ROLE_ = { ADMIN: 'admin', COORD: 'coordinator' };
const ROLE_LABEL_ = { admin: 'Admin (R-01)', coordinator: 'Coordinator (R-02)' };

const LIMITS_ = {
  MAX_USERS: 5,                // PRD: maksimum 5 user (aktif)
  PIN_MIN: 6,                  // TRD: PIN min 6 digit
  PIN_MAX: 12,
  LOCK_AFTER: 5,               // PRD F-01
  LOCK_MINUTES: 15,
  TOKEN_TTL_S: 21600,          // 6 jam, had maksimum CacheService
  BATCH_MAX: 1000,             // TRD: 1,000 row setiap batch
  ADDRESS_RETENTION_DAYS: 90,  // PRD andaian 2
  DATE_BACK_DAYS: 400,         // tarikh order di luar julat ini ditolak (elak tab sampah)
  DATE_FWD_DAYS: 120,
  CELL_MAX: 500,
  ERROR_DETAIL_MAX: 50,
  LOCK_WAIT_MS: 30000
};

const TAB_ = {
  USERS: 'Users',
  DAILY: 'DailySummary',
  DEVICES: 'Devices',
  KPI_MASTER: 'KPI_Master',
  KPI_MONTHLY: 'KPI_Monthly',
  STATUS_MAP: 'StatusMap',
  AUDIT: 'AuditLog',
  CALLBY: 'CallByMap',
  ORD_PREFIX: 'ORD_'
};

// Header tab ikut 05-BSD.md. Tambahan kecil di luar BSD ditanda "(+)":
//  Users.must_change_pin (+): paksa tukar PIN sementara
//  ORD.call_by (+): simpan nilai CALL BY untuk dipetakan ke user di Fasa 3
const HEADERS_ = {
  Users: ['user_id', 'name', 'username', 'role', 'pin_hash', 'salt', 'active', 'failed_count', 'locked_until', 'must_change_pin'],
  ORD: ['key', 'wot', 'order_id', 'date', 'time', 'isp_name', 'order_type', 'sub_order_type', 'customer_type',
    'category', 'state', 'zone', 'address', 'maxpert', 'status_raw', 'status', 'return_reason', 'call_by',
    'coordinator_id', 'source', 'edited_fields', 'updated_at', 'updated_by'],
  DailySummary: ['date', 'coordinator_id', 'category', 'total', 'complete', 'returned', 'wip'],
  Devices: ['device_id', 'order_key', 'wot', 'device_type', 'coordinator_id', 'start_date', 'status', 'done_date', 'note'],
  KPI_Master: ['kpi_id', 'name', 'target', 'direction', 'weightage', 'source', 'active'],
  KPI_Monthly: ['month', 'kpi_id', 'target', 'auto_value', 'manual_value', 'population', 'updated_at'],
  StatusMap: ['prefix', 'status'],
  AuditLog: ['time', 'user_id', 'action', 'detail'],
  CallByMap: ['call_by', 'user_id'] // (+) pemetaan CALL BY -> user (Fasa 3)
};

const STATUS_VALUES_ = ['Complete', 'Return', 'WIP'];

// Seed StatusMap (05-BSD.md: completed, return, work in progress). Selain ini = WIP.
const STATUS_MAP_SEED_ = [
  ['completed', 'Complete'],
  ['return', 'Return'],
  ['work in progress', 'WIP']
];

// Seed 8 KPI ikut 01-PRD.md. target kosong = belum diberi (Max-WiFi).
// weightage dalam mata peratus (0.5 = 0.50%). direction: '>' '>=' '<' '<='.
// NPS "80" tiada arah dalam PRD: diandaikan '>=' (sahkan dengan client).
const KPI_SEED_ = [
  ['mcat', 'MCAT', 90, '>', 0.5, 'auto', true],
  ['ftr', 'FTR', 87, '>', 0.5, 'auto', true],
  ['nps', 'NPS', 80, '>=', 0.5, 'manual', true],
  ['mwise', 'MWise', 80, '>', 1, 'manual', true],
  ['maxwifi', 'Max-WiFi', '', '>', 1.25, 'manual', true],
  ['qa', 'Quality Assurance', 95, '>', 0.5, 'manual', true],
  ['infant_failure', 'Infant Failure', 2, '<', 0.5, 'manual', true],
  ['certification', 'Certification', 95, '>', 0.25, 'manual', true]
];
const KPI_DIRECTIONS_ = ['>', '>=', '<', '<='];

// Peta field laporan (hantar dari browser) -> had panjang. Selain senarai ini DIBUANG di server.
const REPORT_FIELDS_ = ['wot', 'order_id', 'date', 'time', 'isp_name', 'order_type', 'sub_order_type',
  'customer_type', 'state', 'zone', 'address', 'maxpert', 'status_raw', 'return_reason', 'call_by'];

// AA = order type ini (PRD Peraturan kiraan). FF = selain itu.
const AA_ORDER_TYPE_ = 'FTTX ASSURANCE';

// Fasa 3: medan yang boleh diedit manual (kunci WOT/ORDER ID tak boleh diubah)
const EDITABLE_ = ['date', 'time', 'isp_name', 'order_type', 'sub_order_type', 'customer_type', 'state', 'zone',
  'address', 'maxpert', 'status_raw', 'return_reason', 'call_by', 'status'];
const ORDER_PAGE_SIZE_ = 50;
const ORDER_RANGE_MAX_DAYS_ = 93;
const ASSIGN_MAX_ = 2000;

// Fasa 5: device
const DEVICE_TYPES_ = ['Router', 'Modem', 'SIM card', 'Dongle'];
const DEVICE_STATUS_ = ['Belum bagi', 'Dah bagi', 'Batal'];
const DEVICE_OVERDUE_DAYS_ = 7;                          // DBD: lebih 7 hari = merah
const DEVICE_SUBTYPES_ = ['device delivery', 'loaner dongle']; // BSD: sub order type mengandungi ini

// Fasa 6: KPI. MCAT dan FTR hanya untuk order type ini (PRD).
const KPI_SCOPE_TYPES_ = ['FTTX ASSURANCE', 'NEW REGISTRATION', 'RELOCATION'];
