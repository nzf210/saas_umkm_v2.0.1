# Workflow & Approval Engine — Detailed Specification
**Versi:** 0.1 | **Status:** Draft untuk review (UMKM-080) | **Tanggal:** 20 Desember 2026
**Trace:** `Master-PRD.md` §6.3, `SaaS_UMKM_Blueprint.md` §6, `Identity-ERD-RLS.md` §2.3 & USER-15, `Decision-Register.md` USER-05/USER-15, `Specification-Framework.md` §3–§4.
**Scope:** definisi dan konfigurasi workflow approval. Eksekusi engine, inbox, dan integrasi transaksi berisiko ada di task UMKM-081–085.

## 1. Purpose
Approval bersama lintas modul (sales, purchasing, inventory, finance, HRM, promosi, administrasi) yang dapat dikonfigurasi per tenant tanpa deploy ulang: versi berversi, kriteria seleksi, pola persetujuan, delegasi, dan eskalasi. Definisi lama tidak pernah hilang agar keputusan lama tetap dapat diaudit.

## 2. Actors & journeys
- **Tenant admin / workflow configurator** (`workflow.configure`): membuat definisi, menyusun versi, mengaktifkan/menghentikan versi, mengatur delegasi dan kebijakan eskalasi.
- **Requester**: mengajukan transaksi; sistem memilih versi aktif yang cocok.
- **Approver**: menyetujui/menolak/mengembalikan/mendelegasikan pada langkahnya.
- **Delegator/delegate**: mengalihkan hak approval sementara dengan batas waktu dan scope.
- **Auditor** (`workflow.view` + `audit.view`): membaca versi lama, keputusan, delegasi, dan eskalasi.

Journey konfigurasi: buat definisi → susun versi draft (kriteria, pola, langkah) → preview kecocokan → aktifkan dengan `effective_from` → versi lama otomatis `retired` saat versi baru berlaku, tetap tersimpan.

## 3. Functional requirements
- `WF-FR-010` **Versi & effective date.** Setiap definisi punya satu atau banyak versi immutable setelah aktif. Versi membawa `version` (int naik monoton), `effective_from`, dan `effective_to` (nullable, diturunkan saat versi pengganti diaktifkan). Hanya satu versi aktif per definisi pada satu waktu.
- `WF-FR-011` **Kriteria seleksi.** Versi mendefinisikan kondisi pencocokan: `transaction_type`, batas `amount_min`/`amount_max` (inklusif bawah, eksklusif atas), `currency`, `scope` (tenant/company/business_unit/branch/warehouse/department + `include_children`), role/permission requester, dan `risk_level`.
- `WF-FR-012` **Pola persetujuan.** `sequential` (langkah berurutan), `parallel` (semua approver satu langkah bersamaan), `quorum` (cukup N persetujuan pada langkah; `quorum` wajib diisi dan ≤ jumlah approver langkah).
- `WF-FR-013` **Delegasi.** Delegasi berbatas waktu (`valid_from`–`valid_to`), berbatas scope, beralasan, dan tercatat. Delegasi tidak boleh menambah hak melebihi yang dimiliki delegator.
- `WF-FR-014` **Eskalasi.** Tiap langkah punya `timeout_hours` (default 48) dan strategi `level_up | skip | block`. Timeout memicu eskalasi satu level role di atas approver, dicatat sebagai event audit; `admin` boleh emergency override dengan audit wajib.
- `WF-FR-015` **Audit versi lama.** Versi `retired` tidak pernah dihapus atau diedit. Instance approval menyimpan `version_id` dan snapshot aturan yang dipakai, sehingga perubahan definisi tidak mengubah approval berjalan atau riwayat.

