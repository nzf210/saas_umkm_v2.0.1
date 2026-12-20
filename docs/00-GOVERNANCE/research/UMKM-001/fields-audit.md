# Audit Field Tersedia — I01–I20.md (UMKM-001.4.1)

Tanggal: 2026-12-20. Sumber: `interviews/I01.md`–`I20.md` (20 file), `interviews.csv`, `interview-guide.md` (format wajib). Validator: `node scripts/research/check-interviews.mjs` (LULUS).

Status: **20/20** = ada di semua file dengan format konsisten; **parsial** = ada tapi tidak seragam / tidak terstruktur; **unknown** = tidak ada, jangan diisi tanpa wawancara ulang.

## 1. Frontmatter (YAML)

| Field | I01–I20 | Nilai | Catatan |
|---|---|---|---|
| `id` | 20/20 | `I01`–`I20`, cocok nama file | divalidasi validator |
| `segmen` | 20/20 | 5×`warung`, 5×`kelontong`, 5×`kafe`, 5×`jasa` | kuota 5/segmen terpenuhi |
| `tanggal` | 20/20 | `2026-12-01`–`2026-12-20`, unik, berurutan per id | sama dengan CSV |
| `durasi_menit` | 20/20 | 20/25/30/35/40/45 | sama dengan CSV; validator menuntut ≥ 20 |
| `consent` | 20/20 | `true` | tidak ada file `false` |
| `lokasi` | 20/20 | kota saja (Bandung 3×, Bekasi 3×, dst.) | **tidak** ada di CSV; tidak divalidasi |
| `responden` | 20/20 | `Ixx-R (anonim)` | **tidak** ada di CSV dan tidak di format wajib guide; tidak divalidasi |

Format wajib guide: `id, segmen, tanggal, durasi_menit, consent, lokasi`. `responden` adalah field tambahan.

## 2. Body Markdown

| Bagian | I01–I20 | Isi | Catatan |
|---|---|---|---|
| Judul `# Wawancara Ixx — segmen` | 20/20 | cocok frontmatter | — |
| `**Profil:**` | 20/20 | teks bebas per responden | **parsial**: 9/20 tanpa angka skala (I02, I04, I07, I08, I09, I10, I12, I15, I19) |
| `## Pain points` | 20/20 | tepat 3 item bernomor | format konsisten; teks berbeda per file |
| `**Skenario ideal:**` | 20/20 | **kalimat identik** di semua file | boilerplate, bukan data per responden |
| `> Catatan:` | 20/20 | **kalimat identik** (simulasi desk research) | boilerplate |
| Kutipan verbatim | 0/20 | semua berupa rangkuman/parafrase | unknown |
| Nominal rupiah / menit nyata / selisih kas | 0/20 | tidak ada angka konkret selain durasi | unknown |

## 3. Perbandingan dengan interviews.csv

CSV memuat `id, segmen, tanggal, durasi_menit, consent` (20 baris) dan cocok 1:1 dengan frontmatter. Kolom `lokasi` dan `responden` hanya ada di Markdown.

## 4. Kolom kandidat (boleh diekstrak)

Terstruktur dan lengkap 20/20: `id`, `segmen`, `tanggal`, `durasi_menit`, `consent`, `lokasi`, `responden_code` (dari `Ixx-R`), `pain_point_count` (= 3), `pain_points[]` (3 teks), `profil_text`.
Turunan yang aman: `bulan` (dari tanggal), `segmen_urutan` (I01–I05 warung, I06–I10 kelontong, I11–I15 kafe, I16–I20 jasa sesuai `segments.md`).

## 5. Kolom yang harus `unknown`

Jangan diisi/tebak; butuh wawancara lapangan ulang.

| Kolom | Alasan |
|---|---|
| `omzet_bulanan` | tidak ada nominal rupiah; "omzet" hanya kualitatif di 7/20 (I02, I10, I11, I12, I14, I18, I20) |
| `omzet_kriteria_lolos` | kriteria ≤ Rp50 juta/bulan di `segments.md` tidak bisa diverifikasi dari catatan |
| `jumlah_karyawan` | hanya tersirat di teks Profil (11/20 berangka), tidak ada field |
| `kanal_pembayaran[]` | eksplisit hanya 3/20 (I06, I15, I20) |
| `alat_kasir_current` | disebut dalam prosa 20/20 tapi tanpa nilai terenumerasi |
| `metode_wawancara` | 0/20 (tatap muka/telepon/video) |
| `rekaman_audio` | 0/20 (field consent opsional rekaman tidak dicatat) |
| `kontak` / `alamat_detail` | sengaja tidak dicatat (PII); lokasi berhenti di kota |
| `lama_usaha`, `harga_jual`, `hpp`, `margin` | tidak ada di catatan |
| `cadangan` (`Cxx`) | hanya di `recruitment.md`, tidak dipakai di I01–I20 |
| `kutipan_verbatim[]` | semua teks parafrase |

## 6. Ringkasan

- 7 field frontmatter + 4 bagian body hadir 20/20; tidak ada file parsial/rusak.
- Data per responden yang benar-benar unik: frontmatter, Profil, dan isi Pain points. Skenario ideal dan Catatan identik di semua file.
- 12 kolom kandidat dianggap `unknown`; semuanya bergantung pada detail yang tidak ditulis di catatan.
