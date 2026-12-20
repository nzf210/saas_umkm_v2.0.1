# Arsitektur — Otomasi Pengembangan SaaS UMKM

> **Dua lapis arsitektur:**
> - **Produk SaaS UMKM** (multi-tenant, modul bisnis, AI gateway, offline POS) — lihat [04-TECHNICAL-ARCHITECTURE/Architecture-Baseline.md](04-TECHNICAL-ARCHITECTURE/Architecture-Baseline.md). Dokumen itu **konseptual, belum deployment-ready**; opsi teknis A/B/C/D di [00-GOVERNANCE/Decision-Register.md](00-GOVERNANCE/Decision-Register.md) belum seluruhnya ditetapkan.
> - **Otomasi pengembangan** (n8n + Project Memory, dokumen ini) — infrastruktur internal untuk merencanakan, mencatat, dan menyinkronkan pekerjaan proyek.

## 1. Gambaran Besar

```mermaid
flowchart LR
  subgraph Triggers
    T1[Manual / Webhook]
    T2[Jadwal 1 jam]
    T3[Telegram]
    T4[Error Trigger]
  end

  subgraph n8n["n8n (self-hosted)"]
    W1["01 Project Memory API"]
    W2["02 Dev Orchestrator"]
    W3["03 Standup Per Jam"]
    W4["04 Review Per Jam"]
    W5["05 Docs Sync"]
    W6["06 Dev Runner"]
    W7["07 Telegram Bot"]
    W8["08 Quota Auto-stop"]
  end

  subgraph Data["PostgreSQL"]
    PG[("schema umkm: projects, phases, tasks,\nmemories, documents, events")]
  end

  Repo[(Repo Git: README.md + docs/**/*.md)] --> W5
  T1 --> W2 & W3 & W4 & W5 & W6
  T2 --> W2 & W3 & W4 & W5
  W2 -->|webhook umkm/dev/run| W6
  T3 --> W7
  T4 --> W8
  W2 & W3 & W4 & W5 & W6 & W7 -->|HTTP POST /webhook/umkm/api| W1
  W1 --> PG
  W6 -->|opencode run| Repo
  W2 & W3 & W4 & W7 --> LLM[OpenAI-compatible LLM]
  W8 -->|event.log + unpublish 02-06| W1
  W8 --> TG[Telegram]
```

## 2. Konsep "Project Memory"

Project Memory adalah database proyek yang bisa dibaca dan ditulis oleh n8n maupun AI:

| Tabel | Isi | Ditulis oleh |
|---|---|---|
| `umkm.projects` | Profil proyek, visi, stack | seed, API |
| `umkm.phases` | Fase roadmap, status, progress | seed, weekly review |
| `umkm.tasks` | Task dengan key, prioritas, acceptance criteria, hasil | seed, orchestrator, weekly review |
| `umkm.memories` | Keputusan, spec, catatan, standup, retro, log | semua workflow |
| `umkm.documents` | Salinan dokumen Markdown repo | docs sync |
| `umkm.events` | Jejak audit perubahan | fungsi API |

Pencarian memori memakai PostgreSQL Full Text Search (`tsvector` + `pg_trgm` fallback `ILIKE`). Tidak butuh layanan tambahan. Untuk pencarian semantik, lihat bagian 7.

## 3. Prinsip Integrasi: Satu API, Satu Credential

Workflow `01 - Project Memory API` mengekspos satu endpoint:

```
POST http://localhost:5678/webhook/umkm/api
Content-Type: application/json

{ "action": "context.get", "project": "saas-umkm" }
```

Keuntungan:
- Hanya workflow 01 yang butuh credential PostgreSQL.
- Workflow lain memanggil lewat HTTP Request biasa, sehingga mudah dipindah antar instance n8n.
- Semua perubahan melewati fungsi SQL yang sama, sehingga validasi dan audit konsisten.
- AI/agen eksternal bisa memakai API yang sama.

Daftar lengkap action ada di [API.md](API.md).

## 4. Alur Utama

### 4.1 Perencanaan Task (02 Dev Orchestrator)

