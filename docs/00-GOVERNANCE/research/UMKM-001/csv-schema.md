# Skema CSV Riset UMKM-001 (UMKM-001.4.2)

Tanggal: 2026-12-20. Mengunci header final, aturan quoting, dan larangan kolom PII untuk `interviews.csv`. Sumber field: `fields-audit.md` (UMKM-001.4.1), `interview-guide.md`, `pii-scan.md`, `consent-form.md`.

## 1. Header final (minimal)

Satu baris, urutan tetap, huruf kecil `snake_case`, tanpa spasi:

```
id,segmen,tanggal,durasi_menit,consent
```

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | string | `I01`–`I20`, unik, cocok dengan nama file `interviews/Ixx.md` |
| `segmen` | enum | `warung` \| `kelontong` \| `kafe` \| `jasa` |
| `tanggal` | date | `YYYY-MM-DD`, unik per id |
| `durasi_menit` | integer | `>= 20` |
| `consent` | boolean | `true` \| `false` (huruf kecil); data hanya boleh masuk bila `true` |

Kolom tambahan **tidak** masuk header minimal. `lokasi` (kota saja) dan `responden_code` (`Ixx-R`) boleh ditambahkan hanya lewat change control dan harus tetap bebas PII.

## 2. Aturan RFC 4180

- Encoding UTF-8 tanpa BOM; satu header di baris pertama; jumlah field tiap baris = jumlah header.
- Pemisah field: koma (`,`). Pemisah baris: CRLF (`\r\n`) sesuai RFC 4180; pembaca **wajib** menerima CRLF dan LF. File lama `interviews.csv` memakai LF dan tetap valid dibaca; tulis CRLF saat file diubah.
- Field **wajib** diapit tanda kutip ganda (`"..."`) bila berisi koma, tanda kutip ganda, CR, atau LF. Kutip ganda di dalam field ditulis dua kali (`""`).
- Field tanpa karakter khusus ditulis polos, tanpa kutip, tanpa spasi tambahan sebelum/sesudah koma.
- Nilai kosong ditulis sebagai field kosong (bukan `null`, `-`, atau `N/A`).
- Baris terakhir boleh diakhiri CRLF; tidak boleh ada baris kosong tambahan di akhir.
- Boolean dan angka tanpa kutip; kutip hanya bila aturan di atas menuntut.

## 3. Larangan kolom PII

Dilarang sebagai kolom maupun isi field:

- nama orang, nomor telepon, email, NIK, alamat detail, kontak koordinator, rekaman audio.
- `lokasi` maksimal kota (sesuai consent form: "lokasi cukup kota"), bukan alamat.
- Kode responden hanya `Ixx-R` (anonim), bukan identitas asli.

Validator `scripts/research/check-interviews.mjs` memeriksa pola telepon/email pada catatan Markdown; CSV tidak boleh menjadi jalur masuk PII. Detail sapuan: `pii-scan.md`.

## 4. Kolom `unknown`

Kolom dari `fields-audit.md` §5 (omzet, karyawan, kanal pembayaran, alat kasir, metode wawancara, rekaman, kontak, dll.) **tidak boleh** ditambahkan ke CSV sampai ada wawancara lapangan ulang. Jangan menebak nilai.

## 5. Kepatuhan data saat ini

`interviews.csv` sudah memakai header minimal di atas, 20 baris data, consent `true` semua, tanpa kolom PII. Tidak ada perubahan data yang diperlukan untuk penguncian ini.
