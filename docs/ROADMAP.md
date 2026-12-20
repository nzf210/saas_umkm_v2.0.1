# Roadmap — SaaS UMKM AI
**Versi:** 0.2 | **Status:** Selaras baseline docs v0.1 | **Tanggal:** 19 Desember 2026

> Sumber kebenaran:
> - **Strategi & fase:** [docs/01-ROADMAP/Master-Roadmap.md](01-ROADMAP/Master-Roadmap.md)
> - **Ruang lingkup produk:** [docs/02-PRD/Master-PRD.md](02-PRD/Master-PRD.md)
> - **Backlog epik:** [docs/05-DELIVERY/Delivery-Backlog-Initial.md](05-DELIVERY/Delivery-Backlog-Initial.md)
> - **Dokumen ini:** penjabaran operasional fase menjadi task yang di-seed ke Project Memory (`umkm.phases`, `umkm.tasks`).
>
> Setelah `05 - Docs Sync` berjalan, seluruh isi `docs/` otomatis masuk ke `umkm.documents` dan bisa dicari AI.

## 1. Visi

Membangun All-in-One AI Business Operating System untuk UMKM: platform modular untuk operasional, transaksi, stok, keuangan, SDM, pelanggan, komunikasi, dan keputusan berbasis AI. ERP menjadi fondasi pencatatan dan pengendalian; AI menjadi lapisan kecerdasan dan otomasi yang tunduk pada konteks, izin, dan persetujuan.

## 2. Fase (11 fase, 0–10)

| Fase | Fokus | Goal | Exit gate |
|---|---|---|---|
| 0 | Governance & discovery | Visi, decision register, glossary, persona, dan scope pilot. | MVP dan target pilot disetujui |
| 1 | Core SaaS | Identitas, tenant, organisasi, membership, role, permission, dan audit. | Isolasi tenant/access lulus security tests |
| 2 | Business operations | Katalog, POS online/offline, inventori, purchasing, gudang, dan cabang. | Transaksi dan stok dapat direkonsiliasi; offline recovery teruji |
| 3 | Finance | Kas/bank, AR/AP, double-entry, period close, dan lokalisasi pajak. | Jurnal seimbang, audit dan rekonsiliasi lulus |
| 4 | Customer growth | CRM, promosi, loyalitas, dan kanal pelanggan. | Campaign dan lifecycle terkontrol |
| 5 | People & workflow | HRM, approval engine, dan portal eksternal. | Scope dan approval lintas organisasi teruji |
| 6 | AI & communication | AI gateway, tenant context, tools, approval, WhatsApp, dan usage metering. | AI tidak bypass permission; biaya dan audit tercatat |
| 7 | Industry packs | Pack industri retail, F&B, services, beauty, healthcare admin, automotive, manufacturing, agriculture, hospitality. | Tiap pack punya acceptance suite sendiri |
| 8 | SaaS monetization | Admin pricing, plan, entitlement, add-on, usage billing, referral. | Contract snapshot dan invoice teruji |
| 9 | Ecosystem | API, plugin SDK, marketplace, white-label/reseller. | Sandbox, permission manifest, versioning, review siap |
| 10 | Scale & regionalization | HA/DR, performa, dan country adapters. | SLO, DR, compliance, support, unit economics memenuhi target |

## 3. Urutan Pilot yang Direkomendasikan

1. **Foundation Alpha** — global account, tenant/company/branch/warehouse dasar, membership, role/permission minimum, catalog, audit, onboarding, backup, observability.
2. **Transaction Core** — POS online, offline/PWA, inventory, multi-unit, stock adjustment/transfer approval, PO/receiving, cash management.
3. **Financial Control** — double-entry, AR/AP, cash/bank, inventory accounting, reconciliation, period close, pajak sesuai scope.
4. **Customer & AI Assist** — CRM dasar, Promotion Engine sesuai keputusan, AI read-only/recommendation, WhatsApp path terpilih, usage metering.
5. **Expansion** — HRM bertahap, workflow configurable, industry packs lebih dalam, AI actions dengan approval, referral/add-ons.

## 4. Peta Delivery Backlog (EP) → Fase

