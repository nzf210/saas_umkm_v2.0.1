# Project Memory — Panduan & Konvensi

Project Memory adalah "otak" proyek yang hidup di PostgreSQL schema `umkm`. n8n menulis ke sini setiap kali ada perencanaan, standup, review, sinkronisasi dokumen, atau eksekusi task. AI membaca dari sini sebagai konteks, sehingga kualitas output sangat ditentukan oleh kualitas memori.

## 1. Kapan Menulis Apa

| Kejadian | `kind` | Contoh judul | Ditulis oleh |
|---|---|---|---|
| Keputusan arsitektur/produk | `decision` | "Pakai Midtrans untuk QRIS" | Manual / orchestrator |
| Rencana implementasi task | `spec` | "Spec UMKM-030: Layar kasir" | Orchestrator |
| Ringkasan per jam | `standup` | "Standup 2026-12-19" | Standup Per Jam (03) |
| Retro per jam | `retro` | "Review 2026-12-19" | Review Per Jam (04) |
| Catatan hasil AI | `note` | "Catatan UMKM-030 #1" | Orchestrator |
| Log eksekusi | `log` | "Dev run UMKM-030 (review)" | Dev Runner |
| Insight pengguna/riset | `insight` | "5 dari 20 warung minta laporan harian" | Manual / researcher |

Dokumen panjang (PRD, roadmap, arsitektur) tidak disimpan di `memories`, melainkan di `documents` lewat `doc.save`.

## 2. Konvensi Task

### Key

- Seed roadmap: `UMKM-001` … `UMKM-147` — 11 fase (0–10), 108 task. Task lama tetap `UMKM-001`–`UMKM-104`; task hasil penyelarasan baseline docs memakai `UMKM-105`–`UMKM-147`. Peta per fase ada di [ROADMAP.md](ROADMAP.md).
- Subtask dari orchestrator: `<key>.<n>` (mis. `UMKM-030.1`).
- Task dari weekly review: `WK-YYYYMMDD-<n>`.
- Task manual tanpa key: `TASK-<seq>`.

Key tidak boleh mengandung spasi. Key yang sama tidak akan menduplikasi task.

### Sumber data roadmap

- Fresh install: `sql/005_seed.sql` (11 fase + 108 task).
- Database lama: `sql/006_roadmap_alignment.sql` — update visi, judul/goal fase, pindahkan task lama ke fase baru, tambah task baru, hitung ulang progress, catat memori dan event `roadmap.aligned`.
- Perubahan fase/task berikutnya: ubah `005_seed.sql`, buat migrasi baru, lalu sinkronkan `docs/ROADMAP.md`.

### Prioritas

| Nilai | Arti |
|---|---|
| 1 | Kritis — blocker atau fondasi yang dibutuhkan task lain |
| 2 | Tinggi — bagian dari milestone aktif |
| 3 | Normal — default |
| 4 | Rendah — bisa ditunda |
| 5 | Ide/backlog jangka panjang |

### Status

`backlog` → `ready` → `in_progress` → `review` → `done`, dengan jalur samping `blocked` dan `cancelled`.

- Orchestrator hanya memilih dari `in_progress`, `ready`, `backlog`.
- Task `blocked` tidak diambil otomatis sampai diperbaiki manual.
- `result` sebaiknya berisi objek: ringkasan, link file/PR, catatan test.

Contoh `result` yang baik:

```json
{
  "summary": "Halaman kasir selesai dengan cart dan diskon",
  "files": ["app/(pos)/pos/page.tsx", "lib/pos/cart.ts"],
  "tests": "pnpm test pos — 14 lulus",
  "pr": "https://github.com/org/repo/pull/12",
  "finished_at": "2026-12-19T10:00:00Z"
}
```

## 3. Konvensi Memori

- **Judul harus spesifik** — hindari "Catatan". Gunakan "Keputusan: QRIS pakai Midtrans".
- **Satu ide per memori** — memudahkan pencarian dan sitasi.
- **Selalu isi `source`** — mis. `n8n:dev-orchestrator`, `manual:founder`, `repo:docs/ROADMAP.md`.
- **Tags** lowercase, tanpa spasi: `pembayaran`, `arsitektur`, `fase-3`.
- **`task_key`** diisi bila memori berkaitan dengan task tertentu.
- **Jangan simpan secret** (API key, password, token) di memori atau dokumen.
- Bahasa Indonesia untuk konten yang dibaca manusia; key/istilah teknis boleh Inggris.

## 4. Cara AI Memakai Memori

`02 - Dev Orchestrator` memanggil `context.get`, yang mengirim:
- Visi dan daftar fase + progress.
- Task terpilih beserta acceptance criteria.
- 8 memori terbaru (dipotong 600 karakter per item untuk hemat token).
- 5 keputusan terakhir.
- Daftar dokumen + jumlah karakter.

Jika AI perlu detail yang tidak ada di ringkasan, panggil `memory.search` dengan query spesifik. Hasilnya berisi potongan memori dan dokumen yang relevan.

## 5. Query SQL Berguna

```sql
-- Progress per fase
select * from umkm.v_progress where slug = 'saas-umkm';

-- Task yang sedang dikerjakan / review
select key, title, status, priority, updated_at
from umkm.tasks
where project_id = (select id from umkm.projects where slug = 'saas-umkm')
  and status in ('in_progress', 'review')
order by priority;

-- Memori terbaru
select kind, title, created_at
from umkm.memories
order by created_at desc
limit 20;

-- Cari memori
select title, left(content, 200)
from umkm.memories
where tsv @@ websearch_to_tsquery('simple', 'qris webhook');

-- Jejak audit
select type, payload, created_at
from umkm.events
order by created_at desc
limit 50;
```

## 6. Maintenance

- **Backup:** ikut backup PostgreSQL (`pg_dump -d umkm`). Schema `umkm` kecil dan tidak butuh file terpisah.
- **Retensi events:** hapus event lebih dari 180 hari bila perlu:
  ```sql
  delete from umkm.events where created_at < now() - interval '180 days';
  ```
- **Reset data seed** (hati-hati, menghapus semua):
  ```sql
  truncate umkm.events, umkm.memories, umkm.documents, umkm.tasks, umkm.phases, umkm.projects restart identity cascade;
  ```
  lalu jalankan ulang `sql/005_seed.sql`.
- **Re-sync dokumen:** jalankan workflow `05 - Docs Sync` secara manual (atau tunggu jadwal 1 jam) setelah mengubah file di `docs/`. Sync membaca `README.md` + seluruh `docs/**/*.md`, termasuk baseline `00-GOVERNANCE` s.d. `05-DELIVERY`. File non-Markdown di `docs/` tidak disalin.
- **Migrasi roadmap existing:** jalankan `sql/006_roadmap_alignment.sql` setelah menarik perubahan seed; aman dijalankan berulang. Setelah itu `05 - Docs Sync` akan memperbarui dokumen di `umkm.documents`.

## 7. Pengembangan Semantik (Opsional)

Schema sengaja tidak mewajibkan `pgvector` agar mudah dijalankan di Postgres biasa. Jika ingin pencarian semantik, tambahkan:

```sql
create extension if not exists vector;
alter table umkm.memories add column embedding vector(1536);
create index on umkm.memories using ivfflat (embedding vector_cosine_ops);
```

Lalu buat fungsi `api_search_semantic` dan action baru di workflow 01. Image Docker yang dipakai sudah mendukung `pgvector`.