## 4. Business rules & invariants
- `WF-BR-001` Versi yang sudah `active`/`retired` immutable; perubahan = versi baru (clone dari draft).
- `WF-BR-002` Rentang `effective_from` antar versi satu definisi tidak boleh tumpang tindih. Submit memilih versi dengan `effective_from <= now < effective_to` (atau `effective_to` null).
- `WF-BR-003` Perbandingan nominal hanya dalam mata uang yang sama. `currency` berbeda tanpa kebijakan konversi eksplisit → transaksi tidak cocok (tidak ada konversi diam-diam).
- `WF-BR-004` Definisi tanpa versi aktif tidak memblokir transaksi secara diam-diam: sistem mencatat `workflow.unmatched` dan memakai kebijakan default tenant (default: wajib approval manual admin).
- `WF-BR-005` `risk_level=high` mewajibkan separation of duties: requester tidak boleh menjadi approver, langsung maupun lewat delegasi.
- `WF-BR-006` `quorum` hanya valid untuk pola `quorum`; `quorum >= 1` dan `<=` jumlah approver unik langkah.
- `WF-BR-007` Delegasi tidak boleh berantai (delegate tidak boleh mendelegasikan ulang) dan tidak boleh melebihi `valid_to` delegasi asal.
- `WF-BR-008` Eskalasi maksimal satu tingkat per timeout, berhenti di langkah `level_up` tertinggi; `block` menghentikan instance dengan status `blocked`, bukan auto-approve.
- `WF-BR-009` Emergency override hanya role `admin`, wajib `reason`, dan selalu menghasilkan audit event + notifikasi.
- `WF-BR-010` Semua evaluasi kriteria berjalan server-side dengan tenant context eksplisit.

## 5. Entities & lifecycle
Mengacu `Identity-ERD-RLS.md` §2.3, ditambah tabel pendukung:

| Entitas | Peran | Field kunci |
|---|---|---|
| `workflow_definitions` | identitas workflow per tenant | `tenant_id`, `transaction_type`, `status` (`draft|active|retired`) |
| `workflow_versions` | versi & aturan | `definition_id`, `version`, `conditions` (jsonb), `pattern`, `quorum`, `risk_level`, `effective_from`, `effective_to`, `status` (`draft|active|retired`) |
| `workflow_steps` | langkah approval | `version_id`, `step_order`, `role_id`, `approver_scope`, `timeout_hours`, `escalation` |
| `approval_rules` | aturan tambahan per versi (SoD, quorum per langkah, kebijakan timeout) | `version_id`, `rule_type`, `value` |
| `delegations` | delegasi approval | `tenant_id`, `from_membership_id`, `to_membership_id`, `scope_type`, `scope_id`, `valid_from`, `valid_to`, `reason`, `status` |
| `escalation_policies` | kebijakan eskalasi per tenant/definisi | `tenant_id`, `definition_id` (nullable), `strategy`, `timeout_hours`, `max_levels` |
| `approval_instances` | instance request (dibuat UMKM-081) | `version_id` (pin), `version_snapshot` (jsonb), `entity_type`, `entity_id`, `entity_hash`, `status`, `requested_by` |
| `approval_decisions` | keputusan (UMKM-082) | `instance_id`, `step_order`, `approver_id`, `decision`, `comments`, `decided_at` |

Lifecycle versi: `draft` → `active` (setelah validasi & `effective_from`) → `retired` (saat versi berikutnya aktif atau definisi dihentikan). Definisi: `draft` → `active` → `retired`. Entitas approval transaksional (`approval_instances`, `approval_decisions`) append-only dan disimpan sesuai retensi finansial/audit (USER-18: 7 tahun untuk data finansial/pajak).

## 6. API & events
REST `/api/v1`, tenant context dari session:
- `GET/POST /api/v1/tenants/{tenant_id}/workflows`
- `GET/POST /api/v1/workflows/{workflow_id}/versions`
- `PATCH /api/v1/workflows/{workflow_id}/versions/{version_id}` (hanya `draft`)
- `POST /api/v1/workflows/{workflow_id}/versions/{version_id}/activate`
- `POST /api/v1/workflows/{workflow_id}/versions/{version_id}/retire`
- `POST /api/v1/workflows/{workflow_id}/preview` (dry-run kecocokan kriteria)
- `GET/POST /api/v1/tenants/{tenant_id}/delegations`, `PATCH /api/v1/delegations/{id}` (revoke)
- `GET/PUT /api/v1/tenants/{tenant_id}/escalation-policy`

Event: `workflow.version.activated`, `workflow.version.retired`, `workflow.unmatched`, `delegation.created`, `delegation.revoked`, `approval.escalated`, `approval.override`. Semua event masuk `audit_events` dengan actor, tenant, correlation ID, dan payload before/after.

## 7. UI states
Daftar definisi (draft/active/retired); editor versi dengan tab kriteria, pola, langkah, kebijakan; preview kecocokan; banner versi aktif & tanggal berlaku; konfirmasi saat mengaktifkan versi baru (menampilkan versi yang akan di-retire); halaman delegasi (aktif, akan datang, kedaluwarsa); halaman eskalasi. Error state: validasi kriteria, bentrok rentang effective date, quorum tidak valid, delegasi melampaui hak.

