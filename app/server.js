import crypto from 'node:crypto';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { renderLanding, renderPricing, renderOgImage, plansFromEnv } from './landing.js';

const UUID = () => crypto.randomUUID();
const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('hex');
const HOURS = (n) => new Date(Date.now() + n * 3600e3);
const MIN_DAYS = (n) => new Date(Date.now() + n * 86400e3);

const BCRYPT_COST = 10;

export function hashPassword(pw) {
  return bcrypt.hashSync(pw, BCRYPT_COST);
}

export function verifyPassword(pw, stored) {
  if (typeof stored !== 'string' || !stored.startsWith('$2')) return false;
  return bcrypt.compareSync(pw, stored);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function bad(res, code, error) {
  return json(res, code, { error });
}

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 65536) { reject(new Error('payload too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function readJson(req) {
  return readBody(req).then((s) => (s ? JSON.parse(s) : {}));
}

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function bearerToken(req) {
  const h = req.headers.authorization;
  return h && h.startsWith('Bearer ') ? h.slice(7) : null;
}

function sessionCookie(token, maxAgeSec) {
  const secure = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
  return `umkm_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

// UMKM-064.2: fixed-window rate limiter. Default store = memori per proses.
// ponytail: cukup satu instance; ganti store Redis (method hit) saat multi-instance/HA.
export function memoryRateStore(now = Date.now) {
  const buckets = new Map();
  return {
    async hit(key, windowMs) {
      const t = now();
      let b = buckets.get(key);
      if (!b || b.reset <= t) {
        b = { count: 0, reset: t + windowMs };
        buckets.set(key, b);
      }
      b.count += 1;
      if (buckets.size > 10000) {
        for (const [k, v] of buckets) if (v.reset <= t) buckets.delete(k);
      }
      return { count: b.count, ttlMs: Math.max(0, b.reset - t) };
    },
  };
}

export function createRateLimiter({ limit, windowMs = 60_000, store = memoryRateStore() } = {}) {
  return async function check(key) {
    const { count, ttlMs } = await store.hit(key, windowMs);
    const allowed = count <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - count),
      retryAfter: allowed ? 0 : Math.max(1, Math.ceil(ttlMs / 1000)),
    };
  };
}

export function publicUser(u) {
  return { id: u.id, email: u.email, display_name: u.display_name, status: u.status };
}

const SESSION_DAYS = 7;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// UMKM-012: matriks permission RBAC. Deny by default; '*' = semua permission.
// Sumber tunggal untuk guard API (requirePermission) dan guard UI (can()).
export const ROLE_PERMISSIONS = {
  owner: ['*'],
  admin: ['companies.view', 'companies.create', 'sales.view', 'sales.create', 'inventory.view', 'inventory.manage', 'settings.manage'],
  finance: ['companies.view', 'finance.view', 'finance.manage'],
  cashier: ['companies.view', 'sales.view', 'sales.create', 'inventory.view'],
  warehouse: ['companies.view', 'inventory.view', 'inventory.manage'],
  hr: ['companies.view', 'hr.employee.view', 'hr.employee.manage'],
};

export function can(role, perm) {
  const perms = ROLE_PERMISSIONS[role];
  return !!perms && (perms.includes('*') || perms.includes(perm));
}

// UMKM-011: guard + GUC untuk multi-tenant. Query tenant-scoped selalu lewat withDb
// agar RLS di Postgres asli (sql/007_multi_tenant.sql) mendapat app.user_id/app.tenant_id;
// pg-mem (test) mengabaikan GUC, isolasi tetap dijaga guard aplikasi.
function createGuard({ pool }) {
  async function withDb({ userId, tenantId }, fn) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const sets = [];
      const args = [];
      if (userId) { args.push(userId); sets.push(`set_config('app.user_id', $${args.length}, true)`); }
      if (tenantId) { args.push(tenantId); sets.push(`set_config('app.tenant_id', $${args.length}, true)`); }
      if (sets.length) await client.query(`select ${sets.join(', ')}`, args);
      const out = await fn(client);
      await client.query('commit');
      return out;
    } catch (err) {
      await client.query('rollback');
      throw err;
    } finally {
      client.release();
    }
  }

  // Guard aplikasi: hanya membership aktif yang boleh menyentuh data tenant (deny-by-default).
  async function requireMembership(user, tenantId) {
    if (!UUID_RE.test(String(tenantId || ''))) {
      return { code: 400, body: { error: 'tenant id tidak valid' } };
    }
    const { rows } = await withDb({ userId: user.id, tenantId }, (client) => client.query(
      `select id, role from tenant_memberships
       where tenant_id = $1 and user_id = $2 and status = 'active' and revoked_at is null`,
      [tenantId, user.id],
    ));
    if (!rows.length) return { code: 403, body: { error: 'bukan anggota tenant' } };
    return { membership: rows[0] };
  }

  // Guard RBAC: membership aktif + permission sesuai matriks peran.
  async function requirePermission(user, tenantId, perm) {
    const guard = await requireMembership(user, tenantId);
    if (guard.code) return guard;
    if (!can(guard.membership.role, perm)) {
      return { code: 403, body: { error: `tidak punya izin ${perm}` } };
    }
    return { membership: guard.membership };
  }

  return { withDb, requirePermission };
}

export function createTenants({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  async function createTenant(user, { name }) {
    const tenantName = String(name || '').trim();
    if (tenantName.length < 2) return { code: 422, body: { error: 'nama tenant minimal 2 karakter' } };
    const tenantId = UUID();
    return withDb({ userId: user.id }, async (client) => {
      await client.query(
        'insert into tenants (id, name, created_by) values ($1, $2, $3)',
        [tenantId, tenantName, user.id],
      );
      await client.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
      await client.query(
        `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
         values ($1, $2, $3, 'owner', 'active', now())`,
        [UUID(), tenantId, user.id],
      );
      return { code: 201, body: { tenant: { id: tenantId, name: tenantName, role: 'owner' } } };
    });
  }

  async function listMyTenants(user) {
    const { rows } = await withDb({ userId: user.id }, (client) => client.query(
      `select t.id, t.name, m.role, m.joined_at
       from tenant_memberships m join tenants t on t.id = m.tenant_id
       where m.user_id = $1 and m.status = 'active' and m.revoked_at is null
       order by m.created_at`,
      [user.id],
    ));
    // Guard UI: kirim permission efektif tiap membership agar klien bisa menyembunyikan aksi.
    return {
      code: 200,
      body: {
        tenants: rows.map((r) => ({ ...r, permissions: ROLE_PERMISSIONS[r.role] || [] })),
      },
    };
  }

  async function listCompanies(user, tenantId) {
    const guard = await requirePermission(user, tenantId, 'companies.view');
    if (guard.code) return guard;
    const { rows } = await withDb({ userId: user.id, tenantId }, (client) => client.query(
      'select id, tenant_id, legal_name, status from companies where tenant_id = $1 order by created_at',
      [tenantId],
    ));
    return { code: 200, body: { companies: rows } };
  }

  async function createCompany(user, tenantId, { legal_name }) {
    const guard = await requirePermission(user, tenantId, 'companies.create');
    if (guard.code) return guard;
    const legalName = String(legal_name || '').trim();
    if (!legalName) return { code: 422, body: { error: 'legal_name wajib diisi' } };
    const { rows } = await withDb({ userId: user.id, tenantId }, (client) => client.query(
      `insert into companies (id, tenant_id, legal_name) values ($1, $2, $3)
       returning id, tenant_id, legal_name, status`,
      [UUID(), tenantId, legalName],
    ));
    return { code: 201, body: { company: rows[0] } };
  }

  return { createTenant, listMyTenants, listCompanies, createCompany };
}

// UMKM-061: onboarding wizard & panduan. Checklist dihitung dari data nyata tenant
// (bukan state terpisah yang bisa basi), jadi tidak ada tabel baru: progres = query.
// Tiap langkah membawa tooltip kontekstual + video singkat (URL dari env, bisa dikosongkan).
const ONBOARDING_STEPS = [
  {
    key: 'company',
    title: 'Daftarkan badan usaha',
    tooltip: 'Isi nama legal usaha agar invoice dan laporan memakai identitas yang benar.',
    video: 'UMKM_ONBOARDING_VIDEO_COMPANY',
  },
  {
    key: 'outlet',
    title: 'Tambah outlet atau gudang',
    tooltip: 'Outlet = tempat jual/stok. Minimal satu outlet agar stok dan kasir bisa dipakai.',
    video: 'UMKM_ONBOARDING_VIDEO_OUTLET',
  },
  {
    key: 'product',
    title: 'Tambahkan produk',
    tooltip: 'Produk dengan SKU dan harga siap dijual di kasir dan dipakai di invoice.',
    video: 'UMKM_ONBOARDING_VIDEO_PRODUCT',
  },
  {
    key: 'tax',
    title: 'Atur pajak',
    tooltip: 'Tarif pajak (mis. 0.11 untuk PPN 11%) otomatis dipakai saat checkout.',
    video: 'UMKM_ONBOARDING_VIDEO_TAX',
  },
];

// Murni: counts per langkah + resolver URL video -> checklist & progres. Tanpa DB/env.
export function buildChecklist(counts = {}, videoFor = () => null) {
  const steps = ONBOARDING_STEPS.map((s) => ({
    key: s.key, title: s.title, tooltip: s.tooltip, video_url: videoFor(s.video), done: Number(counts[s.key]) > 0,
  }));
  const done = steps.filter((s) => s.done).length;
  return {
    steps,
    progress: { done, total: steps.length, percent: Math.round((done / steps.length) * 100) },
    completed: done === steps.length,
    next_step: steps.find((s) => !s.done)?.key || null,
  };
}

const htmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// UMKM-061.3: halaman checklist (server-rendered HTML, tanpa asset eksternal).
export function renderChecklistPage({ steps, progress, completed, next_step }) {
  const { done, total, percent } = progress;
  const items = steps.map((s) => `
      <li class="step${s.done ? ' done' : ''}" data-key="${htmlEsc(s.key)}">
        <span class="status">${s.done ? 'Selesai' : 'Belum'}</span>
        <div>
          <strong>${htmlEsc(s.title)}</strong>
          <p class="hint">${htmlEsc(s.tooltip)}</p>
          ${s.video_url ? `<a href="${htmlEsc(s.video_url)}" target="_blank" rel="noopener">Tonton video</a>` : ''}
        </div>
      </li>`).join('');
  const next = next_step ? steps.find((s) => s.key === next_step) : null;
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Checklist Onboarding</title>
<style>
  :root { --ink:#0f172a; --muted:#475569; --brand:#0f766e; --bg:#f8fafc; }
  * { box-sizing:border-box; }
  body { margin:0; padding:32px 20px; font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; color:var(--ink); background:var(--bg); line-height:1.6; }
  main { max-width:640px; margin:0 auto; }
  h1 { font-size:1.5rem; margin:0 0 8px; }
  .progress { height:12px; background:#e2e8f0; border-radius:999px; overflow:hidden; margin:16px 0 8px; }
  .progress .bar { height:100%; background:var(--brand); border-radius:999px; }
  .meta { color:var(--muted); margin:0 0 24px; }
  ul { list-style:none; padding:0; margin:0; display:grid; gap:12px; }
  .step { display:flex; gap:12px; background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:16px; }
  .step.done { border-color:var(--brand); }
  .step .status { font-size:.75rem; font-weight:600; color:var(--muted); border:1px solid #cbd5e1; border-radius:999px; padding:2px 10px; height:fit-content; white-space:nowrap; }
  .step.done .status { color:#fff; background:var(--brand); border-color:var(--brand); }
  .step strong { display:block; }
  .hint { color:var(--muted); margin:4px 0 0; font-size:.9rem; }
  .next { margin:20px 0 0; font-weight:600; }
</style>
</head>
<body>
<main>
  <h1>Checklist setup usaha</h1>
  <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="Progres onboarding ${done} dari ${total} langkah">
    <div class="bar" style="width:${percent}%"></div>
  </div>
  <p class="meta">${done} dari ${total} langkah selesai (${percent}%)</p>
  <ul>${items}
  </ul>
  <p class="next">${completed ? 'Semua langkah selesai. Siap mulai transaksi.' : next ? `Langkah berikutnya: ${htmlEsc(next.title)}` : ''}</p>
</main>
</body>
</html>
`;
}

// Urutan langkah: data dasar dulu, pajak terakhir (opsional untuk mulai jual).
export function createOnboarding({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });
  const videoUrl = (envKey) => String(process.env[envKey] || '').trim() || null;

  async function wizard(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'companies.view');
    if (g.code) return g;
    const counts = await withDb({ userId: user.id, tenantId }, async (c) => {
      const q = (sql) => c.query(sql, [tenantId]).then((r) => Number(r.rows[0].n));
      return {
        company: await q('select count(*)::int as n from companies where tenant_id = $1'),
        outlet: await q('select count(*)::int as n from outlets where tenant_id = $1'),
        product: await q('select count(*)::int as n from products where tenant_id = $1'),
        tax: Number((await c.query('select tax_rate from tenants where id = $1', [tenantId])).rows[0]?.tax_rate) > 0 ? 1 : 0,
      };
    });
    return { code: 200, body: buildChecklist(counts, videoUrl) };
  }

  // Halaman checklist (server-rendered). JSON tetap tersedia untuk klien API.
  async function wizardPage(user, tenantId) {
    const out = await wizard(user, tenantId);
    if (out.code !== 200) return out;
    return { code: 200, html: renderChecklistPage(out.body) };
  }

  return { wizard, wizardPage };
}

