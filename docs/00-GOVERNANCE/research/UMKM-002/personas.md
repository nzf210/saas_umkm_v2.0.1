# Persona & JTBD — UMKM-002

Sumber: `../UMKM-001/synthesis.md` (20 wawancara simulasi) dan `../../Product-Vision.md`. 3 persona utama sesuai 3 segmen riset. Status: **final untuk fase discovery**; divalidasi ulang setelah wawancara lapangan.

## Persona 1 — Pemilik Warung/Kelontong: "Bu Sari"

- Profil: 42 tahun, toko kelontong 1 lokasi, 1-2 karyawan, omzet Rp3-8 jt/hari, catat di buku + ingatan.
- Pain (dari riset): stok tidak real-time (18/20 responden), selisih kasir harian, tidak tahu laba per produk.
- Keberatan: takut aplikasi rumit (I04), malas input awal harga/stok (I05).

**JTBD:**
1. Ketika stok barang habis mendadak, saya ingin tahu sisa stok tanpa hitung manual, supaya tidak kehilangan penjualan.
2. Ketika tutup buku malam, saya ingin rekap kasir otomatis yang cocok dengan kas fisik, supaya selisih terdeteksi sebelum uang hilang.
3. Ketika pesaing menurunkan harga, saya ingin tahu margin per produk, supaya tidak jual di bawah harga pokok.

## Persona 2 — Pemilik Kafe: "Andi"

- Profil: 31 tahun, kafe 1-2 outlet, 5-10 karyawan, transaksi tunai + QRIS + gofood, rekap multi-kanal tercecer.
- Pain (dari riset): stok bahan baku tidak terukur (waste), rekap multi-kanal manual 20 menit-3 jam, margin per menu tidak diketahui.

**JTBD:**
1. Ketika resep menu berubah, saya ingin tahu konsumsi bahan baku per penjualan, supaya waste terukur dan HPP akurat.
2. Ketika tutup shift, saya ingin rekap tunai/QRIS/gofood menyatu otomatis, supaya tidak lembur menyusun rekap dari 3 tempat.
3. Ketika mau bikin promo, saya ingin tahu menu mana yang paling untung, supaya promo tidak menggerus margin.

## Persona 3 — Pemilik Usaha Jasa: "Rani"

- Profil: 35 tahun, layanan jasa (laundry/konveksi), 3-8 pekerja lapangan, order via telepon/WhatsApp, kasir lapangan.
- Pain (dari riset): order/status tidak terpusat, kas lapangan tercecer, laporan disusun manual dari catatan tersebar.

**JTBD:**
1. Ketika order masuk dari banyak kanal, saya ingin satu daftar order dengan status jelas, supaya tidak ada order hilang/di-late.
2. Ketika pekerja menerima pembayaran di lapangan, saya ingin setoran tercatat per petugas, supaya kas lapangan bisa direkonsiliasi harian.
3. Ketika akhir bulan, saya ingin laporan omzet/laba terbentuk otomatis, supaya tidak menyusun ulang dari catatan tersebar.

## Metrik keberhasilan (disepakati fase discovery)

| Metrik | Target | Persona | Sumber |
|---|---|---|---|
| Time-to-first-transaction (onboarding) | < 15 menit | Semua | Implikasi produk UMKM-001; barrier I04/I05 |
| Selisih kasir harian | 0 selisih tak terjelaskan pada 90% hari | Bu Sari, Andi | Pain #2 riset |
| Akurasi stok (rak vs aplikasi) | ≥ 95% saat stock count acak | Bu Sari | Pain #1 riset |
| Waste bahan baku terukur | 100% menu punya HPP bahan ter-update | Andi | Pain kafe |
| Rekonsiliasi kas lapangan | Setoran cocok 100% per petugas per hari | Rani | Pain jasa |
| Waktu tutup buku | < 10 menit/hari (dari 20 menit-3 jam) | Semua | Pain #2 riset |
| Keputusan harga berbasis data | Laporan laba/margin dilihat ≥ 3x/minggu | Semua | Pain #3 riset |

Selaras dengan "Ukuran keberhasilan" Product-Vision (aktivasi, transaksi pertama, akurasi rekonsiliasi stok/kas/jurnal).

## Implikasi MVP

- Input awal harus < 15 menit: scan/nama barang, impor harga sederhana, template COA default.
- Tutup kasir terstruktur + laporan harian otomatis (omzet, laba, barang habis) = layar pertama setelah aktivasi.
