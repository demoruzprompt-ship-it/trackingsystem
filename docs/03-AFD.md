# 03 AFD
| ID | Skrin | Isi | Feature | Role |
|---|---|---|---|---|
| S-01 | Login | Username, PIN | F-01 | R-01, R-02 |
| S-02 | Dashboard | Daily/Weekly/Monthly, kad Total, FF, AA, Complete, Return, WIP, device pending | F-05, F-07 | R-01, R-02 |
| S-03 | Upload | Pilih jenis (Full Report / Master List), preview, overwrite (default off), simpan | F-02, F-09 | Full report: R-01, R-02. Master: R-01 |
| S-04 | Order | Cari, filter tarikh/state/zone/status/coordinator, tambah, edit, tick dan assign | F-03, F-04 | R-01 (assign), R-02 (edit sendiri) |
| S-05 | Daily Report | Jadual per coordinator + Unassigned: Total, FF, AA, Complete, Return, WIP, Pending device; copy/print | F-06 | R-01, R-02 |
| S-06 | Device | Senarai pending, hari, tambah, "Dah bagi", "Batal" | F-07 | R-01, R-02 |
| S-07 | KPI | Pilih bulan, auto dan manual, override, status | F-08, F-09 | R-01 edit, R-02 lihat |
| S-08 | Setting | User, target, pemetaan status, tukar PIN | F-10, F-01 | R-01 (R-02: tukar PIN) |

```mermaid
flowchart TD
  L[S-01 Login] --> D[S-02 Dashboard]
  D --> U[S-03 Upload] --> O[S-04 Order]
  O -->|assign| R[S-05 Daily Report]
  O -->|device| V[S-06 Device]
  D --> K[S-07 KPI]
  D --> S[S-08 Setting]
```

## Rutin harian
Upload report FF dan AA > assign yang Unassigned > semak Device > buka Daily Report.
