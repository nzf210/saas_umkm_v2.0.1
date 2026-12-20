# SaaS UMKM — Project Memory & Automation

Paket otomasi pengembangan untuk proyek **SaaS UMKM AI**: roadmap, task, keputusan, spec, standup, retro, dan dokumen disimpan di satu **Project Memory** (PostgreSQL schema `umkm`), lalu diorkestrasi oleh n8n.

Tujuan: setiap siklus pengembangan berjalan otomatis dan berbasis memori —

1. **Rencana** task berikutnya dibuat AI dan disimpan sebagai `spec`.
2. **Status task** berpindah otomatis (`ready` → `in_progress` → `review`/`blocked`).
3. **Ringkasan progres** dibuat terjadwal per jam dan retro yang menyesuaikan fase serta menambah task.
4. **Dokumen** di `docs/` selalu tersinkron dan bisa dicari AI.
5. Semua perubahan tercatat di audit log (`umkm.events`).

Dokumentasi lengkap mulai dari [docs/README.md](docs/README.md). Baseline produk ada di `docs/00-GOVERNANCE` s.d. `docs/05-DELIVERY`; penjabaran task ada di [docs/ROADMAP.md](docs/ROADMAP.md).

## Isi Paket

| File | Fungsi | Trigger |
| --- | --- | --- |
| `workflows/01-project-memory.json` | API memori proyek (satu endpoint, 13 action) | Webhook `POST /webhook/umkm/api` |
| `workflows/02-dev-orchestrator.json` | Ambil task → AI buat rencana → simpan spec → update task & subtask → picu 06 Dev Runner; loop berhenti otomatis bila task habis/kuota habis | Manual, webhook `umkm/orchestrate` (`make start`) |
| `workflows/03-daily-standup.json` | Ringkasan progres berbasis statistik 1 jam terakhir | Manual, Jadwal 1 Jam (menit :10) |
| `workflows/04-weekly-review.json` | Retro, update fase, tambah task (`WK-YYYYMMDD-n`) | Manual, Jadwal 1 Jam (menit :20) |
| `workflows/05-docs-sync.json` | Salin `README.md` + `docs/**/*.md` ke memori | Manual, Jadwal 1 Jam (menit :30) |
| `workflows/06-dev-runner.json` | Jalankan `opencode run` di repo untuk mengerjakan task, lalu pindah ke `review`/`blocked` | Dipicu otomatis oleh 02, manual, webhook `umkm/dev/run` |
| `workflows/07-telegram-bot.json` | Interaksi Telegram dua arah: `/progress`, `/next`, `/roadmap`, `/stats`, `/search`, `/ask`, atau chat bebas ke AI | Telegram Trigger (bot) |
| `workflows/08-quota-autostop.json` | Error Trigger global: bila token/kuota AI habis, catat event, kirim peringatan Telegram, dan unpublish workflow 02–06 (bot Telegram tetap aktif) | Error Trigger |

Dokumentasi:

- [docs/README.md](docs/README.md) — indeks dokumentasi, hierarki sumber kebenaran, status & change control.
- [docs/00-GOVERNANCE/Product-Vision.md](docs/00-GOVERNANCE/Product-Vision.md) — visi, pasar, prinsip produk, model bisnis, ukuran keberhasilan.
- [docs/00-GOVERNANCE/Decision-Register.md](docs/00-GOVERNANCE/Decision-Register.md) — register keputusan + open decisions.
- [docs/01-ROADMAP/Master-Roadmap.md](docs/01-ROADMAP/Master-Roadmap.md) — strategi dan 11 fase (0–10) + exit gate.
- [docs/02-PRD/Master-PRD.md](docs/02-PRD/Master-PRD.md) — PRD master dan acceptance lintas modul.
- [docs/03-DETAILED-SPECIFICATION/Specification-Framework.md](docs/03-DETAILED-SPECIFICATION/Specification-Framework.md) — framework spesifikasi, ID, domain model konseptual.
- [docs/04-TECHNICAL-ARCHITECTURE/Architecture-Baseline.md](docs/04-TECHNICAL-ARCHITECTURE/Architecture-Baseline.md) — arsitektur produk konseptual.
- [docs/05-DELIVERY/Delivery-Backlog-Initial.md](docs/05-DELIVERY/Delivery-Backlog-Initial.md) — epic EP-001–EP-025.
- [docs/ROADMAP.md](docs/ROADMAP.md) — 11 fase + 108 task yang sudah di-seed, peta EP → fase.
- [docs/SaaS_UMKM_Blueprint.md](docs/SaaS_UMKM_Blueprint.md) — addendum blueprint: identitas global, membership, role & permission granular, HRM, approval workflow, portal eksternal (USER-01–USER-06).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — arsitektur otomasi, alur, status task, keamanan.
- [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md) — konvensi memori, query, maintenance.
- [docs/API.md](docs/API.md) — daftar action + contoh `curl`.
- [docs/IMPORT_N8N.md](docs/IMPORT_N8N.md) — panduan import, credential, troubleshooting.

