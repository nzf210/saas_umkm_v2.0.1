# Identity, ERD, RLS & API Contract — SaaS UMKM AI
**Versi:** 1.0 | **Tanggal:** 2026-12-19 | **Owner:** founder + ratifikasi review mingguan
**Sumber:** `SaaS_UMKM_Blueprint.md` §11 (12 open decisions), `Decision-Register.md` change control, `Architecture-Baseline.md`

Dokumen ini menutup 12 open decisions blueprint USER-01–06 dan menetapkan ERD, strategi RLS, serta kontrak API awal. Keputusan bertstatus `FINAL (default)` artinya: dipakai sebagai dasar desain dan implementasi; tetap bisa direvisi lewat change control tanpa menghapus riwayat.

## 1. Keputusan (12 open decisions ditutup)

| ID | Keputusan | Pilihan final | Status |
|---|---|---|---|
| USER-07 | Pembuatan tenant | Self-service onboarding: pengguna terdaftar dapat membuat tenant baru dan menjadi tenant owner; bergabung ke tenant lain hanya lewat undangan | FINAL (default) |
| USER-08 | Pemilik billing | Tenant owner, owner legal-entity (company), dan billing owner boleh orang berbeda; v1 default satu orang, pemisahan via penetapan role `billing_admin` | FINAL (default) |
| USER-09 | Katalog built-in role | `owner, admin, manager, finance, cashier, warehouse, hr, employee` + role portal eksternal per tipe pihak. Built-in role dilindungi: tidak bisa dihapus, permission set tidak bisa diubah tenant; boleh di-clone menjadi custom role | FINAL (default) |
| USER-10 | Kebijakan custom role | Custom role boleh di-clone per company; dapat dipakai lintas company dalam satu tenant (dibuat per tenant, di-assign per company); tidak ada ekspor/impor lintas tenant di v1. Custom role tidak boleh melebihi otoritas pembuatnya | FINAL (default) |
| USER-11 | Penamaan permission & warisan scope | Permission: `<resource>.<action>` lowercase snake_case, action dari verb tetap: `view, create, update, delete, approve, export, configure, execute`. Scope qualifier bukan bagian nama permission. Warisan scope eksplisit: assignment boleh menandai `include_children=true` (company→business_unit→branch); warehouse dan department tidak pernah diwarisi implisit | FINAL (default) |
| USER-12 | Hitungan seat | Seat berlangganan = jumlah `tenant_memberships` aktif ber-role (bukan employee tanpa login). Employee tanpa akun tidak dihitung. Akun portal eksternal dihitung terpisah sebagai add-on metered | FINAL (default) |
| USER-13 | Cakupan payroll rilis Indonesia | PPh 21 (metode TER), BPJS Kesehatan, BPJS Ketenagakerjaan, THR, payslip PDF; ekspor laporan pajak. Integrasi e-filing/e-billing bukan v1 (adapter menyusul per yurisdiksi, aturan lokal versioned) | FINAL (default) |
| USER-14 | Rilis HRM | Rilis HRM pertama: employee master, employment history, attendance, shift, leave, timesheet, payroll core, payslip, employee self-service. Recruitment dan performance management di fase HRM lanjutan | FINAL (default) |
| USER-15 | Default approval | Default: sequential; timeout 48 jam → eskalasi satu level role di atasnya; delegation diizinkan dengan masa berlaku; pemisahan tugas wajib (pemohon tidak menyetujui transaksinya sendiri) untuk kategori high-risk; emergency override khusus `admin` + wajib audit | FINAL (default) |
| USER-16 | Portal prioritas | Urutan rilis portal: 1) customer, 2) supplier, 3) franchisee/partner/auditor menyusul. Permission tiap portal didefinisikan per modul saat rilis masing-masing | FINAL (default) |
| USER-17 | Harga portal | Akun portal eksternal adalah add-on metered per akun aktif per bulan; harga diatur Admin per tenant (tidak hard-code, sesuai COM-01/COM-02) | FINAL (default) |
| USER-18 | Retensi data | Data finansial/pajak & payroll: retensi 7 tahun (statutori Indonesia). Data personal HR non-statutori: dihapus/dianonimkan ≤ 90 hari setelah hubungan kerja berakhir, kecuali yang statutori. Offboarding menonaktifkan membership; override per yurisdiksi via konfigurasi; cadangan mengikuti TECH-26 | FINAL (default) |

