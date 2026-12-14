# Order & KPI Dashboard (Fasa 0 hingga 7)

Google Sheets + Apps Script (tiada Cloudflare, D1 atau Google Cloud Console), ikut `docs/06-IPD.md`.

| Fasa | Isi | Status |
|---|---|---|
| 0 | Setup sheet, config | siap, diuji |
| 1 | Login, role, user, Setting | siap, diuji |
| 2 | Upload full report | siap, diuji |
| 3 | Senarai order, tambah/edit manual, assign, peta CALL BY | siap, diuji |
| 4 | Dashboard harian/mingguan/bulanan, Daily Report | siap, diuji |
| 5 | Device pending | siap, diuji |
| 6 | KPI bulanan, upload Master List | mekanisme siap; angka belum disahkan (`docs/KPI-RECONCILIATION.md`) |
| 7 | Ujian beban (mock), dokumen deploy | beban dalam mock sahaja; perlu ujian sebenar selepas deploy |

## Deploy (ikut IPD, 3 fail sahaja)

```bash
npm run build      # hasilkan dist/Code.gs, dist/Index.html, dist/appsscript.json
```

1. Google Sheet baru dalam account company.
2. Extensions > Apps Script. Cipta fail: `Code.gs` (paste dist/Code.gs), HTML `Index` (paste dist/Index.html). `dist/Index.html` sudah mengandungi semua skrin (tak perlu fail HTML lain). Project Settings > "Show appsscript.json" dan paste dist/appsscript.json.
3. Run `setupSystem()`, benarkan permission. Buka Execution log: **PIN sementara admin dipapar sekali di situ**.
4. Deploy > New deployment > Web app (Execute as Me, access Anyone).
5. Login `admin` dengan PIN sementara. Sistem paksa tukar PIN. Tambah user, upload report pertama.

**Naik taraf deploy sedia ada (Fasa 0-2 ke 7):** paste `dist/Code.gs` dan `dist/Index.html` baru, run `setupSystem()` sekali lagi (ia hanya menambah tab `CallByMap`; data dan user sedia ada tak diubah), kemudian deploy versi baru web app.

**Bersihkan data ujian sebelum guna sebenar:** upload ujian boleh dibuang dengan memadam tab `ORD_*`, kosongkan `DailySummary`, `Devices`, `KPI_Monthly` (kekalkan baris header) dalam Google Sheet. Jangan padam tab `Users`, `StatusMap`, `KPI_Master`, `CallByMap`.

Jangan padam Script Properties (ada `SS_ID` dan `PEPPER`). Kalau admin lupa PIN atau Properties hilang: run `resetAdminPin()` dari editor (owner sahaja).

## Hos frontend di GitHub Pages (pilihan)

Frontend boleh dihos di GitHub Pages; backend dan data kekal Apps Script + Google Sheets. Satu kod frontend, dua mod: dalam Apps Script ia guna `google.script.run`, di Pages ia guna `fetch` POST ke URL `/exec` (fungsi `doPost` dalam `Api.gs`). Semua semakan token, role dan lock tetap di server.

1. Deploy Apps Script seperti di atas (**wajib** deploy semula selepas paste `Code.gs` terbaru supaya `doPost` aktif). Web app: Execute as Me, access **Anyone**.
2. Salin URL web app (berakhir `/exec`). Semak: buka `<URL>?ping=1` dalam browser, mesti keluar JSON `{"ok":true,...}`.
3. Letak URL itu dalam GitHub, **salah satu**:
   - fail `pages.config.json`: `{ "apiUrl": "https://script.google.com/macros/s/.../exec" }` (commit), atau
   - Settings > Secrets and variables > Actions > Variables > `APPS_SCRIPT_URL` (diutamakan kalau ada).
4. Settings > Pages > Source: **GitHub Actions**. Push ke `main` akan jalankan ujian, bina `pages/` dan deploy (`.github/workflows/pages.yml`).
5. Build tempatan: `APPS_SCRIPT_URL=... node tools/build.js` hasilkan `pages/`.

Nota:
- URL `/exec` bukan rahsia (ia kelihatan dalam network request). Perlindungan ialah login PIN, token, role dan had cubaan di server. Pepper PIN ada dalam Script Properties, tak pernah dalam repo.
- Pages percuma memerlukan repo public (repo private perlukan plan berbayar; semak syarat GitHub semasa). Kod dalam repo tak mengandungi rahsia, tapi logik sistem jadi terbuka.
- Pages tak boleh set header HTTP. CSP dalam bentuk `<meta>` (hanya benarkan sambung ke `script.google.com` / `script.googleusercontent.com` dan skrip dari `cdn.sheetjs.com`) tetapi `frame-ancestors` tak boleh dipasang dengan cara ini.
- URL tak sah (bukan `https://script.google.com/.../exec`) ditolak semasa build. Kalau URL kosong, halaman login papar mesej "URL Apps Script belum ditetapkan".
- **Belum dibuktikan pada deployment sebenar:** panggilan merentas origin ke `/exec` (CORS dan redirect ke `script.googleusercontent.com`). Ujian di sini mensimulasikan jawapan dengan header CORS. Selepas deploy, cuba login dari URL Pages; kalau gagal dengan "Sambungan gagal", buka DevTools > Network dan hantar mesej ralat kepada pembangun.

## Rupa (tema)

