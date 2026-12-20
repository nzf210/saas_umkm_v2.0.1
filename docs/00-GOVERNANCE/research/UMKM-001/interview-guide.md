# Panduan Wawancara & Lembar Consent — UMKM-001

Panduan wawancara semi-terstruktur untuk riset calon pengguna UMKM (area **stok, kasir, laporan**) dan lembar consent anonim. Dipakai bersama validator `scripts/research/check-interviews.mjs`.

## Prinsip

- Pertanyaan **terbuka**, bukan ya/tidak, dan tidak menuntun jawaban.
- Tanya **pengalaman terakhir yang konkret**, bukan opini hipotetis atau setuju/tidak setuju.
- **Jangan sebut solusi/fitur** sebelum responden selesai bercerita.
- Pakai bahasa sehari-hari responden; hindari istilah teknis (SKU, HPP, real-time, margin).
- Catat **kutipan apa adanya**, bukan interpretasi pewawancara.
- Anonim: kode responden (`Ixx-R`), tanpa nama, nomor telepon, email, atau alamat detail.

## Alur (45–60 menit)

1. Pembuka (5 menit) — perkenalan, tujuan riset, baca lembar consent, izin mencatat/merekam.
2. Konteks usaha (5 menit).
3. Area stok (10–15 menit).
4. Area kasir (10–15 menit).
5. Area laporan (10–15 menit).
6. Penutup (5 menit).

## Pembuka & konteks usaha

1. Ceritakan sedikit usaha Anda: jenis usaha, sejak kapan berjalan, siapa saja yang terlibat?
2. Bagaimana pembagian tugas harian di usaha ini?
3. Apa kegiatan yang paling menghabiskan waktu setiap hari?

## Area stok

Tujuan: memahami cara responden mencatat, memeriksa, dan memutuskan pembelian stok.

1. Bagaimana Anda sekarang tahu barang apa yang masih ada dan apa yang perlu dibeli?
2. Ceritakan terakhir kali barang laris kehabisan padahal masih ada pembeli. Apa yang terjadi setelah itu?
3. Kapan terakhir kali Anda menghitung stok fisik? Bagaimana caranya dan berapa lama?
4. Kalau catatan stok berbeda dengan isi rak, biasanya apa penyebabnya?
5. Siapa yang mencatat barang masuk dan keluar? Dengan cara apa?
6. Apa yang Anda lakukan saat bahan atau barang hampir habis?

Probe: "Bisa ceritakan contoh terakhirnya?", "Lalu apa yang terjadi?", "Berapa lama itu?"

Hindari:
- "Anda pasti sering kehabisan stok, ya?" → tanya: "Bagaimana Anda tahu kapan harus beli lagi?"
- "Apakah aplikasi stok otomatis akan membantu?" → tanya: "Apa yang paling sulit dari cara Anda sekarang?"

## Area kasir

Tujuan: memahami alur transaksi sampai tutup kasir dan rekonsiliasi uang.

1. Ceritakan proses dari pelanggan datang sampai uang masuk, langkah demi langkah.
2. Bagaimana Anda mencatat penjualan hari ini? Alatnya apa?
3. Ceritakan terakhir kali ada selisih uang kasir: berapa selisihnya dan bagaimana Anda menemukannya?
4. Pembayaran apa saja yang diterima (tunai, QRIS, aplikasi lain)? Bagaimana rekapnya digabung?
5. Berapa lama tutup buku setiap hari, dan apa saja yang dikerjakan?
6. Siapa yang memegang kas? Bagaimana Anda tahu setoran mereka benar?
7. Bagian mana yang paling merepotkan dari proses itu?

Probe: minta langkah berurutan, angka nyata (menit, rupiah), dan contoh terakhir.

Hindari:
- "Anda ingin kasir otomatis, kan?" → tanya: "Bagian mana yang paling merepotkan?"

## Area laporan

Tujuan: memahami laporan yang dipakai dan keputusan yang diambil darinya.

