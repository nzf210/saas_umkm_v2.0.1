# Panduan Import & Konfigurasi n8n

Panduan ini berdasarkan pengujian pada **Podman 4.9.3 + podman-compose 1.0.6**, **n8n 3.6.8**, dan **PostgreSQL 17** (image `pgvector/pgvector:pg17`).

## 1. Jalankan Stack (Podman)

```bash
cp .env.example .env
# edit .env: ganti N8N_ENCRYPTION_KEY (openssl rand -hex 32) dan POSTGRES_PASSWORD
podman-compose up -d            # atau: make up
podman logs -f umkm-n8n
```

> **Jangan pakai `podman compose up`** bila provider default-nya masih `/usr/libexec/docker/cli-plugins/docker-compose`: perintah itu diteruskan ke Docker daemon (bisa kena rate limit Docker Hub). Pakai `podman-compose` langsung, atau arahkan Podman ke podman-compose:
>
> ```bash
> mkdir -p ~/.config/containers
> printf '[engine]\ncompose_providers=["%s"]\n' "$(command -v podman-compose)" >> ~/.config/containers/containers.conf
> ```

Tunggu sampai muncul `Editor is now accessible`, lalu buka `http://localhost:5678` dan buat akun owner.

Jika pull image gagal dengan `toomanyrequests`, lihat README bagian **Bila image kena rate limit Docker Hub** (login `podman login docker.io`, tarik via Podman, atau salin image dari storage Docker dengan `docker save ... | podman load`).

Saat PostgreSQL pertama kali dibuat, entrypoint-nya otomatis menjalankan file di `sql/` berurutan (schema, fungsi, seed roadmap, lalu `006_roadmap_alignment.sql`). Jika volume `pg_data` sudah ada sebelumnya, file init **tidak** dijalankan ulang — jalankan manual bila perlu:

```bash
make psql
\i /docker-entrypoint-initdb.d/006_roadmap_alignment.sql
```

> Jika database `umkm` sudah dibuat sebelum file `sql/` ditambahkan, jalankan berurutan `001` → `006`:
> ```bash
> for f in 001_schema 002_memory 003_tasks 004_stats 005_seed 006_roadmap_alignment; do
>   podman exec -i umkm-postgres psql -U umkm -d umkm < sql/$f.sql
> done
> ```
>
> Untuk database yang sudah berisi roadmap lama, cukup jalankan `006_roadmap_alignment.sql` (update judul/goal 11 fase, pindahkan task lama ke fase baru, tambah task `UMKM-105`–`UMKM-147`, hitung ulang progress). Aman dijalankan berulang.

Hasil yang diharapkan: `select count(*) from umkm.phases;` = 11, `select count(*) from umkm.tasks;` = 108.

## 2. Import Workflow

### Opsi A — UI (disarankan)

1. Menu **Workflows** → tombol **… / Create Workflow** di kanan atas → **Import from File**.
2. Import kedelapan file di `workflows/` satu per satu.
3. Workflow akan muncul dengan nama `01 - Project Memory API` … `08 - Quota Auto-stop` dalam keadaan **nonaktif**.

### Opsi B — CLI

```bash
make import
# atau: podman exec umkm-n8n n8n import:workflow --separate --input=/workspace/workflows
# lalu: podman restart umkm-n8n
```

Setelah import CLI, buka UI untuk memilih credential pada node Postgres.

## 3. Credential PostgreSQL (wajib untuk workflow 01)

1. **Credentials → Add credential → PostgreSQL**.
2. Isi:
   | Field | Nilai |
   |---|---|
   | Host | `postgres` |
   | Database | `umkm` |
   | User | `umkm` |
   | Password | nilai `POSTGRES_PASSWORD` di `.env` |
   | Port | `5432` |
   | SSL | `disable` (koneksi internal jaringan Podman) |
3. Simpan, misal dengan nama `UMKM Postgres`.
4. Buka workflow **01 - Project Memory API** → node **Postgres Memory** → pilih credential tersebut → **Save**.
5. **Activate** workflow 01.