1. `context.get` → proyek, fase, task prioritas teratas, memori terbaru, daftar dokumen.
2. AI tech lead diminta membuat rencana dalam format JSON ketat.
3. Rencana disimpan sebagai memori `kind=spec`.
4. Task dipindahkan ke `in_progress` dengan ringkasan rencana.
5. Subtask (maks. 8) dibuat dengan key `<task>.1`, `<task>.2`, …
6. Catatan penting disimpan sebagai memori `kind=note`.
7. Notifikasi Telegram dikirim, lalu node **Picu Dev Runner** memanggil webhook `06 - Dev Runner` secara async.

Urutan pemilihan task:

```
in_progress  →  ready  →  backlog     (lalu prioritas 1..5, lalu id)
```

Karena `in_progress` diprioritaskan, orchestrator memproses ulang task yang sedang berjalan sampai Dev Runner memindahkannya ke `review` atau `blocked`. Setelah itu task berikutnya diambil pada siklus jam berikutnya.

### 4.1a Loop Otonom (tanpa jadwal)

02 tidak memakai jadwal per jam. Alurnya adalah loop:

```
make start / make resume -> 02 (plan) -> 06 (opencode) -> 02 -> 06 -> ...
```

Loop berhenti otomatis hanya bila:

- **tidak ada task terbuka** (`backlog`/`ready`/`in_progress`): 02 mencatat event `automation.completed`, mengirim notifikasi Telegram, lalu meng-unpublish 02–06 (bot 07 tetap aktif);
- **token/kuota habis**: 06 mendeteksi `free_daily_cap_exceeded`/`budget_exceeded`/401/402, membiarkan task `in_progress`, meng-unpublish 02–06 (bot 07 tetap aktif), dan mengirim peringatan Telegram.

Kendali dari Telegram: `/start` dan `/resume` mengaktifkan 02–06 lalu memicu loop; `/stop` menghentikan 02–06. Bot 07 (dan 01/08) selalu tetap aktif agar loop bisa dikendalikan lagi.

Rate limit sementara (429 `concurrency_limit`) tidak menghentikan loop: task tetap `in_progress` dan dicoba ulang. Deteksi kuota hanya dilakukan saat run gagal (exit != 0), sehingga output sukses yang kebetulan berisi kata "kuota" tidak memicu stop.

### 4.2 Siklus Hidup Task

```
backlog → ready → in_progress → review → done
                     │            │
                     └→ blocked ←─┘
cancelled (dari status mana pun)
```

- `in_progress` → di-set oleh orchestrator.
- `review` → di-set dev runner setelah exit code 0 (atau manual setelah PR dibuat).
- `blocked` → di-set dev runner bila gagal, atau manual; wajib isi `result`.
- `done` → di-set dev runner setelah test lulus + deploy/healthcheck `/ready` lulus; verifikasi manusia dilakukan saat review staging.
- Progress fase dihitung otomatis: `task done / total task (non-cancelled)`.

### 4.3 Standup Per Jam (03)

Ambil statistik `window_hours: 1` → AI menulis ringkasan → simpan `kind=standup`. Standup terakhir ikut menjadi konteks orchestrator berikutnya.

### 4.4 Review Per Jam (04)

Ambil statistik `window_hours: 1` → AI membuat retro JSON → simpan `kind=retro` → update fase (`phase.update`) → tugas baru dengan key `WK-YYYYMMDD-n`.

### 4.5 Sinkronisasi Dokumen (05)

`find docs -type f -name "*.md"` + `README.md` di dalam `UMKM_REPO_DIR` → parsing per file → `doc.save` (upsert berdasarkan path + hash). Seluruh baseline `docs/00-GOVERNANCE` s.d. `docs/05-DELIVERY` dan dokumen operasional ikut terindeks pencarian. File non-Markdown (mis. `.xpi`/`.zip`) diabaikan.

### 4.6 Dev Runner (06)

`task.next` → buat file instruksi task (`.n8n/current-task.md`) → jalankan `opencode run --auto --agent build ... < /dev/null` (timeout 900 detik, kunci `.n8n/runner.lock`) → simpan stdout/stderr sebagai log → status `done` atau `blocked`. Tidak ada commit/push otomatis.

