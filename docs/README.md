# SaaS UMKM — Dokumentasi

**Versi:** 0.2 | **Status:** Baseline + rencana delivery | **Tanggal:** 19 Desember 2026

Indeks seluruh dokumentasi proyek **SaaS UMKM AI**. Dokumen dibagi menjadi dua lapis:

1. **Baseline strategis** (`00-GOVERNANCE` s.d. `05-DELIVERY`) — keputusan produk, roadmap fase, PRD, framework spesifikasi, arsitektur teknis, dan backlog epik.
2. **Dokumen operasional & otomasi** — penjabaran task ke Project Memory, blueprint tambahan, arsitektur otomasi n8n, API, dan panduan import.

## 1. Baseline strategis

| Dokumen | Isi | Status |
|---|---|---|
| [00-GOVERNANCE/Product-Vision.md](00-GOVERNANCE/Product-Vision.md) | Visi, pasar, prinsip produk, model bisnis, ukuran keberhasilan, batasan | Draft untuk validasi |
| [00-GOVERNANCE/Decision-Register.md](00-GOVERNANCE/Decision-Register.md) | Register keputusan produk, operasional, organisasi, dan teknis (TECH-01–56) + open decisions (17 tersisa setelah USER-07–18 menutup 6 item) | Konsolidasi awal |
| [01-ROADMAP/Master-Roadmap.md](01-ROADMAP/Master-Roadmap.md) | Strategi, 11 fase (0–10), exit gate, urutan pilot, dependency | Draft rekomendasi |
| [02-PRD/Master-PRD.md](02-PRD/Master-PRD.md) | Masalah, tujuan, persona, scope fungsional 6.1–6.14, NFR, acceptance, risiko | Draft baseline |
| [02-PRD/MVP-PRD.md](02-PRD/MVP-PRD.md) | PRD MVP ringkas: masalah, solusi, fitur MVP terkunci, non-goals, kriteria rilis | v1.0, menunggu approval |
| [03-DETAILED-SPECIFICATION/Specification-Framework.md](03-DETAILED-SPECIFICATION/Specification-Framework.md) | Template spesifikasi wajib, konvensi ID, domain model konseptual, checklist API/security/testing | Framework konseptual |
| [03-DETAILED-SPECIFICATION/Workflow-Approval.md](03-DETAILED-SPECIFICATION/Workflow-Approval.md) | Spesifikasi detail approval workflow (UMKM-080): versi & effective date, kriteria, pola sequential/parallel/quorum, delegasi, eskalasi, audit versi lama | Draft untuk review |
| [04-TECHNICAL-ARCHITECTURE/Architecture-Baseline.md](04-TECHNICAL-ARCHITECTURE/Architecture-Baseline.md) | Arsitektur logis, bounded context, tenant context, AI control plane, offline POS, security, data rules | Konseptual |
| [04-TECHNICAL-ARCHITECTURE/Identity-ERD-RLS.md](04-TECHNICAL-ARCHITECTURE/Identity-ERD-RLS.md) | 12 keputusan USER-07–USER-18, ERD identity/membership/approval/HRM/portal, strategi RLS, kontrak API v1 | FINAL (default), menunggu ratifikasi |
| [04-TECHNICAL-ARCHITECTURE/Multi-tenancy.md](04-TECHNICAL-ARCHITECTURE/Multi-tenancy.md) | Implementasi strategi tenant (UMKM-011): tenant_id di tabel bisnis, guard aplikasi, RLS + GUC, test isolasi | Implementasi fase 1 |
| [05-DELIVERY/Delivery-Backlog-Initial.md](05-DELIVERY/Delivery-Backlog-Initial.md) | Epic EP-001–EP-025, Definition of Ready/Done | Epic awal, belum diestimasi |

## 2. Dokumen operasional & otomasi