| Epic | Workstream | Outcome | Fase utama |
|---|---|---|---|
| EP-001 | Governance | Vision, register, glossary, scope | 0 — Governance & discovery |
| EP-002 | Pilot discovery | Persona, industry, workflow, success metrics | 0 — Governance & discovery |
| EP-003 | Identity | Global account, multi-tenant membership | 1 — Core SaaS |
| EP-004 | Organization | Company, business unit, branch, warehouse | 1 — Core SaaS |
| EP-005 | Authorization | Built-in/custom roles, permission, scopes | 1 — Core SaaS |
| EP-006 | Security/audit | Audit, MFA, session, secrets, security controls | 1 — Core SaaS |
| EP-007 | Catalog | Item/service, variant, unit, price list | 2 — Business operations |
| EP-008 | POS online | Sales transaction and payment records | 2 — Business operations |
| EP-009 | POS offline | Local queue, sync, conflict handling | 2 — Business operations |
| EP-010 | Inventory | Stock ledger, count, transfer, reservation | 2 — Business operations |
| EP-011 | Purchasing | Supplier, PO, receiving | 2 — Business operations |
| EP-012 | Finance | Double-entry, AR/AP, cash/bank, reconciliation | 3 — Finance |
| EP-013 | Tax localization | Indonesia tax scope and reporting | 3 — Finance |
| EP-014 | CRM/promotion | Customer lifecycle and Promotion Engine | 4 — Customer growth |
| EP-015 | Workflow | Configurable approval engine | 5 — People & workflow |
| EP-016 | HRM | Employee, attendance, leave, payroll, recruitment | 5 — People & workflow |
| EP-017 | AI Gateway | Provider routing, tenant context, metering | 6 — AI & communication |
| EP-018 | AI actions | Tool registry, risk policy, approval, audit | 6 — AI & communication |
| EP-019 | WhatsApp | Shared/dedicated number routing, provider adapters | 6 — AI & communication |
| EP-020 | SaaS billing | Plans, entitlements, admin pricing, contract snapshot | 8 — SaaS monetization |
| EP-021 | Referral | Attribution, discount, commission, payout controls | 8 — SaaS monetization |
| EP-022 | Personal Finance | Personal transactions, budgets, reports | 3 — Finance |
| EP-023 | Industry packs | Capability/workflow templates | 7 — Industry packs |
| EP-024 | API/integrations | Versioned APIs, webhooks, partner integration | 9 — Ecosystem |
| EP-025 | Marketplace/white-label | SDK, sandbox, review, reseller hierarchy | 9 — Ecosystem |

## 5. Task per Fase

Semua fase dan task di bawah ini sudah di-seed ke database (`sql/005_seed.sql`). Untuk database lama jalankan `sql/006_roadmap_alignment.sql`. Status aktual selalu bisa dilihat lewat API `roadmap.get`.

### Fase 0 — Governance & discovery

**Goal:** Visi, decision register, glossary, persona, dan scope pilot.

**Exit gate:** MVP dan target pilot disetujui

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-001 | Riset 20 calon pengguna UMKM | research | 1 | ready |
| UMKM-002 | Definisikan persona dan JTBD | research | 1 | ready |
| UMKM-003 | PRD v1 dan scope MVP | docs | 1 | ready |
| UMKM-004 | Arsitektur teknis dan ERD | docs | 2 | backlog |
| UMKM-005 | Setup repo, CI, dan environment dev | chore | 2 | backlog |
| UMKM-006 | Finalisasi keputusan USER-01–06 dan desain ERD/RLS | docs | 1 | ready |
| UMKM-105 | Decision Register, glossary, dan change control | docs | 1 | backlog |
| UMKM-106 | Pilot scope, industri pertama, dan success metrics | research | 1 | backlog |
| UMKM-107 | Ratifikasi open decisions arsitektur | docs | 1 | backlog |

### Fase 1 — Core SaaS

**Goal:** Identitas, tenant, organisasi, membership, role, permission, dan audit.

**Exit gate:** Isolasi tenant/access lulus security tests

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-010 | Autentikasi pengguna | feature | 1 | backlog |
| UMKM-011 | Multi-tenant dan isolasi data | feature | 1 | backlog |
| UMKM-012 | RBAC owner/admin/kasir/gudang | feature | 1 | backlog |
| UMKM-013 | Onboarding tenant dan data demo | feature | 2 | backlog |
| UMKM-016 | Identitas global & membership multi-perusahaan | feature | 1 | backlog |
| UMKM-017 | Custom role & permission granular | feature | 1 | backlog |
| UMKM-018 | Scope akses multi-dimensi | feature | 1 | backlog |
| UMKM-108 | Organization: legal entity, company, business unit, branch, warehouse | feature | 1 | backlog |
| UMKM-109 | Audit trail, MFA, session, dan security baseline | feature | 1 | backlog |
| UMKM-110 | Tenant context propagation & permission cache | feature | 1 | backlog |
| UMKM-111 | Konfigurasi tenant, business type & industry profile | feature | 2 | backlog |