// UMKM-020: CRUD kategori, produk, varian. Baca = inventory.view, tulis = inventory.manage.
export function createCatalog({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const str = (v) => String(v ?? '').trim();
  const priceOf = (v) => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  };
  // Karakter LIKE dihapus dari query pencarian (pengguna cari teks, bukan pola).
  const likeQ = (q) => str(q).toLowerCase().replace(/[%_\\]/g, ' ').trim();
  const onDup = (p) => p.catch((err) => {
    if (err.code === '23505') return null; // unique violation: SKU/kategori sudah dipakai
    throw err;
  });

  async function createCategory(user, tenantId, { name }) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const n = str(name);
    if (n.length < 2) return { code: 422, body: { error: 'nama kategori minimal 2 karakter' } };
    const r = await onDup(withDb({ userId: user.id, tenantId }, (c) => c.query(
      'insert into product_categories (id, tenant_id, name) values ($1, $2, $3) returning id, tenant_id, name, created_at',
      [UUID(), tenantId, n],
    )));
    if (!r) return { code: 409, body: { error: 'kategori sudah ada' } };
    return { code: 201, body: { category: r.rows[0] } };
  }

  async function listCategories(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'inventory.view');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      'select id, tenant_id, name, created_at from product_categories where tenant_id = $1 order by name',
      [tenantId],
    ));
    return { code: 200, body: { categories: rows } };
  }

  async function updateCategory(user, tenantId, id, { name }) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const n = str(name);
    if (n.length < 2) return { code: 422, body: { error: 'nama kategori minimal 2 karakter' } };
    const r = await onDup(withDb({ userId: user.id, tenantId }, (c) => c.query(
      `update product_categories set name = $3 where id = $1 and tenant_id = $2
       returning id, tenant_id, name, created_at`,
      [id, tenantId, n],
    )));
    if (!r) return { code: 409, body: { error: 'kategori sudah ada' } };
    if (!r.rows.length) return { code: 404, body: { error: 'kategori tidak ditemukan' } };
    return { code: 200, body: { category: r.rows[0] } };
  }

  async function deleteCategory(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const { rowCount } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      'delete from product_categories where id = $1 and tenant_id = $2', [id, tenantId],
    ));
    if (!rowCount) return { code: 404, body: { error: 'kategori tidak ditemukan' } };
    return { code: 200, body: { ok: true } };
  }

  async function assertCategory(c, tenantId, categoryId) {
    if (categoryId === undefined) return { category_id: null };
    if (categoryId === null) return { category_id: null };
    const { rows } = await c.query(
      'select id from product_categories where id = $1 and tenant_id = $2', [categoryId, tenantId],
    );
    if (!rows.length) return { error: 'kategori tidak ditemukan di tenant ini' };
    return { category_id: categoryId };
  }

  async function createProduct(user, tenantId, body) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const name = str(body.name);
    const sku = str(body.sku);
    if (name.length < 1) return { code: 422, body: { error: 'nama produk wajib diisi' } };
    if (!sku) return { code: 422, body: { error: 'sku wajib diisi' } };
    const p = priceOf(body.price);
    if (p === null) return { code: 422, body: { error: 'harga harus angka >= 0' } };
    const barcode = str(body.barcode) || null;
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const cat = await assertCategory(c, tenantId, body.category_id);
      if (cat.error) return cat;
      return onDup(c.query(
        `insert into products (id, tenant_id, category_id, sku, barcode, name, price)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning id, tenant_id, category_id, sku, barcode, name, price, status, created_at, updated_at`,
        [UUID(), tenantId, cat.category_id, sku, barcode, name, p ?? 0],
      ));
    });
    if (!r) return { code: 409, body: { error: 'sku sudah dipakai di tenant ini' } };
    if (r.error) return { code: 422, body: { error: r.error } };
    return { code: 201, body: { product: product(r.rows[0]) } };
  }

  // pg (produksi) mengembalikan numeric sebagai string; pg-mem sebagai number.
  const product = (row) => ({ ...row, price: Number(row.price) });

  async function listProducts(user, tenantId, query) {
    const g = await requirePermission(user, tenantId, 'inventory.view');
    if (g.code) return g;
    const q = likeQ(query?.get('q') || '');
    const categoryId = str(query?.get('category_id') || '');
    const limit = Math.min(Math.max(parseInt(query?.get('limit') || '50', 10) || 50, 1), 200);
    const where = ['p.tenant_id = $1'];
    const args = [tenantId];
    if (q) {
      args.push(`${q}%`);
      where.push(`(lower(p.name) like $${args.length} or lower(p.sku) like $${args.length} or lower(coalesce(p.barcode, '')) like $${args.length})`);
    }
    if (categoryId) {
      args.push(categoryId);
      where.push(`p.category_id = $${args.length}`);
    }
    args.push(limit);
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select p.id, p.tenant_id, p.category_id, p.sku, p.barcode, p.name, p.price, p.status, p.created_at, p.updated_at
       from products p where ${where.join(' and ')} order by p.created_at desc limit $${args.length}`,
      args,
    ));
    return { code: 200, body: { products: rows.map(product) } };
  }

  async function getProduct(c, tenantId, id) {
    const { rows } = await c.query(
      `select id, tenant_id, category_id, sku, barcode, name, price, status, created_at, updated_at
       from products where id = $1 and tenant_id = $2`, [id, tenantId],
    );
    if (!rows.length) return null;
    const p = product(rows[0]);
    const { rows: variants } = await c.query(
      `select id, product_id, tenant_id, sku, name, price, created_at from product_variants
       where product_id = $1 and tenant_id = $2 order by created_at`, [id, tenantId],
    );
    return { ...p, variants: variants.map((v) => ({ ...v, price: v.price === null ? null : Number(v.price) })) };
  }

  async function detailProduct(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'inventory.view');
    if (g.code) return g;
    const p = await withDb({ userId: user.id, tenantId }, (c) => getProduct(c, tenantId, id));
    if (!p) return { code: 404, body: { error: 'produk tidak ditemukan' } };
    return { code: 200, body: { product: p } };
  }

  async function updateProduct(user, tenantId, id, body) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const patch = {};
    if (body.name !== undefined) {
      const n = str(body.name);
      if (n.length < 1) return { code: 422, body: { error: 'nama produk wajib diisi' } };
      patch.name = n;
    }
    if (body.sku !== undefined) {
      const s = str(body.sku);
      if (!s) return { code: 422, body: { error: 'sku wajib diisi' } };
      patch.sku = s;
    }
    if (body.barcode !== undefined) patch.barcode = str(body.barcode) || null;
    if (body.price !== undefined) {
      const p = priceOf(body.price);
      if (p === null) return { code: 422, body: { error: 'harga harus angka >= 0' } };
      patch.price = p;
    }
    if (!Object.keys(patch).length && body.category_id === undefined) {
      return { code: 422, body: { error: 'tidak ada perubahan' } };
    }
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      if (body.category_id !== undefined) {
        const cat = await assertCategory(c, tenantId, body.category_id);
        if (cat.error) return cat;
        patch.category_id = cat.category_id;
      }
      const sets = Object.keys(patch).map((k, i) => `${k} = $${i + 3}`);
      if (!sets.length) return { rows: [] };
      return onDup(c.query(
        `update products set ${sets.join(', ')}, updated_at = now()
         where id = $1 and tenant_id = $2
         returning id, tenant_id, category_id, sku, barcode, name, price, status, created_at, updated_at`,
        [id, tenantId, ...Object.values(patch)],
      ));
    });
    if (r.error) return { code: 422, body: { error: r.error } };
    if (!r || !r.rows.length) {
      return { code: r ? 404 : 409, body: { error: r ? 'produk tidak ditemukan' : 'sku sudah dipakai di tenant ini' } };
    }
    return { code: 200, body: { product: product(r.rows[0]) } };
  }

  async function deleteProduct(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const { rowCount } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      'delete from products where id = $1 and tenant_id = $2', [id, tenantId],
    ));
    if (!rowCount) return { code: 404, body: { error: 'produk tidak ditemukan' } };
    return { code: 200, body: { ok: true } };
  }

  async function createVariant(user, tenantId, productId, body) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const name = str(body.name);
    if (name.length < 1) return { code: 422, body: { error: 'nama varian wajib diisi' } };
    const p = priceOf(body.price);
    if (p === null) return { code: 422, body: { error: 'harga harus angka >= 0' } };
    const sku = str(body.sku) || null;
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const own = await c.query('select id from products where id = $1 and tenant_id = $2', [productId, tenantId]);
      if (!own.rows.length) return { notfound: true };
      return onDup(c.query(
        `insert into product_variants (id, product_id, tenant_id, sku, name, price)
         values ($1, $2, $3, $4, $5, $6)
         returning id, product_id, tenant_id, sku, name, price, created_at`,
        [UUID(), productId, tenantId, sku, name, p ?? null],
      ));
    });
    if (!r) return { code: 409, body: { error: 'sku sudah dipakai di tenant ini' } };
    if (r.notfound) return { code: 404, body: { error: 'produk tidak ditemukan' } };
    const v = r.rows[0];
    return { code: 201, body: { variant: { ...v, price: v.price === null ? null : Number(v.price) } } };
  }

  async function listVariants(user, tenantId, productId) {
    const g = await requirePermission(user, tenantId, 'inventory.view');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, async (c) => {
      const own = await c.query('select id from products where id = $1 and tenant_id = $2', [productId, tenantId]);
      if (!own.rows.length) return { notfound: true };
      return c.query(
        `select id, product_id, tenant_id, sku, name, price, created_at from product_variants
         where product_id = $1 and tenant_id = $2 order by created_at`, [productId, tenantId],
      );
    });
    if (rows.notfound) return { code: 404, body: { error: 'produk tidak ditemukan' } };
    return { code: 200, body: { variants: rows.map((v) => ({ ...v, price: v.price === null ? null : Number(v.price) })) } };
  }

  async function updateVariant(user, tenantId, productId, id, body) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const patch = {};
    if (body.name !== undefined) {
      const n = str(body.name);
      if (n.length < 1) return { code: 422, body: { error: 'nama varian wajib diisi' } };
      patch.name = n;
    }
    if (body.sku !== undefined) patch.sku = str(body.sku) || null;
    if (body.price !== undefined) {
      const p = priceOf(body.price);
      if (p === null) return { code: 422, body: { error: 'harga harus angka >= 0' } };
      patch.price = p;
    }
    const sets = Object.keys(patch).map((k, i) => `${k} = $${i + 4}`);
    if (!sets.length) return { code: 422, body: { error: 'tidak ada perubahan' } };
    const r = await onDup(withDb({ userId: user.id, tenantId }, (c) => c.query(
      `update product_variants set ${sets.join(', ')} where id = $1 and product_id = $2 and tenant_id = $3
       returning id, product_id, tenant_id, sku, name, price, created_at`,
      [id, productId, tenantId, ...Object.values(patch)],
    )));
    if (!r) return { code: 409, body: { error: 'sku sudah dipakai di tenant ini' } };
    if (!r.rows.length) return { code: 404, body: { error: 'varian tidak ditemukan' } };
    const v = r.rows[0];
    return { code: 200, body: { variant: { ...v, price: v.price === null ? null : Number(v.price) } } };
  }

  async function deleteVariant(user, tenantId, productId, id) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const { rowCount } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      'delete from product_variants where id = $1 and product_id = $2 and tenant_id = $3',
      [id, productId, tenantId],
    ));
    if (!rowCount) return { code: 404, body: { error: 'varian tidak ditemukan' } };
    return { code: 200, body: { ok: true } };
  }

  return {
    createCategory, listCategories, updateCategory, deleteCategory,
    createProduct, listProducts, detailProduct, updateProduct, deleteProduct,
    createVariant, listVariants, updateVariant, deleteVariant,
  };
}

// UMKM-021: outlet/gudang, stok per outlet, transfer antar outlet.
// Baca = inventory.view, tulis = inventory.manage. Stok di level produk;
// ponytail: stok per varian menyusul bila dibutuhkan (tambah variant_id + unique index coalesce).
export function createOutlets({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const str = (v) => String(v ?? '').trim();
  const qtyOf = (v) => {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 1000) / 1000 : null;
  };
  const onDup = (p) => p.catch((err) => {
    if (err.code === '23505') return null; // unique violation: nama outlet sudah dipakai
    throw err;
  });

  async function createOutlet(user, tenantId, { name }) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const n = str(name);
    if (n.length < 2) return { code: 422, body: { error: 'nama outlet minimal 2 karakter' } };
    const r = await onDup(withDb({ userId: user.id, tenantId }, (c) => c.query(
      'insert into outlets (id, tenant_id, name) values ($1, $2, $3) returning id, tenant_id, name, status, created_at',
      [UUID(), tenantId, n],
    )));
    if (!r) return { code: 409, body: { error: 'outlet sudah ada' } };
    return { code: 201, body: { outlet: r.rows[0] } };
  }

  async function listOutlets(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'inventory.view');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      'select id, tenant_id, name, status, created_at from outlets where tenant_id = $1 order by created_at',
      [tenantId],
    ));
    return { code: 200, body: { outlets: rows } };
  }

  async function updateOutlet(user, tenantId, id, { name }) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const n = str(name);
    if (n.length < 2) return { code: 422, body: { error: 'nama outlet minimal 2 karakter' } };
    const r = await onDup(withDb({ userId: user.id, tenantId }, (c) => c.query(
      `update outlets set name = $3 where id = $1 and tenant_id = $2
       returning id, tenant_id, name, status, created_at`,
      [id, tenantId, n],
    )));
    if (!r) return { code: 409, body: { error: 'outlet sudah ada' } };
    if (!r.rows.length) return { code: 404, body: { error: 'outlet tidak ditemukan' } };
    return { code: 200, body: { outlet: r.rows[0] } };
  }

  async function deleteOutlet(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    try {
      const { rowCount } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
        'delete from outlets where id = $1 and tenant_id = $2', [id, tenantId],
      ));
      if (!rowCount) return { code: 404, body: { error: 'outlet tidak ditemukan' } };
      return { code: 200, body: { ok: true } };
    } catch (err) {
      // pg-mem tidak mengisi err.code untuk FK violation; real Postgres = 23503.
      if (err.code === '23503' || /foreign key/i.test(err.message)) {
        return { code: 409, body: { error: 'outlet masih dipakai (stok atau transfer)' } };
      }
      throw err;
    }
  }

  // Stok absolut per outlet (stock opname). Upsert satu baris per (outlet, produk).
  async function setStock(user, tenantId, outletId, { product_id, qty }) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const q = qtyOf(qty);
    if (q === null) return { code: 422, body: { error: 'qty harus angka >= 0' } };
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const out = await c.query('select id from outlets where id = $1 and tenant_id = $2', [outletId, tenantId]);
      if (!out.rows.length) return { notfound: 'outlet tidak ditemukan' };
      const prod = await c.query('select id from products where id = $1 and tenant_id = $2', [product_id, tenantId]);
      if (!prod.rows.length) return { notfound: 'produk tidak ditemukan di tenant ini' };
      const { rows } = await c.query(
        `insert into stock_levels (id, tenant_id, outlet_id, product_id, qty)
         values ($1, $2, $3, $4, $5)
         on conflict (outlet_id, product_id) do update set qty = excluded.qty, updated_at = now()
         returning product_id, qty, updated_at`,
        [UUID(), tenantId, outletId, product_id, q],
      );
      return { stock: rows[0] };
    });
    if (r.notfound) return { code: 404, body: { error: r.notfound } };
    return { code: 200, body: { stock: { ...r.stock, qty: Number(r.stock.qty) } } };
  }

  async function getStock(user, tenantId, outletId) {
    const g = await requirePermission(user, tenantId, 'inventory.view');
    if (g.code) return g;
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const out = await c.query(
        'select id, tenant_id, name, status, created_at from outlets where id = $1 and tenant_id = $2',
        [outletId, tenantId],
      );
      if (!out.rows.length) return { notfound: true };
      const { rows } = await c.query(
        `select s.product_id, p.sku, p.name, s.qty, s.updated_at
         from stock_levels s join products p on p.id = s.product_id
         where s.outlet_id = $1 and s.tenant_id = $2 order by p.name`,
        [outletId, tenantId],
      );
      return { outlet: out.rows[0], items: rows };
    });
    if (r.notfound) return { code: 404, body: { error: 'outlet tidak ditemukan' } };
    return {
      code: 200,
      body: { outlet: r.outlet, items: r.items.map((i) => ({ ...i, qty: Number(i.qty) })) },
    };
  }

  // Transfer atomik: kurangi stok asal (ditolak bila tidak cukup), tambah tujuan,
  // catat transfer + item. Semua dalam satu transaksi (rollback bila gagal).
  async function createTransfer(user, tenantId, body) {
    const g = await requirePermission(user, tenantId, 'inventory.manage');
    if (g.code) return g;
    const { from_outlet_id: from, to_outlet_id: to } = body;
    const items = Array.isArray(body.items) ? body.items : [];
    const norm = [];
    for (const it of items) {
      const q = qtyOf(it?.qty);
      if (!it?.product_id || q === null || q <= 0) {
        return { code: 422, body: { error: 'item transfer butuh product_id dan qty > 0' } };
      }
      norm.push({ product_id: it.product_id, qty: q });
    }
    if (!from || !to) return { code: 422, body: { error: 'outlet asal dan tujuan wajib diisi' } };
    if (from === to) return { code: 422, body: { error: 'outlet asal dan tujuan harus berbeda' } };
    if (!norm.length) return { code: 422, body: { error: 'minimal satu item transfer' } };
    const transferId = UUID();
    try {
      await withDb({ userId: user.id, tenantId }, async (c) => {
        for (const oid of [from, to]) {
          const o = await c.query('select id from outlets where id = $1 and tenant_id = $2', [oid, tenantId]);
          if (!o.rows.length) throw Object.assign(new Error('outlet tidak ditemukan di tenant ini'), { umkmCode: 404 });
        }
        for (const it of norm) {
          const dec = await c.query(
            `update stock_levels set qty = qty - $4, updated_at = now()
             where outlet_id = $1 and product_id = $2 and tenant_id = $3 and qty >= $4 returning qty`,
            [from, it.product_id, tenantId, it.qty],
          );
          if (!dec.rows.length) {
            throw Object.assign(new Error('stok tidak cukup di outlet asal'), { umkmCode: 409 });
          }
          await c.query(
            `insert into stock_levels (id, tenant_id, outlet_id, product_id, qty)
             values ($1, $2, $3, $4, $5)
             on conflict (outlet_id, product_id) do update set qty = stock_levels.qty + excluded.qty, updated_at = now()`,
            [UUID(), tenantId, to, it.product_id, it.qty],
          );
        }
        await c.query(
          `insert into stock_transfers (id, tenant_id, from_outlet_id, to_outlet_id, created_by)
           values ($1, $2, $3, $4, $5)`,
          [transferId, tenantId, from, to, user.id],
        );
        for (const it of norm) {
          await c.query(
            `insert into stock_transfer_items (id, transfer_id, tenant_id, product_id, qty)
             values ($1, $2, $3, $4, $5)`,
            [UUID(), transferId, tenantId, it.product_id, it.qty],
          );
        }
        return { transferId };
      });
    } catch (err) {
      if (err.umkmCode) return { code: err.umkmCode, body: { error: err.message } };
      throw err;
    }
    return {
      code: 201,
      body: { transfer: { id: transferId, tenant_id: tenantId, from_outlet_id: from, to_outlet_id: to, items: norm } },
    };
  }

  async function listTransfers(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'inventory.view');
    if (g.code) return g;
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const t = await c.query(
        `select t.id, t.tenant_id, t.from_outlet_id, t.to_outlet_id, t.created_by, t.created_at,
                fo.name as from_outlet_name, dst.name as to_outlet_name
         from stock_transfers t
         join outlets fo on fo.id = t.from_outlet_id
         join outlets dst on dst.id = t.to_outlet_id
         where t.tenant_id = $1 order by t.created_at desc`,
        [tenantId],
      );
      const items = await c.query(
        'select transfer_id, product_id, qty from stock_transfer_items where tenant_id = $1',
        [tenantId],
      );
      return { t: t.rows, items: items.rows };
    });
    const byTransfer = new Map(r.items.map((i) => [i.transfer_id, []]));
    for (const i of r.items) {
      byTransfer.get(i.transfer_id).push({ product_id: i.product_id, qty: Number(i.qty) });
    }
    return {
      code: 200,
      body: { transfers: r.t.map((t) => ({ ...t, items: byTransfer.get(t.id) || [] })) },
    };
  }

  return { createOutlet, listOutlets, updateOutlet, deleteOutlet, setStock, getStock, createTransfer, listTransfers };
}

// UMKM-030: layar kasir. Cart ada di klien; checkout = satu POST satu transaksi (< 3 detik).
// Diskon order-level persen/nominal; pajak dari tax_rate tenant (dapat dikonfigurasi).
// ponytail: stok belum dipotong saat checkout (UMKM-022); pembayaran di createPayments (UMKM-031).
export function createSales({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const r2 = (n) => Math.round(n * 100) / 100;
  const NUM_FIELDS = ['subtotal', 'discount_value', 'discount_amount', 'tax_rate', 'tax_amount', 'total'];
  // pg (produksi) mengembalikan numeric sebagai string; pg-mem sebagai number.
  const num = (s) => ({
    ...s,
    ...Object.fromEntries(NUM_FIELDS.map((k) => [k, s[k] === null ? null : Number(s[k])])),
  });

  function discOf(d) {
    if (d === undefined || d === null) return { type: null, value: null };
    const type = String(d.type || '');
    const v = Number(d.value);
    if (type !== 'percent' && type !== 'amount') return { error: 'tipe diskon harus percent atau amount' };
    if (!Number.isFinite(v) || v <= 0) return { error: 'nilai diskon harus angka > 0' };
    if (type === 'percent' && v > 100) return { error: 'diskon persen maksimal 100' };
    return { type, value: r2(v) };
  }

  async function getSettings(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      'select tax_rate from tenants where id = $1', [tenantId],
    ));
    return { code: 200, body: { settings: { tax_rate: Number(rows[0].tax_rate) } } };
  }

  async function updateSettings(user, tenantId, { tax_rate } = {}) {
    const g = await requirePermission(user, tenantId, 'settings.manage');
    if (g.code) return g;
    const r = Number(tax_rate);
    if (!Number.isFinite(r) || r < 0 || r > 1) {
      return { code: 422, body: { error: 'tax_rate harus angka 0-1 (mis. 0.11 untuk 11%)' } };
    }
    const v = Math.round(r * 10000) / 10000;
    await withDb({ userId: user.id, tenantId }, (c) => c.query(
      'update tenants set tax_rate = $2 where id = $1', [tenantId, v],
    ));
    return { code: 200, body: { settings: { tax_rate: v } } };
  }

  async function createSale(user, tenantId, body) {
    const g = await requirePermission(user, tenantId, 'sales.create');
    if (g.code) return g;
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length < 1 || items.length > 200) return { code: 422, body: { error: 'butuh 1-200 item' } };
    // Item sama digabung (kasir scan dua kali); qty tiga desimal.
    const byProduct = new Map();
    for (const it of items) {
      const q = Number(it?.qty);
      if (!UUID_RE.test(String(it?.product_id || '')) || !Number.isFinite(q) || q <= 0) {
        return { code: 422, body: { error: 'item butuh product_id (uuid) dan qty > 0' } };
      }
      byProduct.set(it.product_id, Math.round(((byProduct.get(it.product_id) || 0) + q) * 1000) / 1000);
    }
    const ids = [...byProduct.keys()];
    const disc = discOf(body.discount);
    if (disc.error) return { code: 422, body: { error: disc.error } };
    const saleId = UUID();
    const out = await withDb({ userId: user.id, tenantId }, async (c) => {
      const t = await c.query('select tax_rate from tenants where id = $1', [tenantId]);
      if (!t.rows.length) return { notfound: true };
      const taxRate = Number(t.rows[0].tax_rate) || 0;
      const ph = ids.map((_, i) => `$${i + 2}`).join(', ');
      const { rows } = await c.query(
        `select id, sku, name, price from products
         where tenant_id = $1 and id in (${ph}) and status = 'active'`,
        [tenantId, ...ids],
      );
      if (rows.length !== ids.length) return { notfound: true };
      const lines = rows.map((p, i) => {
        const qty = byProduct.get(p.id);
        const unitPrice = Number(p.price) || 0;
        return {
          product_id: p.id, line_no: i + 1, sku: p.sku, name: p.name, qty,
          unit_price: unitPrice, line_total: r2(unitPrice * qty),
        };
      });
      const subtotal = r2(lines.reduce((s, l) => s + l.line_total, 0));
      let discountAmount = 0;
      if (disc.type === 'percent') discountAmount = r2((subtotal * disc.value) / 100);
      else if (disc.type === 'amount') discountAmount = r2(disc.value);
      if (discountAmount > subtotal) return { error: 'diskon melebihi subtotal' };
      const taxable = r2(subtotal - discountAmount);
      const taxAmount = r2(taxable * taxRate);
      const total = r2(taxable + taxAmount);
      const ins = await c.query(
        `insert into sales (id, tenant_id, subtotal, discount_type, discount_value, discount_amount, tax_rate, tax_amount, total, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning created_at`,
        [saleId, tenantId, subtotal, disc.type, disc.value, discountAmount, taxRate, taxAmount, total, user.id],
      );
      for (const l of lines) {
        await c.query(
          `insert into sale_items (id, sale_id, tenant_id, product_id, line_no, sku, name, qty, unit_price, line_total)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [UUID(), saleId, tenantId, l.product_id, l.line_no, l.sku, l.name, l.qty, l.unit_price, l.line_total],
        );
      }
      return {
        sale: {
          id: saleId, tenant_id: tenantId, subtotal,
          discount_type: disc.type, discount_value: disc.value, discount_amount: discountAmount,
          tax_rate: taxRate, tax_amount: taxAmount, total,
          created_at: ins.rows[0].created_at, items: lines,
        },
      };
    });
    if (out.notfound) return { code: 422, body: { error: 'ada produk tidak ditemukan/arsip di tenant ini' } };
    if (out.error) return { code: 422, body: { error: out.error } };
    return { code: 201, body: { sale: out.sale } };
  }

  async function listSales(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select id, tenant_id, subtotal, discount_type, discount_value, discount_amount,
              tax_rate, tax_amount, total, created_by, created_at
       from sales where tenant_id = $1 order by created_at desc limit 100`,
      [tenantId],
    ));
    return { code: 200, body: { sales: rows.map(num) } };
  }

  async function getSale(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const { rows } = await c.query('select * from sales where id = $1 and tenant_id = $2', [id, tenantId]);
      if (!rows.length) return { notfound: true };
      const { rows: items } = await c.query(
        `select id, product_id, line_no, sku, name, qty, unit_price, line_total
         from sale_items where sale_id = $1 order by line_no`,
        [id],
      );
      const { rows: pays } = await c.query(
        `select id, method, amount, status, order_id, transaction_id, paid_at, created_at
         from payments where sale_id = $1 order by created_at`,
        [id],
      );
      return { sale: rows[0], items: items.map((i) => ({ ...i, qty: Number(i.qty), unit_price: Number(i.unit_price), line_total: Number(i.line_total) })), payments: pays.map((p) => ({ ...p, amount: Number(p.amount) })) };
    });
    if (r.notfound) return { code: 404, body: { error: 'sale tidak ditemukan' } };
    return { code: 200, body: { sale: { ...num(r.sale), items: r.items, payments: r.payments } } };
  }

  return { getSettings, updateSettings, createSale, listSales, getSale };
}

// UMKM-031: pembayaran tunai (fallback, langsung paid) dan QRIS dinamis Midtrans.
// Webhook idempoten: guard transisi di applyStatus ('paid' terminal, status sama = no-op)
// + signature sha512(order_id+status_code+gross_amount+serverKey). Rekonsiliasi = tarik
// status Midtrans /v2/{order_id}/status lalu lewati guard transisi yang sama.
// ponytail: charge/sync dilakukan di dalam transaksi DB (latensi Midtrans rendah);
// pindahkan ke luar tx + retry bila Midtrans sering lambat.
export function createPayments({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const cfg = () => ({
    key: process.env.MIDTRANS_SERVER_KEY || '',
    base: process.env.MIDTRANS_IS_PRODUCTION === 'true'
      ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com',
  });
  const midtransAuth = (key) => 'Basic ' + Buffer.from(`${key}:`).toString('base64');

  const paid = (s) => ['capture', 'settlement'].includes(s);
  const failed = (s) => ['deny', 'cancel', 'expire', 'failure'].includes(s);
  const statusOf = (s) => (paid(s) ? 'paid' : failed(s) ? 'failed' : 'pending');

  // 'paid' terminal; status sama = no-op → replay webhook aman (idempoten).
  async function applyStatus(c, paymentId, status, transactionId) {
    const { rows } = await c.query(
      `update payments set status = $2, transaction_id = coalesce($3, transaction_id),
        paid_at = case when $2 = 'paid' then now() else paid_at end, updated_at = now()
       where id = $1 and status <> $2 and status <> 'paid' returning id, sale_id`,
      [paymentId, status, transactionId],
    );
    if (rows.length && status === 'paid') {
      await c.query("update sales set status = 'paid' where id = $1 and status <> 'paid'", [rows[0].sale_id]);
    }
    return rows.length > 0;
  }

  const row = (p) => ({ ...p, amount: Number(p.amount) });

  async function createPayment(user, tenantId, saleId, { method } = {}) {
    const g = await requirePermission(user, tenantId, 'sales.create');
    if (g.code) return g;
    if (method !== 'cash' && method !== 'qris') {
      return { code: 422, body: { error: 'metode harus cash atau qris' } };
    }
    const { key, base } = cfg();
    if (method === 'qris' && !key) {
      return { code: 503, body: { error: 'Midtrans belum dikonfigurasi (MIDTRANS_SERVER_KEY)' } };
    }
    return withDb({ userId: user.id, tenantId }, async (c) => {
      // Lock baris sale: dua pembayaran bersamaan antre, cek duplikat lihat hasil commit pertama.
      const s = await c.query('select id, total, status from sales where id = $1 and tenant_id = $2 for update', [saleId, tenantId]);
      if (!s.rows.length) return { notfound: true };
      const sale = s.rows[0];
      if (sale.status === 'paid') return { conflict: true };
      const dup = await c.query(
        `select id from payments where sale_id = $1 and status in ('pending','paid')`, [saleId],
      );
      if (dup.rows.length) return { conflict: true };
      const amount = Number(sale.total);
      if (method === 'cash') {
        const { rows } = await c.query(
          `insert into payments (id, tenant_id, sale_id, method, amount, status, paid_at)
           values ($1,$2,$3,'cash',$4,'paid',now()) returning *`,
          [UUID(), tenantId, saleId, amount],
        );
        await c.query("update sales set status = 'paid' where id = $1 and status <> 'paid'", [saleId]);
        return { code: 201, body: { payment: row(rows[0]) } };
      }
      // QRIS dinamis: order_id unik per charge, QR spesifik transaksi ini.
      const orderId = `umkm-${saleId}-${Date.now()}`;
      const charge = await fetch(`${base}/v2/charge`, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', authorization: midtransAuth(key) },
        body: JSON.stringify({
          payment_type: 'qris',
          qris: { acquirer: 'gopay' },
          transaction_details: { order_id: orderId, gross_amount: amount },
        }),
      }).catch(() => null);
      if (!charge) return { error: 'Midtrans tidak dapat dihubungi' };
      const body = await charge.json().catch(() => ({}));
      if (!charge.ok || body.status_code !== '201' || !body.qr_string) {
        return { error: `Midtrans gagal membuat QRIS: ${body.status_message || 'respon tidak dikenal'}` };
      }
      const { rows } = await c.query(
        `insert into payments (id, tenant_id, sale_id, method, amount, status, order_id, transaction_id, qr_string)
         values ($1,$2,$3,'qris',$4,'pending',$5,$6,$7) returning *`,
        [UUID(), tenantId, saleId, amount, orderId, body.transaction_id, body.qr_string],
      );
      return { code: 201, body: { payment: row(rows[0]) } };
    }).then((out) => {
      if (out.notfound) return { code: 404, body: { error: 'sale tidak ditemukan' } };
      if (out.conflict) return { code: 409, body: { error: 'sale sudah punya pembayaran aktif' } };
      if (out.error) return { code: 502, body: { error: out.error } };
      return out;
    });
  }

  async function listPayments(user, tenantId, saleId) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select id, method, amount, status, order_id, transaction_id, qr_string, paid_at, created_at
       from payments where sale_id = $1 and tenant_id = $2 order by created_at`,
      [saleId, tenantId],
    ));
    return { code: 200, body: { payments: rows.map(row) } };
  }

  // Webhook Midtrans: autentikasi via signature, bukan sesi.
  async function webhook(body = {}) {
    const { key, base } = cfg();
    if (!key) return { code: 503, body: { error: 'Midtrans belum dikonfigurasi' } };
    const { order_id, status_code, gross_amount, transaction_status, transaction_id, signature_key } = body;
    const expect = crypto.createHash('sha512')
      .update(`${order_id}${status_code}${gross_amount}${key}`).digest('hex');
    const got = String(signature_key || '');
    if (got.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expect))) {
      return { code: 403, body: { error: 'signature tidak valid' } };
    }
    const r = await withDb({}, async (c) => {
      const p = await c.query('select id, amount, status from payments where order_id = $1', [order_id]);
      if (!p.rows.length) return { notfound: true };
      if (Number(gross_amount) !== Number(p.rows[0].amount)) return { mismatch: true };
      const changed = await applyStatus(c, p.rows[0].id, statusOf(transaction_status), transaction_id);
      return { changed, status: statusOf(transaction_status) };
    });
    if (r.notfound) return { code: 404, body: { error: 'order tidak dikenal' } };
    if (r.mismatch) return { code: 422, body: { error: 'gross_amount tidak cocok' } };
    return { code: 200, body: { ok: true, status: r.status, changed: r.changed } };
  }

  // Rekonsiliasi status: tarik keadaan terkini dari Midtrans (bila webhook telat/hilang).
  async function reconcile(user, tenantId, paymentId) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const { key, base } = cfg();
    if (!key) return { code: 503, body: { error: 'Midtrans belum dikonfigurasi (MIDTRANS_SERVER_KEY)' } };
    const out = await withDb({ userId: user.id, tenantId }, async (c) => {
      const p = await c.query('select * from payments where id = $1 and tenant_id = $2', [paymentId, tenantId]);
      if (!p.rows.length) return { notfound: true };
      const pay = p.rows[0];
      if (pay.method === 'cash') return { cash: true };
      const st = await fetch(`${base}/v2/${pay.order_id}/status`, {
        headers: { accept: 'application/json', authorization: midtransAuth(key) },
      }).catch(() => null);
      if (!st) return { error: 'Midtrans tidak dapat dihubungi' };
      const body = await st.json().catch(() => ({}));
      if (!st.ok || !body.transaction_status) return { error: `Midtrans gagal: ${body.status_message || 'respon tidak dikenal'}` };
      const status = statusOf(body.transaction_status);
      const changed = await applyStatus(c, pay.id, status, body.transaction_id);
      const { rows } = await c.query('select * from payments where id = $1', [pay.id]);
      return { changed, payment: row(rows[0]), midtrans_status: body.transaction_status };
    });
    if (out.notfound) return { code: 404, body: { error: 'pembayaran tidak ditemukan' } };
    if (out.cash) return { code: 422, body: { error: 'pembayaran tunai tidak perlu rekonsiliasi' } };
    if (out.error) return { code: 502, body: { error: out.error } };
    return { code: 200, body: { payment: out.payment, changed: out.changed, midtrans_status: out.midtrans_status } };
  }

  return { createPayment, listPayments, webhook, reconcile };
}

