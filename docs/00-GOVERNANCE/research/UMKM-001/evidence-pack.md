# Evidence Pack 3 Pain Point Teratas — UMKM-001.6.5

Sumber: `synthesis.md`, `interviews/I01.md`–`I20.md`, `fields-audit.md`. Status: **desk research simulasi berbasis persona**; kutipan di bawah adalah rangkuman catatan, bukan verbatim (verbatim 0/20, lihat `fields-audit.md` §2).

Format tiap pain: **definisi**, **skor**, **kutipan** (≥2), **dampak**, **workaround sekarang**, **relevansi MVP**, **belum terbukti**.

## Skor

Skor 1–5 per dimensi, hanya dari isi catatan: **frekuensi** (berapa segmen/responden), **keparahan** (dampak uang/operasi), **bukti** (kualitas detail di catatan). Total = jumlah. Segmen: W=warung, K=kelontong, F=kafe, J=jasa.

## Pain 1 — Stok tidak real-time dan tidak akurat

- **Definisi:** pemilik tidak tahu sisa stok yang benar; catatan (buku, nota, kard, ingatan) beda dengan rak.
- **Skor:** frekuensi 5 · keparahan 4 · bukti 2 → **11**. Muncul di semua segmen (18/20 menurut `synthesis.md`).
- **Kutipan:**
  - `I01` (W): "Stok dicatat di buku tulis mingguan; sering kehabisan gula/minyak tanpa sadar."
  - `I05` (W): "Stok aplikasi tidak sama dengan rak karena input tidak disiplin."
  - `I06` (K): "Stok barang cepat habis saat ramadan; pembelian mengandalkan tebakan."
  - `I11` (F): "Bahan baku (susu, kopi) habis mendadak; tidak ada pengukuran pemakaian per menu."
  - `I18` (J): "Part masuk-keluar dicatat di nota; stok part tidak jelas."
- **Dampak:** penjualan hilang saat barang habis mendadak; stok opname mahal waktu (`I04`: 1 hari penuh); pembelian berbasis tebakan (`I06`).
- **Workaround sekarang:** buku tulis mingguan (`I01`), ingatan (`I02`), nota supplier (`I03`, `I18`), kard (`I10`), hitung fisik per lemari (`I14`), aplikasi kasir lama berhenti (`I05`).
- **Relevansi MVP:** langsung. MVP §3.4 inventory (multi-gudang, stok masuk/keluar, stock count & adjustment, reservation) menutup pain ini; target metrik `personas.md`: akurasi stok ≥ 95%.
- **Belum terbukti:** tidak ada angka stok opname/kehilangan penjualan; tidak ada bukti lapangan; detail waste bahan baku (`I11`, `I12`) tidak terukur.

## Pain 2 — Rekap kasir harian manual dan rawan selisih

- **Definisi:** tutup buku/serah shift manual, multi-kanal (tunai, QRIS, gofood) tercatat terpisah, selisih kas tidak terlacak.
- **Skor:** frekuensi 4 · keparahan 4 · bukti 2 → **10**. 15/20 menurut `synthesis.md`; waktu rekap 20 menit–3 jam.
- **Kutipan:**
  - `I01` (W): "Rekap penjualan tutup toko dihitung manual ±20 menit, selisih kasir 2-3 kali per minggu."
  - `I03` (W): "Serah terima shift tanpa catatan; selisih kasir sering dipersoalkan."
  - `I06` (K): "Kasir dua jalur: tunai dan QRIS tercatat di tempat berbeda."
  - `I13` (F): "Serah terima shift kasir tidak ada bukti; sering selisih."
  - `I20` (J): "Kasir pembayaran tunai di lokasi; rekap digabung malam hari."
- **Dampak:** kebocoran kas tidak terdeteksi (`I08`), konflik antar shift (`I03`, `I13`), lembur rekap (`I19`: 1 hari untuk laporan bulanan dari chat).
- **Workaround sekarang:** kotak uang tanpa struk (`I02`), buku kas (`I16`), grup chat (`I13`), POS gratis yang laporannya tidak jalan (`I11`).
- **Relevansi MVP:** langsung. MVP §3.3 POS (shift/cash drawer, diskon, pajak, retur/void) + §3.6 kas/bank dan rekonsiliasi; metrik `personas.md`: 0 selisih tak terjelaskan pada 90% hari, tutup buku < 10 menit.
- **Belum terbukti:** nominal selisih tidak ada di catatan (0/20 punya angka rupiah); klaim "2-3 kali per minggu" hanya di `I01`; kecepatan rekap 3 jam hanya `I06`.

## Pain 3 — Tidak ada laporan laba/margin

- **Definisi:** pemilik tidak tahu laba bersih atau margin per produk/menu/kanal; harga ditentukan tanpa data.
- **Skor:** frekuensi 4 · keparahan 3 · bukti 2 → **9**. 17/20 menurut `synthesis.md`.
- **Kutipan:**
  - `I01` (W): "Tidak tahu produk mana yang untung; harga jual mengikuti tetangga."
  - `I07` (K): "Laporan laba hanya perkiraan; tak pernah hitung per kategori."
  - `I11` (F): "Pemilik hanya lihat omzet, tidak tahu margin per menu."
  - `I15` (F): "Tidak ada laporan margin per kanal penjualan."
  - `I18` (J): "Laporan pekerjaan per mekanik tidak ada; omzet jadi satu angka."
- **Dampak:** harga bisa di bawah pokok (`I07`, `I01`); promo tanpa dasar (`I11`); komisi kapster dipersoalkan karena hitung manual (`I17`).
- **Workaround sekarang:** total uang di kotak (`I02`), tebak harga tetangga (`I01`), spreadsheet mingguan (`I12`), tangkapan layar chat (`I19`).
- **Relevansi MVP:** langsung. MVP §3.6 double-entry, inventory costing, AR/AP, laporan pajak dasar + §3.7 laporan inti (penjualan, stok, keuangan); metrik: laporan laba/margin dilihat ≥ 3x/minggu.
- **Belum terbukti:** tidak ada contoh laporan nyata; tidak ada angka margin; kebutuhan "per kanal" (`I15`) vs "per mekanik" (`I18`) vs "per menu" (`I11`) belum diprioritaskan satu sama lain.

## Ringkasan

| Pain | Skor | Segmen | MVP | Bukti terlemah |
|---|---|---|---|---|
| Stok tidak real-time/akurat | 11 | semua | §3.4 inventory | tanpa angka, tanpa verbatim |
| Rekap kasir manual/selisih | 10 | semua | §3.3 POS, §3.6 kas/rekonsiliasi | tanpa nominal selisih |
| Tidak ada laporan laba/margin | 9 | semua | §3.6 finance, §3.7 laporan | tanpa contoh laporan, dimensi untung belum diprioritaskan |

Ketiga pain bertahan karena muncul di semua segmen dan sudah masuk scope MVP (retail pilot). Revalidasi butuh wawancara lapangan: angka nyata (menit, rupiah), kutipan verbatim, dan prioritas dimensi laba.