Uji:

```bash
make test-api
# {"ok":true,...}
```

Jika muncul halaman `Cannot POST /webhook/umkm/api`, berarti workflow 01 belum aktif atau belum selesai restart setelah aktivasi.

## 4. Credential AI (workflow 02, 03, 04)

1. **Credentials → Add credential → OpenAI** (atau provider lain).
2. Buat API key dan tempel di field **API Key**.
3. Buka workflow **02**, klik node **OpenAI Chat Model** yang tergantung di bawah node **AI Tech Lead**, pilih credential → **Save**.
4. Ulangi untuk workflow **03** (di bawah `AI Standup`) dan **04** (di bawah `AI Review Mingguan`).

Provider lain:
- **OpenRouter / DeepSeek / Ollama / Anthropic**: ganti node `OpenAI Chat Model` dengan node model yang sesuai, sambungkan lagi ke port **Chat Model** milik agent, lalu buat credential-nya.
- Nama model default `gpt-4o-mini`; sesuaikan di field **Model**.

### Memakai API / LLM Lokal (OpenAI-compatible)

Jika Anda menjalankan LLM atau API sendiri di host (Ollama, LM Studio, llama.cpp, vLLM, LiteLLM, atau proxy lokal lain), tetap gunakan node **OpenAI Chat Model** dengan syarat endpoint menyediakan `POST /v1/chat/completions`.

1. **Bind server ke interface yang bisa dijangkau container.** `localhost` di dalam container `umkm-n8n` adalah container itu sendiri, bukan host. Dari container ini, `host.containers.internal` mengarah ke host (`192.168.1.26`).
   - Ollama: `OLLAMA_HOST=0.0.0.0:11434 ollama serve`
   - LM Studio: aktifkan *Serve on Local Network* (port default `1234`)
   - llama.cpp: `llama-server --host 0.0.0.0 --port 8080 ...`
   - 9router (default port `20128`, listen `0.0.0.0`): Base URL `http://host.containers.internal:20128/v1`, API key dari dashboard 9router (`http://localhost:20128/dashboard`). Tanpa API key, request dari container akan mendapat `401 Unauthorized`.
   - Jika server hanya listen di `127.0.0.1`, container akan mendapat `connection refused`; restart dengan bind `0.0.0.0` atau alihkan port.
2. **Uji dari dalam container** (image n8n berisi `wget`):
   ```bash
   podman exec umkm-n8n wget -qO- http://host.containers.internal:11434/v1/models
   ```
   Ganti port sesuai server Anda (`11434` Ollama, `1234` LM Studio, `8080` llama.cpp/vLLM). Pastikan output berisi daftar model.
3. **Buat credential OpenAI** di UI n8n:
   - **API Key:** isi token server lokal (bila tidak ada auth, isi string apa saja, mis. `local`).
   - **Base URL:** `http://host.containers.internal:<PORT>/v1` — mis. `http://host.containers.internal:11434/v1`.
   - Jika server butuh header tambahan, aktifkan **Add Custom Header**.
4. **Ubah node model** di workflow 02, 03, 04:
   - Pilih credential lokal tadi.
   - Field **Model**: ganti dari *From List* ke mode **ID**, lalu isi nama model persis seperti di `/v1/models` (mis. `qwen2.5:7b-instruct`, `llama3.1:8b`).
   - Pastikan koneksi `OpenAI Chat Model → AI ...` bertipe **Chat Model** (`ai_languageModel`) tidak terputus.
5. **Uji workflow 02 manual.** Prompt workflow meminta output JSON; pilih model instruct yang cukup besar dan patuh format JSON. Jika output tidak bisa diparse, coba model lain atau naikkan kualitas model.

> Catatan keamanan: bind ke `0.0.0.0` membuat server bisa diakses dari jaringan lokal. Batasi dengan firewall, atau bind ke gateway network Podman (`10.89.0.1`) bila server mendukung opsi host. Untuk reset: jangan pakai `localhost` di credential n8n.