1. Laporan apa yang Anda lihat atau buat setiap hari, minggu, dan bulan?
2. Dari mana datanya, dan siapa yang menyusunnya?
3. Keputusan apa yang pernah Anda ambil dari laporan itu? Contoh terakhir?
4. Ceritakan saat Anda tidak tahu untung atau rugi. Apa yang terjadi?
5. Bagaimana Anda menentukan harga jual? Kapan terakhir harga diubah dan kenapa?
6. Kalau ada satu angka yang muncul otomatis setiap pagi, angka apa yang paling berguna? Kenapa?

Probe: "Angka itu dipakai untuk apa?", "Siapa lagi yang melihat laporan itu?"

Hindari:
- "Apakah Anda butuh laporan laba per produk?" → tanya: "Bagaimana Anda tahu produk mana yang untung?"

## Penutup

1. Ada hal lain yang belum saya tanya tapi menurut Anda penting?
2. Boleh saya hubungi lagi bila perlu klarifikasi? (catat hanya bila responden setuju; kontak pribadi tetap tidak disimpan)

## Setelah wawancara

- Tulis catatan sebagai `interviews/Ixx.md` dengan frontmatter: `id, segmen, tanggal, durasi_menit, consent, lokasi` (lokasi cukup kota), lalu `## Pain points` dan skenario ideal.
- Anonimkan contoh dan kutipan; tanpa nama, kontak, atau alamat detail.
- Kuota: 5 responden per segmen (`warung`, `kelontong`, `kafe`, `jasa`) = 20 wawancara. Segmen, kriteria omzet, dan alat yang dipakai sekarang: `segments.md`.
- Validasi: `node scripts/research/check-interviews.mjs`.

---

# Lembar Consent (anonim)

Dibacakan atau diberikan sebelum wawancara. Satu salinan boleh diberikan ke responden.

**Persetujuan Mengikuti Wawancara Riset Produk UMKM** — versi 1.0, 2026-12-20

Isi lembar:

- Kode wawancara: `I__-R`
- Segmen usaha: warung / kelontong / kafe / jasa
- Tanggal:
- Metode: tatap muka / telepon / video

## Penjelasan

1. **Tujuan.** Kami sedang memahami cara usaha kecil bekerja sehari-hari (stok, kasir, laporan) untuk riset produk. Kami tidak menawarkan atau menjual produk dan tidak meminta pembayaran apa pun.
2. **Durasi.** Sekitar 45–60 menit. Anda boleh berhenti kapan saja, termasuk di tengah wawancara.
3. **Sukarela.** Ikut atau tidak ikut tidak memengaruhi layanan apa pun. Anda boleh menolak tanpa memberi alasan.
4. **Anonim.** Nama, kontak, dan alamat Anda tidak dicatat. Catatan memakai kode (`I01-R`) dan jenis segmen usaha. Kutipan tidak akan menyebut identitas Anda.
5. **Data.** Catatan tertulis disimpan di repositori internal tim riset dan tidak dibagikan ke publik. Rekaman audio (bila Anda setuju) hanya untuk transkrip dan dihapus setelah transkrip selesai, paling lambat 90 hari.
6. **Hak Anda.** Anda boleh meminta salinan catatan, meminta wawancara berhenti, atau meminta data Anda dihapus dengan menghubungi koordinator riset.
7. **Kontak koordinator riset:** `<isi kontak peneliti>`
8. **Kompensasi.** Tidak ada kompensasi yang dijanjikan.

## Pernyataan persetujuan

- [ ] Saya sudah membaca atau mendengar penjelasan di atas dan paham tujuannya.
- [ ] Saya ikut dengan sukarela dan boleh berhenti kapan saja.
- [ ] Saya setuju catatan wawancara dipakai secara anonim untuk riset.
- [ ] (Opsional) Saya setuju wawancara direkam audio: ya / tidak.

Consent anonim cukup dicatat lisan oleh pewawancara dan ditulis `consent: true` pada catatan wawancara. Tanda tangan boleh dikosongkan; bila responden minta bukti, berikan salinan tanpa identitas.

Pewawancara (kode): `______` · Tanggal: `______`