// UMKM-040: invoice & penawaran. Buat draft, kirim (tulis email_outbox, status sent),
// tandai paid, PDF dari template per tenant (bisa diubah via PUT invoice-template).
// Baca = sales.view, tulis = sales.create, template = settings.manage.
export function createInvoices({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const r2 = (n) => Math.round(n * 100) / 100;
  const NUM_FIELDS = ['subtotal', 'tax_rate', 'tax_amount', 'total'];
  // pg (produksi) mengembalikan numeric sebagai string; pg-mem sebagai number.
  const num = (s) => ({
    ...s,
    ...Object.fromEntries(NUM_FIELDS.map((k) => [k, s[k] === null ? null : Number(s[k])])),
  });

  // Template default: blok {{items}}...{{/items}} diulang per item invoice.
  const DEFAULT_TEMPLATE = [
    'INVOICE {{number}}',
    'Tanggal: {{date}}   Jatuh tempo: {{due_date}}',
    'Kepada: {{customer_name}}',
    '',
    '{{items}}',
    '{{line_no}}. {{description}} x{{qty}} @ {{unit_price}} = {{line_total}}',
    '{{/items}}',
    '',
    'Subtotal: {{subtotal}}',
    'Pajak ({{tax_rate}}): {{tax_amount}}',
    'TOTAL: {{total}}',
  ].join('\n');

  const fill = (s, kv) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => String(kv[k] ?? ''));

  function renderTemplate(tpl, inv, items) {
    const m = tpl.match(/^([\s\S]*?)\{\{items\}\}([\s\S]*?)\{\{\/items\}\}([\s\S]*)$/);
    const [pre, itemTpl, post] = m ? [m[1], m[2], m[3]] : [tpl, '', ''];
    const itemLines = itemTpl.replace(/^\n|\n$/g, '').length
      ? items.map((it) => fill(itemTpl.replace(/^\n|\n$/g, ''), it))
      : [];
    const head = {
      ...num(inv), number: inv.number,
      date: new Date(inv.created_at).toISOString().slice(0, 10),
      due_date: inv.due_date ? new Date(inv.due_date).toISOString().slice(0, 10) : '-',
      customer_name: inv.customer_name,
    };
    return [...fill(pre, head).split('\n'), ...itemLines, ...fill(post, head).split('\n')];
  }

  // PDF satu halaman, teks saja, tanpa dependensi (stdlib): objek PDF + xref manual.
  function invoicePdf(lines) {
    const esc = (s) => String(s)
      .replace(/[^\x20-\x7e]/g, '?')
      .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const content = `BT /F1 11 Tf 14 TL 40 800 Td\n${lines.map((l) => `(${esc(l)}) Tj T*`).join('\n')}\nET`;
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    ];
    let out = '%PDF-1.4\n';
    const offs = [];
    objects.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
      + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
      + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(out, 'latin1');
  }

  async function getTemplate(c, tenantId) {
    const { rows } = await c.query('select body from invoice_templates where tenant_id = $1', [tenantId]);
    return rows[0]?.body ?? DEFAULT_TEMPLATE;
  }

  async function getInvoice(c, tenantId, id) {
    const { rows } = await c.query('select * from invoices where id = $1 and tenant_id = $2', [id, tenantId]);
    if (!rows.length) return null;
    const { rows: items } = await c.query(
      'select line_no, description, qty, unit_price, line_total from invoice_items where invoice_id = $1 order by line_no',
      [id],
    );
    return { invoice: rows[0], items: items.map((i) => ({
      ...i, qty: Number(i.qty), unit_price: Number(i.unit_price), line_total: Number(i.line_total),
    })) };
  }

  async function createInvoice(user, tenantId, body) {
    const g = await requirePermission(user, tenantId, 'sales.create');
    if (g.code) return g;
    const customer = String(body.customer_name || '').trim();
    if (!customer) return { code: 422, body: { error: 'customer_name wajib diisi' } };
    const email = String(body.customer_email || '').trim() || null;
    if (email && !EMAIL_RE.test(email)) return { code: 422, body: { error: 'customer_email tidak valid' } };
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length < 1 || items.length > 200) return { code: 422, body: { error: 'butuh 1-200 item' } };
    const norm = [];
    for (const it of items) {
      const q = Number(it?.qty);
      const p = Number(it?.unit_price);
      const d = String(it?.description || '').trim();
      if (!d || !Number.isFinite(q) || q <= 0 || !Number.isFinite(p) || p < 0) {
        return { code: 422, body: { error: 'item butuh description, qty > 0, unit_price >= 0' } };
      }
      norm.push({ description: d, qty: Math.round(q * 1000) / 1000, unit_price: r2(p) });
    }
    const subtotal = r2(norm.reduce((s, it) => s + r2(it.unit_price * it.qty), 0));
    const taxRate = body.tax_rate === undefined ? null : Number(body.tax_rate);
    if (taxRate !== null && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 1)) {
      return { code: 422, body: { error: 'tax_rate harus angka 0-1' } };
    }
    const due = body.due_date ? String(body.due_date) : null;
    if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return { code: 422, body: { error: 'due_date format YYYY-MM-DD' } };
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const rate = taxRate === null
        ? Number((await c.query('select tax_rate from tenants where id = $1', [tenantId])).rows[0]?.tax_rate) || 0
        : taxRate;
      const taxAmount = r2(subtotal * rate);
      const total = r2(subtotal + taxAmount);
      // Nomor per tenant: urutan berdasarkan hitungan. ponytail: race kecil dilindungi
      // unique index (23505 -> 409); sequence per tenant bila volume tinggi.
      const { rows: cnt } = await c.query('select count(*)::int as n from invoices where tenant_id = $1', [tenantId]);
      const number = `INV-${new Date().toISOString().slice(0, 7).replace('-', '')}-${String(cnt[0].n + 1).padStart(4, '0')}`;
      const invId = UUID();
      try {
        const { rows } = await c.query(
          `insert into invoices (id, tenant_id, number, customer_name, customer_email, due_date, subtotal, tax_rate, tax_amount, total, created_by)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
          [invId, tenantId, number, customer, email, due, subtotal, rate, taxAmount, total, user.id],
        );
        for (const [i, it] of norm.entries()) {
          await c.query(
            `insert into invoice_items (id, invoice_id, tenant_id, line_no, description, qty, unit_price, line_total)
             values ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [UUID(), invId, tenantId, i + 1, it.description, it.qty, it.unit_price, r2(it.unit_price * it.qty)],
          );
        }
        return { invoice: rows[0] };
      } catch (err) {
        if (err.code === '23505') return { dup: true };
        throw err;
      }
    });
    if (r.dup) return { code: 409, body: { error: 'nomor invoice sudah ada, coba lagi' } };
    return { code: 201, body: { invoice: { ...num(r.invoice), items: norm.map((it, i) => ({ line_no: i + 1, ...it, line_total: r2(it.unit_price * it.qty) })) } } };
  }

  async function listInvoices(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select id, tenant_id, number, customer_name, customer_email, due_date, status,
              subtotal, tax_rate, tax_amount, total, sent_at, paid_at, created_at
       from invoices where tenant_id = $1 order by created_at desc limit 100`,
      [tenantId],
    ));
    return { code: 200, body: { invoices: rows.map(num) } };
  }

  async function detailInvoice(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const r = await withDb({ userId: user.id, tenantId }, (c) => getInvoice(c, tenantId, id));
    if (!r) return { code: 404, body: { error: 'invoice tidak ditemukan' } };
    return { code: 200, body: { invoice: { ...num(r.invoice), items: r.items } } };
  }

  async function pdfInvoice(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const inv = await getInvoice(c, tenantId, id);
      if (!inv) return { notfound: true };
      return { inv, tpl: await getTemplate(c, tenantId) };
    });
    if (r.notfound) return { code: 404, body: { error: 'invoice tidak ditemukan' } };
    return { code: 200, pdf: invoicePdf(renderTemplate(r.tpl, r.inv.invoice, r.inv.items)) };
  }

  async function sendInvoice(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'sales.create');
    if (g.code) return g;
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const inv = await getInvoice(c, tenantId, id);
      if (!inv) return { notfound: true };
      if (inv.invoice.status === 'paid') return { paid: true };
      if (!inv.invoice.customer_email) return { noemail: true };
      const tpl = await getTemplate(c, tenantId);
      const lines = renderTemplate(tpl, inv.invoice, inv.items).join('\n');
      await c.query(
        'insert into email_outbox (id, to_email, subject, body) values ($1, $2, $3, $4)',
        [UUID(), inv.invoice.customer_email, `Invoice ${inv.invoice.number}`, lines],
      );
      const { rows } = await c.query(
        `update invoices set status = 'sent', sent_at = now(), updated_at = now()
         where id = $1 and status <> 'paid' returning sent_at`,
        [id],
      );
      return { sent_at: rows[0].sent_at };
    });
    if (r.notfound) return { code: 404, body: { error: 'invoice tidak ditemukan' } };
    if (r.paid) return { code: 409, body: { error: 'invoice sudah dibayar' } };
    if (r.noemail) return { code: 422, body: { error: 'customer_email wajib untuk mengirim' } };
    return { code: 200, body: { status: 'sent', sent_at: r.sent_at } };
  }

  async function payInvoice(user, tenantId, id) {
    const g = await requirePermission(user, tenantId, 'sales.create');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `update invoices set status = 'paid', paid_at = now(), updated_at = now()
       where id = $1 and tenant_id = $2 and status <> 'paid'
       returning id, status, paid_at`,
      [id, tenantId],
    ));
    if (!rows.length) {
      const ex = await withDb({ userId: user.id, tenantId }, (c) => c.query(
        'select status from invoices where id = $1 and tenant_id = $2', [id, tenantId],
      ));
      if (!ex.rows.length) return { code: 404, body: { error: 'invoice tidak ditemukan' } };
      return { code: 409, body: { error: 'invoice sudah dibayar' } };
    }
    return { code: 200, body: { invoice: { id: rows[0].id, status: rows[0].status, paid_at: rows[0].paid_at } } };
  }

  async function getTenantTemplate(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const tpl = await withDb({ userId: user.id, tenantId }, (c) => getTemplate(c, tenantId));
    return { code: 200, body: { template: tpl } };
  }

  async function setTenantTemplate(user, tenantId, { template } = {}) {
    const g = await requirePermission(user, tenantId, 'settings.manage');
    if (g.code) return g;
    const t = String(template ?? '');
    if (!t.trim()) return { code: 422, body: { error: 'template wajib diisi' } };
    if (t.length > 10000) return { code: 422, body: { error: 'template maksimal 10000 karakter' } };
    await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `insert into invoice_templates (tenant_id, body) values ($1, $2)
       on conflict (tenant_id) do update set body = excluded.body, updated_at = now()`,
      [tenantId, t],
    ));
    return { code: 200, body: { template: t } };
  }

  return {
    createInvoice, listInvoices, detailInvoice, pdfInvoice, sendInvoice, payInvoice,
    getTenantTemplate, setTenantTemplate,
  };
}

// UMKM-041: hutang (payable) & piutang (receivable) dengan jatuh tempo. Baca =
// finance.view, tulis = finance.manage. Daftar jatuh tempo = list ?overdue=true;
// pembayaran partial menambah debt_payments hingga sisa 0 (status settled);
// aging report = sisa per bucket hari telat (current, 1-30, 31-60, 61-90, >90).
// ponytail: pihak = teks bebas (tanpa tabel partner/kontak), edit/hapus hutang
// menyusul bila alur koreksi benar-benar dibutuhkan.
export function createFinance({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const r2 = (n) => Math.round(n * 100) / 100;
  const str = (v) => String(v ?? '').trim();
  const amountOf = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? r2(n) : null;
  };
  const dateOf = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
  // pg (produksi) mengembalikan numeric/date sebagai objek/string berbeda dari pg-mem.
  const row = (d) => ({
    ...d,
    amount: Number(d.amount),
    paid_amount: Number(d.paid_amount),
    due_date: d.due_date instanceof Date ? d.due_date.toISOString().slice(0, 10) : d.due_date,
  });

  async function createDebt(user, tenantId, body) {
    const g = await requirePermission(user, tenantId, 'finance.manage');
    if (g.code) return g;
    if (body.direction !== 'payable' && body.direction !== 'receivable') {
      return { code: 422, body: { error: 'direction harus payable atau receivable' } };
    }
    const party = str(body.party_name);
    if (!party) return { code: 422, body: { error: 'party_name wajib diisi' } };
    const amount = amountOf(body.amount);
    if (amount === null) return { code: 422, body: { error: 'amount harus angka > 0' } };
    const due = dateOf(body.due_date);
    if (!due) return { code: 422, body: { error: 'due_date format YYYY-MM-DD' } };
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `insert into debts (id, tenant_id, direction, party_name, note, amount, due_date, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [UUID(), tenantId, body.direction, party, str(body.note) || null, amount, due, user.id],
    ));
    return { code: 201, body: { debt: { ...row({ ...rows[0], paid_amount: 0 }), remaining: amount, days_overdue: 0 } } };
  }

  async function listDebts(user, tenantId, query) {
    const g = await requirePermission(user, tenantId, 'finance.view');
    if (g.code) return g;
    const where = ['d.tenant_id = $1'];
    const args = [tenantId];
    const direction = query?.get('direction');
    if (direction === 'payable' || direction === 'receivable') {
      args.push(direction);
      where.push(`d.direction = $${args.length}`);
    }
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select d.id, d.tenant_id, d.direction, d.party_name, d.note, d.amount, d.due_date, d.status,
              coalesce(p.paid, 0) as paid_amount
       from debts d
       left join (select debt_id, sum(amount) as paid from debt_payments group by debt_id) p on p.debt_id = d.id
       where ${where.join(' and ')}
       order by d.due_date, d.created_at`,
      args,
    ));
    const today = new Date().toISOString().slice(0, 10);
    let debts = rows.map((d) => {
      const out = row(d);
      out.remaining = r2(out.amount - out.paid_amount);
      out.days_overdue = out.remaining > 0 && out.due_date < today
        ? Math.round((new Date(today) - new Date(out.due_date)) / 86400e3) : 0;
      return out;
    });
    // Daftar jatuh tempo: hanya sisa yang sudah lewat due date, urut due date.
    if (query?.get('overdue') === 'true') debts = debts.filter((d) => d.days_overdue > 0);
    return { code: 200, body: { debts } };
  }

  async function addDebtPayment(user, tenantId, debtId, body) {
    const g = await requirePermission(user, tenantId, 'finance.manage');
    if (g.code) return g;
    const amount = amountOf(body?.amount);
    if (amount === null) return { code: 422, body: { error: 'amount harus angka > 0' } };
    const out = await withDb({ userId: user.id, tenantId }, async (c) => {
      const d = await c.query('select amount, status from debts where id = $1 and tenant_id = $2', [debtId, tenantId]);
      if (!d.rows.length) return { notfound: true };
      if (d.rows[0].status === 'settled') return { settled: true };
      const { rows: paid } = await c.query(
        'select coalesce(sum(amount), 0) as paid from debt_payments where debt_id = $1', [debtId],
      );
      const remaining = r2(Number(d.rows[0].amount) - Number(paid[0].paid));
      if (amount > remaining) return { over: remaining };
      const ins = await c.query(
        'insert into debt_payments (id, tenant_id, debt_id, amount) values ($1,$2,$3,$4) returning id, debt_id, amount, paid_at',
        [UUID(), tenantId, debtId, amount],
      );
      const left = r2(remaining - amount);
      if (left <= 0) {
        await c.query("update debts set status = 'settled', updated_at = now() where id = $1", [debtId]);
      }
      return { payment: ins.rows[0], debt_status: left <= 0 ? 'settled' : 'open', remaining: left };
    });
    if (out.notfound) return { code: 404, body: { error: 'hutang/piutang tidak ditemukan' } };
    if (out.settled) return { code: 409, body: { error: 'sudah lunas' } };
    if (out.over !== undefined) return { code: 422, body: { error: `amount melebihi sisa ${out.over}` } };
    return { code: 201, body: { payment: { ...out.payment, amount: Number(out.payment.amount) }, debt_status: out.debt_status, remaining: out.remaining } };
  }

  // Aging report: sisa belum lunas per bucket hari telat, dipisah payable/receivable.
  // Reuse listDebts (termasuk guard finance.view-nya).
  async function agingReport(user, tenantId) {
    const { code, body } = await listDebts(user, tenantId, new URLSearchParams());
    if (code !== 200) return { code, body };
    const aging = {};
    for (const d of body.debts) {
      if (d.remaining <= 0) continue;
      const name = d.days_overdue <= 0 ? 'current'
        : d.days_overdue <= 30 ? '1-30'
        : d.days_overdue <= 60 ? '31-60'
        : d.days_overdue <= 90 ? '61-90' : '>90';
      const b = (aging[d.direction] ??= {});
      (b[name] ??= { count: 0, total: 0 });
      b[name].count += 1;
      b[name].total = r2(b[name].total + d.remaining);
    }
    return { code: 200, body: { aging } };
  }

  return { createDebt, listDebts, addDebtPayment, agingReport };
}

// UMKM-042: laporan harian, produk terlaris, kartu stok. Baca laporan penjualan =
// sales.view, kartu stok = inventory.view. Angka dihitung langsung dari transaksi
// (sales/sale_items/stock_transfer_items), bukan tabel rekap. Filter ?from&to
// (YYYY-MM-DD, inklusif) dan ?outlet_id (kartu stok). Export Excel: ?format=xls.
// ponytail: export = SpreadsheetML 2003 (dibuka Excel/LibreOffice, tanpa dependensi);
// ganti ke xlsx (zip + lib) bila klien minta format xlsx asli.
export function createReports({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const r2 = (n) => Math.round(n * 100) / 100;
  const dayOf = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
  // UMKM-042: tanggal laporan = WIB (bukan UTC), bisnis menutup buku per hari lokal.
  const wib = (v) => new Date(new Date(v).getTime() + 7 * 3600e3).toISOString().slice(0, 10);

  function rangeOf(query) {
    const from = dayOf(query?.get('from'));
    const to = dayOf(query?.get('to'));
    if (query?.get('from') && !from) return { error: 'from format YYYY-MM-DD' };
    if (query?.get('to') && !to) return { error: 'to format YYYY-MM-DD' };
    if (from && to && from > to) return { error: 'from tidak boleh setelah to' };
    return { from, to };
  }

  // Batas tanggal SQL dalam WIB (server bisa UTC): from 00:00 WIB; to inklusif sampai 23:59:59.999 WIB.
  // start = jumlah placeholder yang sudah dipakai (mis. tenant_id = $1 -> start 1).
  const rangeWhere = (from, to, start) => {
    const where = [];
    const args = [];
    if (from) { args.push(new Date(`${from}T00:00:00+07:00`)); where.push(`created_at >= $${start + args.length}`); }
    if (to) { args.push(new Date(new Date(`${to}T00:00:00+07:00`).getTime() + 86400e3 - 1)); where.push(`created_at <= $${start + args.length}`); }
    return { where, args };
  };

  // Export Excel satu sheet: SpreadsheetML, angka sebagai Number agar bisa dijumlah.
  function xls(sheet, headers, rows) {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const cell = (v) => typeof v === 'number' && Number.isFinite(v)
      ? `<Cell><Data ss:Type="Number">${v}</Data></Cell>`
      : `<Cell><Data ss:Type="String">${esc(v ?? '')}</Data></Cell>`;
    const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${esc(sheet.slice(0, 31))}"><Table>
  <Row>${headers.map(cell).join('')}</Row>
${rows.map((r) => `  <Row>${r.map(cell).join('')}</Row>`).join('\n')}
 </Table></Worksheet>
</Workbook>`;
    return Buffer.from(xml, 'utf8');
  }

  const asXls = (out, filename) => out.xls ? out : { ...out, xls: { filename, ...out.xls } };

  // Laporan harian: satu baris per tanggal penjualan, dijumlah dari baris sales.
  async function dailyReport(user, tenantId, query) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const range = rangeOf(query);
    if (range.error) return { code: 422, body: { error: range.error } };
    const { where, args } = rangeWhere(range.from, range.to, 1);
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select subtotal, discount_amount, tax_amount, total, created_at from sales
       where tenant_id = $1 and ${['1=1', ...where].join(' and ')} order by created_at`,
      [tenantId, ...args],
    ));
    const byDay = new Map();
      for (const r of rows) {
      const date = wib(r.created_at);
      let d = byDay.get(date);
      if (!d) {
        d = { date, transactions: 0, subtotal: 0, discount_amount: 0, tax_amount: 0, total: 0 };
        byDay.set(date, d);
      }
      d.transactions += 1;
      d.subtotal = r2(d.subtotal + Number(r.subtotal));
      d.discount_amount = r2(d.discount_amount + Number(r.discount_amount));
      d.tax_amount = r2(d.tax_amount + Number(r.tax_amount));
      d.total = r2(d.total + Number(r.total));
    }
    const days = [...byDay.values()];
    return {
      code: 200,
      body: { from: range.from, to: range.to, days },
      xls: { sheet: 'Penjualan Harian', headers: ['Tanggal', 'Transaksi', 'Subtotal', 'Diskon', 'Pajak', 'Total'], rows: days.map((d) => [d.date, d.transactions, d.subtotal, d.discount_amount, d.tax_amount, d.total]) },
    };
  }

  // Produk terlaris: agregat sale_items join sales (rentang sama dengan transaksi).
  async function topProducts(user, tenantId, query) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const range = rangeOf(query);
    if (range.error) return { code: 422, body: { error: range.error } };
    const limit = Math.min(Math.max(parseInt(query?.get('limit') || '10', 10) || 10, 1), 100);
    const { where, args } = rangeWhere(range.from, range.to, 1);
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select si.product_id, si.sku, si.name, si.qty, si.line_total
       from sale_items si join sales s on s.id = si.sale_id
       where s.tenant_id = $1 and ${['1=1', ...where].join(' and ')}
       order by s.created_at`,
      [tenantId, ...args],
    ));
    const byProduct = new Map();
    for (const r of rows) {
      let p = byProduct.get(r.product_id);
      if (!p) {
        p = { product_id: r.product_id, sku: r.sku, name: r.name, qty: 0, revenue: 0 };
        byProduct.set(r.product_id, p);
      }
      p.qty = Math.round((p.qty + Number(r.qty)) * 1000) / 1000;
      p.revenue = r2(p.revenue + Number(r.line_total));
    }
    const products = [...byProduct.values()].sort((a, b) => b.revenue - a.revenue || b.qty - a.qty).slice(0, limit);
    return {
      code: 200,
      body: { from: range.from, to: range.to, products },
      xls: { sheet: 'Produk Terlaris', headers: ['SKU', 'Nama', 'Qty', 'Omzet'], rows: products.map((p) => [p.sku, p.name, p.qty, p.revenue]) },
    };
  }

  // Kartu stok: mutasi transfer masuk/keluar per outlet+produk dalam rentang,
  // plus stok terkini (stock_levels). Sumber = stock_transfer_items.
  async function stockCard(user, tenantId, query) {
    const g = await requirePermission(user, tenantId, 'inventory.view');
    if (g.code) return g;
    const range = rangeOf(query);
    if (range.error) return { code: 422, body: { error: range.error } };
    const outletId = query?.get('outlet_id');
    const productId = query?.get('product_id');
    if (!UUID_RE.test(String(outletId || '')) || !UUID_RE.test(String(productId || ''))) {
      return { code: 422, body: { error: 'outlet_id dan product_id (uuid) wajib diisi' } };
    }
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const out = await c.query('select id, name from outlets where id = $1 and tenant_id = $2', [outletId, tenantId]);
      if (!out.rows.length) return { notfound: 'outlet tidak ditemukan di tenant ini' };
      const prod = await c.query('select id, sku, name from products where id = $1 and tenant_id = $2', [productId, tenantId]);
      if (!prod.rows.length) return { notfound: 'produk tidak ditemukan di tenant ini' };
      const { where, args } = rangeWhere(range.from, range.to, 3);
      const { rows } = await c.query(
        `select t.id, t.created_at, t.from_outlet_id, t.to_outlet_id, i.qty
         from stock_transfer_items i join stock_transfers t on t.id = i.transfer_id
         where t.tenant_id = $1 and i.product_id = $2
           and (t.from_outlet_id = $3 or t.to_outlet_id = $3)
           and ${['1=1', ...where].join(' and ')}
         order by t.created_at`,
        [tenantId, productId, outletId, ...args],
      );
      const cur = await c.query(
        'select qty from stock_levels where outlet_id = $1 and product_id = $2', [outletId, productId],
      );
      return { outlet: out.rows[0], product: prod.rows[0], movements: rows, current: cur.rows[0]?.qty ?? 0 };
    });
    if (r.notfound) return { code: 404, body: { error: r.notfound } };
    const movements = r.movements.map((m) => ({
      date: wib(m.created_at),
      transfer_id: m.id,
      direction: m.to_outlet_id === outletId ? 'in' : 'out',
      qty: Number(m.qty),
    }));
    const current = Number(r.current);
    return {
      code: 200,
      body: { outlet: r.outlet, product: r.product, from: range.from, to: range.to, current_qty: current, movements },
      xls: { sheet: 'Kartu Stok', headers: ['Tanggal', 'Transfer', 'Arah', 'Qty'], rows: movements.map((m) => [m.date, m.transfer_id, m.direction, m.qty]) },
    };
  }

  // Pembungkus export: ?format=xls -> buffer siap kirim + nama file.
  const withFile = (fn, filename) => async (user, tenantId, query) => {
    const out = await fn(user, tenantId, query);
    if (!out.xls) return out;
    return {
      ...out,
      xls: {
        filename: filename(user, tenantId, query),
        buffer: xls(out.xls.sheet, out.xls.headers, out.xls.rows),
      },
    };
  };

  return {
    dailyReport: withFile(dailyReport, () => `penjualan-harian-${new Date().toISOString().slice(0, 10)}.xls`),
    topProducts: withFile(topProducts, () => `produk-terlaris-${new Date().toISOString().slice(0, 10)}.xls`),
    stockCard: withFile(stockCard, (user, tid, q) => `kartu-stok-${q?.get('product_id')?.slice(0, 8)}.xls`),
  };
}

