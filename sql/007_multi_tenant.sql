-- UMKM-011: Multi-tenant dan isolasi data.
-- Aman dijalankan berulang (idempotent). Lihat docs/04-TECHNICAL-ARCHITECTURE/Multi-tenancy.md.
-- Catatan: pg-mem (app/server.test.js) tidak mendukung RLS; di test, isolasi dijaga
-- guard aplikasi (createTenants di app/server.js). RLS di bawah berlaku di Postgres asli.

create table if not exists tenants (
  id uuid primary key,
  name text not null,
  created_by uuid not null references public.users(id),
  status text not null default 'active' check (status in ('active','suspended','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists tenant_memberships (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  user_id uuid not null references public.users(id),
  role text not null default 'employee' check (role in ('owner','admin','manager','finance','cashier','warehouse','hr','employee')),
  status text not null default 'active' check (status in ('pending','active','suspended','revoked','expired')),
  invited_by uuid references public.users(id),
  joined_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);

-- Contoh tabel bisnis pertama; pola wajib untuk semua tabel bisnis berikutnya.
create table if not exists companies (
  id uuid primary key,
  tenant_id uuid not null references tenants(id),
  legal_name text not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create index if not exists companies_tenant_idx on companies (tenant_id);

-- UMKM-020: katalog (kategori, produk, varian). SKU unik per tenant.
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

-- Isolasi di Postgres, bukan hanya di aplikasi (Identity-ERD-RLS.md §3).
-- GUC di-set per transaksi oleh aplikasi: set_config('app.tenant_id', ..., true).
-- GUC kosong/invalid -> error (bukan 0 baris diam-diam), sesuai strategi §3.2.
alter table tenants enable row level security;
alter table tenants force row level security;
alter table tenant_memberships enable row level security;
alter table tenant_memberships force row level security;
alter table companies enable row level security;
alter table companies force row level security;

drop policy if exists tenant_isolation on companies;
create policy tenant_isolation on companies
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

-- UMKM-020: katalog (kategori, produk, varian) memakai pola yang sama dengan companies.
alter table product_categories enable row level security;
alter table product_categories force row level security;
alter table products enable row level security;
alter table products force row level security;
alter table product_variants enable row level security;
alter table product_variants force row level security;

drop policy if exists tenant_isolation on product_categories;
create policy tenant_isolation on product_categories
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

drop policy if exists tenant_isolation on products;
create policy tenant_isolation on products
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

drop policy if exists tenant_isolation on product_variants;
create policy tenant_isolation on product_variants
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

-- UMKM-021: outlet, stok per outlet, transfer antar outlet. Pola sama dengan katalog.
alter table outlets enable row level security;
alter table outlets force row level security;
alter table stock_levels enable row level security;
alter table stock_levels force row level security;
alter table stock_transfers enable row level security;
alter table stock_transfers force row level security;
alter table stock_transfer_items enable row level security;
alter table stock_transfer_items force row level security;

drop policy if exists tenant_isolation on outlets;
create policy tenant_isolation on outlets
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

drop policy if exists tenant_isolation on stock_levels;
create policy tenant_isolation on stock_levels
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

drop policy if exists tenant_isolation on stock_transfers;
create policy tenant_isolation on stock_transfers
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

drop policy if exists tenant_isolation on stock_transfer_items;
create policy tenant_isolation on stock_transfer_items
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

-- Tabel bisnis strict: GUC kosong -> error, bukan 0 baris diam-diam (strategi §3.2).

-- Membership: anggota boleh melihat membership miliknya (GET /me/tenants) atau
-- baris tenant aktif; tulisan hanya untuk tenant aktif. Cabang baca pakai missing_ok
-- agar endpoint tanpa konteks tenant (login, /me/tenants) tidak error.
drop policy if exists member_self_or_tenant on tenant_memberships;
create policy member_self_or_tenant on tenant_memberships
  using (user_id = nullif(current_setting('app.user_id', true), '')::uuid
         or tenant_id = current_setting('app.tenant_id', true)::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

-- Tenants: baca hanya bila tenant aktif atau user punya membership aktif;
-- tulis (self-service onboarding USER-07) diizinkan untuk pengguna terautentikasi.
drop policy if exists tenant_active_context on tenants;
create policy tenant_active_context on tenants
  using (id = current_setting('app.tenant_id', true)::uuid
         or id in (
           select m.tenant_id from tenant_memberships m
           where m.user_id = nullif(current_setting('app.user_id', true), '')::uuid
             and m.status = 'active' and m.revoked_at is null
         ))
  with check (true);

-- Pembuatan tenant (POST /tenants) menyisipkan tenant + membership owner dalam satu
-- transaksi dengan set_config('app.user_id'/'app.tenant_id'); app membuat tenant id
-- sendiri sehingga with check policies terpenuhi.

-- UMKM-050: notifikasi WhatsApp (template, opt-out, outbox pesan). Pola RLS sama.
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

alter table whatsapp_templates enable row level security;
alter table whatsapp_templates force row level security;
alter table whatsapp_opt_outs enable row level security;
alter table whatsapp_opt_outs force row level security;
alter table whatsapp_messages enable row level security;
alter table whatsapp_messages force row level security;

drop policy if exists tenant_isolation on whatsapp_templates;
create policy tenant_isolation on whatsapp_templates
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

drop policy if exists tenant_isolation on whatsapp_opt_outs;
create policy tenant_isolation on whatsapp_opt_outs
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

drop policy if exists tenant_isolation on whatsapp_messages;
create policy tenant_isolation on whatsapp_messages
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);
