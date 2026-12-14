# 01 PRD: Order & KPI Dashboard (v2)
Harga: **RM700 one-off**. Client: team vendor ATSB.

## Ringkasan
Upload report harian (FF dan AA), pantau order daily/weekly/monthly, report daily ikut coordinator, KPI bulanan, dan track device belum diserahkan. Sekitar 4-5k order sebulan.

## Role
| ID | Role | Akses |
|---|---|---|
| R-01 | Admin | Semua, termasuk assign, user, setting |
| R-02 | Coordinator | Lihat semua; edit order dan device sendiri; upload; key-in |

Maksimum 5 user.

## Features
| ID | Feature | Siap bila |
|---|---|---|
| F-01 | Login username + PIN | PIN salah ditolak, 5 kali kunci 15 minit |
| F-02 | Upload full report Excel (FF dan AA) | Upload dua kali tak jadi duplicate |
| F-03 | Key-in manual dan edit order | Edit manual tak ditimpa upload kecuali pilih overwrite |
| F-04 | Assign coordinator: filter, tick banyak, assign sekali | Order belum assign ada dalam "Unassigned" |
| F-05 | Dashboard daily/weekly/monthly: Total, FF, AA, Complete, Return, WIP | Sama dengan kiraan manual |
| F-06 | Report daily ikut coordinator | Jumlah baris coordinator + Unassigned = jumlah order |
| F-07 | Device pending tracker: Router, Modem, SIM card, Dongle | Tunjuk bilangan hari pending |
| F-08 | KPI bulanan, 8 KPI | Target vs actual, capai / tak capai |
| F-09 | Upload master list bulanan untuk auto MCAT dan FTR | Angka boleh disemak dan override |
| F-10 | Setting: user, target KPI, pemetaan status | Ubah tanpa sentuh code |

## Peraturan kiraan
- AA = `FTTX Assurance`. FF = order type lain (ikut confirm client).
- Status ikut column `STATUS` (bukan FSM): mula "Completed" = Complete; mula "Return" = Return; lain = WIP. Trim dan abaikan huruf besar kecil.
- Semua dikira ikut column `DATE` (tarikh appointment), sebab report tak ada tarikh complete.
- Minggu Isnin-Ahad. DD/MM/YYYY. Asia/Kuala_Lumpur.
- MCAT = (On-Time + Delayed < 30 min) / jumlah. FTR = Completed / (Completed + Returned). Kedua-dua untuk FTTX Assurance, New Registration, Relocation.

## KPI
| KPI | Target | Weightage | Sumber actual |
|---|---|---|---|
| MCAT | > 90% | 0.50% | Auto (F-09) |
| FTR | > 87% | 0.50% | Auto (F-09) |
| NPS | 80 | 0.50% | Manual |
| MWise | > 80% | 1.00% | Manual |
| Max-WiFi | belum diberi | 1.25% | Manual |
| Quality Assurance | > 95% | 0.50% | Manual |
| Infant Failure | < 2% | 0.50% | Manual |
| Certification | > 95% | 0.25% | Manual |

## Tak masuk
Auto NPS/QA, report quarterly, import data lama, WhatsApp/email, sambung ke sistem Maxis. Termasuk: 1 round pembetulan, bug support 14 hari.

## Andaian
1. Coordinator boleh lihat semua order.
2. Alamat disimpan, dipadam selepas 90 hari. Phone, email, password ONT, nombor SIM tak disimpan.
3. Admin assign coordinator; `CALL BY` diguna jika ada.

## Soalan terbuka
- Service Request, Termination, Rewiring masuk FF?
- MCAT rasmi pakai exclusion atau tak?
- Target Max-WiFi.
- Kiraan aku daripada master list Q3: MCAT 85.6% sebulan, FTR 86.7 / 85.5 / 86.1%. Summary client 86% dan 87 / 85 / 86%. August FTR tak sepadan selepas dibundarkan, dan jumlah row master lebih daripada pivot. Client perlu sahkan penapisan yang dia guna.

## Changelog
- 13/12/2026 v2: upload Excel, 5 user, coordinator, device tracker, 8 KPI. RM700.