## Ringkasan Roadmap

Seed di `sql/005_seed.sql` berisi **11 fase** dan **108 task** yang selaras dengan baseline docs:

| Fase | Fokus | Task |
| --- | --- | --- |
| 0 | Governance & discovery | UMKM-001–006, 105–107 |
| 1 | Core SaaS | UMKM-010–013, 016–018, 108–111 |
| 2 | Business operations | UMKM-020–024, 030–034, 112–116 |
| 3 | Finance | UMKM-040–044, 053, 117–122 |
| 4 | Customer growth | UMKM-060–063, 123–126 |
| 5 | People & workflow | UMKM-080–085, 090–097, 100–104 |
| 6 | AI & communication | UMKM-050, 127–132 |
| 7 | Industry packs | UMKM-133–136 |
| 8 | SaaS monetization | UMKM-014, 015, 019, 137–140 |
| 9 | Ecosystem | UMKM-051, 052, 054, 141–144 |
| 10 | Scale & regionalization | UMKM-064, 070–074, 145–147 |

Database lama dimigrasikan lewat `sql/006_roadmap_alignment.sql` (update visi, judul/goal fase, pindahkan task lama, tambah task baru, hitung ulang progress). Task lama tetap memakai key `UMKM-xxx`; task baru memakai `UMKM-105`–`UMKM-147`.

## Arsitektur Singkat

```
                    ┌──────────────────────────────┐
  Manual/Webhook ──▶│ 02 Dev Orchestrator          │──┐
  Jadwal 1 jam   ──▶│    + AI Tech Lead (LLM)      │  │
                    └──────────────────────────────┘  │
                    ┌──────────────────────────────┐  │   ┌──────────────────────────┐
  Jadwal 1 jam   ──▶│ 03 Standup Per Jam            │──┼──▶│ 01 Project Memory API    │
                    └──────────────────────────────┘  │   │ POST /webhook/umkm/api   │
                    ┌──────────────────────────────┐  │   └────────────┬─────────────┘
  Jadwal 1 jam   ──▶│ 04 Review Per Jam             │──┘                │
                    └──────────────────────────────┘                   ▼
                    ┌──────────────────────────────┐        ┌────────────────────────┐
  Jadwal 1 jam   ──▶│ 05 Docs Sync  ◀── repo docs   │───────▶│ PostgreSQL schema umkm │
                    └──────────────────────────────┘        │ projects, phases,      │
                    ┌──────────────────────────────┐        │ tasks, memories,       │
  Manual/Webhook ──▶│ 06 Dev Runner (opsional)      │───────▶│ documents, events      │
                    └──────────────────────────────┘        └────────────────────────┘
  Error semua WF ──▶│ 08 Quota Auto-stop            │──▶ event + Telegram + unpublish 02–07
```

Workflow 02 memicu **06 Dev Runner** lewat webhook `umkm/dev/run` setelah spec/plan tersimpan, dan 06 memicu 02 lagi setelah selesai — loop berjalan terus tanpa jeda jam. Loop berhenti otomatis hanya bila tidak ada task terbuka atau token/kuota habis; keduanya meng-unpublish 02–06 (bot 07 tetap aktif agar bisa dikendalikan dari Telegram) dan mengirim notifikasi Telegram. Mulai/resume: `make start` / `make resume`, atau `/start`, `/resume`, `/stop` di bot. Workflow 02–07 **tidak butuh credential database** (07 butuh credential Telegram). Mereka memanggil workflow 01 lewat HTTP, sehingga hanya node `Postgres Memory` di workflow 01 yang memakai credential PostgreSQL. Workflow 08 memakai credential Telegram untuk peringatan.

## Quick Start (Podman)

Prasyarat: Podman 4.9+ dan `podman-compose` (di Linux Mint/Ubuntu: `sudo apt install podman-compose`), Node.js 18+ hanya untuk regenerasi workflow.