## 5. Uji Manual Sebelum Mengaktifkan Jadwal

| Workflow | Cara uji | Hasil yang diharapkan |
|---|---|---|
| 01 | `make test-api` | `{"ok":true,...}` |
| 05 | Buka → **Execute workflow** | Output `Ringkasan`: `docs_synced > 0`; tabel `umkm.documents` terisi termasuk baseline `docs/00-GOVERNANCE` s.d. `docs/05-DELIVERY` |
| 02 | Buka → **Execute workflow** | Memori `spec` + task `in_progress` + subtask `UMKM-xxx.n`; node **Picu Dev Runner** memicu workflow 06 |
| 03 | Buka → **Execute workflow** | Memori `kind=standup` |
| 04 | Buka → **Execute workflow** | Memori `kind=retro`, fase/task baru |
| 06 | Ikut terpicu oleh 02, atau jalankan manual / POST `/webhook/umkm/dev/run` | `opencode` mengerjakan task; status menjadi `review` atau `blocked`, log `Dev run ...` tersimpan |
| 07 | Kirim `/help`, `/progress`, `/next`, `/roadmap`, `/search <kata>`, `/ask <tanya>` ke bot | Bot membalas sesuai data Project Memory; chat lain ditolak |
| 08 | Aktifkan lalu picu error kuota (mis. credential AI salah) | Event `automation.stopped` tercatat, Telegram peringatan terkirim, workflow 02–07 ter-unpublish; 01 dan 08 tetap aktif |

Workflow 02–07 memakai expression `$env.UMKM_MEMORY_URL`. Pastikan env tersebut ada di container n8n (default compose: `http://localhost:5678/webhook/umkm/api`). Bila instance n8n tidak mengizinkan akses env (`N8N_BLOCK_ENV_ACCESS_IN_NODE=true`), edit URL di node HTTP Request (mis. **Ambil Konteks**, **Tulis ke Memori**) dan isi URL lengkap secara manual.

## 5a. Telegram Bot (workflow 07)

Workflow **07 - Telegram Bot** adalah interaksi dua arah lewat Telegram. Perintah yang didukung:

| Perintah | Aksi |
|---|---|
| `/progress` | Progres proyek: status task, sedang dikerjakan, blocked, selesai 14 hari, standup terakhir |
| `/next` | Task berikutnya (`task.next`) |
| `/roadmap` | Ringkasan fase + progress (`roadmap.get`) |
| `/stats` | Statistik 7 hari terakhir (`stats.get`) |
| `/search <kata kunci>` | Cari memori + dokumen (`memory.search`) |
| `/ask <pertanyaan>` | Tanya AI dengan konteks hasil pencarian memori |
| Teks biasa | Sama dengan `/ask` |
| `/start` | Mulai/lanjutkan loop otonom 02 → 06 (02–06 diaktifkan dulu) |
| `/resume` | Sama dengan `/start`: aktifkan 02–06 lalu mulai loop |
| `/stop` | Hentikan otomasi 02–06; bot, 01, dan 08 tetap aktif |
| `/help` | Bantuan |

Langkah setup:

1. Buat bot lewat **@BotFather** → simpan token.
2. Isi chat ID yang diizinkan di `.env` (boleh beberapa, dipisah koma; chat ID grup biasanya negatif):
   ```dotenv
   TELEGRAM_CHAT_ID=123456789
   ```
   Lalu terapkan ulang: `podman compose up -d`. Tanpa `TELEGRAM_CHAT_ID`, bot menolak semua chat.
