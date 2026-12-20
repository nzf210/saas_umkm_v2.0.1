# Project Memory API

Semua aksi lewat satu endpoint:

```
POST {N8N_URL}/webhook/umkm/api
Content-Type: application/json

{ "action": "...", "project": "saas-umkm", ... }
```

- `project` default `saas-umkm`.
- Workflow `01 - Project Memory API` harus **aktif**.
- Untuk uji dari UI n8n, gunakan URL test (`/webhook-test/umkm/api`) saat menekan *Listen for test event*.

## Ringkasan Action

| Action | Fungsi SQL | Kegunaan |
|---|---|---|
| `health` | `api_health` | Cek koneksi |
| `memory.save` | `api_save_memory` | Simpan memori |
| `memory.search` | `api_search_memory` | Cari memori + dokumen |
| `task.next` | `api_next_task` | Ambil task berikutnya |
| `task.create` | `api_create_task` | Buat/upsert task |
| `task.update` | `api_update_task` | Update status/hasil task |
| `task.list` | `api_list_tasks` | Daftar task dengan filter |
| `phase.update` | `api_update_phase` | Update fase roadmap |
| `roadmap.get` | `api_roadmap` | Roadmap lengkap + task |
| `doc.save` | `api_save_document` | Simpan/upsert dokumen |
| `stats.get` | `api_stats` | Statistik untuk standup/review |
| `context.get` | `api_context` | Konteks siap pakai untuk AI |
| `event.log` | `api_log_event` | Catat event audit |

---

## health

```bash
curl -s -X POST http://localhost:5678/webhook/umkm/api \
  -H 'content-type: application/json' \
  -d '{"action":"health"}'
```

## memory.save

| Field | Wajib | Keterangan |
|---|---|---|
| `kind` | tidak | `decision`, `spec`, `note`, `log`, `standup`, `retro`, `insight` (default `note`) |
| `title` | tidak | Judul singkat |
| `content` | ya | Isi memori (teks/markdown) |
| `tags` | tidak | Array string |
| `task_key` | tidak | Kaitkan ke task, mis. `UMKM-001` |
| `source` | tidak | Asal, mis. `n8n:dev-orchestrator` |
| `metadata` | tidak | Objek bebas |

```bash
curl -s -X POST http://localhost:5678/webhook/umkm/api \
  -H 'content-type: application/json' \
  -d '{
    "action": "memory.save",
    "kind": "decision",
    "title": "Pakai Midtrans untuk QRIS",
    "content": "Dipilih karena dukungan QRIS dinamis dan webhook idempoten.",
    "tags": ["pembayaran", "keputusan"]
  }'
```

Respons: `{ "ok": true, "memory_id": 12, "project_id": "..." }`

## memory.search

| Field | Wajib | Keterangan |
|---|---|---|
| `query` | ya | Kata kunci; mendukung sintaks websearch (`invoice bayar`, `-draft`) |
| `kinds` | tidak | Batasi jenis memori |
| `limit` | tidak | 1–50, default 8 |

Mencari di `umkm.memories` **dan** `umkm.documents`.

```bash
curl -s -X POST http://localhost:5678/webhook/umkm/api \
  -H 'content-type: application/json' \
  -d '{"action":"memory.search","query":"invoice piutang","limit":5}'
```

## task.next

```bash
curl -s -X POST http://localhost:5678/webhook/umkm/api \
  -H 'content-type: application/json' \
  -d '{"action":"task.next"}'
```

Respons berisi `task` (atau `null`) dan `open_counts` per status. Urutan: `in_progress` → `ready` → `backlog`, lalu prioritas dan id.

## task.create

| Field | Wajib | Keterangan |
|---|---|---|
| `key` | tidak | Unik per proyek; jika kosong dibuat `TASK-<seq>` |
| `title` | ya | Judul task |
| `description` | tidak | Detail |
| `phase_id` / `phase_seq` | tidak | Kaitkan ke fase |
| `type` | tidak | `feature`, `bug`, `chore`, `research`, `docs`, `test`, `spike` |
| `priority` | tidak | 1 (tertinggi) – 5, default 3 |
| `status` | tidak | Default `backlog` |
| `estimate_hours` | tidak | Angka |
| `assignee` | tidak | Nama |
| `acceptance_criteria` | tidak | Array string |

Idempoten berdasarkan `(project, key)`: jika sudah ada, tidak diubah dan `created=false`.

## task.update

Cari berdasarkan `key` atau `id`. Field yang tidak dikirim tidak diubah. Progress fase dihitung ulang otomatis.

```bash
curl -s -X POST http://localhost:5678/webhook/umkm/api \
  -H 'content-type: application/json' \
  -d '{
    "action": "task.update",
    "key": "UMKM-001",
    "status": "done",
    "result": { "catatan": "20 wawancara selesai", "link": "docs/riset.md" }
  }'
```

Status valid: `backlog`, `ready`, `in_progress`, `review`, `done`, `blocked`, `cancelled`.

## task.list

Filter: `statuses` (array), `phase_seq`, `limit` (default 50).

```bash
curl -s -X POST http://localhost:5678/webhook/umkm/api \
  -H 'content-type: application/json' \
  -d '{"action":"task.list","statuses":["blocked","review"]}'
```

## phase.update

Berdasarkan `phase_seq` atau `id`. Field opsional: `title`, `goal`, `status`, `progress` (0–100), `starts_on`, `ends_on`.

Status fase: `planned`, `active`, `done`, `blocked`, `paused`.

## roadmap.get

Mengembalikan proyek, semua fase, task per fase, dan statistik ringkas.

## doc.save

| Field | Wajib | Keterangan |
|---|---|---|
| `path` | ya | Path relatif, mis. `docs/ROADMAP.md` |
| `title` | tidak | Judul dokumen |
| `content` | ya | Isi markdown |

Upsert berdasarkan `(project, path)`; hash isi disimpan.

## stats.get

| Field | Keterangan |
|---|---|
| `window_days` | 1–90, default 1 |

Berisi: `tasks_by_status`, `phases`, `done_in_window`, `in_progress`, `blocked`, `next_tasks`, `recent_memories`, `last_standup`, `last_retro`.

## context.get

Konteks ringkas untuk AI: proyek, `next_task`, ringkasan fase, 8 memori terbaru, 5 keputusan terakhir, daftar dokumen.

## event.log

```json
{ "action": "event.log", "type": "deploy.done", "payload": { "version": "1.2.0" } }
```