## 8. Permissions & scopes
- `workflow.view` — baca definisi, versi, delegasi, riwayat.
- `workflow.configure` — buat/ubah versi draft, aktifkan/retire, atur eskalasi.
- `workflow.delegate` — membuat/mencabut delegasi miliknya.
- `<resource>.approve` — bertindak sebagai approver (dievaluasi bersama scope).
- Konfigurasi dibatasi scope assignment (company/branch/warehouse/department); deny-by-default; UI hiding bukan kontrol keamanan.

## 9. Approval (meta)
Perubahan konfigurasi workflow yang menaikkan otoritas (mis. menurunkan quorum, menambah role approver, memperpanjang delegasi) adalah transaksi berisiko dan wajib approval `workflow.configure.approve` atau admin tenant sesuai `approval_rules`. AI hanya boleh menyiapkan draft, bukan mengaktifkan.

## 10. Audit
Audit wajib untuk: aktivasi/retire versi, perubahan kriteria/langkah, pembuatan/pencabutan delegasi, timeout & eskalasi, emergency override, dan keputusan approver. Audit menyimpan versi yang dipakai, actor, waktu, komentar, dan konteks. Versi lama dapat dibaca auditor kapan pun (acceptance UMKM-080).

## 11. Offline behavior
Keputusan approval dan konfigurasi workflow hanya online (butuh otorisasi server-side). POS offline boleh membuat request pending lokal, tetapi submit approval dan keputusan menunggu sinkronisasi; tidak ada auto-approve offline.

## 12. Security & privacy
Isolasi tenant di DB (RLS), cache, dan audit; delegasi divalidasi ulang terhadap hak delegator saat keputusan; SoD ditegakkan server-side; tidak ada kebocoran definisi lintas tenant; konfigurasi tidak menyimpan secret.

## 13. Observability
Metrik: jumlah instance per status, waktu tunggu per langkah, rasio timeout/eskalasi, jumlah unmatched, jumlah override. Log terstruktur dengan `correlation_id` dan `tenant_id`.

## 14. Tests & acceptance
| Acceptance criteria task | Verifikasi |
|---|---|
| Versi & effective date | `WF-FR-010`, `WF-BR-002`; unit test pemilihan versi pada batas tanggal dan penolakan rentang tumpang tindih |
| Kriteria tipe transaksi, nominal/mata uang, scope, role, risiko | `WF-FR-011`, `WF-BR-003`; matriks test kecocokan (termasuk currency mismatch) |
| Pola sequential/parallel/quorum, delegasi, eskalasi | `WF-FR-012`–`014`, `WF-BR-006`–`008`; test quorum invalid, delegasi berantai ditolak, timeout → eskalasi |
| Versi lama tetap dapat diaudit | `WF-FR-015`, `WF-BR-001`; test edit versi active/retired ditolak, instance tetap memakai snapshot |

Implementasi engine penuh diuji di UMKM-085 (matrix amount/role/scope, SoD, versi immutable, delegasi, timeout, eskalasi, audit trail).

## 15. Migration / rollout / rollback
Migrasi tabel baru tenant-scoped dengan `tenant_id` + RLS policy tenant isolation. Rollout bertahap: seed definisi default (sequential, timeout 48 jam, eskalasi `level_up`, SoD high-risk) sesuai USER-15; tenant boleh override lewat versi baru. Rollback: nonaktifkan versi baru dan aktifkan kembali versi sebelumnya (versi lama tetap utuh), tanpa menghapus data.

## 16. Dependencies, risks, open decisions
Dependensi: authorization engine & scope (TECH-34), RLS tenant context (TECH-35), audit log, notifikasi (UMKM-083), engine immutable (UMKM-081).
Risiko: konfigurasi terlalu kompleks untuk UMKM kecil (mitigasi: template default per industri), deadlock approver saat quorum, delegasi menyalahgunakan wewenang (mitigasi: validasi ulang + audit), versi aktif tanpa approver.
Open decisions: kebijakan konversi mata uang saat currency mismatch; batas maksimum langkah/versi; apakah delegasi boleh lintas company; SLA notifikasi eskalasi.