**Gate sebelum `done`:** setelah runner sukses, 06 menjalankan `node --test server.test.js` di `app/` lalu `node tools/deploy-app.mjs` (jalankan ulang app + cek `/api/v1/ready`: proses hidup DAN DB tersambung, pid cocok dengan proses yang baru di-spawn).
- Test gagal → task kembali ke `ready` (`outcome=test_failed`), dikerjakan ulang otomatis dengan konteks error terakhir di instruksi.
- Test lulus tapi deploy/healthcheck gagal → task kembali ke `ready` (`outcome=deploy_failed`).
- Gagal 3x berturut-turut → `blocked` (`outcome=gate_blocked`) agar tidak membakar kuota tanpa akhir.
- Test + deploy/healthcheck lulus → `done` (`outcome=done`) agar loop otomatis berjalan sampai habis tanpa menumpuk task di `review`; verifikasi acceptance criteria dilakukan saat review staging.

Redirect `< /dev/null` wajib karena stdin node Execute Command berupa socket/pipe terbuka dan `opencode run` membacanya; tanpa redirect proses menggantung setelah `init`. Lock `flock` membuat eksekusi paralel keluar dengan kode 75 dan hanya mencatat log `skipped` tanpa mengubah status task. Exit 0 tanpa output dianggap `blocked`.

Workflow 02 memanggil webhook `POST /webhook/umkm/dev/run` setelah spec/plan tersimpan; webhook 06 memakai `responseMode: onReceived` agar 02 tidak menunggu proses `opencode`. Workflow 06 dapat dinonaktifkan bila implementasi ingin dijalankan manual saja. Error sementara provider AI membuat node AI Agent di 02/03/04/07 retry otomatis 3x dengan jeda 5 detik.

### 4.7 Quota Auto-stop (08)

Error Trigger menerima error dari workflow 01–07 (lewat `settings.errorWorkflow`). Bila error menandakan token/kuota habis (401/402, `insufficient_quota`, credit/billing, invalid API key), workflow: mencatat event `automation.stopped`, mengirim peringatan Telegram, lalu meng-unpublish workflow 02–06.

Error non-kuota (mis. exit 1, permission) membuat task bug otomatis (`type=bug`, status `ready`, key stabil `BUG-<workflow>-<node>` sehingga `task.create` tidak menduplikasi) agar loop memperbaikinya. `RUNNER_BUSY` diabaikan (bukan error nyata). Workflow 01 (Memory API), 07 (Telegram Bot), dan 08 tetap aktif. Error 429 `concurrency_limit` yang bersifat sementara diabaikan. Pemulihan manual: `make resume`.

## 5. Model Keamanan

| Area | Rekomendasi |
|---|---|
| Webhook `/umkm/api` | Tambahkan Header Auth di n8n dan kirim header dari HTTP Request node, atau batasi jaringan |
| Env access | `$env.UMKM_MEMORY_URL` butuh `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`; jika diblokir, edit URL di node HTTP |
| Credential DB | Gunakan user PostgreSQL khusus dengan akses hanya ke schema `umkm` |
| Dokumen | `doc.save` menyalin isi repo; jangan taruh secret di file Markdown |
| Dev Runner | Isolasi container, batasi izin repo, review semua perubahan sebelum commit |
| AI | Jangan kirim kredensial/secret ke prompt; data yang dikirim adalah ringkasan proyek |

## 6. Isolasi Data Multi-Tenant (untuk produk SaaS-nya)

- Setiap tabel bisnis produk memiliki `tenant_id uuid not null`.
- Aktifkan Row Level Security atau guard aplikasi yang memaksa filter `tenant_id` dari session.
- Test isolasi wajib ada di CI (task `UMKM-011`).
- Project Memory di schema `umkm` **bukan** data tenant; ini data internal pengembangan.

## 7. Pengembangan Lanjutan

- **Pencarian semantik:** tambahkan kolom `embedding vector(1536)` di `umkm.memories` dengan ekstensi `pgvector`, lalu buat fungsi `api_search_semantic`.
- **Notifikasi:** aktifkan node Telegram yang sudah disediakan (isi credential dan `TELEGRAM_CHAT_ID`), atau ganti dengan Slack/email.
- **Dashboard:** buat query dari view `umkm.v_progress` atau tambahkan workflow webhook read-only.
- **Multi-proyek:** semua action menerima field `project` (slug); tambahkan proyek baru dengan `project_name` saat memanggil `memory.save` atau lewat seed.
