# KPI MCAT dan FTR: perkara yang belum selesai

Status: **mekanisme siap dan diuji, angka belum disahkan.** Fail Master List sebenar tidak ada pada pembangun, jadi nilai column dan penapisan client belum diketahui.

## Peraturan yang dilaksanakan (dari 01-PRD)

- MCAT = (On-Time + Delayed < 30 min) / jumlah.
- FTR = Completed / (Completed + Returned).
- Skop: ORDER TYPE = FTTX Assurance, New Registration, Relocation sahaja (case-insensitive).
- Bulan dibaca dari column MONTH. Column dipadan ikut nama: MONTH, Order Type, FROM MCAT, DERUPDATED VERSION 2.

## Apa yang pembangun tak tahu

| Perkara | Kesan | Cara sekarang |
|---|---|---|
| Nilai sebenar dalam FROM MCAT dan DERUPDATED VERSION 2 | Klasifikasi lulus/gagal/completed/returned mungkin salah | Skrin Master List senaraikan setiap nilai berbeza + bilangan row. Admin semak dan ubah. Bawaan: "on time", "delayed<30" = lulus; mengandungi "delay/late/fail" = gagal; lain = abaikan |
| Row bernilai kosong atau pelik dalam penyebut | Peratus berubah | Bawaan: diabaikan (tak masuk penyebut). Admin boleh tukar ke Gagal |
| Format MONTH | Bulan tak dibaca | Disokong: 2026-08, 08/2026, Aug 2026, Aug-26, tarikh penuh, serial Excel. Bulan tanpa tahun: skrin minta tahun |
| Exclusion MCAT rasmi | Soalan terbuka dalam PRD | Belum ada penapis tambahan |

## Angka terbuka dari PRD (belum diselesaikan)

Kiraan pembuat PRD daripada master list Q3: MCAT 85.6% sebulan; FTR 86.7 / 85.5 / 86.1%. Summary client: 86%, dan FTR 87 / 85 / 86%. Dua perkara tak sepadan:

1. FTR Ogos tak sepadan dengan angka summary client selepas dibundarkan (PRD tak nyatakan nilai tepat bulan mana).
2. Jumlah row master lebih banyak daripada pivot client, jadi client mungkin menapis sesuatu.

Sistem ini mengira daripada row yang ada dalam fail dan tidak menapis selain skop order type dan klasifikasi di atas. **Selagi client tak jelaskan penapisan, angka sistem boleh berbeza daripada summary client.** Ujian automatik (`test/phase6.test.js`, `test/parse.test.js`) hanya membuktikan pengiraan betul untuk data buatan, bukan bahawa ia sepadan dengan client.

## Langkah bila fail sebenar ada

1. Upload Master List satu bulan dalam skrin Upload (jenis Master List).
2. Banding peratus pada skrin ringkasan dengan summary client bulan yang sama.
3. Kalau beza: lihat senarai nilai + bilangan row. Biasanya sebab ada nilai yang patut diabaikan atau dikira gagal. Ubah klasifikasi dan kira semula.
4. Kalau masih beza dan client guna penapis lain (contoh keluarkan order tertentu), catat peraturan itu di sini sebelum ubah kod.
5. Nilai KPI mana-mana bulan boleh ditimpa secara manual (KPI > Isi / ubah) sementara menunggu.