3. Di UI n8n: buat credential **Telegram** (Bot Token) — mis. nama `Telegram UMKM`.
4. Buka workflow **07** → node **Telegram Trigger** dan **Balas Telegram** → pilih credential tersebut → **Save**.
5. Node **OpenAI Chat Model** di workflow 07 sudah diarahkan ke credential model yang sama dengan workflow 02–04; ganti bila perlu.
6. **Penting:** Telegram mengirim update lewat webhook, jadi n8n harus bisa diakses publik HTTPS (reverse proxy/Caddy + domain, Cloudflare Tunnel, atau ngrok). Set `WEBHOOK_URL` di `.env` ke URL publik tersebut dan restart stack. Tanpa itu aktivasi Telegram Trigger akan gagal memasang webhook ke Telegram.
7. Aktifkan workflow **07**. Satu bot hanya boleh punya satu Telegram Trigger aktif.
8. Uji dengan mengirim `/help` lalu `/next` ke bot.

Catatan:
- Filter chat/izin dilakukan di node **Parse Pesan**; `TELEGRAM_CHAT_ID` wajib diisi.
- Jika ingin bot menerima chat dari grup, tambahkan chat ID grup (negatif) ke `TELEGRAM_CHAT_ID`.
- Untuk menguji tanpa URL publik, Anda bisa membuat workflow polling `getUpdates` via Schedule Trigger sebagai alternatif (belum disertakan).

## 6. Mengaktifkan Jadwal

Setelah semua uji manual lulus, aktifkan workflow (toggle **Active**) dengan urutan aman:

1. **01 Project Memory API** — wajib selalu aktif.
2. **08 Quota Auto-stop** — aktifkan sebelum otomasi 02–07 agar error handler siap.
3. **05 Docs Sync** — jadwal 1 jam + manual; aman diaktifkan lebih dulu.
4. **03 Standup Per Jam** dan **04 Review Per Jam** — jadwal 1 jam (menit :10 dan :20); butuh credential AI.
5. **06 Dev Runner** — aktifkan sebelum 02; hanya untuk repo tepercaya (menjalankan `opencode` dan mengubah file di repo). Bila tidak ingin implementasi otomatis, biarkan nonaktif dan panggil manual webhook `umkm/dev/run`.
6. **02 Dev Orchestrator** — jadwal 1 jam (menit :00) + webhook `umkm/orchestrate`; membuat plan lalu memicu 06 secara otomatis.
7. **07 Telegram Bot** — butuh URL publik HTTPS (`WEBHOOK_URL`) dan bot token Telegram.

Catatan:
- Semua jadwal memakai zona waktu `Asia/Jakarta` dan interval 1 jam dengan menit berbeda agar panggilan AI tidak bersamaan: **02 = :00, 03 = :10, 04 = :20, 05 = :30** (node `Jadwal 1 Jam` tidak di-disable). Penundaan ini penting untuk kuota/provider dengan batas stream bersamaan.
- Workflow 02 memanggil webhook `06 - Dev Runner` (`responseMode: onReceived`) setelah spec/plan tersimpan; pastikan workflow 06 aktif bila ingin task langsung dikerjakan.
- AI Agent di workflow 02/03/04/07 memiliki retry otomatis (3x, jeda 5 detik) untuk error sementara provider (429/503).
- Bila token/kuota habis, workflow 08 meng-unpublish 02–07. Setelah kredensial/kuota diperbaiki, jalankan `make resume` lalu aktifkan kembali workflow yang diperlukan.
- Workflow 01 dan 08 tetap aktif saat auto-stop agar log dan pemulihan manual bisa berjalan.

## 7. Troubleshooting