> **Penting:** `podman compose up` meneruskan ke provider pertama yang ditemukan — bila `docker-compose` terpasang, perintah itu tetap memakai Docker daemon (dan kena rate limit Docker Hub). Jalankan `podman-compose` langsung, atau arahkan provider ke podman-compose:

```
mkdir -p ~/.config/containers
printf '[engine]\ncompose_providers=["%s"]\n' "$(command -v podman-compose)" >> ~/.config/containers/containers.conf
```

> Setelah itu `podman compose up -d` akan memakai Podman.

```
# 1. Siapkan environment
cp .env.example .env
# isi POSTGRES_PASSWORD acak dan N8N_ENCRYPTION_KEY (openssl rand -hex 32)
# contoh cepat:
#   sed -i "s|^N8N_ENCRYPTION_KEY=.*|N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)|" .env
#   sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 16)|" .env

# 2. Jalankan PostgreSQL (schema + seed otomatis) dan n8n
podman-compose up -d            # atau: make up
podman logs -f umkm-n8n         # tunggu "Editor is now accessible"

# 3. Buka http://localhost:5678 dan buat akun owner
```

> **Database existing:** entrypoint Postgres hanya menjalankan `sql/` saat volume masih kosong. Untuk database yang sudah berisi roadmap lama, jalankan migrasi (atau `make migrate`):
>
> ```bash
> podman exec -i umkm-postgres psql -U umkm -d umkm < sql/006_roadmap_alignment.sql
> ```

### Bila image kena rate limit Docker Hub

`docker.n8n.io/n8nio/n8n:latest` dan `pgvector/pgvector:pg17` bisa terkena `toomanyrequests`. Pilihan:

1. **Login gratis:** `podman login docker.io` (buat akun/token di hub.docker.com), lalu `podman-compose up -d`.
2. **Tarik lewat Podman:** `podman pull docker.n8n.io/n8nio/n8n:latest` — kuota Podman terpisah dari Docker daemon.
3. **Salin dari storage Docker yang sudah punya image:**\
   docker save docker.n8n.io/n8nio/n8n:latest \| podman load\
   docker save pgvector/pgvector:pg17 \| podman load
4. Bila image sudah ada lokal (`podman images`), `podman-compose up -d` tidak menarik ulang.

Lanjutkan dengan [docs/IMPORT_N8N.md](docs/IMPORT_N8N.md) untuk:

1. Import kedelapan workflow (UI atau `make import`).
2. Membuat credential **PostgreSQL** (`host=postgres`, `port=5432`, `database=umkm`, `user=umkm`, `password=<POSTGRES_PASSWORD>`), lalu memilihnya di node **Postgres Memory** pada workflow 01.
3. Mengaktifkan workflow **01**.
4. Menguji: `make test-api`.

Untuk AI, buat credential **OpenAI** di UI n8n lalu pilih di node `OpenAI Chat Model` pada workflow 02, 03, 04, 07 (atau ganti node model ke provider lain seperti OpenRouter/Ollama/DeepSeek). Untuk API/LLM lokal yang OpenAI-compatible, isi **Base URL** credential dengan `http://host.containers.internal:<PORT>/v1` dan pilih model mode **ID** — detail di [docs/IMPORT_N8N.md §4](docs/IMPORT_N8N.md).

Default paket ini memakai 9Router lokal (`http://host.containers.internal:20128/v1`) dengan model `scratch/glm-5.3`: workflow 02/03/04/07 diatur di `tools/lib.mjs`, sedangkan Dev Runner memakai `UMKM_OPENCODE_MODEL` di `docker-compose.yml` dan provider `9router` di `opencode.json`. Bila muncul error kuota (`free_daily_cap_exceeded`, `budget_exceeded`, 401/402), ganti model di ketiga lokasi tersebut lalu jalankan `node tools/build.mjs`, import/publish ulang workflow AI, dan `podman-compose up -d`. Loop juga bisa dikendalikan dari Telegram: `/start`, `/resume`, `/stop`.

Setelah implementasi, Dev Runner menjalankan gate otomatis: test `app` harus lulus, lalu app di-deploy ulang (`node tools/deploy-app.mjs`, healthcheck `/api/v1/health`). Gagal gate → task kembali `ready` dan dikerjakan ulang; 3x gagal → `blocked`. Task yang lulus tetap masuk `review` untuk verifikasi acceptance criteria oleh manusia.

### Uji cepat API

```
make test-api
# {"ok":true,"now":"...","service":"umkm-project-memory"}

curl -s -X POST http://localhost:5678/webhook/umkm/api \
  -H 'content-type: application/json' \
  -d '{"action":"roadmap.get"}' | head -c 400
```

