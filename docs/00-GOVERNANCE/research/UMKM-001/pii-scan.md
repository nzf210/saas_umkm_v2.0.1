# Sapuan PII & Redaksi Data Riset — UMKM-001

Tanggal: 2026-12-20. Metode: grep pola telepon (`+62`/`0…`), email, nama orang, NIK 16 digit, dan alamat pada `docs/`, `scripts/`, `sql/`, `tools/`, `workflows/`, `app/`, `.n8n/`, `README.md`, `Makefile`, `docker-compose.yml`, `.env.example`.

## Temuan di data riset (`docs/00-GOVERNANCE/research/`)

| Lokasi | Temuan | Tindakan |
|---|---|---|
| `UMKM-001/interviews/I01.md`–`I20.md` | 0 telepon, 0 email, 0 nama asli; identitas sudah berupa kode responden (`Ixx-R`) | Tidak ada perubahan |
| `UMKM-001/interviews.csv` | Hanya `id, segmen, tanggal, durasi_menit, consent`; tanpa kolom kontak | Tidak ada perubahan |
| `UMKM-001/consent-form.md`, `interview-guide.md` | Kontak koordinator masih placeholder `<isi kontak peneliti>` | Tidak ada perubahan (sengaja placeholder) |
| `UMKM-001/recruitment.md` | Sumber rekrutmen berupa kanal/komunitas, bukan kontak pribadi | Tidak ada perubahan |
| `UMKM-001/segments.md`, `synthesis.md` | Lokasi agregat saja (kota); merujuk catatan lewat kode `Ixx` | Tidak ada perubahan |
| `UMKM-002/personas.md` | Nama "Bu Sari", "Andi", "Rani" adalah persona fiktif, bukan responden | Tidak ada perubahan |

Lokasi pada frontmatter wawancara dibatasi sampai kota (sesuai consent form: "lokasi cukup kota"), bukan alamat detail.

## Temuan di luar data riset (bukan PII)

- `app/server.test.js`: email/telepon dummy fixture uji (`budi@example.com`, `628123456789`, dsb.) — bukan data pribadi, tidak diredaksi.
- `.env`: berisi secret deployment asli; di-gitignore dan tidak pernah disalin ke `docs/` (Docs Sync menyalin Markdown ke memori).

## Hasil

Tidak ada PII yang perlu diredaksi; data riset sudah memakai kode responden. Validator tetap lulus:

```
node scripts/research/check-interviews.mjs   # LULUS
node scripts/research/check-personas.mjs     # OK
```
