# 02 TRD
## Stack
| Lapisan | Pilihan |
|---|---|
| Frontend | HTML/CSS/JS dalam Apps Script HtmlService, mobile dan desktop |
| Excel | SheetJS (CDN, versi dipin), diproses dalam browser |
| Backend | Google Apps Script |
| Database | Google Sheets, satu spreadsheet setahun, dalam Google account company |

Anggaran 60k order setahun; dengan lebih kurang 20 column = 1.2 juta cell, bawah had 10 juta (perlu disahkan semasa build).

## Prestasi
- Hantar 1,000 row setiap batch (had masa execution).
- Order disimpan ikut tab bulan. `DailySummary` dikira semula untuk bulan terlibat selepas upload atau edit.
- Dashboard baca summary sahaja.

## Import
- Padan column ikut **nama header**, bukan kedudukan (FF dan AA berbeza). Header `STATE` berulang: ambil yang pertama.
- Kunci: `WOT`. Jika WOT bermula "NA" (contoh NA-LOSS): `ORDER ID` + `DATE`.
- Browser buang column yang tak disenaraikan dalam BSD sebelum hantar.
- Papar ringkasan sebelum simpan: baru, update, dilangkau, ralat.

## Security
- Web app Execute as Me, access Anyone; setiap API semak token dan role di server.
- PIN min 6 digit, SHA-256 + salt; token CacheService 6 jam; lockout per user.
- Validate input, elak formula injection, escape output, LockService untuk tulis.
- Sheet tak di-share public. `AuditLog` rekod upload, edit, assign.

## PDPA
Nama Maxpert, alamat pelanggan ialah data peribadi. Client perlu kebenaran company. Simpan minimum, padam alamat selepas 90 hari.