### Fase 2 — Business operations

**Goal:** Katalog, POS online/offline, inventori, purchasing, gudang, dan cabang.

**Exit gate:** Transaksi dan stok dapat direkonsiliasi; offline recovery teruji

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-020 | CRUD produk, kategori, dan varian | feature | 1 | backlog |
| UMKM-021 | Multi-outlet dan gudang | feature | 1 | backlog |
| UMKM-022 | Mutasi stok dan stok opname | feature | 1 | backlog |
| UMKM-023 | Import dan export CSV produk | feature | 2 | backlog |
| UMKM-024 | Alert stok menipis | feature | 2 | backlog |
| UMKM-030 | Layar kasir (cart, diskon, pajak) | feature | 1 | backlog |
| UMKM-031 | Pembayaran tunai dan QRIS | feature | 1 | backlog |
| UMKM-032 | Shift kasir dan cash drawer | feature | 2 | backlog |
| UMKM-033 | Struk digital dan printer thermal | feature | 2 | backlog |
| UMKM-034 | Refund dan void transaksi | feature | 2 | backlog |
| UMKM-112 | POS offline, antrean lokal & sinkronisasi konflik | feature | 1 | backlog |
| UMKM-113 | Purchasing: supplier, PO, receiving & supplier invoice | feature | 1 | backlog |
| UMKM-114 | Multi-unit conversion, batch/lot/expiry/serial | feature | 2 | backlog |
| UMKM-115 | Auto-reorder & AI stock prediction | feature | 2 | backlog |
| UMKM-116 | Reservation, preorder, table/delivery order | feature | 3 | backlog |

### Fase 3 — Finance

**Goal:** Kas/bank, AR/AP, double-entry, period close, dan lokalisasi pajak.

**Exit gate:** Jurnal seimbang, audit dan rekonsiliasi lulus

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-040 | Invoice dan penawaran | feature | 1 | backlog |
| UMKM-041 | Hutang dan piutang | feature | 1 | backlog |
| UMKM-042 | Laporan penjualan dan stok | feature | 1 | backlog |
| UMKM-043 | Export Excel/PDF dan jadwal laporan | feature | 2 | backlog |
| UMKM-044 | Dashboard KPI | feature | 2 | backlog |
| UMKM-053 | Rekonsiliasi pembayaran otomatis | feature | 2 | backlog |
| UMKM-117 | Double-entry ledger, COA & journal | feature | 1 | backlog |
| UMKM-118 | Cash/bank, reconciliation & period close | feature | 1 | backlog |
| UMKM-119 | Tax localization Indonesia | feature | 1 | backlog |
| UMKM-120 | Personal finance (terpisah dari company ledger) | feature | 3 | backlog |
| UMKM-121 | Fixed assets, budgets & cashflow | feature | 3 | backlog |
| UMKM-122 | Inventory costing & valuation | feature | 2 | backlog |

### Fase 4 — Customer growth

**Goal:** CRM, promosi, loyalitas, dan kanal pelanggan.

**Exit gate:** Campaign dan lifecycle terkontrol

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-060 | Landing page, pricing, dan SEO | feature | 1 | backlog |
| UMKM-061 | Onboarding wizard dan panduan | feature | 1 | backlog |
| UMKM-062 | Analytics produk | feature | 2 | backlog |
| UMKM-063 | Beta launch 30 UMKM | chore | 1 | backlog |
| UMKM-123 | CRM: profil pelanggan, segmentasi & lifecycle | feature | 1 | backlog |
| UMKM-124 | Promotion engine: stacking, validity & campaign approval | feature | 1 | backlog |
| UMKM-125 | Loyalty & membership pelanggan | feature | 2 | backlog |
| UMKM-126 | Sales channels & omnichannel | feature | 3 | backlog |

### Fase 5 — People & workflow

**Goal:** HRM, approval engine, dan portal eksternal.