### Menjalankan orchestration manual

Buka workflow `02 - Dev Orchestrator` → klik **Execute workflow**. Hasilnya:

- memori `kind=spec` untuk task terpilih,
- task pindah ke `in_progress`,
- subtask `UMKM-xxx.1`, `.2`, … dibuat,
- catatan rencana disimpan sebagai `note`.

Setelah task selesai, perbarui statusnya:

```
curl -s -X POST http://localhost:5678/webhook/umkm/api \
  -H 'content-type: application/json' \
  -d '{"action":"task.update","key":"UMKM-001","status":"done","result":{"summary":"20 wawancara selesai"}}'
```

## Mengaktifkan Jadwal

Workflow hasil import selalu **nonaktif**. Setelah credential lengkap:

| Workflow | Jadwal / Trigger | Catatan |
| --- | --- | --- |
| 01 | selalu aktif | Webhook; wajib aktif sebelum yang lain |
| 02 Dev Orchestrator | Manual, webhook `umkm/orchestrate`, dipicu 06 setelah tiap task | Titik masuk loop; tanpa jadwal per jam agar tidak trigger ganda |
| 03 Standup | Jadwal 1 jam (menit :10), manual | Butuh credential AI |
| 04 Review | Jadwal 1 jam (menit :20), manual | Butuh credential AI; menambah task `WK-YYYYMMDD-n` |
| 05 Docs Sync | Jadwal 1 jam (menit :30), manual | Bisa diuji manual dulu |
| 06 Dev Runner | Dipicu 02 (webhook `umkm/dev/run`), manual | Menjalankan `opencode` di repo; butuh repo writable dan credential AI; lihat peringatan di bawah |
| 07 Telegram Bot | Telegram Trigger | Butuh credential Telegram + URL publik HTTPS |
| 08 Quota Auto-stop | Error Trigger | Otomatis menerima error workflow 01–07; jangan di-unpublish |

Zona waktu workflow: `Asia/Jakarta`. Bila kuota/token AI habis, workflow 08 mencatat event `automation.stopped`, mengirim peringatan Telegram, dan meng-unpublish workflow 02–06 (01, bot 07, dan 08 tetap aktif). Setelah kuota/kredensial diperbaiki, jalankan `make resume` atau kirim `/resume` di Telegram.

## Dev Runner

`06 - Dev Runner` aktif secara default dan dipicu otomatis oleh `02 - Dev Orchestrator` setelah spec tersimpan. Untuk sementara ini juga bisa dipicu manual lewat webhook `POST /webhook/umkm/dev/run` atau **Execute workflow**. Nonaktifkan workflow 06 bila ingin menjalankan implementasi hanya secara manual.

Runner menjalankan perintah berikut di dalam environment n8n:

```
cd "$UMKM_REPO_DIR"
mkdir -p .n8n
exec 9>.n8n/runner.lock
flock -n 9 || { echo "RUNNER_BUSY" >&2; exit 75; }
# tulis .n8n/current-task.md (base64)
timeout 900 opencode run --auto --agent build --model "$UMKM_OPENCODE_MODEL" \
  --dir "$UMKM_REPO_DIR" "Implementasikan task ..." < /dev/null
```

Syarat:

- `opencode` (dan credential model-nya) terpasang di host/container n8n.
- Repo di-mount ke container dan `UMKM_REPO_DIR` menunjuk ke root repo.
- `NODES_EXCLUDE=[]` (sudah diset di `docker-compose.yml`) karena n8n v2+ menonaktifkan node Execute Command secara default.
- Flag CLI dapat berbeda antar versi opencode; sesuaikan node **Siapkan Perintah**.
- `< /dev/null` wajib: stdin dari node Execute Command berupa socket/pipe terbuka, dan `opencode run` membaca stdin sehingga bisa menggantung sebelum memulai task.
- `.n8n/runner.lock` mencegah dua Dev Runner berjalan bersamaan; eksekusi yang kalah (exit 75) hanya mencatat log `skipped` tanpa mengubah status task.
- Exit code 0 tanpa stdout/stderr dianggap gagal (`blocked`) agar proses yang terhenti sebelum mulai tidak menandai task `review`.

Keamanan: hanya untuk repo tepercaya dan environment terisolasi. Runner tidak melakukan commit/push; perubahan dibiarkan untuk direview. Bila gagal, task menjadi `blocked` dan log tersimpan di memori.

## Struktur Folder