Skrin login gelap dengan kesan cahaya dan kad kaca; selebihnya shell cerah biru lembut dengan nav pil, kad bulat dan panel biru tua pada Dashboard. Font Manrope (variable, subset latin, lesen SIL OFL) disemat dalam `src/Font.html` sebagai data URI supaya tiada permintaan font luar. Gaya di `src/Style.html`; latar login dijana dalam `Client.html` (`authBackdrop`). Reka bentuk ini inspirasi susun atur sahaja, bukan menyalin jenama sesiapa.

## Test

```bash
tools/fetch-sheetjs.sh              # sekali, untuk ujian parse Excel
npm test                            # semua test (Fasa 0-7, parse, keselamatan, build)
node tools/build.js && node test/e2e/run.js   # E2E Chromium (mod Apps Script)
node test/e2e/pages.js                        # E2E Chromium (mod GitHub Pages)
```

## Andaian dan beza daripada dokumen (sila sahkan)

| Perkara | Keputusan |
|---|---|
| Header Excel sebenar tak dilihat | Padanan header dalam `ReportParse.ALIASES` (`src/Parse.html`): WOT, ORDER ID, DATE, TIME, ISP NAME, ORDER TYPE, SUB ORDER TYPE, CUSTOMER TYPE, STATE, ZONE, ADDRESS, MAXPERT, STATUS, RETURN REASON, CALL BY. Kalau nama sebenar lain, ubah senarai itu. Wajib ada: WOT, ORDER ID, DATE, ORDER TYPE, STATUS. |
| `Users.must_change_pin` (tambahan BSD) | Paksa tukar PIN sementara; disekat di server. |
| `ORD_*.call_by` (tambahan BSD) | Simpan nilai CALL BY untuk dipetakan ke user di Fasa 3. |
| Hash PIN | HMAC-SHA256(salt:pin) dengan pepper dalam Script Properties, bukan SHA-256 + salt sahaja. Sheet bocor pun PIN 6 digit tak boleh di-brute-force offline. |
| Lockout | 5 PIN salah = kunci 15 minit; kiraan reset ke 0 bila kunci bermula dan bila login berjaya. |
| NPS target 80 | Arah `>=` (PRD tak nyatakan). Boleh ubah dalam Setting. |
| Max-WiFi | Target kosong ("belum diberi"). |
| Alamat 90 hari | Dikira dari tarikh appointment (`DATE`), bukan tarikh upload. |
| Tarikh order | Ditolak kalau lebih 400 hari lepas atau 120 hari depan (elak tab bulan sampah). |
| Order tukar bulan semasa upload | Dipindah ke tab bulan baru (assign dan edit kekal). |
| ORDER TYPE kosong | Row dilapor sebagai ralat, bukan diandaikan FF. |
| StatusMap diubah | Order sedia ada dikira semula (kecuali `status` yang diedit manual). |

| Tambahan Fasa 3-6 | Keputusan |
|---|---|
| Tab `CallByMap` (call_by, user_id) | Pemetaan nama CALL BY ke user. Order BARU dari upload terus di-assign; order lama tak ditimpa. Simpan pemetaan juga assign order Unassigned sedia ada. |
| Assign | Admin sahaja. Maksimum 2,000 order sekali; lebih had = ditolak tanpa ubah apa-apa. |
| Edit order | Admin semua; coordinator milik sendiri sahaja. WOT/ORDER ID tak boleh diubah. Tarikh tak boleh diubah bagi order berkunci WOT kosong/NA (tarikh sebahagian kunci). |
| Device auto | Sub order type mengandungi "device delivery" atau "loaner dongle", status bukan Complete. Satu per order. Device yang order-nya kemudian Complete tak ditutup automatik. |
| Master List | Dibaca dalam browser; hanya kiraan bulanan dihantar. Klasifikasi nilai FROM MCAT / DERUPDATED VERSION 2 disemak admin sebelum simpan. Simpan menggantikan nilai auto bulan itu; nilai manual kekal. |
| Sasaran KPI | Dibekukan dalam `KPI_Monthly` bila bulan itu mula ada rekod; ubah sasaran kemudian tak mengubah bulan lepas. |
| Skor KPI | Jumlah wajaran KPI yang Capai. KPI tanpa data atau tanpa sasaran dikira "Tiada data" (0 mata) dan dibilang berasingan. |

## Belum disahkan

- Semua ujian jalan atas mock Apps Script, **bukan Google Sheets sebenar**. Perkara yang cuma boleh disahkan selepas deploy: masa execution (setiap batch commit kini juga tulis semula tab bulan itu dan kira semula DailySummary, jadi 5,000 row sekali upload patut dicuba dahulu), had 10 juta cell, `getActiveUser()` pada web app, skop OAuth dalam manifest.
- Ujian IPD (FF 09/12 = 80, AA 12/12 = 150 dengan 37 NA-LOSS, Complete 121 / Return 15 / WIP 14, Umai 40 / Luqman 40) lulus dengan **fixture dijana**. Perlu diulang dengan fail report sebenar.
- Header Excel sebenar tak pernah dilihat (lihat jadual di atas). Begitu juga Master List dan nilai column MCAT/FTR.
- Input tarikh dalam penapis dan borang guna kawalan tarikh browser; format paparan ikut bahasa browser (boleh MM/DD/YYYY pada browser English). Nilai yang dihantar tak terjejas.