// UMKM-050: notifikasi WhatsApp Cloud API. Template harus berstatus approved sebelum
// dipakai, nomor opt-out tidak pernah dikirimi, dan setiap kiriman tercatat di
// whatsapp_messages (status pending -> sent|failed, attempts, error) agar bisa di-retry.
// Retry memakai backoff dari attempts. Status akhir disimpan lokal (webhook status Meta
// tidak dipakai) karena cukup untuk struk/invoice/alert stok.
// ponytail: outbox in-DB tanpa worker terjadwal; retry dipicu endpoint/manual.
// Tambah worker bila volume pesan tinggi.
export function createNotifications({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const MAX_ATTEMPTS = 3;
  const phoneOf = (v) => String(v ?? '').trim().replace(/[^0-9]/g, '');
  const cfg = () => ({
    token: process.env.WHATSAPP_TOKEN || '',
    phoneId: process.env.WHATSAPP_PHONE_ID || '',
  });
  const row = (m) => ({ ...m, params: m.params ? JSON.parse(m.params) : [] });

  // Satu panggilan Graph API; mengembalikan { wa_message_id } atau { error }.
  async function deliver({ token, phoneId }, to, language, templateName, params) {
    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: templateName,
          language: { code: language },
          components: params.length
            ? [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: String(p) })) }]
            : [],
        },
      }),
    }).catch(() => null);
    if (!res) return { error: 'WhatsApp tidak dapat dihubungi' };
    const out = await res.json().catch(() => ({}));
    if (!res.ok) return { error: `WhatsApp gagal: ${out.error?.message || 'respon tidak dikenal'}` };
    return { wa_message_id: out.messages?.[0]?.id || null };
  }

  // Kirim (attempt pertama). Opt-out dicek dulu; template wajib approved.
  async function sendMessage(user, tenantId, body = {}) {
    const g = await requirePermission(user, tenantId, 'sales.create');
    if (g.code) return g;
    const { token, phoneId } = cfg();
    if (!token || !phoneId) {
      return { code: 503, body: { error: 'WhatsApp belum dikonfigurasi (WHATSAPP_TOKEN/WHATSAPP_PHONE_ID)' } };
    }
    const to = phoneOf(body.to);
    if (!/^[0-9]{8,15}$/.test(to)) return { code: 422, body: { error: 'nomor tujuan tidak valid' } };
    const template = String(body.template || '').trim();
    if (!template) return { code: 422, body: { error: 'template wajib diisi' } };
    const params = Array.isArray(body.params) ? body.params.map(String) : [];
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const tpl = await c.query(
        'select language, status from whatsapp_templates where tenant_id = $1 and name = $2',
        [tenantId, template],
      );
      if (!tpl.rows.length) return { notfound: true };
      if (tpl.rows[0].status !== 'approved') return { unapproved: true };
      const opt = await c.query(
        'select phone from whatsapp_opt_outs where tenant_id = $1 and phone = $2', [tenantId, to],
      );
      if (opt.rows.length) return { opted_out: true };
      const id = UUID();
      await c.query(
        `insert into whatsapp_messages (id, tenant_id, to_phone, template, language, params)
         values ($1, $2, $3, $4, $5, $6)`,
        [id, tenantId, to, template, tpl.rows[0].language, JSON.stringify(params)],
      );
      const language = tpl.rows[0].language;
      const res = await deliver({ token, phoneId }, to, language, template, params);
      await c.query(
        `update whatsapp_messages set
           status = $2, attempts = 1, wa_message_id = $3, error = $4,
           sent_at = case when $2 = 'sent' then now() end,
           next_retry_at = case when $2 = 'failed' then now() + interval '60 seconds' end,
           updated_at = now()
         where id = $1`,
        [id, res.error ? 'failed' : 'sent', res.wa_message_id || null, res.error || null],
      );
      const { rows } = await c.query(
        `select id, to_phone, template, status, attempts, wa_message_id, error, sent_at, created_at
         from whatsapp_messages where id = $1`,
        [id],
      );
      return { message: rows[0] };
    });
    if (r.notfound) return { code: 404, body: { error: 'template tidak ditemukan' } };
    if (r.unapproved) return { code: 409, body: { error: 'template belum disetujui' } };
    if (r.opted_out) return { code: 403, body: { error: 'nomor opt-out, tidak boleh dikirimi' } };
    return { code: 201, body: { message: r.message } };
  }

  async function listMessages(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'sales.view');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select id, to_phone, template, language, params, status, attempts, wa_message_id, error,
              next_retry_at, sent_at, created_at
       from whatsapp_messages where tenant_id = $1 order by created_at desc limit 100`,
      [tenantId],
    ));
    return { code: 200, body: { messages: rows.map(row) } };
  }

  // Retry pesan failed/pending milik tenant: hormati opt-out baru & batas percobaan.
  async function retryMessage(user, tenantId, messageId) {
    const g = await requirePermission(user, tenantId, 'sales.create');
    if (g.code) return g;
    const { token, phoneId } = cfg();
    if (!token || !phoneId) {
      return { code: 503, body: { error: 'WhatsApp belum dikonfigurasi (WHATSAPP_TOKEN/WHATSAPP_PHONE_ID)' } };
    }
    const out = await withDb({ userId: user.id, tenantId }, async (c) => {
      const m = await c.query(
        'select * from whatsapp_messages where id = $1 and tenant_id = $2', [messageId, tenantId],
      );
      if (!m.rows.length) return { notfound: true };
      const msg = m.rows[0];
      if (msg.status === 'sent') return { sent: true };
      if (msg.attempts >= MAX_ATTEMPTS) return { exhausted: true };
      const opt = await c.query(
        'select phone from whatsapp_opt_outs where tenant_id = $1 and phone = $2', [tenantId, msg.to_phone],
      );
      if (opt.rows.length) return { opted_out: true };
      const params = msg.params ? JSON.parse(msg.params) : [];
      const res = await deliver({ token, phoneId }, msg.to_phone, msg.language, msg.template, params);
      const attempts = msg.attempts + 1;
      // Backoff eksponensial 60s, 120s, ... dihitung di JS (portabel pg & pg-mem).
      const nextRetry = res.error && attempts < MAX_ATTEMPTS
        ? new Date(Date.now() + 60e3 * 2 ** (attempts - 1)) : null;
      await c.query(
        `update whatsapp_messages set
           status = $2, attempts = $3, wa_message_id = coalesce($4, wa_message_id), error = $5,
           sent_at = case when $2 = 'sent' then now() end, next_retry_at = $6, updated_at = now()
         where id = $1`,
        [messageId, res.error ? 'failed' : 'sent', attempts, res.wa_message_id || null, res.error || null, nextRetry],
      );
      const { rows } = await c.query(
        `select id, to_phone, template, status, attempts, wa_message_id, error, next_retry_at, sent_at, created_at
         from whatsapp_messages where id = $1`,
        [messageId],
      );
      return { message: rows[0] };
    });
    if (out.notfound) return { code: 404, body: { error: 'pesan tidak ditemukan' } };
    if (out.sent) return { code: 409, body: { error: 'pesan sudah terkirim' } };
    if (out.exhausted) return { code: 409, body: { error: `batas ${MAX_ATTEMPTS} percobaan tercapai` } };
    if (out.opted_out) return { code: 403, body: { error: 'nomor opt-out, tidak boleh dikirimi' } };
    return { code: 200, body: { message: out.message } };
  }

  // Template: admin menyimpan body; status approved = template disetujui Meta
  // (di produksi lewat review Meta, di sini dicatat agar kirim diblokir bila belum).
  async function setTemplate(user, tenantId, name, body = {}) {
    const g = await requirePermission(user, tenantId, 'settings.manage');
    if (g.code) return g;
    const tplName = String(name || '').trim();
    if (!/^[a-z0-9_]{1,64}$/.test(tplName)) {
      return { code: 422, body: { error: 'nama template: huruf kecil/angka/underscore, maks 64' } };
    }
    const text = String(body.body || '').trim();
    if (!text) return { code: 422, body: { error: 'body template wajib diisi' } };
    const status = body.status === undefined ? 'pending' : String(body.status);
    if (!['pending', 'approved', 'rejected'].includes(status)) {
      return { code: 422, body: { error: 'status template harus pending, approved, atau rejected' } };
    }
    const language = String(body.language || 'id').trim();
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `insert into whatsapp_templates (tenant_id, name, language, body, status) values ($1, $2, $3, $4, $5)
       on conflict (tenant_id, name) do update set
         language = excluded.language, body = excluded.body, status = excluded.status, updated_at = now()
       returning tenant_id, name, language, body, status, updated_at`,
      [tenantId, tplName, language, text, status],
    ));
    return { code: 200, body: { template: rows[0] } };
  }

  async function listTemplates(user, tenantId) {
    const g = await requirePermission(user, tenantId, 'settings.manage');
    if (g.code) return g;
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select name, language, body, status, updated_at from whatsapp_templates
       where tenant_id = $1 order by name`,
      [tenantId],
    ));
    return { code: 200, body: { templates: rows } };
  }

  async function optOut(user, tenantId, body = {}) {
    const g = await requirePermission(user, tenantId, 'settings.manage');
    if (g.code) return g;
    const phone = phoneOf(body.phone);
    if (!/^[0-9]{8,15}$/.test(phone)) return { code: 422, body: { error: 'nomor tidak valid' } };
    await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `insert into whatsapp_opt_outs (tenant_id, phone, reason) values ($1, $2, $3)
       on conflict (tenant_id, phone) do nothing`,
      [tenantId, phone, String(body.reason || '').trim() || null],
    ));
    return { code: 200, body: { ok: true, phone, opted_out: true } };
  }

  // Opt-in = hapus dari daftar opt-out (hanya bila nomor memang pernah opt-out).
  async function optIn(user, tenantId, body = {}) {
    const g = await requirePermission(user, tenantId, 'settings.manage');
    if (g.code) return g;
    const phone = phoneOf(body.phone);
    if (!/^[0-9]{8,15}$/.test(phone)) return { code: 422, body: { error: 'nomor tidak valid' } };
    const { rowCount } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      'delete from whatsapp_opt_outs where tenant_id = $1 and phone = $2', [tenantId, phone],
    ));
    if (!rowCount) return { code: 404, body: { error: 'nomor tidak ada di daftar opt-out' } };
    return { code: 200, body: { ok: true, phone, opted_out: false } };
  }

  return { sendMessage, listMessages, retryMessage, setTemplate, listTemplates, optOut, optIn };
}

