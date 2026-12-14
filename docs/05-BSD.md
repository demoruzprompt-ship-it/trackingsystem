# 05 BSD
| Tab | Field | Feature |
|---|---|---|
| `Users` | user_id, name, username, role, pin_hash, salt, active, failed_count, locked_until | F-01, F-10 |
| `ORD_YYYY_MM` | key, wot, order_id, date, time, isp_name, order_type, sub_order_type, customer_type, category (FF/AA), state, zone, address, maxpert, status_raw, status, return_reason, coordinator_id, source (upload/manual), edited_fields, updated_at, updated_by | F-02, F-03, F-04, F-05, F-06 |
| `DailySummary` | date, coordinator_id, category, total, complete, returned, wip | F-05, F-06 |
| `Devices` | device_id, order_key, wot, device_type, coordinator_id, start_date, status (Belum bagi / Dah bagi / Batal), done_date, note | F-07 |
| `KPI_Master` | kpi_id, name, target, direction, weightage, source (auto/manual), active | F-08, F-10 |
| `KPI_Monthly` | month, kpi_id, target, auto_value, manual_value, population, updated_at | F-08, F-09 |
| `StatusMap` | prefix, status | F-10 |
| `AuditLog` | time, user_id, action, detail | semua tulis |

Actual KPI = manual_value jika diisi, jika tidak auto_value.

Device auto dicipta untuk sub order type mengandungi "Device Delivery" atau "Loaner Dongle" yang belum Complete. device_type kosong, coordinator pilih. Tak cipta dua kali untuk order yang sama.

Master list (F-09): baca `MONTH`, `Order Type`, `FROM MCAT`, `DERUPDATED VERSION 2`. Hanya agregat disimpan.

## Access Control
| Data | R-01 | R-02 |
|---|---|---|
| Users, Setting, KPI | tulis | baca KPI, tukar PIN sendiri |
| Order | semua | baca semua, tulis milik sendiri, tambah, upload |
| Coordinator | assign | tiada |
| Devices | semua | baca semua, tulis milik sendiri |
| AuditLog | baca | tiada |

## Setup Function
`setupSystem()` run sekali: cipta semua tab (skip jika wujud), tab bulan semasa, seed `StatusMap` (completed, return, work in progress), seed 8 KPI ikut PRD, cipta admin dengan PIN sementara (papar sekali dalam log). Pasang trigger harian `purgeOldAddresses()` (padam alamat lebih 90 hari).
