# 06 IPD
| Fasa | Task | Feature | Test |
|---|---|---|---|
| 0 | Sheet, Apps Script, `setupSystem()` | F-10, F-01 | Tab wujud, admin boleh login |
| 1 | Login, role, user (S-01, S-08) | F-01, F-10 | R-02 tak boleh buat tindakan admin walaupun panggil API terus |
| 2 | Upload full report (S-03) | F-02 | FF 09/12: 80 order. AA 12/12: 150 order (37 NA-LOSS tak bertindih). Upload ulang: kiraan sama |
| 3 | Order, manual, assign (S-04) | F-03, F-04 | Assign 50 sekali; edit manual kekal selepas upload |
| 4 | Dashboard dan daily report (S-02, S-05) | F-05, F-06 | AA 12/12: Complete 121, Return 15, WIP 14. FF: Umai 40, Luqman 40 |
| 5 | Device (S-06) | F-07 | Auto dan manual masuk, hari pending betul |
| 6 | KPI dan master list (S-07) | F-08, F-09 | Master Q3 dibandingkan dengan summary client; beza direkod |
| 7 | Load test, deploy, serah | Semua | 5,000 row upload berjaya; 5 user login; data test dipadam |

Umai dan Luqman dimapkan daripada `CALL BY` kepada user semasa Fasa 3.

## Deploy
1. Google Sheet baru dalam account company.
2. Extensions > Apps Script, paste fail.
3. Run `setupSystem()`, benarkan permission.
4. Deploy > New deployment > Web app (Execute as Me, access Anyone).
5. Login admin, tukar PIN, tambah user, upload report pertama.