```
.
├── docker-compose.yml          # postgres (pgvector/pg17) + n8n
├── .env.example
├── Makefile
├── sql/
│   ├── 001_schema.sql          # tabel, index, view umkm.v_progress
│   ├── 002_memory.sql          # fungsi memory/doc/event
│   ├── 003_tasks.sql           # fungsi task/phase/roadmap
│   ├── 004_stats.sql           # fungsi stats/context
│   ├── 005_seed.sql            # seed 11 fase + 108 task + 2 memori keputusan
│   └── 006_roadmap_alignment.sql # migrasi DB lama ke roadmap baseline docs v0.1
├── workflows/                  # 8 workflow siap import (generated)
├── tools/                      # generator workflow (sumber JSON)
│   ├── lib.mjs
│   ├── 01-memory.mjs … 08-quota-autostop.mjs
│   └── build.mjs
└── docs/
    ├── README.md               # indeks dokumentasi
    ├── 00-GOVERNANCE/
    │   ├── Product-Vision.md
    │   └── Decision-Register.md
    ├── 01-ROADMAP/
    │   └── Master-Roadmap.md
    ├── 02-PRD/
    │   └── Master-PRD.md
    ├── 03-DETAILED-SPECIFICATION/
    │   └── Specification-Framework.md
    ├── 04-TECHNICAL-ARCHITECTURE/
    │   └── Architecture-Baseline.md
    ├── 05-DELIVERY/
    │   └── Delivery-Backlog-Initial.md
    ├── ROADMAP.md
    ├── SaaS_UMKM_Blueprint.md
    ├── ARCHITECTURE.md
    ├── PROJECT_MEMORY.md
    ├── API.md
    └── IMPORT_N8N.md
```

## Mengubah Workflow

Edit file di `tools/`, lalu:

```
make build-workflows   # node tools/build.mjs
```

Setelah file di `workflows/` berubah, import ulang lewat UI atau `make import`. Perubahan kecil bisa langsung dilakukan di UI n8n (pindah ke JSON tidak otomatis; generator adalah sumber versi di repo).

## Catatan Keamanan

- Webhook `/umkm/api` tidak memakai autentikasi bawaan agar mudah diuji. Untuk produksi, tambahkan **Header Auth** di node Webhook n8n dan kirim header yang sama dari node HTTP Request (atau batasi akses jaringan).
- Jangan menyimpan secret di `docs/` karena Docs Sync menyalin seluruh isi Markdown ke database memori.
- `01 - Project Memory API` berjalan dengan akses SQL melalui fungsi `umkm.api_*`; query dibangun dengan escaping literal yang aman untuk payload JSON.
- Image `docker.n8n.io/n8nio/n8n:latest` diuji dengan versi 3.6.8. Pin versi bila perlu reproducibility.

## Validasi yang Sudah Dilakukan

- **Podman 4.9.3 + podman-compose 1.0.6:** `podman-compose up -d` menjalankan `umkm-postgres` (healthy) dan `umkm-n8n` (`/healthz` 200); workflow 01 aktif dengan credential PostgreSQL dan `health`/`roadmap.get` merespons benar.
- Semua file SQL dijalankan pada PostgreSQL 16 (`ON_ERROR_STOP=1`) tanpa error.
- Ketujuh workflow berhasil diimpor ke n8n 3.6.8 (workflow 08 ditambahkan setelahnya; regenerasi dengan `make build-workflows`).
- Workflow 01 dijalankan lewat `/webhook/umkm/api`: `health`, `memory.save`, `memory.search`, `context.get`, `task.next`, `roadmap.get` merespons benar.
- Workflow 05 (Docs Sync) tereksekusi sukses dan mengisi `umkm.documents`.
- Workflow 02–04 terbukti memanggil model AI (dengan key palsu berhenti di 401 OpenAI, artinya node agent/model/konteks valid).
- Jalur pasca-AI workflow 02 dan 04 diuji dengan output AI palsu: spec, status task, subtask, retro, phase update, dan task hasil review (`WK-YYYYMMDD-n`) tersimpan benar.
- **Roadmap align (v0.2):** `sql/001`–`006` + seed 11 fase / 108 task diuji pada PostgreSQL 17 (`pgvector/pgvector:pg17`) dengan `ON_ERROR_STOP=1`; simulasi migrasi DB lama lewat `006_roadmap_alignment.sql` memindahkan task ke fase baru dan idempoten saat dijalankan ulang; `api_roadmap`, `api_next_task`, dan `api_stats` mengembalikan `ok=true`.
# saas_umkm_v2.0.1