**Exit gate:** Scope dan approval lintas organisasi teruji

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-080 | Definisi & konfigurasi approval workflow | docs | 1 | backlog |
| UMKM-081 | Engine approval & request immutable | feature | 1 | backlog |
| UMKM-082 | Approval inbox, keputusan & riwayat | feature | 1 | backlog |
| UMKM-083 | Delegasi, timeout, eskalasi & notifikasi | feature | 1 | backlog |
| UMKM-084 | Integrasi approval ke transaksi berisiko | feature | 1 | backlog |
| UMKM-085 | Test & hardening approval workflow | test | 1 | backlog |
| UMKM-090 | Data karyawan & riwayat kerja | feature | 1 | backlog |
| UMKM-091 | Struktur organisasi, posisi & lokasi kerja | feature | 1 | backlog |
| UMKM-092 | Kehadiran, shift, cuti, izin & lembur | feature | 1 | backlog |
| UMKM-093 | Payroll Indonesia & payslip | feature | 1 | backlog |
| UMKM-094 | Rekrutmen, onboarding & offboarding | feature | 2 | backlog |
| UMKM-095 | Performa, pelatihan & kompetensi | feature | 2 | backlog |
| UMKM-096 | Employee self-service portal | feature | 2 | backlog |
| UMKM-097 | Keamanan, privasi & laporan HR | feature | 1 | backlog |
| UMKM-100 | Identitas eksternal, undangan & portal grants | feature | 1 | backlog |
| UMKM-101 | Portal supplier/vendor | feature | 2 | backlog |
| UMKM-102 | Portal pelanggan | feature | 2 | backlog |
| UMKM-103 | Portal auditor, franchise & mitra | feature | 2 | backlog |
| UMKM-104 | Keamanan portal eksternal & audit akses | feature | 1 | backlog |

### Fase 6 — AI & communication

**Goal:** AI gateway, tenant context, tools, approval, WhatsApp, dan usage metering.

**Exit gate:** AI tidak bypass permission; biaya dan audit tercatat

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-050 | Notifikasi WhatsApp | feature | 1 | backlog |
| UMKM-127 | AI Gateway multi-provider & routing | feature | 1 | backlog |
| UMKM-128 | Konteks AI terisolasi per tenant & retrieval | feature | 1 | backlog |
| UMKM-129 | Permission-aware AI tools & action approval | feature | 1 | backlog |
| UMKM-130 | AI usage metering, cost control & audit | feature | 1 | backlog |
| UMKM-131 | Unified Inbox & notification engine | feature | 2 | backlog |
| UMKM-132 | WhatsApp routing: nomor pusat/khusus & provider adapter | feature | 1 | backlog |

### Fase 7 — Industry packs

**Goal:** Pack industri retail, F&B, services, beauty, healthcare admin, automotive, manufacturing, agriculture, hospitality.

**Exit gate:** Tiap pack punya acceptance suite sendiri

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-133 | Industry pack framework | feature | 1 | backlog |
| UMKM-134 | Pilot industry pack: retail/F&B | feature | 1 | backlog |
| UMKM-135 | Industry pack acceptance suite & readiness status | test | 1 | backlog |
| UMKM-136 | Additional industry packs | feature | 3 | backlog |

### Fase 8 — SaaS monetization

**Goal:** Admin pricing, plan, entitlement, add-on, usage billing, referral.

**Exit gate:** Contract snapshot dan invoice teruji

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-014 | Billing langganan dan trial | feature | 2 | backlog |
| UMKM-015 | Admin console internal | feature | 3 | backlog |
| UMKM-019 | Entitlement langganan & audit akses | feature | 2 | backlog |
| UMKM-137 | Price catalog admin-configurable & contract snapshot | feature | 1 | backlog |
| UMKM-138 | Add-on, usage metering & usage billing | feature | 1 | backlog |
| UMKM-139 | Referral: attribution, diskon, komisi & anti-fraud | feature | 2 | backlog |
| UMKM-140 | Plan limits & seat counting policy | feature | 2 | backlog |

### Fase 9 — Ecosystem

**Goal:** API, plugin SDK, marketplace, white-label/reseller.