Owner ratifikasi: founder (review mingguan). Semua 12 status default FINAL untuk keperluan desain; revisi lewat change control di `Decision-Register.md`.

## 2. ERD

Mermaid `erDiagram`, dikelompokkan per domain. Semua tabel tenant-scoped membawa `tenant_id uuid not null` (kecuali `users` global dan `user_*`).

### 2.1 Identity & membership

```mermaid
erDiagram
    users ||--o{ user_emails : "memiliki"
    users ||--o{ user_phones : "memiliki"
    users ||--o{ sessions : "login"
    users ||--o{ tenant_memberships : "membership"
    tenants ||--o{ tenant_memberships : "memiliki"
    tenants ||--o{ companies : "memiliki"
    tenants ||--o{ membership_invitations : "mengundang"
    companies ||--o{ business_units : "memiliki"
    companies ||--o{ branches : "memiliki"
    companies ||--o{ warehouses : "memiliki"
    companies ||--o{ departments : "memiliki"
    business_units ||--o{ branches : "grup"
    branches ||--o{ warehouses : "grup"

    users {
        uuid id PK
        text display_name
        text status "active|suspended|deactivated"
        timestamptz created_at
    }
    tenant_memberships {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        text status "pending|active|suspended|revoked|expired"
        uuid invited_by FK
        timestamptz joined_at
        timestamptz revoked_at
    }
    membership_invitations {
        uuid id PK
        uuid tenant_id FK
        uuid company_id FK "nullable"
        text email
        text token
        text status
        uuid invited_by FK
        timestamptz expires_at
    }
    companies {
        uuid id PK
        uuid tenant_id FK
        text legal_name
        text status
    }
```

### 2.2 Authorization & scope

```mermaid
erDiagram
    roles ||--o{ role_permissions : "diberi"
    permissions ||--o{ role_permissions : "dimiliki"
    tenant_memberships ||--o{ membership_roles : "memegang"
    roles ||--o{ membership_roles : "di-assign"
    tenant_memberships ||--o{ scope_assignments : "cakupan"

    roles {
        uuid id PK
        uuid tenant_id FK "null = built-in platform"
        text key "owner|admin|...|custom"
        bool is_builtin
        text name
    }
    permissions {
        uuid id PK
        text key "mis. sales.order.create"
        text resource
        text action "view|create|update|delete|approve|export|configure|execute"
    }
    membership_roles {
        uuid id PK
        uuid tenant_id FK
        uuid membership_id FK
        uuid role_id FK
        uuid company_id FK "nullable: batas company"
    }
    scope_assignments {
        uuid id PK
        uuid tenant_id FK
        uuid membership_id FK
        text scope_type "tenant|company|business_unit|branch|warehouse|department"
        uuid scope_id FK
        bool include_children
    }
```

### 2.3 Approval

```mermaid
erDiagram
    workflow_definitions ||--o{ workflow_versions : "versi"
    workflow_versions ||--o{ workflow_steps : "langkah"
    workflow_definitions ||--o{ approval_instances : "dipakai"
    approval_instances ||--o{ approval_decisions : "keputusan"
    users ||--o{ approval_decisions : "menyetujui"

    workflow_definitions {
        uuid id PK
        uuid tenant_id FK
        text transaction_type "mis. po, refund, journal_adjustment"
        text status
    }
    workflow_versions {
        uuid id PK
        uuid definition_id FK
        int version
        jsonb conditions "type, amount_min/max, currency, scope, role"
        text pattern "sequential|parallel|quorum"
        int quorum "nullable"
        timestamptz effective_from
    }
    workflow_steps {
        uuid id PK
        uuid version_id FK
        int step_order
        uuid role_id FK "role yang berhak"
        int timeout_hours "default 48"
        text escalation "level_up|skip|block"
    }
    approval_instances {
        uuid id PK
        uuid tenant_id FK
        uuid version_id FK "versi pin, immutable"
        text entity_type
        uuid entity_id
        text entity_hash "hash payload disetujui"
        text status "pending|approved|rejected|revised|cancelled"
        uuid requested_by FK
    }
    approval_decisions {
        uuid id PK
        uuid instance_id FK
        int step_order
        uuid approver_id FK
        text decision "approve|reject|return|delegate"
        text comments
        timestamptz decided_at
    }
```