| Gejala | Penyebab | Solusi |
|---|---|---|
| `Unrecognized node type: n8n-nodes-base.executeCommand` / error saat Docs Sync | Sejak n8n v2 node Execute Command dinonaktifkan default | Pastikan env `NODES_EXCLUDE=[]` (sudah ada di compose) lalu restart n8n |
| `Cannot POST /webhook/umkm/api` | Workflow 01 nonaktif | Aktifkan workflow 01 |
| Webhook 404 setelah aktivasi | Node Webhook diimpor tanpa `webhookId` | File di repo sudah diperbaiki; import ulang workflow 01 versi terbaru |
| `connect ECONNREFUSED 127.0.0.1:5432` dari node Postgres | Host credential salah | Di dalam jaringan compose gunakan host `postgres`, bukan `localhost` |
| `connect ECONNREFUSED 127.0.0.1:...` pada workflow 02–07 | URL memory internal tidak mengarah ke n8n yang benar | Set `UMKM_MEMORY_URL` ke URL yang bisa dijangkau container (mis. `http://localhost:5678/webhook/umkm/api` di compose ini) |
| `The requested webhook "POST ..." is not registered` | Workflow pemanggil belum aktif, atau path salah | Aktifkan workflow 01; cek path persis `umkm/api` |
| `A Chat Model sub-node must be connected and enabled` | Koneksi model tidak tersambung ke port Chat Model agent | Pastikan node model terhubung ke agent; versi repo sudah benar (`OpenAI Chat Model → AI ...`) |
| Workflow 07 aktif tapi bot tidak merespons | Webhook Telegram tidak terpasang / URL n8n bukan HTTPS publik | Set `WEBHOOK_URL` ke URL publik HTTPS, restart stack, lalu aktifkan ulang workflow 07; cek `getWebhookInfo` ke API Telegram |
| Bot membalas `Chat ini tidak diizinkan` | Chat ID tidak ada di `TELEGRAM_CHAT_ID` | Tambahkan chat ID (pisahkan koma), `podman compose up -d`, lalu kirim ulang pesan |
| Bot membalas `Bot belum dikonfigurasi` | `TELEGRAM_CHAT_ID` kosong di container | Isi di `.env`, `podman compose up -d`, cek `podman exec umkm-n8n printenv TELEGRAM_CHAT_ID` |
| `toomanyrequests: You have reached your unauthenticated pull rate limit` | Kuota pull Docker Hub habis (image n8n/pgvector diambil via Docker/registry mirror) | `podman login docker.io` lalu ulang; atau `docker save <image> \| podman load` bila sudah ada di Docker; lihat README |
| `podman compose up` memakai `docker-compose` | Provider default Podman menunjuk docker-compose | Pakai `podman-compose up -d`, atau set `compose_providers=["/usr/bin/podman-compose"]` di `~/.config/containers/containers.conf` |
| `No active encryption key found` saat import CLI credential | Instance belum pernah start / Env key tidak sama | Jalankan n8n sekali sampai siap, stop, baru import; gunakan `N8N_ENCRYPTION_KEY` yang sama |
| `Postgres 16 is outside the supported range` | n8n 3.6.x lebih cocok PostgreSQL 17+ | Compose sudah memakai `pgvector/pgvector:pg17`. Untuk volume lama, dump/restore ke PG17 |
| Docs Sync tidak menemukan file | `UMKM_REPO_DIR` salah / repo tidak di-mount | Compose me-mount repo ke `/workspace` dan set `UMKM_REPO_DIR=/workspace`; pastikan `docs/*.md` ada |
| Workflow AI berhenti dengan 401 | API key AI salah/kuota habis | Perbarui credential OpenAI lalu uji ulang |
| `$env` undefined | Akses env diblokir | Set `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` atau edit URL node secara manual |

## 8. Menguji Lewat CLI (opsional, untuk developer)

Contoh mengeksekusi workflow manual tanpa UI (butuh akses ke database n8n):

```bash
podman exec umkm-n8n n8n list:workflow
# ambil ID workflow, lalu (port broker dipindah agar tidak bentrok dengan n8n yang sedang jalan):
podman exec -e N8N_RUNNERS_BROKER_PORT=5680 umkm-n8n n8n execute --id=<WORKFLOW_ID>
```

Catatan: workflow 02–07 memanggil workflow 01 lewat HTTP, jadi workflow 01 harus aktif dan `UMKM_MEMORY_URL` harus benar. Workflow 07 tidak bisa diuji lewat `n8n execute` karena berbasis Telegram webhook; uji dengan mengirim pesan ke bot.
