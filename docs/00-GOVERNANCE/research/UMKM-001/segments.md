# Segmen & Kriteria Responden — UMKM-001

Kunci sampel riset calon pengguna UMKM. Dipakai bersama `interview-guide.md` dan validator `scripts/research/check-interviews.mjs`.

## Segmen & kuota

4 segmen, kuota **5 responden per segmen** = 20 wawancara.

| Segmen | Usaha | Kuota | Mapping |
|---|---|---|---|
| `warung` | warung sembako / warung kecil | 5 | I01–I05 |
| `kelontong` | toko kelontong / grosir kecil | 5 | I06–I10 |
| `kafe` | kafe / coffee shop / F&B kecil | 5 | I11–I15 |
| `jasa` | usaha jasa (laundry, bengkel, barbershop, studio, dll.) | 5 | I16–I20 |

## Kriteria omzet

- Usaha mikro–kecil: **omzet ≤ Rp50 juta/bulan** (kira-kira ≤ Rp1,7 juta/hari).
- Untuk warung/kelontong, kisaran tipikal **Rp3–8 juta/hari** masih diterima; batas atas Rp50 juta/bulan dipakai sebagai pagar seragam.
- Responden bisa menyebut omzet kasar atau per hari; pewawancara menormalkan ke per bulan saat menilai.
- Di luar rentang (terlalu besar / sudah punya tim akuntansi) → tidak masuk sampel.

## Kriteria alat yang dipakai sekarang

Responden adalah usaha yang **belum memakai ERP/akuntansi penuh** dan bergantung pada alat manual atau aplikasi terpisah:

- Buku tulis, nota, kard, ingatan, kalkulator, spreadsheet.
- Kasir: kotak uang, POS gratis sederhana, atau aplikasi kasir yang berhenti dipakai.
- Multi-kanal: tunai, QRIS, gofood/aplikasi lain tercatat terpisah.

Dikecualikan: usaha yang sudah memakai ERP/akuntansi terintegrasi (mis. Accurate, Odoo) sebagai alat utama.

## Kriteria lain

- Pemilik atau pengelola keputusan operasional (bukan karyawan kasir saja).
- Bersedia wawancara 45–60 menit dan consent anonim (`consent: true`).
- Usaha aktif berjalan (bukan rencana usaha).

Status rekrutmen per responden (20 utama + 5 cadangan) dan sumber komunitas/koperasi/WhatsApp/pasar: `recruitment.md`.

## Verifikasi mapping (UMKM-001.1.2)

Diverifikasi 2026-12-20 terhadap `interviews/I01.md`–`I20.md`: segmen aktual per narasumber cocok dengan tabel di atas dan `interviews.csv` (I01–I05 warung, I06–I10 kelontong, I11–I15 kafe, I16–I20 jasa; consent `true` semua; tanggal dan durasi sama dengan CSV; judul catatan sama dengan frontmatter). **Tidak ada ketidakcocokan** — tabel tidak perlu dikoreksi.

Validasi catatan wawancara: `node scripts/research/check-interviews.mjs`.