### 2.4 HRM

```mermaid
erDiagram
    companies ||--o{ employees : "mempekerjakan"
    employees ||--o{ employment_records : "riwayat"
    employees ||--o{ employee_assignments : "penempatan"
    employees ||--o{ attendance_records : "absensi"
    employees ||--o{ leave_requests : "cuti"
    leave_requests ||--o{ leave_balances : "mempengaruhi"
    companies ||--o{ payroll_runs : "menjalankan"
    payroll_runs ||--o{ payslips : "hasil"
    employees ||--o{ payslips : "menerima"

    employees {
        uuid id PK
        uuid tenant_id FK
        uuid company_id FK
        uuid user_id FK "nullable: tanpa login"
        text employee_no
        text status "active|on_leave|terminated"
        timestamptz terminated_at
    }
    employment_records {
        uuid id PK
        uuid tenant_id FK
        uuid employee_id FK
        text contract_type
        date effective_from
        date effective_to
    }
    employee_assignments {
        uuid id PK
        uuid tenant_id FK
        uuid employee_id FK
        uuid department_id FK
        uuid position_id FK
        uuid branch_id FK
        text reports_to_id "manager, nullable"
    }
    attendance_records {
        uuid id PK
        uuid tenant_id FK
        uuid employee_id FK
        date work_date
        timestamptz clock_in
        timestamptz clock_out
    }
    leave_requests {
        uuid id PK
        uuid tenant_id FK
        uuid employee_id FK
        text leave_type
        date start_on
        date end_on
        text status
    }
    leave_balances {
        uuid id PK
        uuid tenant_id FK
        uuid employee_id FK
        text leave_type
        int year
        numeric entitled
        numeric used
    }
    payroll_runs {
        uuid id PK
        uuid tenant_id FK
        uuid company_id FK
        int period_year
        int period_month
        text status "draft|calculated|approved|paid"
        uuid approved_by FK
    }
    payslips {
        uuid id PK
        uuid tenant_id FK
        uuid run_id FK
        uuid employee_id FK
        jsonb lines "gaji, tunjangan, potongan, PPh21, BPJS"
        numeric gross
        numeric net
    }
```

### 2.5 External portal

```mermaid
erDiagram
    external_parties ||--o{ external_memberships : "identitas portal"
    external_memberships ||--o{ portal_grants : "hak akses"
    portal_grants ||--o{ shared_record_grants : "record dibagi"
    users ||--o{ external_memberships : "bisa taut akun"

    external_parties {
        uuid id PK
        uuid tenant_id FK
        text party_type "customer|supplier|franchisee|auditor|partner|consultant|logistics"
        text display_name
        text status
    }
    external_memberships {
        uuid id PK
        uuid tenant_id FK
        uuid party_id FK
        uuid user_id FK "nullable: identitas eksternal murni"
        text status "pending|active|suspended|revoked"
        timestamptz expires_at
    }
    portal_grants {
        uuid id PK
        uuid tenant_id FK
        uuid membership_id FK
        text portal "customer|supplier|franchisee|auditor|partner"
        jsonb permissions "daftar permission eksplisit"
    }
    shared_record_grants {
        uuid id PK
        uuid tenant_id FK
        uuid grant_id FK
        text entity_type
        uuid entity_id
        timestamptz expires_at
    }
```

## 3. Strategi RLS

1. **Isolasi tenant di Postgres, bukan hanya di aplikasi.** Semua tabel tenant-scoped punya `tenant_id uuid not null references tenants(id)` dan aktif:
   ```sql
   alter table <t> enable row level security;
   alter table <t> force row level security;
   create policy tenant_isolation on <t>
     using (tenant_id = current_setting('app.tenant_id')::uuid)
     with check (tenant_id = current_setting('app.tenant_id')::uuid);
   ```