// UMKM-090: HR master data. Employee terpisah dari users (user_id opsional: karyawan
// tanpa akun login didukung). Semua query tenant-scoped lewat withDb; company_id wajib
// milik tenant yang sama (legal entity). Riwayat kerja & penugasan bersarang di employee.
// ponytail: konsultan/partner bukan employee (pihak eksternal, dirilis terpisah);
// attendance/payroll menyusul di UMKM-092/093.
export function createHr({ pool }) {
  const { withDb, requirePermission } = createGuard({ pool });

  const str = (v) => String(v ?? '').trim();
  const dateOf = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
  const onDup = (p) => p.catch((err) => {
    if (err.code === '23505') return null; // unique violation: employee_no sudah dipakai
    throw err;
  });

  async function createEmployee(user, tenantId, body) {
    const g = await requirePermission(user, tenantId, 'hr.employee.manage');
    if (g.code) return g;
    const name = str(body.full_name);
    if (name.length < 2) return { code: 422, body: { error: 'full_name minimal 2 karakter' } };
    const companyId = str(body.company_id);
    if (!UUID_RE.test(companyId)) return { code: 422, body: { error: 'company_id (legal entity) wajib uuid' } };
    const employeeNo = str(body.employee_no) || null;
    const userId = str(body.user_id) || null;
    if (userId && !UUID_RE.test(userId)) return { code: 422, body: { error: 'user_id tidak valid' } };
    const hiredOn = body.hired_on ? dateOf(body.hired_on) : null;
    if (body.hired_on && !hiredOn) return { code: 422, body: { error: 'hired_on format YYYY-MM-DD' } };
    const email = str(body.email) || null;
    if (email && !EMAIL_RE.test(email)) return { code: 422, body: { error: 'email tidak valid' } };
    const r = await onDup(withDb({ userId: user.id, tenantId }, async (c) => {
      const co = await c.query('select id from companies where id = $1 and tenant_id = $2', [companyId, tenantId]);
      if (!co.rows.length) return { notfound: 'legal entity (company) tidak ditemukan di tenant ini' };
      // user_id hanya tautan; karyawan tanpa akun tetap valid.
      if (userId) {
        const u = await c.query('select id from users where id = $1', [userId]);
        if (!u.rows.length) return { notfound: 'user tidak ditemukan' };
      }
      const { rows } = await c.query(
        `insert into employees (id, tenant_id, company_id, user_id, employee_no, full_name, email, phone, hired_on)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
        [UUID(), tenantId, companyId, userId, employeeNo, name, email, str(body.phone) || null, hiredOn],
      );
      return { employee: rows[0] };
    }));
    if (!r) return { code: 409, body: { error: 'employee_no sudah dipakai di tenant ini' } };
    if (r.notfound) return { code: 404, body: { error: r.notfound } };
    return { code: 201, body: { employee: r.employee } };
  }

  async function listEmployees(user, tenantId, query) {
    const g = await requirePermission(user, tenantId, 'hr.employee.view');
    if (g.code) return g;
    const where = ['tenant_id = $1'];
    const args = [tenantId];
    const st = query?.get('status');
    if (st) { args.push(st); where.push(`status = $${args.length}`); }
    const co = query?.get('company_id');
    if (co) { args.push(co); where.push(`company_id = $${args.length}`); }
    const { rows } = await withDb({ userId: user.id, tenantId }, (c) => c.query(
      `select id, tenant_id, company_id, user_id, employee_no, full_name, email, phone, status, hired_on, terminated_at
       from employees where ${where.join(' and ')} order by full_name`,
      args,
    ));
    return { code: 200, body: { employees: rows } };
  }

  // Detail + riwayat kerja + penugasan. Employee tenant lain = 404 (tidak bocor).
  async function detailEmployee(user, tenantId, employeeId) {
    const g = await requirePermission(user, tenantId, 'hr.employee.view');
    if (g.code) return g;
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const emp = await c.query('select * from employees where id = $1 and tenant_id = $2', [employeeId, tenantId]);
      if (!emp.rows.length) return null;
      const records = await c.query(
        'select * from employment_records where employee_id = $1 order by effective_from desc', [employeeId],
      );
      const assignments = await c.query(
        'select * from employee_assignments where employee_id = $1 order by effective_from desc', [employeeId],
      );
      return { ...emp.rows[0], employment_records: records.rows, assignments: assignments.rows };
    });
    if (!r) return { code: 404, body: { error: 'karyawan tidak ditemukan' } };
    return { code: 200, body: { employee: r } };
  }

  async function updateEmployee(user, tenantId, employeeId, body) {
    const g = await requirePermission(user, tenantId, 'hr.employee.manage');
    if (g.code) return g;
    const patch = {};
    if (body.full_name !== undefined) {
      const n = str(body.full_name);
      if (n.length < 2) return { code: 422, body: { error: 'full_name minimal 2 karakter' } };
      patch.full_name = n;
    }
    if (body.email !== undefined) {
      const e = str(body.email) || null;
      if (e && !EMAIL_RE.test(e)) return { code: 422, body: { error: 'email tidak valid' } };
      patch.email = e;
    }
    if (body.phone !== undefined) patch.phone = str(body.phone) || null;
    if (body.employee_no !== undefined) patch.employee_no = str(body.employee_no) || null;
    if (body.user_id !== undefined) {
      const u = str(body.user_id) || null;
      if (u && !UUID_RE.test(u)) return { code: 422, body: { error: 'user_id tidak valid' } };
      patch.user_id = u;
    }
    if (body.company_id !== undefined) {
      const co = str(body.company_id);
      if (!UUID_RE.test(co)) return { code: 422, body: { error: 'company_id (legal entity) wajib uuid' } };
      patch.company_id = co;
    }
    if (body.status !== undefined) {
      if (!['active', 'on_leave', 'terminated'].includes(body.status)) {
        return { code: 422, body: { error: 'status harus active, on_leave, atau terminated' } };
      }
      patch.status = body.status;
      if (body.status === 'terminated') patch.terminated_at = new Date();
    }
    const keys = Object.keys(patch);
    if (!keys.length) return { code: 422, body: { error: 'tidak ada perubahan' } };
    const sets = keys.map((k, i) => `${k} = $${i + 3}`);
    const r = await onDup(withDb({ userId: user.id, tenantId }, async (c) => {
      if (patch.company_id) {
        const co = await c.query('select id from companies where id = $1 and tenant_id = $2', [patch.company_id, tenantId]);
        if (!co.rows.length) return { notfound: 'legal entity (company) tidak ditemukan di tenant ini' };
      }
      if (patch.user_id) {
        const u = await c.query('select id from users where id = $1', [patch.user_id]);
        if (!u.rows.length) return { notfound: 'user tidak ditemukan' };
      }
      const { rows } = await c.query(
        `update employees set ${sets.join(', ')}, updated_at = now()
         where id = $1 and tenant_id = $2 returning *`,
        [employeeId, tenantId, ...keys.map((k) => patch[k])],
      );
      return rows.length ? { employee: rows[0] } : { missing: true };
    }));
    if (!r) return { code: 409, body: { error: 'employee_no sudah dipakai di tenant ini' } };
    if (r.notfound) return { code: 404, body: { error: r.notfound } };
    if (r.missing) return { code: 404, body: { error: 'karyawan tidak ditemukan' } };
    return { code: 200, body: { employee: r.employee } };
  }

  // Riwayat kerja (employment_records) & penugasan (employee_assignments).
  async function addHistory(user, tenantId, employeeId, body, table) {
    const g = await requirePermission(user, tenantId, 'hr.employee.manage');
    if (g.code) return g;
    const from = dateOf(body.effective_from);
    if (!from) return { code: 422, body: { error: 'effective_from format YYYY-MM-DD' } };
    const to = body.effective_to ? dateOf(body.effective_to) : null;
    if (body.effective_to && !to) return { code: 422, body: { error: 'effective_to format YYYY-MM-DD' } };
    if (to && to < from) return { code: 422, body: { error: 'effective_to harus >= effective_from' } };
    const r = await withDb({ userId: user.id, tenantId }, async (c) => {
      const emp = await c.query('select id from employees where id = $1 and tenant_id = $2', [employeeId, tenantId]);
      if (!emp.rows.length) return null;
      const cols = table === 'employment_records'
        ? ['contract_type', 'position']
        : ['position', 'department', 'branch', 'reports_to'];
      const vals = cols.map((k) => str(body[k]) || null);
      const required = table === 'employment_records' ? str(body.contract_type) : str(body.position);
      if (!required) {
        return { invalid: table === 'employment_records' ? 'contract_type wajib diisi' : 'position wajib diisi' };
      }
      const { rows } = await c.query(
        `insert into ${table} (id, tenant_id, employee_id, effective_from, effective_to, ${cols.join(', ')})
         values ($1,$2,$3,$4,$5,${cols.map((_, i) => `$${i + 6}`).join(', ')}) returning *`,
        [UUID(), tenantId, employeeId, from, to, ...vals],
      );
      return { row: rows[0] };
    });
    if (!r) return { code: 404, body: { error: 'karyawan tidak ditemukan' } };
    if (r.invalid) return { code: 422, body: { error: r.invalid } };
    return { code: 201, body: { [table === 'employment_records' ? 'employment_record' : 'assignment']: r.row } };
  }

  const addEmploymentRecord = (user, tenantId, employeeId, body) =>
    addHistory(user, tenantId, employeeId, body, 'employment_records');
  const addAssignment = (user, tenantId, employeeId, body) =>
    addHistory(user, tenantId, employeeId, body, 'employee_assignments');

  return { createEmployee, listEmployees, detailEmployee, updateEmployee, addEmploymentRecord, addAssignment };
}

export function createAuth({ pool }) {
  async function queueMail(email, subject, body) {
    await pool.query(
      'insert into email_outbox (id, to_email, subject, body) values ($1, $2, $3, $4)',
      [UUID(), email, subject, body],
    );
  }

  async function issueToken(userId, purpose, expiresAt) {
    const token = newToken();
    await pool.query(
      'insert into auth_tokens (id, user_id, purpose, token_hash, expires_at) values ($1, $2, $3, $4, $5)',
      [UUID(), userId, purpose, sha256(token), expiresAt],
    );
    return token;
  }

  // Satu-satunya pemakai token: valid, belum dipakai, belum kedaluwarsa.
  async function consumeToken(purpose, token) {
    const { rows } = await pool.query(
      `select t.id, t.user_id, u.email from auth_tokens t join users u on u.id = t.user_id
       where t.purpose = $1 and t.token_hash = $2 and t.used_at is null and t.expires_at > now()`,
      [purpose, sha256(token)],
    );
    const row = rows[0];
    if (!row) return null;
    await pool.query('update auth_tokens set used_at = now() where id = $1', [row.id]);
    return row;
  }

  async function register({ email, password, display_name }) {
    email = String(email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return { code: 422, body: { error: 'email tidak valid' } };
    if (typeof password !== 'string' || password.length < 8) {
      return { code: 422, body: { error: 'password minimal 8 karakter' } };
    }
    const name = String(display_name || '').trim() || email.split('@')[0];
    const { rows } = await pool.query(
      `insert into users (id, email, display_name, password_hash)
       values ($1, $2, $3, $4) returning id, email, display_name, status`,
      [UUID(), email, name, hashPassword(password)],
    ).catch((err) => {
      if (err.code === '23505') return { rows: [] }; // unique violation: email sudah terdaftar
      throw err;
    });
    if (!rows.length) return { code: 409, body: { error: 'email sudah terdaftar' } };
    const user = rows[0];
    const token = await issueToken(user.id, 'email_verify', HOURS(24));
    await queueMail(email, 'Verifikasi email',
      `Halo ${name},\n\nVerifikasi email Anda: /api/v1/auth/verify-email dengan token:\n${token}\n\nToken berlaku 24 jam.`);
    return { code: 201, body: { user: publicUser(user) } };
  }

  async function verifyEmail({ token }) {
    const row = await consumeToken('email_verify', String(token || ''));
    if (!row) return { code: 400, body: { error: 'token tidak valid atau kedaluwarsa' } };
    await pool.query(
      `update users set status = 'active', email_verified_at = now()
       where id = $1 and email_verified_at is null`,
      [row.user_id],
    );
    return { code: 200, body: { ok: true, email: row.email } };
  }

  async function login(req, res, { email, password }) {
    const { rows } = await pool.query(
      'select * from users where email = $1',
      [String(email || '').trim().toLowerCase()],
    );
    const user = rows[0];
    if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
      return { code: 401, body: { error: 'email atau password salah' } };
    }
    if (user.email_verified_at === null || user.status !== 'active') {
      return { code: 403, body: { error: 'email belum diverifikasi atau akun tidak aktif' } };
    }
    const token = newToken();
    await pool.query(
      'insert into sessions (id, user_id, token_hash, expires_at) values ($1, $2, $3, $4)',
      [UUID(), user.id, sha256(token), MIN_DAYS(SESSION_DAYS)],
    );
    res.setHeader('set-cookie', sessionCookie(token, SESSION_DAYS * 86400));
    return { code: 200, body: { user: publicUser(user), token } };
  }

  async function logout(req) {
    const token = cookies(req).umkm_session || bearerToken(req);
    if (token) {
      await pool.query('update sessions set revoked_at = now() where token_hash = $1', [sha256(token)]);
    }
    return { code: 200, body: { ok: true } };
  }

  async function sessionUser(req) {
    const token = cookies(req).umkm_session || bearerToken(req);
    if (!token) return null;
    const { rows } = await pool.query(
      `select u.* from sessions s join users u on u.id = s.user_id
       where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and u.status = 'active'`,
      [sha256(token)],
    );
    return rows[0] || null;
  }

  async function requestPasswordReset({ email }) {
    const norm = String(email || '').trim().toLowerCase();
    const { rows } = await pool.query('select id, display_name from users where email = $1', [norm]);
    if (rows.length) {
      const token = await issueToken(rows[0].id, 'password_reset', HOURS(1));
      await queueMail(norm, 'Reset password',
        `Halo ${rows[0].display_name},\n\nReset password Anda: /api/v1/auth/reset-password dengan token:\n${token}\n\nToken berlaku 1 jam.`);
    }
    // Respons selalu sama agar keberadaan akun tidak terbocorkan.
    return { code: 202, body: { ok: true } };
  }

  async function resetPassword({ token, new_password }) {
    if (typeof new_password !== 'string' || new_password.length < 8) {
      return { code: 422, body: { error: 'password minimal 8 karakter' } };
    }
    const row = await consumeToken('password_reset', String(token || ''));
    if (!row) return { code: 400, body: { error: 'token tidak valid atau kedaluwarsa' } };
    await pool.query('update users set password_hash = $1 where id = $2', [hashPassword(new_password), row.user_id]);
    await pool.query('update sessions set revoked_at = now() where user_id = $1', [row.user_id]);
    return { code: 200, body: { ok: true } };
  }

  return { register, verifyEmail, login, logout, sessionUser, requestPasswordReset, resetPassword };
}

const PREFIX = '/api/v1';

export function createApp({ pool, rateLimit }) {
  const auth = createAuth({ pool });
  const tenants = createTenants({ pool });
  const onboarding = createOnboarding({ pool });
  const catalog = createCatalog({ pool });
  const outlets = createOutlets({ pool });
  const sales = createSales({ pool });
  const payments = createPayments({ pool });
  const invoices = createInvoices({ pool });
  const finance = createFinance({ pool });
  const reports = createReports({ pool });
  const notifications = createNotifications({ pool });
  const hr = createHr({ pool });

  // UMKM-064.2: limiter aktif hanya bila dikonfigurasi (env/test), agar dev & test lama tidak berubah.
  // rateLimit = { limits: { auth, api, export }, windowMs, store }.
  const rl = rateLimit ? Object.fromEntries(
    Object.entries(rateLimit.limits || {})
      .filter(([, n]) => n > 0)
      .map(([group, limit]) => [group, createRateLimiter({ limit, windowMs: rateLimit.windowMs, store: rateLimit.store })]),
  ) : {};
  const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    || req.socket.remoteAddress || 'unknown';
  async function limited(res, group, key) {
    const check = rl[group];
    if (!check) return false;
    const out = await check(`${group}:${key}`);
    res.setHeader('x-ratelimit-remaining', String(out.remaining));
    if (out.allowed) return false;
    res.setHeader('retry-after', String(out.retryAfter));
    json(res, 429, { error: 'terlalu banyak permintaan, coba lagi nanti' });
    return true;
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.replace(PREFIX, '') || '/';
    handle(req, res, path, url.searchParams).catch((err) => {
      if (!res.headersSent) json(res, 500, { error: 'internal server error' });
      else res.end();
      if (err.code !== '23505') console.error(err);
    });
  });

  async function handle(req, res, path, query) {
    const method = req.method;
    const route = `${method} ${path}`;
    if (route === 'GET /health') {
      return json(res, 200, { ok: true, service: 'umkm-app', pid: process.pid });
    }
    if (route === 'GET /ready') {
      try {
        await pool.query('select 1');
        return json(res, 200, { ok: true, db: true, service: 'umkm-app', pid: process.pid });
      } catch {
        return json(res, 503, { ok: false, db: false, service: 'umkm-app', pid: process.pid });
      }
    }

    // UMKM-060: landing publik + SEO. HTML ringan tanpa asset eksternal agar LCP cepat.
    if (method === 'GET' && (path === '/' || path === '/index.html')) {
      const baseUrl = `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host || 'localhost'}`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' });
      return res.end(renderLanding({ baseUrl, plans: plansFromEnv() }));
    }
    // UMKM-060.4: halaman pricing statis (draft harga dari katalog admin/env).
    if (method === 'GET' && (path === '/harga' || path === '/pricing')) {
      const baseUrl = `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host || 'localhost'}`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' });
      return res.end(renderPricing({ baseUrl, plans: plansFromEnv() }));
    }
    // UMKM-060.6: OG image dinamis (SVG) untuk share preview landing & pricing.
    if (method === 'GET' && path === '/og-image.svg') {
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=86400' });
      return res.end(renderOgImage({ title: query.get('title') || 'SaaS UMKM AI' }));
    }
    if (method === 'GET' && path === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('User-agent: *\nAllow: /\nDisallow: /api/\n');
    }
    if (method === 'GET' && path === '/sitemap.xml') {
      const baseUrl = `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host || 'localhost'}`;
      res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8' });
      return res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>${baseUrl}/</loc></url>\n<url><loc>${baseUrl}/harga</loc></url>\n</urlset>\n`);
    }

    const body = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) ? await readJson(req).catch(() => null) : {};
    if (body === null) return bad(res, 400, 'json tidak valid');

    // UMKM-064.2: satu bucket per request: auth (brute force), export (berat), API umum.
    const isExport = method === 'GET' && query.get('format') === 'xls'
      && /^\/tenants\/[^/]+\/reports\//.test(path);
    const group = path.startsWith('/auth/') ? 'auth' : isExport ? 'export' : 'api';
    if (await limited(res, group, clientIp(req))) return;

    switch (route) {
      case 'POST /auth/register': {
        const { code, body: b } = await auth.register(body);
        return json(res, code, b);
      }
      case 'POST /auth/verify-email': {
        const { code, body: b } = await auth.verifyEmail(body);
        return json(res, code, b);
      }
      case 'POST /auth/login': {
        const { code, body: b } = await auth.login(req, res, body);
        return json(res, code, b);
      }
      case 'POST /auth/logout': {
        const { code, body: b } = await auth.logout(req);
        return json(res, code, b);
      }
      case 'GET /me': {
        const user = await auth.sessionUser(req);
        if (!user) return bad(res, 401, 'tidak terautentikasi');
        return json(res, 200, { user: publicUser(user) });
      }
      case 'POST /auth/request-password-reset': {
        const { code, body: b } = await auth.requestPasswordReset(body);
        return json(res, code, b);
      }
      case 'POST /auth/reset-password': {
        const { code, body: b } = await auth.resetPassword(body);
        return json(res, code, b);
      }
      // UMKM-031: webhook Midtrans. Autentikasi = signature Midtrans, bukan sesi.
      case 'POST /payments/webhook': {
        const { code, body: b } = await payments.webhook(body);
        return json(res, code, b);
      }
      case 'POST /tenants': {
        const user = await auth.sessionUser(req);
        if (!user) return bad(res, 401, 'tidak terautentikasi');
        const { code, body: b } = await tenants.createTenant(user, body);
        return json(res, code, b);
      }
      case 'GET /me/tenants': {
        const user = await auth.sessionUser(req);
        if (!user) return bad(res, 401, 'tidak terautentikasi');
        const { code, body: b } = await tenants.listMyTenants(user);
        return json(res, code, b);
      }
    }

    // Endpoint tenant-scoped: konteks tenant dari path, tidak pernah dari body client.
    // UMKM-061.3: halaman checklist onboarding (HTML) + data wizard (JSON).
    const onb = path.match(/^\/tenants\/([^/]+)\/onboarding$/);
    if (onb) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const wantsHtml = method === 'GET' && String(req.headers.accept || '').includes('text/html');
      const out = wantsHtml
        ? await onboarding.wizardPage(user, onb[1])
        : method === 'GET' ? await onboarding.wizard(user, onb[1]) : null;
      if (!out) return bad(res, 405, 'method tidak didukung');
      if (out.html) {
        res.writeHead(out.code, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(out.html);
      }
      return json(res, out.code, out.body);
    }

    // UMKM-020: katalog. Varian dicek dulu agar tidak tertelan match produk.
    let m = path.match(/^\/tenants\/([^/]+)\/products\/([^/]+)\/variants(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, productId, variantId] = m;
      let out;
      if (!variantId) {
        out = method === 'POST'
          ? await catalog.createVariant(user, tenantId, productId, body)
          : await catalog.listVariants(user, tenantId, productId);
      } else if (method === 'PATCH') {
        out = await catalog.updateVariant(user, tenantId, productId, variantId, body);
      } else if (method === 'DELETE') {
        out = await catalog.deleteVariant(user, tenantId, productId, variantId);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/products(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, productId] = m;
      let out;
      if (!productId) {
        out = method === 'GET'
          ? await catalog.listProducts(user, tenantId, query)
          : await catalog.createProduct(user, tenantId, body);
      } else if (method === 'GET') {
        out = await catalog.detailProduct(user, tenantId, productId);
      } else if (method === 'PATCH') {
        out = await catalog.updateProduct(user, tenantId, productId, body);
      } else if (method === 'DELETE') {
        out = await catalog.deleteProduct(user, tenantId, productId);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/categories(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, categoryId] = m;
      let out;
      if (!categoryId) {
        out = method === 'GET'
          ? await catalog.listCategories(user, tenantId)
          : await catalog.createCategory(user, tenantId, body);
      } else if (method === 'PATCH') {
        out = await catalog.updateCategory(user, tenantId, categoryId, body);
      } else if (method === 'DELETE') {
        out = await catalog.deleteCategory(user, tenantId, categoryId);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-021: stok per outlet. Dicek sebelum match /outlets/:id.
    m = path.match(/^\/tenants\/([^/]+)\/outlets\/([^/]+)\/stock$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, outletId] = m;
      let out;
      if (method === 'GET') out = await outlets.getStock(user, tenantId, outletId);
      else if (method === 'PUT') out = await outlets.setStock(user, tenantId, outletId, body);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/outlets(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, outletId] = m;
      let out;
      if (!outletId) {
        out = method === 'GET'
          ? await outlets.listOutlets(user, tenantId)
          : await outlets.createOutlet(user, tenantId, body);
      } else if (method === 'PATCH') {
        out = await outlets.updateOutlet(user, tenantId, outletId, body);
      } else if (method === 'DELETE') {
        out = await outlets.deleteOutlet(user, tenantId, outletId);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-021: transfer antar outlet.
    m = path.match(/^\/tenants\/([^/]+)\/stock-transfers$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId] = m;
      let out;
      if (method === 'POST') out = await outlets.createTransfer(user, tenantId, body);
      else if (method === 'GET') out = await outlets.listTransfers(user, tenantId);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-030: pengaturan tenant (pajak) + layar kasir (sales).
    m = path.match(/^\/tenants\/([^/]+)\/settings$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId] = m;
      let out;
      if (method === 'GET') out = await sales.getSettings(user, tenantId);
      else if (method === 'PATCH' || method === 'PUT') out = await sales.updateSettings(user, tenantId, body);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-031: pembayaran per sale + rekonsiliasi. Dicek sebelum match /sales/:id.
    m = path.match(/^\/tenants\/([^/]+)\/sales\/([^/]+)\/payments(?:\/([^/]+)\/reconcile)?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, saleId, paymentId] = m;
      let out;
      if (!paymentId) {
        if (method === 'GET') out = await payments.listPayments(user, tenantId, saleId);
        else if (method === 'POST') out = await payments.createPayment(user, tenantId, saleId, body);
      } else if (method === 'POST') {
        out = await payments.reconcile(user, tenantId, paymentId);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/sales(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, saleId] = m;
      let out;
      if (!saleId) {
        if (method === 'GET') out = await sales.listSales(user, tenantId);
        else if (method === 'POST') out = await sales.createSale(user, tenantId, body);
      } else if (method === 'GET') {
        out = await sales.getSale(user, tenantId, saleId);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-040: template invoice per tenant (ubah template). Dicek sebelum /invoices.
    m = path.match(/^\/tenants\/([^/]+)\/invoice-template$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId] = m;
      let out;
      if (method === 'GET') out = await invoices.getTenantTemplate(user, tenantId);
      else if (method === 'PUT') out = await invoices.setTenantTemplate(user, tenantId, body);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-040: invoice — PDF dicek sebelum detail /invoices/:id.
    m = path.match(/^\/tenants\/([^/]+)\/invoices\/([^/]+)\/(pdf|send|pay)$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, invoiceId, action] = m;
      let out;
      if (method === 'GET' && action === 'pdf') {
        out = await invoices.pdfInvoice(user, tenantId, invoiceId);
        if (out.pdf) {
          res.writeHead(out.code, { 'content-type': 'application/pdf' });
          return res.end(out.pdf);
        }
      } else if (method === 'POST' && action === 'send') {
        out = await invoices.sendInvoice(user, tenantId, invoiceId);
      } else if (method === 'POST' && action === 'pay') {
        out = await invoices.payInvoice(user, tenantId, invoiceId);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/invoices(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, invoiceId] = m;
      let out;
      if (!invoiceId) {
        if (method === 'GET') out = await invoices.listInvoices(user, tenantId);
        else if (method === 'POST') out = await invoices.createInvoice(user, tenantId, body);
      } else if (method === 'GET') {
        out = await invoices.detailInvoice(user, tenantId, invoiceId);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-041: hutang & piutang. aging dicek sebelum match /debts/:id.
    m = path.match(/^\/tenants\/([^/]+)\/debts\/aging$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      let out;
      if (method === 'GET') out = await finance.agingReport(user, m[1]);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/debts\/([^/]+)\/payments$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      let out;
      if (method === 'POST') out = await finance.addDebtPayment(user, m[1], m[2], body);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/debts(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, debtId] = m;
      let out;
      if (!debtId) {
        if (method === 'GET') out = await finance.listDebts(user, tenantId, query);
        else if (method === 'POST') out = await finance.createDebt(user, tenantId, body);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-050: notifikasi WhatsApp. Retry dicek sebelum match umum pesan.
    m = path.match(/^\/tenants\/([^/]+)\/whatsapp\/messages\/([^/]+)\/retry$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      let out;
      if (method === 'POST') out = await notifications.retryMessage(user, m[1], m[2]);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/whatsapp\/messages$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      let out;
      if (method === 'POST') out = await notifications.sendMessage(user, m[1], body);
      else if (method === 'GET') out = await notifications.listMessages(user, m[1]);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/whatsapp\/opt-out$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      let out;
      if (method === 'POST') out = await notifications.optOut(user, m[1], body);
      else if (method === 'DELETE') out = await notifications.optIn(user, m[1], body);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/whatsapp\/templates(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      let out;
      if (!m[2] && method === 'GET') out = await notifications.listTemplates(user, m[1]);
      else if (m[2] && method === 'PUT') out = await notifications.setTemplate(user, m[1], decodeURIComponent(m[2]), body);
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    // UMKM-042: laporan (harian, produk terlaris, kartu stok) + export Excel.
    m = path.match(/^\/tenants\/([^/]+)\/reports\/(daily|top-products|stock-card)$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const fn = { daily: reports.dailyReport, 'top-products': reports.topProducts, 'stock-card': reports.stockCard }[m[2]];
      const out = await fn(user, m[1], query);
      if (out.xls && query?.get('format') === 'xls') {
        res.writeHead(out.code, {
          'content-type': 'application/vnd.ms-excel',
          'content-disposition': `attachment; filename="${out.xls.filename}"`,
        });
        return res.end(out.xls.buffer);
      }
      return json(res, out.code, out.body);
    }

    // UMKM-090: HR. Riwayat/penugasan dicek sebelum match /employees/:id.
    m = path.match(/^\/tenants\/([^/]+)\/employees\/([^/]+)\/(employment-records|assignments)$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, employeeId, kind] = m;
      let out;
      if (method === 'POST') {
        out = kind === 'employment-records'
          ? await hr.addEmploymentRecord(user, tenantId, employeeId, body)
          : await hr.addAssignment(user, tenantId, employeeId, body);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    m = path.match(/^\/tenants\/([^/]+)\/employees(?:\/([^/]+))?$/);
    if (m) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const [, tenantId, employeeId] = m;
      let out;
      if (!employeeId) {
        if (method === 'GET') out = await hr.listEmployees(user, tenantId, query);
        else if (method === 'POST') out = await hr.createEmployee(user, tenantId, body);
      } else if (method === 'GET') {
        out = await hr.detailEmployee(user, tenantId, employeeId);
      } else if (method === 'PATCH') {
        out = await hr.updateEmployee(user, tenantId, employeeId, body);
      }
      if (!out) return bad(res, 405, 'method tidak didukung');
      return json(res, out.code, out.body);
    }

    const mt = path.match(/^\/tenants\/([^/]+)\/companies$/);
    if (mt) {
      const user = await auth.sessionUser(req);
      if (!user) return bad(res, 401, 'tidak terautentikasi');
      const { code, body: b } = method === 'GET'
        ? await tenants.listCompanies(user, mt[1])
        : await tenants.createCompany(user, mt[1], body);
      return json(res, code, b);
    }
    return bad(res, 404, 'not found');
  }

  return server;
}