**Exit gate:** Sandbox, permission manifest, versioning, review siap

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-051 | Webhook dan API key publik | feature | 2 | backlog |
| UMKM-052 | Sinkronisasi marketplace (fase 2) | feature | 4 | backlog |
| UMKM-054 | Template otomasi n8n untuk tenant | feature | 3 | backlog |
| UMKM-141 | Public API v1, OpenAPI & versioning | feature | 1 | backlog |
| UMKM-142 | Webhook/event platform & idempotent consumer | feature | 1 | backlog |
| UMKM-143 | Plugin SDK, sandbox & marketplace review | feature | 2 | backlog |
| UMKM-144 | White-label & reseller hierarchy | feature | 3 | backlog |

### Fase 10 — Scale & regionalization

**Goal:** HA/DR, performa, dan country adapters.

**Exit gate:** SLO, DR, compliance, support, unit economics memenuhi target

| Key | Task | Tipe | Prioritas | Status |
|---|---|---|---|---|
| UMKM-064 | Hardening keamanan dan backup | chore | 1 | backlog |
| UMKM-070 | Observability | chore | 2 | backlog |
| UMKM-071 | Performa dan caching | chore | 2 | backlog |
| UMKM-072 | PWA dan mobile app | feature | 3 | backlog |
| UMKM-073 | Multi-bahasa dan multi-currency | feature | 3 | backlog |
| UMKM-074 | Kepatuhan dan keamanan data | docs | 3 | backlog |
| UMKM-145 | HA/DR, failover & backup/PITR drill | feature | 1 | backlog |
| UMKM-146 | SLO, capacity planning & unit economics | chore | 1 | backlog |
| UMKM-147 | Country adapters & regional expansion readiness | feature | 3 | backlog |

## 6. Timeline

Timeline dan tanggal rilis **belum ditetapkan**. Jangan mengunci tanggal sebelum estimasi engineering, kapasitas tim, dan dependency tervalidasi (lihat Master-Roadmap §Governance). Setiap fase harus memiliki owner, scope baseline, risiko, acceptance criteria, migration/rollback, security review, backup/restore, observability, dan support readiness.

## 7. KPI Keberhasilan

| Metrik | Target awal (baseline, divalidasi saat pilot) |
|---|---|
| Tenant beta aktif | 30 dalam 60 hari setelah launch |
| Waktu onboarding sampai transaksi pertama | < 15 menit |
| Akurasi stok setelah opname | > 99% |
| Selisih kas shift | < 0,5% omzet |
| Retensi tenant setelah trial 14 hari | > 35% |
| p95 response API | < 300 ms |
| Nilai AI & biaya per hasil | Diukur per tenant/model |

## 8. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Scope terlalu luas | Tinggi | Exit gate per fase, industry pack bertahap, review roadmap mingguan |
| Kompleksitas multi-entity | Tinggi | Model ownership vs access dipisah, test isolasi lintas scope |
| Offline conflict | Tinggi | Client ID stabil, idempotensi, exception queue, uji recovery |
| Provider WhatsApp berbeda | Sedang | Capability matrix per provider, adapter terpisah |
| AI action safety | Tinggi | Permission-aware tools, risk level, approval, audit, revalidasi saat eksekusi |
| Pajak/payroll | Tinggi | Aturan berversi per yurisdiksi, verifikasi, approval finalisasi |
| Biaya AI/messaging/storage/support | Tinggi | Usage metering, budget, unit economics, auto-stop kuota |
| Plugin attack surface | Tinggi | Manifest permission, sandbox, review/revoke, supply-chain controls |

## 9. Cara Roadmap Ini Dipakai Otomasi

- `02 - Dev Orchestrator` mengambil task berikutnya, membuat spec, dan menandai `in_progress`.
- `03 - Daily Standup` dan `04 - Weekly Review` meringkas progres dari statistik memori.
- `05 - Docs Sync` menyalin seluruh `README.md` dan `docs/**/*.md` ke `umkm.documents`.
- Semua perubahan bisa diaudit lewat tabel `umkm.events` dan `umkm.memories`.

## 10. Change Control

Keputusan baru harus punya ID, tanggal, owner, alasan, dampak, dan status (PROPOSED/CONFIRMED/FINAL/SUPERSEDED/REJECTED/OPEN) di [00-GOVERNANCE/Decision-Register.md](00-GOVERNANCE/Decision-Register.md). Perubahan fase/task dilakukan lewat `05_seed.sql` (fresh) dan `06_roadmap_alignment.sql` (existing) agar konsisten dengan dokumentasi.