2. **Context via session GUC per transaksi.** Aplikasi menjalankan `set_config('app.tenant_id', $1, true)` di awal transaksi (TECH-35). GUC kosong/invalid → error `unresolved_tenant_context`, bukan 0 baris diam-diam, agar bug konteks tidak lolos.
3. **Deny by default.** Tabel tanpa policy → tidak terbaca role aplikasi. Role DB terpisah: `umkm_app` (RLS aktif), `umkm_migrator` (DDL, bypass RLS, tidak dipakai runtime), `umkm_reporting` (replica, per-tenant via GUC sama).
4. **RLS untuk isolasi tenant; scope & permission di service layer.** Warisan scope (`include_children`), threshold nilai, dan separation-of-duties terlalu dinamis untuk policy statis — dievaluasi authorization engine (TECH-34) + `policy_rules`, dengan `authorization_events` untuk keputusan sensitif.
5. **Derived stores ikut tenant.** Search index, cache Redis (TECH-03), object storage (TECH-01) memakai prefix/key per tenant dan diverifikasi di test isolasi.
6. **Global identity tetap lintas tenant.** `users`, `user_emails`, `user_phones`, `sessions` tanpa `tenant_id` dan tanpa RLS tenant; akses operasional selalu setelah memilih konteks tenant (tegas di setiap request, per blueprint §2.1).
7. **Audit & retensi.** `audit_events`/`authorization_events` append-only; retensi mengikuti USER-18 (7 tahun statutori, non-statutori ≤ 90 hari).
8. **Test isolasi wajib CI** (task UMKM-006 turunannya): user tenant A membaca/menulis tenant B harus selalu ditolak, termasuk lewat parameter client, background job, dan derived stores.

## 4. Kontrak API

- REST versi `/api/v1`, OpenAPI codegen (TECH-16), error standard (TECH-18), pagination `page[after]` + `limit` (TECH-19), filtering/sorting (TECH-20), idempotency-key untuk operasi tulis (TECH-21 — konflik A vs C masih verifikasi, sebelum tuntas pakai header `Idempotency-Key`).
- Setiap request membawa konteks eksplisit: tenant aktif dari session, bukan dari body client.
- Semua endpoint scope/permission-diven; contoh minimum:

| Area | Endpoint | Permission minimum |
|---|---|---|
| Identity | `GET /api/v1/me`, `GET /api/v1/me/tenants`, `POST /api/v1/tenants` (USER-07) | authenticated |
| Membership | `GET/POST /api/v1/tenants/{t}/memberships`, `PATCH .../{id}` (suspend/revoke), `POST .../invitations` | `tenant.membership.configure` |
| Role & permission | `GET/POST /api/v1/tenants/{t}/roles`, `PATCH .../{id}` (custom saja), `GET /api/v1/permissions` | `tenant.role.configure` |
| Scope | `PUT /api/v1/memberships/{id}/scopes` | `tenant.role.configure` |
| Approval | `POST /api/v1/approvals/{entity}/{id}/submit`, `POST /api/v1/approvals/instances/{id}/decisions`, `GET /api/v1/approvals/instances?status=pending` | `<resource>.approve` |
| HRM | `GET/POST /api/v1/hr/employees`, `POST /api/v1/hr/attendance`, `POST /api/v1/hr/leave-requests`, `POST /api/v1/hr/payroll-runs`, `GET .../payslips` | `hr.employee.view`, `hr.payroll.configure` (view payslip sendiri via ESS) |
| Portal | `POST /api/v1/partners` (undang pihak), `PATCH /api/v1/portal-grants/{id}`, endpoint portal: `/api/v1/portal/{portal}/...` | `partner.configure`; portal sesuai grant |

Aturan non-fungsional: deny-by-default, `X-Tenant-Id` tidak pernah dipercaya dari client, audit semua endpoint di atas, portal eksternal tidak mewarisi permission internal (USER-06).

## 5. Acceptance check

- [x] 12 open decisions blueprint ditutup (tabel §1, terdaftar di `Decision-Register.md` USER-07–USER-18)
- [x] ERD identity, membership, approval, HRM, portal (§2)
- [x] Strategi RLS (§3) dan kontrak API (§4) siap direview
