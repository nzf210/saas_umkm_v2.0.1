-- Identity schema (subset ERD Identity-ERD-RLS.md §2.1, fase 1).
-- Multi-email (user_emails) menyusul.
-- UMKM-011: tenants + tenant_memberships + tabel bisnis pertama (companies).
-- RLS Postgres ada di sql/007_multi_tenant.sql; pg-mem (test) tidak mendukung RLS,
-- isolasi divalidasi via guard aplikasi (server.js) di test.

create table if not exists users (
  id uuid primary key,
  email text not null unique,
  display_name text not null,
  password_hash text not null,
  status text not null default 'pending' check (status in ('pending','active','suspended','deactivated')),
  email_verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists auth_tokens (
  id uuid primary key,
  user_id uuid not null references users(id),
  purpose text not null check (purpose in ('email_verify','password_reset')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id uuid primary key,
  user_id uuid not null references users(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists tenants (
  id uuid primary key,
  name text not null,
  created_by uuid not null references users(id),
  status text not null default 'active' check (status in ('active','suspended','cancelled')),
  -- UMKM-030: pajak dapat dikonfigurasi (fraksi, 0.11 = 11%)
  tax_rate numeric(5,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 1),
  created_at timestamptz not null default now()
);

create table if not exists tenant_memberships (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  user_id uuid not null references users(id),
  role text not null default 'employee' check (role in ('owner','admin','manager','finance','cashier','warehouse','hr','employee')),
  status text not null default 'active' check (status in ('pending','active','suspended','revoked','expired')),
  invited_by uuid references users(id),
  joined_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);

-- UMKM-061.5: dismissal langkah onboarding per user per tenant. Primary key =
-- set (bukan counter), jadi dismiss dua kali atau undismiss idempoten.
create table if not exists onboarding_dismissals (
  tenant_id uuid not null references tenants(id),
  user_id uuid not null references users(id),
  item_key text not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id, item_key)
);

-- Tabel bisnis pertama. Semua tabel bisnis wajib membawa tenant_id (ERD §2).
create table if not exists companies (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  legal_name text not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create index if not exists companies_tenant_idx on companies (tenant_id);

-- UMKM-020: katalog. SKU unik per tenant (produk & varian punya namespace sendiri;
-- ponytail: kalau butuh satu ruang SKU lintas tabel, pakai tabel sku tunggal).
create table if not exists product_categories (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  name text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists product_categories_tenant_name_idx on product_categories (tenant_id, name);

create table if not exists products (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  category_id uuid references product_categories(id) on delete set null,
  sku text not null,
  barcode text,
  name text not null,
  price numeric(14,2) not null default 0 check (price >= 0),
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists products_tenant_sku_idx on products (tenant_id, sku);
create index if not exists products_tenant_barcode_idx on products (tenant_id, barcode);
-- Pencarian prefix cepat (q%); ponytail: pg_trgm bila butuh substring/fuzzy di data besar.
create index if not exists products_tenant_name_idx on products (tenant_id, lower(name));

create table if not exists product_variants (
  id uuid primary key,
  product_id uuid not null references products(id) on delete cascade,
  tenant_id uuid not null references tenants(id),
  sku text,
  name text not null,
  price numeric(14,2) check (price is null or price >= 0),
  created_at timestamptz not null default now()
);

create unique index if not exists product_variants_tenant_sku_idx on product_variants (tenant_id, sku);

-- UMKM-021: outlet/gudang, stok per outlet, transfer antar outlet.
-- ponytail: stok di level produk (tanpa varian); bila varian butuh stok terpisah,
-- tambah variant_id + unique index coalesce(variant_id, uuid-nil) di stock_levels.
create table if not exists outlets (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  name text not null,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now()
);

create unique index if not exists outlets_tenant_name_idx on outlets (tenant_id, name);
create index if not exists outlets_tenant_idx on outlets (tenant_id);

create table if not exists stock_levels (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  outlet_id uuid not null references outlets(id),
  product_id uuid not null references products(id) on delete cascade,
  qty numeric(14,3) not null default 0 check (qty >= 0),
  updated_at timestamptz not null default now()
);

create unique index if not exists stock_levels_outlet_product_idx on stock_levels (outlet_id, product_id);
create index if not exists stock_levels_tenant_idx on stock_levels (tenant_id);

create table if not exists stock_transfers (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  from_outlet_id uuid not null references outlets(id),
  to_outlet_id uuid not null references outlets(id),
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  check (from_outlet_id <> to_outlet_id)
);

create index if not exists stock_transfers_tenant_idx on stock_transfers (tenant_id, created_at);

create table if not exists stock_transfer_items (
  id uuid primary key,
  transfer_id uuid not null references stock_transfers(id) on delete cascade,
  tenant_id uuid not null references tenants(id),
  product_id uuid not null references products(id),
  qty numeric(14,3) not null check (qty > 0)
);

create index if not exists stock_transfer_items_transfer_idx on stock_transfer_items (transfer_id);

-- ponytail: mail ditulis ke email_outbox (worker SMTP menyusul bila infra ada);
-- sebelum ada worker, token diverifikasi/diambil langsung dari tabel ini.
create table if not exists email_outbox (
  id uuid primary key,
  to_email text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);

-- UMKM-030: layar kasir. Cart ada di klien; checkout = satu POST (satu transaksi).
-- Diskon order-level (persen/nominal), pajak di-snapshot dari tax_rate tenant.
-- ponytail: stok belum dipotong saat checkout (tugas UMKM-022 mutasi stok);
-- pembayaran ada di tabel payments (UMKM-031).
create table if not exists sales (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  subtotal numeric(14,2) not null default 0,
  discount_type text check (discount_type is null or discount_type in ('percent','amount')),
  discount_value numeric(14,2),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  tax_rate numeric(5,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 1),
  tax_amount numeric(14,2) not null default 0 check (tax_amount >= 0),
  total numeric(14,2) not null default 0 check (total >= 0),
  status text not null default 'open' check (status in ('open','paid')),
  created_by uuid not null references users(id),
  created_at timestamptz not null default now()
);

create index if not exists sales_tenant_idx on sales (tenant_id, created_at);

-- UMKM-031: pembayaran. Tunai = fallback langsung paid; QRIS dinamis via Midtrans
-- (order_id unik per charge). Idempoten webhook/rekonsiliasi: guard transisi di app
-- ('paid' terminal, status sama = no-op). ponytail: refund/retur + metode lain menyusul.
create table if not exists payments (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  sale_id uuid not null references sales(id) on delete cascade,
  method text not null check (method in ('cash','qris')),
  amount numeric(14,2) not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  order_id text unique,
  transaction_id text,
  qr_string text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (method <> 'qris' or order_id is not null)
);

create index if not exists payments_tenant_idx on payments (tenant_id, created_at);
create index if not exists payments_sale_idx on payments (sale_id);
-- Satu pembayaran aktif per sale: retry balapan tetap ditolak DB (bukan cuma cek app).
create unique index if not exists payments_active_sale_idx on payments (sale_id) where status in ('pending','paid');

create table if not exists sale_items (
  id uuid primary key,
  sale_id uuid not null references sales(id) on delete cascade,
  tenant_id uuid not null references tenants(id),
  product_id uuid not null references products(id),
  line_no int not null,
  sku text not null,
  name text not null,
  qty numeric(14,3) not null check (qty > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) not null
);

create index if not exists sale_items_sale_idx on sale_items (sale_id);

-- UMKM-040: invoice & penawaran. Status draft -> sent -> paid; kirim = tulis
-- email_outbox (worker SMTP menyusul). PDF dirender dari template per tenant.
-- ponytail: penawaran (quote) = invoice ber-status draft dengan due_date; entitas
-- terpisah baru dibuat bila alur approve/expire benar-benar dibutuhkan.
create table if not exists invoices (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  number text not null,
  customer_name text not null,
  customer_email text,
  due_date date,
  status text not null default 'draft' check (status in ('draft','sent','paid')),
  subtotal numeric(14,2) not null default 0,
  tax_rate numeric(5,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 1),
  tax_amount numeric(14,2) not null default 0 check (tax_amount >= 0),
  total numeric(14,2) not null default 0 check (total >= 0),
  sent_at timestamptz,
  paid_at timestamptz,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists invoices_tenant_number_idx on invoices (tenant_id, number);
create index if not exists invoices_tenant_idx on invoices (tenant_id, created_at);

create table if not exists invoice_items (
  id uuid primary key,
  invoice_id uuid not null references invoices(id) on delete cascade,
  tenant_id uuid not null references tenants(id),
  line_no int not null,
  description text not null,
  qty numeric(14,3) not null check (qty > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) not null
);

create index if not exists invoice_items_invoice_idx on invoice_items (invoice_id);

-- Template invoice per tenant (satu baris); kosong = pakai default bawaan app.
create table if not exists invoice_templates (
  tenant_id uuid primary key references tenants(id),
  body text not null,
  updated_at timestamptz not null default now()
);

-- UMKM-041: hutang supplier (payable) & piutang pelanggan (receivable).
-- Sisa = amount - jumlah debt_payments; lunas otomatis saat sisa 0 (status settled).
-- ponytail: pihak = teks bebas tanpa tabel partner; master data kontak menyusul
-- bila perlu kirim dokumen/reminder ke pihak.
create table if not exists debts (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  direction text not null check (direction in ('payable','receivable')),
  party_name text not null,
  note text,
  amount numeric(14,2) not null check (amount > 0),
  due_date date not null,
  status text not null default 'open' check (status in ('open','settled')),
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists debts_tenant_idx on debts (tenant_id, due_date);

-- Pembayaran (bisa partial): satu baris per pembayaran; guard "tidak melebihi sisa"
-- di aplikasi agar test pg-mem & Postgres berperilaku sama.
create table if not exists debt_payments (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  debt_id uuid not null references debts(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  paid_at timestamptz not null default now()
);

create index if not exists debt_payments_debt_idx on debt_payments (debt_id);

-- UMKM-090: HR. Employee terpisah dari identitas login global: user_id nullable
-- (karyawan tanpa akun login didukung). Data dilingkupi tenant + legal entity
-- (company_id); riwayat kerja = employment_records, penugasan = employee_assignments.
-- ponytail: konsultan/partner bukan employee; mereka pihak eksternal (external_parties,
-- ERD §2.5) yang dirilis terpisah. Kontrak konsultan sementara = contract_type bebas.
create table if not exists employees (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  company_id uuid not null references companies(id),
  user_id uuid references users(id),
  employee_no text,
  full_name text not null,
  email text,
  phone text,
  status text not null default 'active' check (status in ('active','on_leave','terminated')),
  hired_on date,
  terminated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists employees_tenant_no_idx on employees (tenant_id, employee_no);
create index if not exists employees_tenant_company_idx on employees (tenant_id, company_id);

create table if not exists employment_records (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  employee_id uuid not null references employees(id) on delete cascade,
  contract_type text not null,
  position text,
  effective_from date not null,
  effective_to date,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index if not exists employment_records_employee_idx on employment_records (employee_id);

create table if not exists employee_assignments (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  employee_id uuid not null references employees(id) on delete cascade,
  position text not null,
  department text,
  branch text,
  reports_to text,
  effective_from date not null,
  effective_to date,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index if not exists employee_assignments_employee_idx on employee_assignments (employee_id);

-- UMKM-050: notifikasi WhatsApp Cloud API. Template harus approved sebelum dipakai;
-- nomor opt-out tidak pernah dikirimi; retry = baris failed/pending dengan backoff.
-- ponytail: outbox in-DB tanpa worker terjadwal; retry dipicu endpoint/manual.
create table if not exists whatsapp_templates (
  tenant_id uuid not null references tenants(id),
  name text not null,
  language text not null default 'id',
  body text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, name)
);

create table if not exists whatsapp_opt_outs (
  tenant_id uuid not null references tenants(id),
  phone text not null,
  reason text,
  created_at timestamptz not null default now(),
  primary key (tenant_id, phone)
);

create table if not exists whatsapp_messages (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  to_phone text not null,
  template text not null,
  params text,
  language text not null default 'id',
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  attempts int not null default 0,
  wa_message_id text,
  error text,
  next_retry_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists whatsapp_messages_tenant_idx on whatsapp_messages (tenant_id, created_at);
