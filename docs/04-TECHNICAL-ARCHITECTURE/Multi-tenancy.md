# Strategi Multi-tenant (implementasi)

Implementasi task UMKM-011. Desain sumber: [Identity-ERD-RLS.md](Identity-ERD-RLS.md) §3 (strategi RLS FINAL default) dan [Architecture-Baseline.md](Architecture-Baseline.md).

## 1. Model

- Satu akun global (`users`) → banyak tenant via `tenant_memberships` (USER-01). `users`, `sessions`, `auth_tokens`, `email_outbox` tidak membawa `tenant_id` (global).
- Semua tabel bisnis wajib membawa `tenant_id uuid not null references tenants(id)`. Saat ini: `companies`, `product_categories`, `products`, `product_variants`, `outlets`, `stock_levels`, `stock_transfers`, `stock_transfer_items`, `sales`, `sale_items`, `payments`, `invoices`, `invoice_items`, `invoice_templates`, `debts`, `debt_payments`. Tenant dibuat self-service; pembuat menjadi `owner` (USER-07).
- `X-Tenant-Id` / body client tidak pernah dipercaya — konteks tenant selalu dari path `/tenants/{tenant_id}/...` lalu divalidasi terhadap membership server-side.

## 2. Lapisan isolasi

| Lapisan | Mekanisme | Lokasi |
|---|---|---|
| Guard aplikasi (deny-by-default) | `requireMembership`: request tanpa membership `active`/`revoked_at is null` → 403; tenant id tidak valid → 400. `requirePermission` menambah cek RBAC per peran (`ROLE_PERMISSIONS`) | `app/server.js` (`createGuard`) |
| RLS Postgres (force) | Policy `tenant_isolation` / `member_self_or_tenant` / `tenant_active_context` | `sql/007_multi_tenant.sql` |
| Konteks transaksi | GUC `app.user_id` + `app.tenant_id` di-set per transaksi via `withDb` (`set_config(..., true)`) | `app/server.js` |

Aturan GUC: tabel bisnis (mis. `companies`) strict — `app.tenant_id` kosong → error, bukan 0 baris diam-diam (mencegah bug konteks lolos, strategi §3.2). Policy baca `tenants`/`tenant_memberships` memakai `missing_ok` agar endpoint tanpa konteks tenant (`GET /me/tenants`, login) tetap berjalan lewat cabang membership milik sendiri.

## 3. Kontrak API terkait

| Endpoint | Perilaku |
|---|---|
| `POST /api/v1/tenants` {name} | Buat tenant + membership owner (authenticated) |
| `GET /api/v1/me/tenants` | Daftar tenant tempat user punya membership aktif |
| `GET/POST /api/v1/tenants/{tenant_id}/companies` | Wajib membership aktif; deny-by-default |

## 4. Batasan test & batas scope

- pg-mem tidak mendukung RLS; test isolasi memvalidasi guard aplikasi (`app/server.test.js` — "multi-tenant: tidak ada kebocoran antar tenant"): 401 tanpa sesi, 403 non-anggota (baca/tulis, termasuk percobaan lewat parameter client), 400 tenant id invalid, daftar `/me/tenants` tidak bocor. Isolasi juga diuji per modul (katalog, outlet/stok, kasir, pembayaran, invoice, laporan): tenant lain selalu 403/404, data tenant sendiri tetap utuh. RLS diuji di Postgres asli via migrasi `sql/007`.
- RLS di `sql/007` saat ini mencakup `tenants`, `tenant_memberships`, `companies`, katalog, outlet/stok. Tabel bisnis sesudahnya (`sales`, `payments`, `invoices`, `debts`, dst.) dijaga guard aplikasi (`withDb` + `requirePermission`) sampai konteks tenant untuk jalur non-sesi (webhook Midtrans) didefinisikan; jangan andalkan RLS parsial sebagai satu-satunya lapisan.
- Role/permission granular (`roles`, `membership_roles`, scope per branch) menyusul di task authorization engine (TECH-34). Derived stores (cache/search) belum ada; saat dibangun, wajib prefix per tenant + test isolasi (strategi §3.5).