| Dokumen | Isi |
|---|---|
| [ROADMAP.md](ROADMAP.md) | Penjabaran 11 fase Master-Roadmap menjadi 108 task di Project Memory (`UMKM-001`–`UMKM-147`), peta EP → fase, KPI, risiko, change control |
| [SaaS_UMKM_Blueprint.md](SaaS_UMKM_Blueprint.md) | Addendum final USER-01–USER-06: identitas global, membership, role/permission granular, scope, HRM, approval workflow, portal eksternal |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Arsitektur otomasi pengembangan (n8n + Project Memory), alur workflow, keamanan, isolasi data |
| [PROJECT_MEMORY.md](PROJECT_MEMORY.md) | Konvensi memori, key task, status, query SQL, maintenance |
| [API.md](API.md) | 13 action Project Memory API + contoh `curl` |
| [IMPORT_N8N.md](IMPORT_N8N.md) | Panduan import 8 workflow, credential, uji manual, troubleshooting |
| [ONBOARDING_RUNBOOK.md](ONBOARDING_RUNBOOK.md) | Runbook onboarding manual UMKM end-to-end: import produk, set outlet, latihan kasir, verifikasi transaksi, laporan |

## 3. Urutan baca yang disarankan

1. **Produk & arah:** `Product-Vision.md` → `Decision-Register.md` → `Master-Roadmap.md`.
2. **Ruang lingkup:** `Master-PRD.md` → `Specification-Framework.md` → `Architecture-Baseline.md`.
3. **Delivery:** `Delivery-Backlog-Initial.md` → `ROADMAP.md` (task yang sudah di-seed).
4. **Otomasi:** `ARCHITECTURE.md` → `PROJECT_MEMORY.md` → `API.md` → `IMPORT_N8N.md`.

## 4. Hierarki sumber kebenaran

Bila ada dua dokumen berbeda, urutan rujukan:

| Topik | Sumber kebenaran |
|---|---|
| Visi, prinsip, batasan produk | `00-GOVERNANCE/Product-Vision.md` |
| Keputusan & open decisions | `00-GOVERNANCE/Decision-Register.md` |
| ERD, RLS, kontrak API, keputusan USER-07–18 | `04-TECHNICAL-ARCHITECTURE/Identity-ERD-RLS.md` |
| Fase strategis, exit gate, urutan pilot | `01-ROADMAP/Master-Roadmap.md` |
| Scope fungsional & acceptance lintas modul | `02-PRD/Master-PRD.md` |
| Scope MVP & non-goals rilis pertama | `02-PRD/MVP-PRD.md` |
| Template & ID spesifikasi modul | `03-DETAILED-SPECIFICATION/Specification-Framework.md` |
| Arsitektur produk | `04-TECHNICAL-ARCHITECTURE/Architecture-Baseline.md` |
| Epic & Definition of Ready/Done | `05-DELIVERY/Delivery-Backlog-Initial.md` |
| Task operasional di database | `ROADMAP.md` + `sql/005_seed.sql` + `sql/006_roadmap_alignment.sql` |
| Perilaku otomasi n8n | `tools/*.mjs` (sumber) → `workflows/*.json` (hasil generate) |
| Addendum USER-01–06 | `SaaS_UMKM_Blueprint.md` |

Status seluruh paket baseline: **draft baseline**. Keputusan final, rekomendasi, dan hal terbuka dipisahkan. Bukan seluruh spesifikasi implementasi final.

## 5. Status & change control

- Keputusan baru wajib punya ID, tanggal, owner, alasan, dampak, dan status (`PROPOSED`/`CONFIRMED`/`FINAL`/`SUPERSEDED`/`REJECTED`/`OPEN`) di `Decision-Register.md`.
- Keputusan lama tidak dihapus; tandai `SUPERSEDED` dan tautkan penggantinya.
- Perubahan fase/task dilakukan lewat `sql/005_seed.sql` (fresh install) dan `sql/006_roadmap_alignment.sql` (database existing), lalu sinkronkan `ROADMAP.md`.
- 12 open decisions blueprint di `SaaS_UMKM_Blueprint.md` ditutup oleh USER-07–USER-18 (`Identity-ERD-RLS.md`); 17 open decisions lain di `Decision-Register.md` masih terbuka.

## 6. Sinkronisasi ke Project Memory

Workflow `05 - Docs Sync` membaca `README.md` dan seluruh `docs/**/*.md`, lalu menyimpannya ke `umkm.documents` agar bisa dicari AI (`memory.search`).

- File biner di `docs/` (mis. `SIPD-Assistant-*.xpi`, `*.zip`) **tidak** ikut tersinkron karena bukan Markdown, tetapi sebaiknya dipindahkan ke luar `docs/` karena bukan bagian dari dokumentasi SaaS UMKM.
- Jangan menaruh secret (password, token, API key) di file Markdown mana pun karena isinya disalin ke database.
