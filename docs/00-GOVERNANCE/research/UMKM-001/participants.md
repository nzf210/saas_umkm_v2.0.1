# Tracker Partisipan Riset UMKM-001

Tracker 20 responden utama (`I01`–`I20`) + 5 cadangan (`C01`–`C05`). Sumber: `interviews.csv`, `interviews/Ixx.md`, `recruitment.md`. Non-PII: hanya kode responden anonim, tanpa nama/kontak/alamat.

## Enum status

`belum` \| `dijadwalkan` \| `selesai` \| `batal` \| `standby`

- `belum` = terdaftar, belum dihubungi
- `dijadwalkan` = tanggal wawancara disepakati
- `selesai` = wawancara tercatat di `interviews/Ixx.md`
- `batal` = responden batal/tidak memenuhi kriteria; isi `digantikan_oleh`
- `standby` = cadangan, dipakai bila responden utama batal

## Kolom

| Kolom | Tipe | Aturan |
|---|---|---|
| `kode` | string | `I01`–`I20` atau `C01`–`C05`, unik |
| `segmen` | enum | `warung` \| `kelontong` \| `kafe` \| `jasa` \| `fleksibel` (khusus C05) |
| `status` | enum | salah satu dari enum status di atas |
| `digantikan_oleh` | string | kosong, atau kode cadangan `Cxx` saat status `batal` |

Kolom dilarang: nama orang, telepon, email, NIK, alamat detail, kontak koordinator. Detail: `pii-scan.md`.

## Tabel

| kode | segmen | status | digantikan_oleh |
|---|---|---|---|
| I01 | warung | selesai | |
| I02 | warung | selesai | |
| I03 | warung | selesai | |
| I04 | warung | selesai | |
| I05 | warung | selesai | |
| I06 | kelontong | selesai | |
| I07 | kelontong | selesai | |
| I08 | kelontong | selesai | |
| I09 | kelontong | selesai | |
| I10 | kelontong | selesai | |
| I11 | kafe | selesai | |
| I12 | kafe | selesai | |
| I13 | kafe | selesai | |
| I14 | kafe | selesai | |
| I15 | kafe | selesai | |
| I16 | jasa | selesai | |
| I17 | jasa | selesai | |
| I18 | jasa | selesai | |
| I19 | jasa | selesai | |
| I20 | jasa | selesai | |
| C01 | warung | standby | |
| C02 | kelontong | standby | |
| C03 | kafe | standby | |
| C04 | jasa | standby | |
| C05 | fleksibel | standby | |

> Status `selesai` menandai format catatan lengkap (kohort simulasi berbasis persona), bukan konfirmasi lapangan.
