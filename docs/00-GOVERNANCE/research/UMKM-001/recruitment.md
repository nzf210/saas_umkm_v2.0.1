# Rekrutmen & Status Responden — UMKM-001

Target: 20 responden utama (5 per segmen) + 5 cadangan. Sumber: komunitas UMKM, koperasi, grup WhatsApp, walk-in pasar. Segmen dan kriteria: `segments.md`. Catatan wawancara: `interviews/`.

Status: `selesai` = wawancara tercatat di `interviews/Ixx.md`; `standby` = cadangan, dipakai bila responden utama batal.

## Responden utama (I01–I20)

| Kode | Segmen | Sumber rekrutmen | Status |
|---|---|---|---|
| I01 | warung | walk-in pasar | selesai |
| I02 | warung | grup WhatsApp | selesai |
| I03 | warung | komunitas UMKM | selesai |
| I04 | warung | walk-in pasar | selesai |
| I05 | warung | grup WhatsApp | selesai |
| I06 | kelontong | walk-in pasar | selesai |
| I07 | kelontong | koperasi | selesai |
| I08 | kelontong | komunitas UMKM | selesai |
| I09 | kelontong | grup WhatsApp | selesai |
| I10 | kelontong | walk-in pasar | selesai |
| I11 | kafe | komunitas UMKM | selesai |
| I12 | kafe | grup WhatsApp | selesai |
| I13 | kafe | komunitas UMKM | selesai |
| I14 | kafe | walk-in pasar | selesai |
| I15 | kafe | grup WhatsApp | selesai |
| I16 | jasa | koperasi | selesai |
| I17 | jasa | grup WhatsApp | selesai |
| I18 | jasa | komunitas UMKM | selesai |
| I19 | jasa | koperasi | selesai |
| I20 | jasa | walk-in pasar | selesai |

## Cadangan (C01–C05)

| Kode | Segmen | Sumber rekrutmen | Status |
|---|---|---|---|
| C01 | warung | walk-in pasar | standby |
| C02 | kelontong | koperasi | standby |
| C03 | kafe | komunitas UMKM | standby |
| C04 | jasa | grup WhatsApp | standby |
| C05 | fleksibel | walk-in pasar | standby |

## Aturan pemakaian cadangan

- Responden utama batal/tidak memenuhi kriteria → pakai cadangan segmen sama lebih dulu (`C01`–`C04`), lalu `C05`.
- Wawancara cadangan ditulis sebagai `interviews/Ixx.md` dengan `Ixx` = kode utama yang digantikan, dan kode cadangan dicatat di frontmatter (`cadangan: Cxx`).
- Folder `interviews/` tetap tepat 20 file (`I01`–`I20`) agar validator lolos: `node scripts/research/check-interviews.mjs`.

> Catatan: kohort saat ini hasil simulasi berbasis persona (desk research); status `selesai` menandai format catatan lengkap, bukan konfirmasi lapangan.
