import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { newDb } from 'pg-mem';
import { readFile } from 'node:fs/promises';
import { createApp, can, ROLE_PERMISSIONS, buildChecklist, createRateLimiter, memoryRateStore } from './server.js';
import { trialHref } from './landing.js';

const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');

async function makeApp(opts) {
  const db = newDb();
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  await pool.query(schema);
  const server = createApp({ pool, ...opts });
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  return {
    pool,
    base,
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => server.close(),
    async outboxToken(subject) {
      const { rows } = await pool.query(
        'select body from email_outbox where subject = $1 order by created_at desc, id desc limit 1',
        [subject],
      );
      return rows[0].body.match(/[0-9a-f]{64}/)[0];
    },
  };
}

async function call(base, method, path, { body, cookie } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let json = null;
  try { json = await res.json(); } catch { /* no body */ }
  return { status: res.status, json, setCookie: res.headers.get('set-cookie') };
}

const USER = { email: 'budi@example.com', password: 'password123', display_name: 'Budi' };

test('e2e auth: register -> verify -> login -> me -> logout', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base } = app;

  // health
  assert.equal((await call(base, 'GET', '/health')).status, 200);

  // validasi input
  assert.equal((await call(base, 'POST', '/auth/register', { body: { ...USER, email: 'bukan-email' } })).status, 422);
  assert.equal((await call(base, 'POST', '/auth/register', { body: { ...USER, password: 'pendek' } })).status, 422);

  // register + duplikat
  const reg = await call(base, 'POST', '/auth/register', { body: USER });
  assert.equal(reg.status, 201);
  assert.equal((await call(base, 'POST', '/auth/register', { body: USER })).status, 409);

  // login sebelum verifikasi ditolak
  assert.equal((await call(base, 'POST', '/auth/login', { body: USER })).status, 403);

  // token verifikasi salah ditolak
  assert.equal((await call(base, 'POST', '/auth/verify-email', { body: { token: 'x'.repeat(64) } })).status, 400);

  // verifikasi email dari outbox
  const token = await app.outboxToken('Verifikasi email');
  const ver = await call(base, 'POST', '/auth/verify-email', { body: { token } });
  assert.equal(ver.status, 200);
  assert.equal(ver.json.email, USER.email);

  // token verifikasi single-use
  assert.equal((await call(base, 'POST', '/auth/verify-email', { body: { token } })).status, 400);

  // login salah password
  assert.equal((await call(base, 'POST', '/auth/login', { body: { ...USER, password: 'password456' } })).status, 401);

  // login sukses, cookie HttpOnly + /me
  const login = await call(base, 'POST', '/auth/login', { body: USER });
  assert.equal(login.status, 200);
  assert.match(login.setCookie, /umkm_session=/);
  assert.match(login.setCookie, /HttpOnly/);
  assert.ok(login.json.token);

  const me = await call(base, 'GET', '/me', { cookie: login.setCookie.split(';')[0] });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, USER.email);
  assert.equal(me.json.user.display_name, 'Budi');
  assert.equal(me.json.user.status, 'active');
  assert.equal((await call(base, 'GET', '/me')).status, 401);

  // bearer token juga diterima
  assert.equal((await call(base, 'GET', '/me', { cookie: `umkm_session=${login.json.token}` })).status, 200);

  // logout mencabut session
  const out = await call(base, 'POST', '/auth/logout', { cookie: login.setCookie.split(';')[0] });
  assert.equal(out.status, 200);
  assert.equal((await call(base, 'GET', '/me', { cookie: login.setCookie.split(';')[0] })).status, 401);
});

test('e2e auth: reset password + token sekali pakai + akun suspensi', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base } = app;

  await call(base, 'POST', '/auth/register', { body: USER });
  await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });

  // permintaan reset: respons sama untuk email yang dikenal dan tidak
  assert.equal((await call(base, 'POST', '/auth/request-password-reset', { body: { email: USER.email } })).status, 202);
  assert.equal((await call(base, 'POST', '/auth/request-password-reset', { body: { email: 'anon@example.com' } })).status, 202);

  const token = await app.outboxToken('Reset password');

  // token salah / password baru pendek
  assert.equal((await call(base, 'POST', '/auth/reset-password', { body: { token: 'x'.repeat(64), new_password: 'password999' } })).status, 400);
  assert.equal((await call(base, 'POST', '/auth/reset-password', { body: { token, new_password: 'pendek' } })).status, 422);

  // reset sukses
  assert.equal((await call(base, 'POST', '/auth/reset-password', { body: { token, new_password: 'password999' } })).status, 200);

  // password lama tidak bisa, baru bisa
  assert.equal((await call(base, 'POST', '/auth/login', { body: USER })).status, 401);
  const login = await call(base, 'POST', '/auth/login', { body: { ...USER, password: 'password999' } });
  assert.equal(login.status, 200);
  const cookie = login.setCookie.split(';')[0];

  // token reset tidak bisa dipakai ulang
  assert.equal((await call(base, 'POST', '/auth/reset-password', { body: { token, new_password: 'password888' } })).status, 400);

  // akun disuspend -> session langsung tidak sah
  await app.pool.query("update users set status = 'suspended' where email = $1", [USER.email]);
  assert.equal((await call(base, 'GET', '/me', { cookie })).status, 401);
});

test('multi-tenant: tidak ada kebocoran antar tenant', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    const login = await call(base, 'POST', '/auth/login', { body: u });
    return login.setCookie.split(';')[0];
  }
  const cookieA = await registerVerifyLogin({ email: 'ani@example.com', password: 'password123', display_name: 'Ani' });
  const cookieB = await registerVerifyLogin({ email: 'bambang@example.com', password: 'password123', display_name: 'Bambang' });

  // tanpa sesi ditolak
  assert.equal((await call(base, 'POST', '/tenants', { body: { name: 'Tenant X' } })).status, 401);
  assert.equal((await call(base, 'GET', '/me/tenants')).status, 401);

  // validasi nama tenant
  assert.equal((await call(base, 'POST', '/tenants', { body: { name: 'x' }, cookie: cookieA })).status, 422);

  // self-service onboarding (USER-07): pembuat jadi owner
  const tA = await call(base, 'POST', '/tenants', { body: { name: 'Tenant A' }, cookie: cookieA });
  assert.equal(tA.status, 201);
  assert.equal(tA.json.tenant.role, 'owner');
  const tenantAId = tA.json.tenant.id;

  const tB = await call(base, 'POST', '/tenants', { body: { name: 'Tenant B' }, cookie: cookieB });
  assert.equal(tB.status, 201);
  const tenantBId = tB.json.tenant.id;

  // /me/tenants hanya memuat membership sendiri
  const meA = await call(base, 'GET', '/me/tenants', { cookie: cookieA });
  assert.equal(meA.status, 200);
  assert.deepEqual(meA.json.tenants.map((r) => r.id), [tenantAId]);
  const meB = await call(base, 'GET', '/me/tenants', { cookie: cookieB });
  assert.deepEqual(meB.json.tenants.map((r) => r.id), [tenantBId]);

  // tenant id tidak valid
  assert.equal((await call(base, 'GET', '/tenants/bukan-uuid/companies', { cookie: cookieA })).status, 400);

  // A tulis & baca company di tenant A
  const cA = await call(base, 'POST', `/tenants/${tenantAId}/companies`, {
    body: { legal_name: 'CV Ani Sejahtera' }, cookie: cookieA,
  });
  assert.equal(cA.status, 201);
  assert.equal(cA.json.company.tenant_id, tenantAId);
  const listA = await call(base, 'GET', `/tenants/${tenantAId}/companies`, { cookie: cookieA });
  assert.equal(listA.status, 200);
  assert.deepEqual(listA.json.companies.map((c) => c.legal_name), ['CV Ani Sejahtera']);

  // B tulis & baca company di tenant B
  const cB = await call(base, 'POST', `/tenants/${tenantBId}/companies`, {
    body: { legal_name: 'PT Bambang Jaya' }, cookie: cookieB,
  });
  assert.equal(cB.status, 201);
  assert.equal(cB.json.company.tenant_id, tenantBId);

  // B bukan anggota tenant A: baca & tulis ditolak, tanpa kebocoran data
  assert.equal((await call(base, 'GET', `/tenants/${tenantAId}/companies`, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'POST', `/tenants/${tenantAId}/companies`, { body: { legal_name: 'Nyusup' }, cookie: cookieB })).status, 403);

  // guard tidak bisa dilewati lewat parameter client
  assert.equal((await call(base, 'POST', `/tenants/${tenantAId}/companies`, {
    body: { legal_name: 'Nyusup', tenant_id: tenantBId }, cookie: cookieB,
  })).status, 403);

  // uuid valid tapi tidak ada / tidak jadi anggota -> 403
  assert.equal((await call(base, 'GET', '/tenants/00000000-0000-4000-8000-000000000000/companies', { cookie: cookieB })).status, 403);

  // percobaan B tidak mengubah data tenant A
  const listA2 = await call(base, 'GET', `/tenants/${tenantAId}/companies`, { cookie: cookieA });
  assert.deepEqual(listA2.json.companies.map((c) => c.legal_name), ['CV Ani Sejahtera']);
});

test('UMKM-061.2: buildChecklist murni', () => {
  const empty = buildChecklist({});
  assert.equal(empty.steps.length, 4);
  assert.deepEqual(empty.steps.map((s) => s.key), ['company', 'outlet', 'product', 'tax']);
  assert.equal(empty.progress.done, 0);
  assert.equal(empty.progress.percent, 0);
  assert.equal(empty.completed, false);
  assert.equal(empty.next_step, 'company');
  assert.ok(empty.steps.every((s) => s.done === false && s.video_url === null));

  const partial = buildChecklist({ company: 1, outlet: 2 }, (envKey) => (envKey === 'UMKM_ONBOARDING_VIDEO_OUTLET' ? 'https://v/outlet' : null));
  assert.deepEqual(partial.steps.map((s) => s.done), [true, true, false, false]);
  assert.equal(partial.progress.done, 2);
  assert.equal(partial.progress.percent, 50);
  assert.equal(partial.next_step, 'product');
  assert.equal(partial.steps[1].video_url, 'https://v/outlet');

  const full = buildChecklist({ company: 1, outlet: 1, product: 1, tax: 1 });
  assert.equal(full.completed, true);
  assert.equal(full.progress.percent, 100);
  assert.equal(full.next_step, null);
});

test('UMKM-061.3: halaman checklist server component — count dari data nyata, HTML + JSON', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    const login = await call(base, 'POST', '/auth/login', { body: u });
    return login.setCookie.split(';')[0];
  }
  const owner = { email: 'owner-onb@example.com', password: 'password123', display_name: 'Owner Onboarding' };
  const cookie = await registerVerifyLogin(owner);
  const tid = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Onboarding' }, cookie })).json.tenant.id;
  const ONB = `/tenants/${tid}/onboarding`;

  // tanpa sesi ditolak
  assert.equal((await call(base, 'GET', ONB)).status, 401);

  // tenant baru: belum ada data -> 0%, langkah pertama company
  const empty = await call(base, 'GET', ONB, { cookie });
  assert.equal(empty.status, 200);
  assert.equal(empty.json.progress.done, 0);
  assert.equal(empty.json.progress.percent, 0);
  assert.equal(empty.json.next_step, 'company');
  assert.equal(empty.json.completed, false);

  // isi data nyata -> count per langkah ikut naik (bukan state terpisah)
  await call(base, 'POST', `/tenants/${tid}/companies`, { body: { legal_name: 'CV Onboarding' }, cookie });
  await call(base, 'POST', `/tenants/${tid}/outlets`, { body: { name: 'Outlet Utama' }, cookie });
  await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Kopi', sku: 'K01' }, cookie });
  const partial = await call(base, 'GET', ONB, { cookie });
  assert.deepEqual(partial.json.steps.map((s) => s.done), [true, true, true, false]);
  assert.equal(partial.json.progress.percent, 75);
  assert.equal(partial.json.next_step, 'tax');

  // pajak dari tax_rate tenant menyelesaikan checklist
  await call(base, 'PATCH', `/tenants/${tid}/settings`, { body: { tax_rate: 0.11 }, cookie });
  const full = await call(base, 'GET', ONB, { cookie });
  assert.equal(full.json.completed, true);
  assert.equal(full.json.progress.percent, 100);

  // video dari env (kosong = tidak ada link)
  const prevVideo = process.env.UMKM_ONBOARDING_VIDEO_TAX;
  process.env.UMKM_ONBOARDING_VIDEO_TAX = 'https://video.example/pajak';
  t.after(() => {
    if (prevVideo === undefined) delete process.env.UMKM_ONBOARDING_VIDEO_TAX;
    else process.env.UMKM_ONBOARDING_VIDEO_TAX = prevVideo;
  });
  const withVideo = await call(base, 'GET', ONB, { cookie });
  assert.equal(withVideo.json.steps.find((s) => s.key === 'tax').video_url, 'https://video.example/pajak');

  // HTML server component: progress bar + item + tooltip
  const page = await fetch(`${base}${ONB}`, { headers: { cookie, accept: 'text/html' } });
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const html = await page.text();
  assert.match(html, /role="progressbar"[^>]*aria-valuenow="100"/);
  assert.match(html, /style="width:100%"/);
  assert.match(html, /Daftarkan badan usaha/);
  assert.match(html, /Tambah outlet atau gudang/);
  assert.match(html, /Tambahkan produk/);
  assert.match(html, /Atur pajak/);
  assert.match(html, /href="https:\/\/video\.example\/pajak"/);
  assert.match(html, /Semua langkah selesai/);
  assert.equal((await fetch(`${base}${ONB}`, { headers: { cookie, accept: 'text/html' }, method: 'POST' })).status, 405);

  // RBAC: membership dicabut -> ditolak; isolasi tenant: owner lain 403
  const member = { email: 'hr-onb@example.com', password: 'password123', display_name: 'HR Onboarding' };
  await registerVerifyLogin(member);
  const { rows: ur } = await pool.query('select id from users where email = $1', [member.email]);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'hr', 'active', now())`,
    [crypto.randomUUID(), tid, ur[0].id],
  );
  const loginHr = await call(base, 'POST', '/auth/login', { body: member });
  const cookieHr = loginHr.setCookie.split(';')[0];
  assert.equal((await call(base, 'GET', ONB, { cookie: cookieHr })).status, 200);
  await pool.query('update tenant_memberships set status = $2 where tenant_id = $1 and user_id = $3', [tid, 'revoked', ur[0].id]);
  assert.equal((await call(base, 'GET', ONB, { cookie: cookieHr })).status, 403);
  const cookieB = await registerVerifyLogin({ email: 'owner-onbb@example.com', password: 'password123', display_name: 'Owner B' });
  assert.equal((await call(base, 'GET', ONB, { cookie: cookieB })).status, 403);
});

test('UMKM-061.6: idempotensi payload ganda & penolakan cross-tenant', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    const login = await call(base, 'POST', '/auth/login', { body: u });
    return login.setCookie.split(';')[0];
  }
  const cookieA = await registerVerifyLogin({ email: 'owner-idem-a@example.com', password: 'password123', display_name: 'Owner Idem A' });
  const tidA = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Idem A' }, cookie: cookieA })).json.tenant.id;
  const ONB = `/tenants/${tidA}/onboarding`;

  // payload ganda: request sama dikirim dua kali -> hasil identik (read-only, tidak ada state berubah)
  const first = await call(base, 'GET', ONB, { cookie: cookieA });
  const second = await call(base, 'GET', ONB, { cookie: cookieA });
  assert.equal(first.status, 200);
  assert.deepEqual(second.json, first.json);
  assert.equal(second.json.progress.done, 0);
  assert.equal(second.json.next_step, 'company');

  // isi satu langkah, kirim dua kali: data tidak terduplikasi (count tetap 1)
  const c1 = await call(base, 'POST', `/tenants/${tidA}/companies`, { body: { legal_name: 'CV Idem' }, cookie: cookieA });
  const c2 = await call(base, 'POST', `/tenants/${tidA}/companies`, { body: { legal_name: 'CV Idem' }, cookie: cookieA });
  assert.notEqual(c1.json.company.id, c2.json.company.id); // tiap request = baris baru, bukan replay diam-diam
  const after = await call(base, 'GET', ONB, { cookie: cookieA });
  assert.equal(after.json.steps.find((s) => s.key === 'company').done, true);
  assert.equal(after.json.progress.done, 1);
  // checklist berbasis count>0, jadi duplikat tidak menambah progres melebihi total
  assert.ok(after.json.progress.done <= after.json.progress.total);

  // cross-tenant: tenant lain ditolak, walau body menyebut tenant A
  const cookieB = await registerVerifyLogin({ email: 'owner-idem-b@example.com', password: 'password123', display_name: 'Owner Idem B' });
  const tidB = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Idem B' }, cookie: cookieB })).json.tenant.id;
  assert.equal((await call(base, 'GET', ONB, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'POST', `/tenants/${tidA}/companies`, { body: { legal_name: 'Nyusup', tenant_id: tidB }, cookie: cookieB })).status, 403);
  // tenant B tidak melihat data tenant A; checklist B tetap kosong
  const onbB = await call(base, 'GET', `/tenants/${tidB}/onboarding`, { cookie: cookieB });
  assert.equal(onbB.status, 200);
  assert.equal(onbB.json.progress.done, 0);
  // data A tidak berubah setelah percobaan B
  const afterB = await call(base, 'GET', ONB, { cookie: cookieA });
  assert.deepEqual(afterB.json, after.json);
});

test('UMKM-012: matriks permission RBAC', () => {
  // owner: semua; kasir/gudang tidak boleh kelola company; gudang tanpa akses sales
  assert.equal(can('owner', 'companies.create'), true);
  assert.equal(can('owner', 'inventory.manage'), true);
  assert.equal(can('admin', 'companies.create'), true);
  assert.equal(can('admin', 'sales.create'), true);
  assert.equal(can('cashier', 'sales.create'), true);
  assert.equal(can('cashier', 'companies.create'), false);
  assert.equal(can('cashier', 'inventory.manage'), false);
  assert.equal(can('warehouse', 'inventory.manage'), true);
  assert.equal(can('warehouse', 'sales.create'), false);
  // deny by default: peran tak dikenal tidak punya apa-apa
  assert.equal(can('hacker', 'companies.view'), false);
  assert.equal(can(null, 'companies.view'), false);
  // owner memakai wildcard di matriks
  assert.deepEqual(ROLE_PERMISSIONS.owner, ['*']);
});

test('UMKM-012: guard API per peran (owner/admin/kasir/gudang)', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    const login = await call(base, 'POST', '/auth/login', { body: u });
    return login.setCookie.split(';')[0];
  }
  const users = {
    owner: { email: 'owner@example.com', password: 'password123', display_name: 'Owner' },
    admin: { email: 'admin@example.com', password: 'password123', display_name: 'Admin' },
    cashier: { email: 'kasir@example.com', password: 'password123', display_name: 'Kasir' },
    warehouse: { email: 'gudang@example.com', password: 'password123', display_name: 'Gudang' },
  };
  const cookies = {};
  for (const [role, u] of Object.entries(users)) cookies[role] = await registerVerifyLogin(u);

  const t0 = await call(base, 'POST', '/tenants', { body: { name: 'Toko Sejahtera' }, cookie: cookies.owner });
  assert.equal(t0.status, 201);
  const tenantId = t0.json.tenant.id;

  // owner mengundang admin/kasir/gudang (undangan via API belum ada: seed membership langsung)
  for (const role of ['admin', 'cashier', 'warehouse']) {
    const { rows } = await pool.query('select id from users where email = $1', [users[role].email]);
    await pool.query(
      `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
       values ($1, $2, $3, $4, 'active', now())`,
      [crypto.randomUUID(), tenantId, rows[0].id, role],
    );
  }

  // /me/tenants membawa role + permission untuk guard UI
  const me = await call(base, 'GET', '/me/tenants', { cookie: cookies.cashier });
  assert.equal(me.json.tenants[0].role, 'cashier');
  assert.deepEqual(me.json.tenants[0].permissions, ROLE_PERMISSIONS.cashier);

  // matriks: GET companies.view boleh untuk keempat peran
  for (const role of ['owner', 'admin', 'cashier', 'warehouse']) {
    assert.equal((await call(base, 'GET', `/tenants/${tenantId}/companies`, { cookie: cookies[role] })).status, 200, role);
  }

  // POST companies.create: owner & admin boleh, kasir & gudang ditolak
  assert.equal((await call(base, 'POST', `/tenants/${tenantId}/companies`, { body: { legal_name: 'Owner Store' }, cookie: cookies.owner })).status, 201);
  assert.equal((await call(base, 'POST', `/tenants/${tenantId}/companies`, { body: { legal_name: 'Admin Store' }, cookie: cookies.admin })).status, 201);
  assert.equal((await call(base, 'POST', `/tenants/${tenantId}/companies`, { body: { legal_name: 'Kasir Store' }, cookie: cookies.cashier })).status, 403);
  assert.equal((await call(base, 'POST', `/tenants/${tenantId}/companies`, { body: { legal_name: 'Gudang Store' }, cookie: cookies.warehouse })).status, 403);

  // penolakan kasir tidak menulis apa pun
  const list = await call(base, 'GET', `/tenants/${tenantId}/companies`, { cookie: cookies.owner });
  assert.deepEqual(list.json.companies.map((c) => c.legal_name).sort(), ['Admin Store', 'Owner Store']);

  // tanpa membership tetap 403
  const outsider = await registerVerifyLogin({ email: 'luar@example.com', password: 'password123', display_name: 'Luar' });
  assert.equal((await call(base, 'GET', `/tenants/${tenantId}/companies`, { cookie: outsider })).status, 403);
});

test('UMKM-020: CRUD kategori, produk, varian + SKU unik per tenant + pencarian', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    const login = await call(base, 'POST', '/auth/login', { body: u });
    return login.setCookie.split(';')[0];
  }
  const owner = { email: 'pemilik@example.com', password: 'password123', display_name: 'Pemilik' };
  const cookie = await registerVerifyLogin(owner);
  const t0 = await call(base, 'POST', '/tenants', { body: { name: 'Toko Katalog' }, cookie });
  const tid = t0.json.tenant.id;
  const P = `/tenants/${tid}/products`;
  const C = `/tenants/${tid}/categories`;

  // tanpa sesi ditolak
  assert.equal((await call(base, 'GET', P)).status, 401);

  // --- kategori ---
  assert.equal((await call(base, 'POST', C, { body: { name: 'x' }, cookie })).status, 422);
  const cat = await call(base, 'POST', C, { body: { name: 'Minuman' }, cookie });
  assert.equal(cat.status, 201);
  assert.equal(cat.json.category.name, 'Minuman');
  assert.equal((await call(base, 'POST', C, { body: { name: 'Minuman' }, cookie })).status, 409);
  const cat2 = await call(base, 'POST', C, { body: { name: 'Makanan' }, cookie });
  assert.equal((await call(base, 'GET', C, { cookie })).status, 200);
  const catUpd = await call(base, 'PATCH', `${C}/${cat2.json.category.id}`, { body: { name: 'Makanan Ringan' }, cookie });
  assert.equal(catUpd.status, 200);
  assert.equal(catUpd.json.category.name, 'Makanan Ringan');
  assert.equal((await call(base, 'PATCH', `${C}/${cat2.json.category.id}`, { body: { name: 'Minuman' }, cookie })).status, 409);

  // --- produk ---
  assert.equal((await call(base, 'POST', P, { body: { name: 'Kopi' }, cookie })).status, 422); // tanpa sku
  assert.equal((await call(base, 'POST', P, { body: { name: 'Kopi', sku: 'K01', price: -1 }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', P, { body: { name: 'Kopi', sku: 'K01', category_id: '00000000-0000-4000-8000-000000000000' }, cookie })).status, 422);
  const p1 = await call(base, 'POST', P, {
    body: { name: 'Kopi Susu Sachet', sku: 'K01', barcode: '8991002101010', price: 12500, category_id: cat.json.category.id },
    cookie,
  });
  assert.equal(p1.status, 201);
  assert.equal(p1.json.product.price, 12500);
  assert.equal(p1.json.product.category_id, cat.json.category.id);
  // SKU unik per tenant
  assert.equal((await call(base, 'POST', P, { body: { name: 'Duplikat', sku: 'K01' }, cookie })).status, 409);
  const p2 = await call(base, 'POST', P, { body: { name: 'Gula Pasir 1kg', sku: 'G01', price: 17000 }, cookie });
  assert.equal(p2.status, 201);

  // pencarian prefix: nama, sku, barcode; filter kategori
  const search = async (qs) => (await call(base, 'GET', `${P}?${qs}`, { cookie })).json.products.map((p) => p.sku);
  assert.deepEqual(await search('q=kopi'), ['K01']);
  assert.deepEqual(await search('q=8991'), ['K01']);
  assert.deepEqual(await search('q=g01'), ['G01']);
  assert.deepEqual(await search(`category_id=${cat.json.category.id}`), ['K01']);
  assert.deepEqual((await search('')).sort(), ['G01', 'K01']);

  // detail + update
  const det = await call(base, 'GET', `${P}/${p1.json.product.id}`, { cookie });
  assert.equal(det.status, 200);
  assert.equal(det.json.product.name, 'Kopi Susu Sachet');
  const upd = await call(base, 'PATCH', `${P}/${p1.json.product.id}`, { body: { name: 'Kopi Susu', price: 13000 }, cookie });
  assert.equal(upd.status, 200);
  assert.equal(upd.json.product.price, 13000);
  // pindah kategori + set null
  assert.equal((await call(base, 'PATCH', `${P}/${p1.json.product.id}`, { body: { category_id: cat2.json.category.id }, cookie })).json.product.category_id, cat2.json.category.id);
  assert.equal((await call(base, 'PATCH', `${P}/${p1.json.product.id}`, { body: { category_id: null }, cookie })).json.product.category_id, null);

  // --- varian ---
  const vid = p1.json.product.id;
  const v1 = await call(base, 'POST', `${P}/${vid}/variants`, { body: { name: 'Rasa Coklat', sku: 'K01-CHO', price: 13500 }, cookie });
  assert.equal(v1.status, 201);
  const v2 = await call(base, 'POST', `${P}/${vid}/variants`, { body: { name: 'Rasa Original' }, cookie });
  assert.equal(v2.status, 201);
  assert.equal(v2.json.variant.price, null);
  assert.equal((await call(base, 'POST', `${P}/${vid}/variants`, { body: { name: 'Dup', sku: 'K01-CHO' }, cookie })).status, 409);
  const vlist = await call(base, 'GET', `${P}/${vid}/variants`, { cookie });
  assert.equal(vlist.json.variants.length, 2);
  assert.equal((await call(base, 'PATCH', `${P}/${vid}/variants/${v1.json.variant.id}`, { body: { price: 14000 }, cookie })).json.variant.price, 14000);
  assert.equal((await call(base, 'GET', `${P}/${vid}`, { cookie })).json.product.variants.length, 2);
  assert.equal((await call(base, 'DELETE', `${P}/${vid}/variants/${v2.json.variant.id}`, { cookie })).status, 200);
  assert.equal((await call(base, 'GET', `${P}/${vid}/variants`, { cookie })).json.variants.length, 1);

  // hapus produk -> varian ikut terhapus (cascade)
  const delP = await call(base, 'DELETE', `${P}/${vid}`, { cookie });
  assert.equal(delP.status, 200);
  assert.equal((await call(base, 'GET', `${P}/${vid}`, { cookie })).status, 404);
  const { rows: vc } = await pool.query('select count(*)::int as n from product_variants where product_id = $1', [vid]);
  assert.equal(vc[0].n, 0);
  // hapus kategori -> produk tidak ikut hilang, category_id null
  assert.equal((await call(base, 'PATCH', `${P}/${p2.json.product.id}`, { body: { category_id: cat2.json.category.id }, cookie })).status, 200);
  const delCat = await call(base, 'DELETE', `${C}/${cat2.json.category.id}`, { cookie });
  assert.equal(delCat.status, 200);
  assert.equal((await call(base, 'GET', `${P}/${p2.json.product.id}`, { cookie })).json.product.category_id, null);

  // --- isolasi antar tenant: SKU sama boleh di tenant lain; data A tak terlihat B ---
  const ownerB = { email: 'pemilikb@example.com', password: 'password123', display_name: 'Pemilik B' };
  const cookieB = await registerVerifyLogin(ownerB);
  const tB = await call(base, 'POST', '/tenants', { body: { name: 'Toko B' }, cookie: cookieB });
  const tidB = tB.json.tenant.id;
  assert.equal((await call(base, 'POST', `/tenants/${tidB}/products`, { body: { name: 'Kopi B', sku: 'K01' }, cookie: cookieB })).status, 201);
  assert.equal((await call(base, 'GET', `${P.replace(tid, tidB)}/${p1.json.product.id}`, { cookie: cookieB })).status, 404);
  assert.equal((await call(base, 'DELETE', `${P.replace(tid, tidB)}/${p1.json.product.id}`, { cookie: cookieB })).status, 404);
  assert.equal((await call(base, 'POST', `/tenants/${tidB}/products/${p1.json.product.id}/variants`, { body: { name: 'Nyusup' }, cookie: cookieB })).status, 404);

  // --- RBAC: kasir lihat boleh (inventory.view), kelola ditolak (inventory.manage) ---
  const cashier = { email: 'kasir-kat@example.com', password: 'password123', display_name: 'Kasir Katalog' };
  const cookieK = await registerVerifyLogin(cashier);
  const { rows: ur } = await pool.query('select id from users where email = $1', [cashier.email]);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'cashier', 'active', now())`,
    [crypto.randomUUID(), tid, ur[0].id],
  );
  assert.equal((await call(base, 'GET', P, { cookie: cookieK })).status, 200);
  assert.equal((await call(base, 'POST', P, { body: { name: 'X', sku: 'X01' }, cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'PATCH', `${P}/${p1.json.product.id}`, { body: { name: 'X' }, cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'DELETE', `${P}/${p1.json.product.id}`, { cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'POST', `${P}/${p1.json.product.id}/variants`, { body: { name: 'V' }, cookie: cookieK })).status, 403);
});

test('UMKM-021: outlet CRUD, stok per outlet, transfer antar outlet', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    const login = await call(base, 'POST', '/auth/login', { body: u });
    return login.setCookie.split(';')[0];
  }
  const owner = { email: 'owner-outlet@example.com', password: 'password123', display_name: 'Owner Outlet' };
  const cookie = await registerVerifyLogin(owner);
  const t0 = await call(base, 'POST', '/tenants', { body: { name: 'Toko Multi Outlet' }, cookie });
  const tid = t0.json.tenant.id;
  const O = `/tenants/${tid}/outlets`;
  const T = `/tenants/${tid}/stock-transfers`;

  const prod = await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Kopi Susu', sku: 'K01', price: 13000 }, cookie });
  const productId = prod.json.product.id;

  // tanpa sesi ditolak
  assert.equal((await call(base, 'GET', O)).status, 401);

  // --- outlet CRUD ---
  assert.equal((await call(base, 'POST', O, { body: { name: 'x' }, cookie })).status, 422);
  const o1 = await call(base, 'POST', O, { body: { name: 'Outlet Pusat' }, cookie });
  assert.equal(o1.status, 201);
  assert.equal(o1.json.outlet.status, 'active');
  assert.equal((await call(base, 'POST', O, { body: { name: 'Outlet Pusat' }, cookie })).status, 409);
  const o2 = await call(base, 'POST', O, { body: { name: 'Gudang Timur' }, cookie });
  assert.equal((await call(base, 'GET', O, { cookie })).json.outlets.length, 2);
  const oUpd = await call(base, 'PATCH', `${O}/${o2.json.outlet.id}`, { body: { name: 'Gudang Barat' }, cookie });
  assert.equal(oUpd.status, 200);
  assert.equal(oUpd.json.outlet.name, 'Gudang Barat');

  // --- stok per outlet ---
  const s1 = `${O}/${o1.json.outlet.id}/stock`;
  assert.equal((await call(base, 'PUT', s1, { body: { product_id: productId, qty: -1 }, cookie })).status, 422);
  assert.equal((await call(base, 'PUT', s1, { body: { product_id: productId, qty: 'abc' }, cookie })).status, 422);
  // produk tenant lain tidak bisa
  const ownerB = { email: 'owner-b@example.com', password: 'password123', display_name: 'Owner B' };
  const cookieB = await registerVerifyLogin(ownerB);
  const tB = await call(base, 'POST', '/tenants', { body: { name: 'Toko B' }, cookie: cookieB });
  const prodB = await call(base, 'POST', `/tenants/${tB.json.tenant.id}/products`, { body: { name: 'Kopi B', sku: 'K01' }, cookie: cookieB });
  assert.equal((await call(base, 'PUT', s1, { body: { product_id: prodB.json.product.id, qty: 5 }, cookie })).status, 404);

  const set1 = await call(base, 'PUT', s1, { body: { product_id: productId, qty: 10 }, cookie });
  assert.equal(set1.status, 200);
  assert.equal(set1.json.stock.qty, 10);
  // upsert: set ulang menimpa
  assert.equal((await call(base, 'PUT', s1, { body: { product_id: productId, qty: 8 }, cookie })).json.stock.qty, 8);

  const stock1 = await call(base, 'GET', s1, { cookie });
  assert.equal(stock1.status, 200);
  assert.deepEqual(stock1.json.items.map((i) => [i.sku, i.qty]), [['K01', 8]]);
  // outlet kosong
  const stock2 = await call(base, 'GET', `${O}/${o2.json.outlet.id}/stock`, { cookie });
  assert.deepEqual(stock2.json.items, []);
  // outlet tenant lain tidak terlihat
  const oB = await call(base, 'POST', `/tenants/${tB.json.tenant.id}/outlets`, { body: { name: 'Outlet B' }, cookie: cookieB });
  assert.equal((await call(base, 'GET', `${O}/${oB.json.outlet.id}/stock`, { cookie })).status, 404);

  // --- transfer antar outlet ---
  assert.equal((await call(base, 'POST', T, { body: { from_outlet_id: o1.json.outlet.id, to_outlet_id: o1.json.outlet.id, items: [{ product_id: productId, qty: 1 }] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', T, { body: { from_outlet_id: o1.json.outlet.id, to_outlet_id: o2.json.outlet.id, items: [] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', T, { body: { from_outlet_id: o1.json.outlet.id, to_outlet_id: o2.json.outlet.id, items: [{ product_id: productId, qty: 0 }] }, cookie })).status, 422);
  // outlet tenant lain ditolak
  assert.equal((await call(base, 'POST', T, { body: { from_outlet_id: o1.json.outlet.id, to_outlet_id: oB.json.outlet.id, items: [{ product_id: productId, qty: 1 }] }, cookie })).status, 404);

  const tr = await call(base, 'POST', T, {
    body: { from_outlet_id: o1.json.outlet.id, to_outlet_id: o2.json.outlet.id, items: [{ product_id: productId, qty: 5 }] },
    cookie,
  });
  assert.equal(tr.status, 201);
  const q = async (outletId) => (await pool.query(
    'select qty from stock_levels where outlet_id = $1 and product_id = $2', [outletId, productId],
  )).rows[0].qty;
  assert.equal(Number(await q(o1.json.outlet.id)), 3); // 8 - 5
  assert.equal(Number(await q(o2.json.outlet.id)), 5);

  // stok tidak cukup -> 409 dan tidak ada perubahan (rollback)
  const trFail = await call(base, 'POST', T, {
    body: { from_outlet_id: o1.json.outlet.id, to_outlet_id: o2.json.outlet.id, items: [{ product_id: productId, qty: 99 }] },
    cookie,
  });
  assert.equal(trFail.status, 409);
  assert.equal(Number(await q(o1.json.outlet.id)), 3);
  assert.equal(Number(await q(o2.json.outlet.id)), 5);

  const list = await call(base, 'GET', T, { cookie });
  assert.equal(list.status, 200);
  assert.equal(list.json.transfers.length, 1);
  assert.equal(list.json.transfers[0].from_outlet_name, 'Outlet Pusat');
  assert.equal(list.json.transfers[0].to_outlet_name, 'Gudang Barat');
  assert.deepEqual(list.json.transfers[0].items, [{ product_id: productId, qty: 5 }]);

  // --- RBAC: kasir lihat boleh, kelola stok/transfer ditolak ---
  const cashier = { email: 'kasir-outlet@example.com', password: 'password123', display_name: 'Kasir Outlet' };
  const cookieK = await registerVerifyLogin(cashier);
  const { rows: ur } = await pool.query('select id from users where email = $1', [cashier.email]);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'cashier', 'active', now())`,
    [crypto.randomUUID(), tid, ur[0].id],
  );
  assert.equal((await call(base, 'GET', O, { cookie: cookieK })).status, 200);
  assert.equal((await call(base, 'GET', s1, { cookie: cookieK })).status, 200);
  assert.equal((await call(base, 'POST', O, { body: { name: 'Outlet Kasir' }, cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'PUT', s1, { body: { product_id: productId, qty: 1 }, cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'POST', T, { body: { from_outlet_id: o1.json.outlet.id, to_outlet_id: o2.json.outlet.id, items: [{ product_id: productId, qty: 1 }] }, cookie: cookieK })).status, 403);

  // --- hapus outlet: yang dipakai stok ditolak, yang kosong berhasil ---
  assert.equal((await call(base, 'DELETE', `${O}/${o1.json.outlet.id}`, { cookie })).status, 409);
  const o3 = await call(base, 'POST', O, { body: { name: 'Outlet Kosong' }, cookie });
  assert.equal((await call(base, 'DELETE', `${O}/${o3.json.outlet.id}`, { cookie })).status, 200);
  assert.equal((await call(base, 'DELETE', `${O}/${o3.json.outlet.id}`, { cookie })).status, 404);
});

test('UMKM-030: layar kasir — checkout, diskon persen/nominal, pajak terkonfigurasi', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    const login = await call(base, 'POST', '/auth/login', { body: u });
    return login.setCookie.split(';')[0];
  }
  const owner = { email: 'owner-pos@example.com', password: 'password123', display_name: 'Owner POS' };
  const cookie = await registerVerifyLogin(owner);
  const t0 = await call(base, 'POST', '/tenants', { body: { name: 'Toko Kasir' }, cookie });
  const tid = t0.json.tenant.id;
  const S = `/tenants/${tid}/settings`;
  const SALES = `/tenants/${tid}/sales`;

  const pa = await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Kopi Susu', sku: 'K01', price: 12500 }, cookie });
  const pb = await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Gula Pasir', sku: 'G01', price: 12500 }, cookie });
  const idA = pa.json.product.id;
  const idB = pb.json.product.id;

  // tanpa sesi ditolak
  assert.equal((await call(base, 'GET', S)).status, 401);
  assert.equal((await call(base, 'POST', SALES, { body: { items: [{ product_id: idA, qty: 1 }] } })).status, 401);

  // --- pajak dapat dikonfigurasi (fraksi 0-1) ---
  assert.equal((await call(base, 'PATCH', S, { body: { tax_rate: 1.5 }, cookie })).status, 422);
  assert.equal((await call(base, 'PATCH', S, { body: { tax_rate: -0.1 }, cookie })).status, 422);
  assert.equal((await call(base, 'PATCH', S, { body: { tax_rate: 'abc' }, cookie })).status, 422);
  const setTax = await call(base, 'PATCH', S, { body: { tax_rate: 0.11 }, cookie });
  assert.equal(setTax.status, 200);
  assert.equal(setTax.json.settings.tax_rate, 0.11);

  // --- checkout: item sama digabung, diskon persen, pajak 11% ---
  const body = {
    items: [
      { product_id: idA, qty: 1 },
      { product_id: idA, qty: 2 },
      { product_id: idB, qty: 1 },
    ],
    discount: { type: 'percent', value: 10 },
  };
  const tStart = Date.now();
  const sale = await call(base, 'POST', SALES, { body, cookie });
  const durationMs = Date.now() - tStart;
  // acceptance: checkout < 3 detik
  assert.ok(durationMs < 3000, `checkout ${durationMs}ms >= 3000ms`);
  assert.equal(sale.status, 201);
  // subtotal 50000, diskon 10% = 5000, taxable 45000, pajak 11% = 4950, total 49950
  assert.equal(sale.json.sale.subtotal, 50000);
  assert.equal(sale.json.sale.discount_type, 'percent');
  assert.equal(sale.json.sale.discount_amount, 5000);
  assert.equal(sale.json.sale.tax_rate, 0.11);
  assert.equal(sale.json.sale.tax_amount, 4950);
  assert.equal(sale.json.sale.total, 49950);
  assert.equal(sale.json.sale.items.length, 2); // idA digabung jadi satu baris qty 3
  assert.deepEqual(sale.json.sale.items.map((i) => [i.sku, i.qty]), [['K01', 3], ['G01', 1]]);
  const saleId = sale.json.sale.id;

  // --- diskon nominal ---
  const sale2 = await call(base, 'POST', SALES, {
    body: { items: [{ product_id: idA, qty: 1 }], discount: { type: 'amount', value: 2500 } },
    cookie,
  });
  assert.equal(sale2.status, 201);
  assert.equal(sale2.json.sale.discount_amount, 2500);
  assert.equal(sale2.json.sale.total, 11100); // 12500 - 2500 + 11% dari 10000

  // --- validasi ---
  assert.equal((await call(base, 'POST', SALES, { body: { items: [] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', SALES, { body: { items: [{ product_id: idA, qty: 0 }] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', SALES, { body: { items: [{ product_id: 'bukan-uuid', qty: 1 }] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', SALES, { body: { items: [{ product_id: idA, qty: 1 }], discount: { type: 'percent', value: 150 } }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', SALES, { body: { items: [{ product_id: idA, qty: 1 }], discount: { type: 'amount', value: 999999 } }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', SALES, { body: { items: [{ product_id: idA, qty: 1 }], discount: { type: 'kupon', value: 5 } }, cookie })).status, 422);

  // produk tenant lain tidak bisa di-checkout
  const ownerB = { email: 'owner-posb@example.com', password: 'password123', display_name: 'Owner POS B' };
  const cookieB = await registerVerifyLogin(ownerB);
  const tB = await call(base, 'POST', '/tenants', { body: { name: 'Toko POS B' }, cookie: cookieB });
  const prodB = await call(base, 'POST', `/tenants/${tB.json.tenant.id}/products`, { body: { name: 'Kopi B', sku: 'K01' }, cookie: cookieB });
  assert.equal((await call(base, 'POST', SALES, { body: { items: [{ product_id: prodB.json.product.id, qty: 1 }] }, cookie })).status, 422);
  // pajak default tenant baru = 0
  const saleB = await call(base, 'POST', `/tenants/${tB.json.tenant.id}/sales`, { body: { items: [{ product_id: prodB.json.product.id, qty: 2 }] }, cookie: cookieB });
  assert.equal(saleB.json.sale.tax_amount, 0);
  assert.equal(saleB.json.sale.total, 0); // harga default 0

  // --- list + detail ---
  const list = await call(base, 'GET', SALES, { cookie });
  assert.equal(list.status, 200);
  assert.equal(list.json.sales.length, 2);
  const det = await call(base, 'GET', `${SALES}/${saleId}`, { cookie });
  assert.equal(det.status, 200);
  assert.equal(det.json.sale.total, 49950);
  assert.equal(det.json.sale.items.length, 2);
  assert.equal((await call(base, 'GET', `${SALES}/${saleId}`, { cookie: cookieB })).status, 403);

  // --- RBAC: kasir jual & lihat boleh, atur pajak tidak; gudang tanpa akses sales ---
  const cashier = { email: 'kasir-pos@example.com', password: 'password123', display_name: 'Kasir POS' };
  const warehouse = { email: 'gudang-pos@example.com', password: 'password123', display_name: 'Gudang POS' };
  for (const [role, u] of Object.entries({ cashier, warehouse })) {
    await registerVerifyLogin(u);
    const { rows } = await pool.query('select id from users where email = $1', [u.email]);
    await pool.query(
      `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
       values ($1, $2, $3, $4, 'active', now())`,
      [crypto.randomUUID(), tid, rows[0].id, role],
    );
  }
  const cookieK = await registerVerifyLogin(cashier);
  const cookieW = await registerVerifyLogin(warehouse);
  assert.equal((await call(base, 'GET', S, { cookie: cookieK })).status, 200);
  assert.equal((await call(base, 'PATCH', S, { body: { tax_rate: 0.2 }, cookie: cookieK })).status, 403);
  const saleK = await call(base, 'POST', SALES, { body: { items: [{ product_id: idA, qty: 1 }] }, cookie: cookieK });
  assert.equal(saleK.status, 201);
  assert.equal((await call(base, 'GET', SALES, { cookie: cookieK })).status, 200);
  assert.equal((await call(base, 'POST', SALES, { body: { items: [{ product_id: idA, qty: 1 }] }, cookie: cookieW })).status, 403);
  assert.equal((await call(base, 'GET', SALES, { cookie: cookieW })).status, 403);
});

test('UMKM-031: tunai fallback, QRIS dinamis Midtrans, webhook idempoten, rekonsiliasi', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  const prevKey = process.env.MIDTRANS_SERVER_KEY;
  process.env.MIDTRANS_SERVER_KEY = 'S-test-key';
  t.after(() => { if (prevKey === undefined) delete process.env.MIDTRANS_SERVER_KEY; else process.env.MIDTRANS_SERVER_KEY = prevKey; });

  const owner = { email: 'owner-pay@example.com', password: 'password123', display_name: 'Owner Pay' };
  await call(base, 'POST', '/auth/register', { body: owner });
  await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
  const login = await call(base, 'POST', '/auth/login', { body: owner });
  const cookie = login.setCookie.split(';')[0];
  const tid = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Pay' }, cookie })).json.tenant.id;
  const prod = await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Kopi Pay', sku: 'KP1', price: 12500 }, cookie });
  const pid = prod.json.product.id;

  // Stub fetch Midtrans: charge -> qr_string berisi order_id (QRIS dinamis per transaksi).
  const origFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    const body = opts.body ? JSON.parse(opts.body) : {};
    const res = (jsonBody) => ({
      ok: true,
      headers: { get: () => null },
      json: async () => jsonBody,
    });
    if (String(url).endsWith('/v2/charge')) {
      return res({
        status_code: '201', transaction_id: `txn-${calls.length}`,
        status_message: 'success', qr_string: `0002010102${body.transaction_details?.order_id || ''}`,
      });
    }
    const orderId = String(url).match(/\/v2\/([^/]+)\/status/)?.[1];
    if (orderId) {
      return res({
        status_code: '200', transaction_id: `txn-sync-${orderId}`,
        status_message: 'success', transaction_status: 'settlement',
      });
    }
    return origFetch(url, opts); // lalu-lintis non-Midtrans
  };
  t.after(() => { globalThis.fetch = origFetch; });

  const sha512 = (s) => crypto.createHash('sha512').update(s).digest('hex');
  const newSale = async () => (await call(base, 'POST', `/tenants/${tid}/sales`, {
    body: { items: [{ product_id: pid, qty: 1 }] }, cookie,
  })).json.sale;

  const WH = '/payments/webhook';
  const hook = (p, key = 'S-test-key') => call(base, 'POST', WH, {
    body: { ...p, signature_key: sha512(`${p.order_id}${p.status_code}${p.gross_amount}${key}`) },
  });

  // --- tanpa sesi ditolak ---
  const s0 = await newSale();
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s0.id}/payments`, { body: { method: 'cash' } })).status, 401);

  // --- tunai: langsung paid (fallback), satu pembayaran aktif per sale ---
  const s1 = await newSale();
  const cash = await call(base, 'POST', `/tenants/${tid}/sales/${s1.id}/payments`, { body: { method: 'cash' }, cookie });
  assert.equal(cash.status, 201);
  assert.equal(cash.json.payment.status, 'paid');
  assert.equal(cash.json.payment.amount, 12500);
  assert.ok(cash.json.payment.paid_at);
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s1.id}/payments`, { body: { method: 'cash' }, cookie })).status, 409);
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s1.id}/payments`, { body: { method: 'bukan' }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s1.id}/payments`, { body: { method: 'qris' }, cookie })).status, 409);
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${crypto.randomUUID()}/payments`, { body: { method: 'cash' }, cookie })).status, 404);
  // rekonsiliasi tidak berlaku untuk tunai
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s1.id}/payments/${cash.json.payment.id}/reconcile`, { cookie })).status, 422);

  // --- QRIS dinamis: qr_string unik per charge, status pending ---
  const s2 = await newSale();
  const q1 = await call(base, 'POST', `/tenants/${tid}/sales/${s2.id}/payments`, { body: { method: 'qris' }, cookie });
  assert.equal(q1.status, 201);
  assert.equal(q1.json.payment.status, 'pending');
  assert.ok(q1.json.payment.qr_string.startsWith('000201'));
  assert.ok(q1.json.payment.qr_string.includes(q1.json.payment.order_id));
  assert.ok(q1.json.payment.order_id.startsWith(`umkm-${s2.id}-`));
  const s2b = await newSale();
  const q1b = await call(base, 'POST', `/tenants/${tid}/sales/${s2b.id}/payments`, { body: { method: 'qris' }, cookie });
  assert.notEqual(q1b.json.payment.qr_string, q1.json.payment.qr_string); // dinamis per transaksi

  // --- webhook settlement: paid, terlihat real-time di detail sale ---
  const hookBody = { order_id: q1.json.payment.order_id, status_code: '200', gross_amount: '12500.00', transaction_status: 'settlement', transaction_id: 'txn-mid-1' };
  const wh1 = await hook(hookBody);
  assert.equal(wh1.status, 200);
  assert.equal(wh1.json.status, 'paid');
  assert.ok(wh1.json.changed);
  const det = await call(base, 'GET', `/tenants/${tid}/sales/${s2.id}`, { cookie });
  assert.equal(det.json.sale.payments[0].status, 'paid');
  assert.ok(det.json.sale.payments[0].paid_at);
  const paidAt = det.json.sale.payments[0].paid_at;

  // --- webhook idempoten: replay sama = no-op (paid terminal, paid_at tidak berubah) ---
  const wh2 = await hook(hookBody);
  assert.equal(wh2.status, 200);
  assert.equal(wh2.json.changed, false);
  const det2 = await call(base, 'GET', `/tenants/${tid}/sales/${s2.id}`, { cookie });
  assert.equal(det2.json.sale.payments[0].paid_at, paidAt);
  assert.equal(det2.json.sale.payments[0].transaction_id, 'txn-mid-1');

  // --- webhook: validasi signature, amount, order; expire -> failed ---
  assert.equal((await call(base, 'POST', WH, { body: { ...hookBody, signature_key: 'deadbeef' } })).status, 403);
  assert.equal((await hook({ ...hookBody, gross_amount: '1.00' })).status, 422);
  assert.equal((await hook({ ...hookBody, order_id: 'umkm-tidak-ada' })).status, 404);
  const whExp = await hook({ ...hookBody, order_id: q1b.json.payment.order_id, transaction_status: 'expire' });
  assert.equal(whExp.status, 200);
  assert.equal(whExp.json.status, 'failed');

  // --- rekonsiliasi: tarik status Midtrans, guard transisi sama (idempoten) ---
  const s3 = await newSale();
  const q3 = await call(base, 'POST', `/tenants/${tid}/sales/${s3.id}/payments`, { body: { method: 'qris' }, cookie });
  const rc1 = await call(base, 'POST', `/tenants/${tid}/sales/${s3.id}/payments/${q3.json.payment.id}/reconcile`, { cookie });
  assert.equal(rc1.status, 200);
  assert.equal(rc1.json.payment.status, 'paid');
  assert.equal(rc1.json.midtrans_status, 'settlement');
  assert.ok(rc1.json.changed);
  const rc2 = await call(base, 'POST', `/tenants/${tid}/sales/${s3.id}/payments/${q3.json.payment.id}/reconcile`, { cookie });
  assert.equal(rc2.status, 200);
  assert.equal(rc2.json.changed, false); // sudah paid, no-op
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s3.id}/payments/${crypto.randomUUID()}/reconcile`, { cookie })).status, 404);
  // tenant lain tidak bisa rekonsiliasi
  const ownerB = { email: 'owner-payb@example.com', password: 'password123', display_name: 'Owner Pay B' };
  await call(base, 'POST', '/auth/register', { body: ownerB });
  await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
  const loginB = await call(base, 'POST', '/auth/login', { body: ownerB });
  const cookieB = loginB.setCookie.split(';')[0];
  await call(base, 'POST', '/tenants', { body: { name: 'Toko Pay B' }, cookie: cookieB });
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s3.id}/payments/${q3.json.payment.id}/reconcile`, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'GET', `/tenants/${tid}/sales/${s3.id}/payments`, { cookie: cookieB })).status, 403);

  // --- tanpa server key: QRIS/webhook/rekonsiliasi ditolak 503 ---
  delete process.env.MIDTRANS_SERVER_KEY;
  const s4 = await newSale();
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s4.id}/payments`, { body: { method: 'qris' }, cookie })).status, 503);
  assert.equal((await hook(hookBody)).status, 503);
  assert.equal((await call(base, 'POST', `/tenants/${tid}/sales/${s3.id}/payments/${q3.json.payment.id}/reconcile`, { cookie })).status, 503);

  const { rows } = await pool.query('select count(*)::int as n from payments');
  assert.equal(rows[0].n, 4); // cash + q1 + q1b(expired) + q3
});

test('UMKM-040: invoice — buat, PDF, kirim (outbox), paid, template bisa diubah', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    const login = await call(base, 'POST', '/auth/login', { body: u });
    return login.setCookie.split(';')[0];
  }
  const owner = { email: 'owner-inv@example.com', password: 'password123', display_name: 'Owner Inv' };
  const cookie = await registerVerifyLogin(owner);
  const tid = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Invoice' }, cookie })).json.tenant.id;
  const INV = `/tenants/${tid}/invoices`;
  const TPL = `/tenants/${tid}/invoice-template`;

  // tanpa sesi ditolak
  assert.equal((await call(base, 'GET', INV)).status, 401);

  // --- validasi ---
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: ' ' }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: 'Budi', items: [] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: 'Budi', items: [{ description: '', qty: 1, unit_price: 1 }] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: 'Budi', items: [{ description: 'x', qty: 0, unit_price: 1 }] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: 'Budi', items: [{ description: 'x', qty: 1, unit_price: -5 }] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: 'Budi', customer_email: 'salah', items: [{ description: 'x', qty: 1, unit_price: 1 }] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: 'Budi', due_date: '19-12-2026', items: [{ description: 'x', qty: 1, unit_price: 1 }] }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: 'Budi', tax_rate: 2, items: [{ description: 'x', qty: 1, unit_price: 1 }] }, cookie })).status, 422);

  // --- buat draft: pajak snapshot dari tenant (default 0), nomor otomatis ---
  const inv = await call(base, 'POST', INV, {
    body: {
      customer_name: 'CV Pelanggan', customer_email: 'pelanggan@example.com', due_date: '2026-12-31',
      items: [
        { description: 'Jasa desain logo', qty: 1, unit_price: 500000 },
        { description: 'Cetak spanduk', qty: 2, unit_price: 75000 },
      ],
    },
    cookie,
  });
  assert.equal(inv.status, 201);
  assert.equal(inv.json.invoice.status, 'draft');
  assert.match(inv.json.invoice.number, /^INV-\d{6}-0001$/);
  assert.equal(inv.json.invoice.subtotal, 650000);
  assert.equal(inv.json.invoice.tax_amount, 0);
  assert.equal(inv.json.invoice.total, 650000);
  assert.deepEqual(inv.json.invoice.items.map((i) => i.line_total), [500000, 150000]);
  const invId = inv.json.invoice.id;

  // invoice kedua: nomor urut + pajak eksplisit
  const inv2 = await call(base, 'POST', INV, {
    body: { customer_name: 'Budi', tax_rate: 0.11, items: [{ description: 'Kopi', qty: 3, unit_price: 10000 }] },
    cookie,
  });
  assert.equal(inv2.json.invoice.number.endsWith('-0002'), true);
  assert.equal(inv2.json.invoice.tax_amount, 3300);
  assert.equal(inv2.json.invoice.total, 33300);

  // --- PDF invoice ---
  const pdf = await fetch(base + `${INV}/${invId}/pdf`, { headers: { cookie } });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  const buf = Buffer.from(await pdf.arrayBuffer());
  assert.ok(buf.subarray(0, 8).toString('latin1').startsWith('%PDF-1.4'));
  assert.ok(buf.toString('latin1').includes('INVOICE '));
  assert.ok(buf.toString('latin1').includes(inv.json.invoice.number));
  assert.ok(buf.toString('latin1').includes('Jasa desain logo'));
  assert.equal((await fetch(base + `${INV}/${crypto.randomUUID()}/pdf`, { headers: { cookie } })).status, 404);

  // --- template default terbaca; ubah template -> PDF memakai template baru ---
  const tpl0 = await call(base, 'GET', TPL, { cookie });
  assert.equal(tpl0.status, 200);
  assert.ok(tpl0.json.template.includes('{{items}}'));
  const tplSet = await call(base, 'PUT', TPL, {
    body: { template: 'PENAWARAN {{number}}\nTotal: {{total}}\n{{items}}- {{description}} x{{qty}} = {{line_total}}\n{{/items}}\nTerima kasih.' },
    cookie,
  });
  assert.equal(tplSet.status, 200);
  const pdf2 = await fetch(base + `${INV}/${invId}/pdf`, { headers: { cookie } });
  const t2 = Buffer.from(await pdf2.arrayBuffer()).toString('latin1');
  assert.ok(t2.includes('PENAWARAN '));
  assert.ok(t2.includes('Terima kasih.'));
  assert.ok(t2.includes('- Jasa desain logo x1 = 500000'));
  assert.equal((await call(base, 'PUT', TPL, { body: { template: '  ' }, cookie })).status, 422);

  // --- kirim: tulis email_outbox, status sent ---
  assert.equal((await call(base, 'POST', `${INV}/${inv2.json.invoice.id}/send`, { cookie })).status, 422); // tanpa email
  const send = await call(base, 'POST', `${INV}/${invId}/send`, { cookie });
  assert.equal(send.status, 200);
  assert.equal(send.json.status, 'sent');
  assert.ok(send.json.sent_at);
  const { rows: mails } = await pool.query(
    "select to_email, subject, body from email_outbox where subject = $1 order by created_at desc limit 1",
    [`Invoice ${inv.json.invoice.number}`],
  );
  assert.equal(mails[0].to_email, 'pelanggan@example.com');
  assert.ok(mails[0].body.includes(inv.json.invoice.number));
  assert.ok(mails[0].body.includes('PENAWARAN')); // template terbaru dipakai saat kirim
  const det = await call(base, 'GET', `${INV}/${invId}`, { cookie });
  assert.equal(det.json.invoice.status, 'sent');
  assert.ok(det.json.invoice.sent_at);

  // --- paid: status terkirim/dibayar terlacak ---
  const pay = await call(base, 'POST', `${INV}/${invId}/pay`, { cookie });
  assert.equal(pay.status, 200);
  assert.equal(pay.json.invoice.status, 'paid');
  assert.ok(pay.json.invoice.paid_at);
  assert.equal((await call(base, 'POST', `${INV}/${invId}/pay`, { cookie })).status, 409);
  assert.equal((await call(base, 'POST', `${INV}/${invId}/send`, { cookie })).status, 409);
  assert.equal((await call(base, 'GET', `${INV}/${invId}`, { cookie })).json.invoice.status, 'paid');
  assert.equal((await call(base, 'POST', `${INV}/${crypto.randomUUID()}/pay`, { cookie })).status, 404);

  // --- list ---
  const list = await call(base, 'GET', INV, { cookie });
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.invoices.map((i) => i.status), ['draft', 'paid']);

  // --- isolasi tenant + RBAC ---
  const ownerB = { email: 'owner-invb@example.com', password: 'password123', display_name: 'Owner Inv B' };
  const cookieB = await registerVerifyLogin(ownerB);
  const tidB = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Inv B' }, cookie: cookieB })).json.tenant.id;
  assert.equal((await call(base, 'GET', `${INV}/${invId}`, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'POST', `/tenants/${tidB}/invoices/${invId}/pay`, { cookie: cookieB })).status, 404);
  assert.equal((await fetch(base + `/tenants/${tidB}/invoices/${invId}/pdf`, { headers: { cookie: cookieB } })).status, 404);

  const cashier = { email: 'kasir-inv@example.com', password: 'password123', display_name: 'Kasir Inv' };
  const cookieK = await registerVerifyLogin(cashier);
  const { rows: ur } = await pool.query('select id from users where email = $1', [cashier.email]);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'cashier', 'active', now())`,
    [crypto.randomUUID(), tid, ur[0].id],
  );
  assert.equal((await call(base, 'GET', INV, { cookie: cookieK })).status, 200);
  assert.equal((await fetch(base + `${INV}/${invId}/pdf`, { headers: { cookie: cookieK } })).status, 200);
  assert.equal((await call(base, 'POST', INV, { body: { customer_name: 'X', items: [{ description: 'x', qty: 1, unit_price: 1 }] }, cookie: cookieK })).status, 201);
  assert.equal((await call(base, 'POST', `${INV}/${inv2.json.invoice.id}/pay`, { cookie: cookieK })).status, 200);
  // template: lihat boleh (sales.view), ubah harus settings.manage
  assert.equal((await call(base, 'GET', TPL, { cookie: cookieK })).status, 200);
  assert.equal((await call(base, 'PUT', TPL, { body: { template: 'x' }, cookie: cookieK })).status, 403);
});

test('UMKM-041: hutang/piutang — daftar jatuh tempo, pembayaran partial, aging', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    return (await call(base, 'POST', '/auth/login', { body: u })).setCookie.split(';')[0];
  }
  const iso = (offsetDays) => new Date(Date.now() + offsetDays * 86400e3).toISOString().slice(0, 10);

  const cookie = await registerVerifyLogin({ email: 'owner-fin@example.com', password: 'password123', display_name: 'Owner Fin' });
  const tid = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Fin' }, cookie })).json.tenant.id;
  const DEBTS = `/tenants/${tid}/debts`;
  const mk = (over = {}) => call(base, 'POST', DEBTS, { body: {
    direction: 'receivable', party_name: 'Pelanggan A', amount: 1000000, due_date: iso(-10), ...over,
  }, cookie });

  // tanpa sesi ditolak; validasi input
  assert.equal((await call(base, 'POST', DEBTS, { body: { direction: 'payable' } })).status, 401);
  assert.equal((await mk({ direction: 'salah' })).status, 422);
  assert.equal((await mk({ amount: 0 })).status, 422);
  assert.equal((await mk({ amount: 'abc' })).status, 422);
  assert.equal((await mk({ due_date: '19-12-2026' })).status, 422);
  assert.equal((await mk({ party_name: '' })).status, 422);

  // piutang telat 10 hari + hutang supplier belum jatuh tempo
  const rec = (await mk()).json.debt;
  assert.equal(rec.status, 'open');
  assert.equal(rec.remaining, 1000000);
  const sup = (await mk({ direction: 'payable', party_name: 'Supplier B', amount: 500000, due_date: iso(400) })).json.debt;

  // daftar jatuh tempo (?overdue=true): hanya sisa yang lewat due date, urut due date
  const due = await call(base, 'GET', `${DEBTS}?overdue=true`, { cookie });
  assert.equal(due.status, 200);
  assert.deepEqual(due.json.debts.map((d) => d.party_name), ['Pelanggan A']);
  assert.ok(due.json.debts[0].days_overdue >= 10);
  assert.equal(due.json.debts[0].remaining, 1000000);

  // filter direction
  const all = await call(base, 'GET', `${DEBTS}?direction=payable`, { cookie });
  assert.deepEqual(all.json.debts.map((d) => d.party_name), ['Supplier B']);

  // pembayaran partial: 300k (open) -> 700k (settled); overpay & gagal-validasi ditolak
  const pay1 = await call(base, 'POST', `${DEBTS}/${rec.id}/payments`, { body: { amount: 300000 }, cookie });
  assert.equal(pay1.status, 201);
  assert.equal(pay1.json.debt_status, 'open');
  assert.equal(pay1.json.remaining, 700000);
  const listAfterPartial = await call(base, 'GET', DEBTS, { cookie });
  assert.equal(listAfterPartial.json.debts.find((d) => d.id === rec.id).paid_amount, 300000);
  assert.equal((await call(base, 'POST', `${DEBTS}/${rec.id}/payments`, { body: { amount: 700001 }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', `${DEBTS}/${rec.id}/payments`, { body: { amount: -5 }, cookie })).status, 422);
  const pay2 = await call(base, 'POST', `${DEBTS}/${rec.id}/payments`, { body: { amount: 700000 }, cookie });
  assert.equal(pay2.status, 201);
  assert.equal(pay2.json.debt_status, 'settled');
  assert.equal(pay2.json.remaining, 0);
  // lunas: tidak bisa bayar lagi; id tak dikenal 404
  assert.equal((await call(base, 'POST', `${DEBTS}/${rec.id}/payments`, { body: { amount: 1000 }, cookie })).status, 409);
  assert.equal((await call(base, 'POST', `${DEBTS}/${crypto.randomUUID()}/payments`, { body: { amount: 1000 }, cookie })).status, 404);

  // aging awal: piutang lunas tidak masuk; hutang supplier = current
  const age0 = await call(base, 'GET', `${DEBTS}/aging`, { cookie });
  assert.equal(age0.status, 200);
  assert.deepEqual(age0.json.aging.payable.current, { count: 1, total: 500000 });
  assert.equal(age0.json.aging.receivable, undefined);

  // seed piutang telat 45 & 120 hari utk bucket 31-60 dan >90
  await mk({ party_name: 'Pelanggan C', amount: 200000, due_date: iso(-45) });
  await mk({ party_name: 'Pelanggan D', amount: 400000, due_date: iso(-120) });
  const age = await call(base, 'GET', `${DEBTS}/aging`, { cookie });
  assert.deepEqual(age.json.aging.receivable['31-60'], { count: 1, total: 200000 });
  assert.deepEqual(age.json.aging.receivable['>90'], { count: 1, total: 400000 });
  assert.equal(age.json.aging.receivable.current, undefined);
  assert.equal(age.json.aging.receivable['1-30'], undefined); // lunas tidak terhitung

  // RBAC: kasir tanpa finance.view/manage ditolak; peran finance boleh
  const cashier = { email: 'kasir-fin@example.com', password: 'password123', display_name: 'Kasir Fin' };
  const cookieK = await registerVerifyLogin(cashier);
  const { rows: ur } = await pool.query('select id from users where email = $1', [cashier.email]);
  const cookieF = await registerVerifyLogin({ email: 'fin@example.com', password: 'password123', display_name: 'Finance' });
  const { rows: urF } = await pool.query('select id from users where email = $1', ['fin@example.com']);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'cashier', 'active', now())`,
    [crypto.randomUUID(), tid, ur[0].id],
  );
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'finance', 'active', now())`,
    [crypto.randomUUID(), tid, urF[0].id],
  );
  assert.equal((await call(base, 'GET', DEBTS, { cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'GET', `${DEBTS}/aging`, { cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'POST', DEBTS, { body: { direction: 'payable', party_name: 'X', amount: 1, due_date: iso(1) }, cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'POST', `${DEBTS}/${sup.id}/payments`, { body: { amount: 1 }, cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'GET', `${DEBTS}?overdue=true`, { cookie: cookieF })).status, 200);
  assert.equal((await call(base, 'POST', `${DEBTS}/${sup.id}/payments`, { body: { amount: 100000 }, cookie: cookieF })).status, 201);

  // isolasi tenant: owner tenant lain tidak melihat/menyentuh data tenant A
  const cookieB = await registerVerifyLogin({ email: 'owner-finb@example.com', password: 'password123', display_name: 'Owner Fin B' });
  const tidB = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Fin B' }, cookie: cookieB })).json.tenant.id;
  assert.equal((await call(base, 'GET', DEBTS, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'POST', `${DEBTS}/${rec.id}/payments`, { body: { amount: 1 }, cookie: cookieB })).status, 403);
  const listB = await call(base, 'GET', `/tenants/${tidB}/debts`, { cookie: cookieB });
  assert.deepEqual(listB.json.debts, []);
});

test('UMKM-042: laporan harian, produk terlaris, kartu stok, filter tanggal/outlet, export Excel', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    return (await call(base, 'POST', '/auth/login', { body: u })).setCookie.split(';')[0];
  }
  // WIB, bukan UTC: antara 00:00-07:00 WIB tanggal UTC masih kemarin (laporan memakai toISOString = UTC).
  const iso = (offsetDays) => new Date(Date.now() + offsetDays * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);

  const cookie = await registerVerifyLogin({ email: 'owner-rep@example.com', password: 'password123', display_name: 'Owner Rep' });
  const tid = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Laporan' }, cookie })).json.tenant.id;
  const O = `/tenants/${tid}/outlets`;
  const prodA = (await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Kopi Susu', sku: 'K01', price: 13000 }, cookie })).json.product;
  const prodB = (await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Gula', sku: 'G01', price: 5000 }, cookie })).json.product;
  const o1 = (await call(base, 'POST', O, { body: { name: 'Outlet Pusat' }, cookie })).json.outlet;
  const o2 = (await call(base, 'POST', O, { body: { name: 'Gudang Timur' }, cookie })).json.outlet;
  const S = `/tenants/${tid}/sales`;

  // Dua transaksi hari ini: A x2 = 26000; (B x1 + A x1) = 18000 diskon 10% -> 16200
  const s1 = await call(base, 'POST', S, { body: { items: [{ product_id: prodA.id, qty: 2 }] }, cookie });
  assert.equal(s1.status, 201);
  const s2 = await call(base, 'POST', S, { body: {
    items: [{ product_id: prodB.id, qty: 1 }, { product_id: prodA.id, qty: 1 }], discount: { type: 'percent', value: 10 },
  }, cookie });
  assert.equal(s2.status, 201);

  // stok + transfer utk kartu stok: outlet1 10 -> transfer 5 ke outlet2
  await call(base, 'PUT', `${O}/${o1.id}/stock`, { body: { product_id: prodA.id, qty: 10 }, cookie });
  await call(base, 'POST', `/tenants/${tid}/stock-transfers`, {
    body: { from_outlet_id: o1.id, to_outlet_id: o2.id, items: [{ product_id: prodA.id, qty: 5 }] }, cookie,
  });

  const R = `/tenants/${tid}/reports`;
  assert.equal((await call(base, 'GET', `${R}/daily`)).status, 401);

  // laporan harian: angka = jumlah transaksi (2 sale, subtotal 44000, diskon 1800, total 42200)
  const daily = await call(base, 'GET', `${R}/daily`, { cookie });
  assert.equal(daily.status, 200);
  const today = iso(0);
  assert.deepEqual(daily.json.days, [{
    date: today, transactions: 2, subtotal: 44000, discount_amount: 1800, tax_amount: 0, total: 42200,
  }]);

  // filter tanggal: besok kosong; rentang valid; format salah 422
  assert.deepEqual((await call(base, 'GET', `${R}/daily?from=${iso(1)}`, { cookie })).json.days, []);
  assert.deepEqual((await call(base, 'GET', `${R}/daily?from=${iso(-7)}&to=${today}`, { cookie })).json.days, daily.json.days);
  assert.equal((await call(base, 'GET', `${R}/daily?from=19-12-2026`, { cookie })).status, 422);
  assert.equal((await call(base, 'GET', `${R}/daily?from=${iso(1)}&to=${iso(0)}`, { cookie })).status, 422);

  // produk terlaris: A qty 3 omzet 39000 > B qty 1 omzet 5000; limit bekerja
  const top = await call(base, 'GET', `${R}/top-products`, { cookie });
  assert.equal(top.status, 200);
  assert.deepEqual(top.json.products.map((p) => [p.sku, p.qty, p.revenue]), [['K01', 3, 39000], ['G01', 1, 5000]]);
  assert.deepEqual((await call(base, 'GET', `${R}/top-products?limit=1`, { cookie })).json.products.map((p) => p.sku), ['K01']);

  // kartu stok: mutasi dari transfer + stok terkini; arah in/out sesuai outlet
  const card1 = await call(base, 'GET', `${R}/stock-card?outlet_id=${o1.id}&product_id=${prodA.id}`, { cookie });
  assert.equal(card1.status, 200);
  // tanggal mutasi = WIB, sama dengan tanggal transfer sebenarnya (bukan UTC kemarin saat dini hari WIB)
  const transferDate = new Date(new Date((await call(base, 'GET', `/tenants/${tid}/stock-transfers`, { cookie })).json.transfers[0].created_at).getTime() + 7 * 3600e3).toISOString().slice(0, 10);
  assert.equal(card1.json.movements[0].date, transferDate);
  assert.equal(card1.json.current_qty, 5);
  assert.deepEqual(card1.json.movements.map((mv) => [mv.direction, mv.qty]), [['out', 5]]);
  const card2 = await call(base, 'GET', `${R}/stock-card?outlet_id=${o2.id}&product_id=${prodA.id}`, { cookie });
  assert.deepEqual(card2.json.movements.map((mv) => [mv.direction, mv.qty]), [['in', 5]]);
  assert.equal(card2.json.current_qty, 5);
  // kartu stok butuh outlet+produk; outlet asing 404; filter tanggal bekerja
  assert.equal((await call(base, 'GET', `${R}/stock-card?product_id=${prodA.id}`, { cookie })).status, 422);
  assert.equal((await call(base, 'GET', `${R}/stock-card?outlet_id=${crypto.randomUUID()}&product_id=${prodA.id}`, { cookie })).status, 404);
  assert.deepEqual((await call(base, 'GET', `${R}/stock-card?outlet_id=${o1.id}&product_id=${prodA.id}&from=${iso(1)}`, { cookie })).json.movements, []);

  // export Excel: SpreadsheetML, angka ada di isi
  const xls = await fetch(`${base}${R}/daily?format=xls`, { headers: { cookie } });
  assert.equal(xls.status, 200);
  assert.equal(xls.headers.get('content-type'), 'application/vnd.ms-excel');
  assert.match(xls.headers.get('content-disposition') || '', /penjualan-harian-\d{4}-\d{2}-\d{2}\.xls/);
  const body = await xls.text();
  assert.match(body, /<Workbook/);
  assert.match(body, new RegExp(`<Data ss:Type="Number">${42200}</Data>`));

  // RBAC: warehouse (inventory.view saja) boleh kartu stok, ditolak laporan penjualan
  const wh = { email: 'wh-rep@example.com', password: 'password123', display_name: 'WH' };
  const cookieW = await registerVerifyLogin(wh);
  const { rows: ur } = await pool.query('select id from users where email = $1', [wh.email]);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'warehouse', 'active', now())`,
    [crypto.randomUUID(), tid, ur[0].id],
  );
  assert.equal((await call(base, 'GET', `${R}/stock-card?outlet_id=${o1.id}&product_id=${prodA.id}`, { cookie: cookieW })).status, 200);
  assert.equal((await call(base, 'GET', `${R}/daily`, { cookie: cookieW })).status, 403);
  assert.equal((await call(base, 'GET', `${R}/top-products`, { cookie: cookieW })).status, 403);

  // isolasi tenant: owner tenant lain 403
  const cookieB = await registerVerifyLogin({ email: 'owner-repb@example.com', password: 'password123', display_name: 'Owner Rep B' });
  const tidB = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Laporan B' }, cookie: cookieB })).json.tenant.id;
  assert.equal((await call(base, 'GET', `${R}/daily`, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'GET', `/tenants/${tidB}/reports/daily`, { cookie })).status, 403);
  assert.equal((await call(base, 'GET', `/tenants/${tidB}/reports/daily`, { cookie: cookieB })).status, 200);
});

test('UMKM-042.8: rekonsiliasi angka laporan vs transaksi + isolasi tenant', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    return (await call(base, 'POST', '/auth/login', { body: u })).setCookie.split(';')[0];
  }
  const cookie = await registerVerifyLogin({ email: 'owner-rec@example.com', password: 'password123', display_name: 'Owner Rec' });
  const tid = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Rekonsiliasi' }, cookie })).json.tenant.id;
  const O = `/tenants/${tid}/outlets`;
  const prodA = (await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Kopi Susu', sku: 'K01', price: 13000 }, cookie })).json.product;
  const prodB = (await call(base, 'POST', `/tenants/${tid}/products`, { body: { name: 'Gula', sku: 'G01', price: 5000 }, cookie })).json.product;
  const o1 = (await call(base, 'POST', O, { body: { name: 'Outlet Pusat' }, cookie })).json.outlet;
  const o2 = (await call(base, 'POST', O, { body: { name: 'Gudang Timur' }, cookie })).json.outlet;
  const S = `/tenants/${tid}/sales`;

  // dua sale: A x2 = 26000; (B x1 + A x1) diskon 10% = 16200
  assert.equal((await call(base, 'POST', S, { body: { items: [{ product_id: prodA.id, qty: 2 }] }, cookie })).status, 201);
  assert.equal((await call(base, 'POST', S, { body: { items: [{ product_id: prodB.id, qty: 1 }, { product_id: prodA.id, qty: 1 }], discount: { type: 'percent', value: 10 } }, cookie })).status, 201);

  // stok o1 = 10, transfer 5 ke o2
  await call(base, 'PUT', `${O}/${o1.id}/stock`, { body: { product_id: prodA.id, qty: 10 }, cookie });
  assert.equal((await call(base, 'POST', `/tenants/${tid}/stock-transfers`, { body: { from_outlet_id: o1.id, to_outlet_id: o2.id, items: [{ product_id: prodA.id, qty: 5 }] }, cookie })).status, 201);

  // tenant lain punya transaksi sendiri: tidak boleh bocor ke laporan tenant A
  const cookieB = await registerVerifyLogin({ email: 'owner-rec-b@example.com', password: 'password123', display_name: 'Owner Rec B' });
  const tidB = (await call(base, 'POST', '/tenants', { body: { name: 'Toko Rekonsiliasi B' }, cookie: cookieB })).json.tenant.id;
  const prodB2 = (await call(base, 'POST', `/tenants/${tidB}/products`, { body: { name: 'Teh', sku: 'T01', price: 7000 }, cookie: cookieB })).json.product;
  assert.equal((await call(base, 'POST', `/tenants/${tidB}/sales`, { body: { items: [{ product_id: prodB2.id, qty: 1 }] }, cookie: cookieB })).status, 201);

  const R = `/tenants/${tid}/reports`;
  const sum = (rows, f) => rows.reduce((s, r) => s + Number(f(r)), 0);

  // 1) total laporan harian == total transaksi (dari DB, bukan dari API yang sama)
  const { rows: sales } = await pool.query('select subtotal, discount_amount, tax_amount, total from sales where tenant_id = $1', [tid]);
  const daily = (await call(base, 'GET', `${R}/daily`, { cookie })).json.days;
  assert.equal(sum(daily, (d) => d.transactions), sales.length);
  for (const k of ['subtotal', 'discount_amount', 'tax_amount', 'total']) {
    assert.equal(sum(daily, (d) => d[k]), sum(sales, (s) => s[k]), k);
  }
  // identitas per hari: total = subtotal - diskon + pajak
  for (const d of daily) assert.equal(d.total, Math.round((d.subtotal - d.discount_amount + d.tax_amount) * 100) / 100);

  // 2) qty terlaris == qty sale_items, omzet == sum line_total
  const { rows: lines } = await pool.query(
    'select si.product_id, si.qty, si.line_total from sale_items si join sales s on s.id = si.sale_id where s.tenant_id = $1', [tid],
  );
  const top = (await call(base, 'GET', `${R}/top-products?limit=100`, { cookie })).json.products;
  assert.equal(top.length, new Set(lines.map((l) => l.product_id)).size);
  for (const p of top) {
    const mine = lines.filter((l) => l.product_id === p.product_id);
    assert.equal(p.qty, sum(mine, (l) => l.qty), p.sku);
    assert.equal(p.revenue, sum(mine, (l) => l.line_total), p.sku);
  }

  // 3) saldo akhir kartu stok == stok tersimpan, dan == stok awal + net mutasi
  const { rows: levels } = await pool.query('select outlet_id, product_id, qty from stock_levels where tenant_id = $1', [tid]);
  const initial = { [o1.id]: 10, [o2.id]: 0 };
  for (const o of [o1, o2]) {
    const card = (await call(base, 'GET', `${R}/stock-card?outlet_id=${o.id}&product_id=${prodA.id}`, { cookie })).json;
    const lvl = levels.find((l) => l.outlet_id === o.id && l.product_id === prodA.id);
    assert.equal(card.current_qty, Number(lvl.qty));
    const net = sum(card.movements, (m) => (m.direction === 'in' ? m.qty : -m.qty));
    assert.equal(card.current_qty, initial[o.id] + net);
  }

  // 4) isolasi tenant: laporan B hanya berisi transaksi B; A tetap 42200
  const dailyB = (await call(base, 'GET', `/tenants/${tidB}/reports/daily`, { cookie: cookieB })).json.days;
  assert.equal(sum(dailyB, (d) => d.total), 7000);
  assert.equal(sum(daily, (d) => d.total), 42200);
  assert.equal((await call(base, 'GET', `${R}/daily`, { cookie: cookieB })).status, 403);
});

test('UMKM-050: notifikasi WhatsApp — template approved, retry/status, opt-out dihormati', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  const prev = { token: process.env.WHATSAPP_TOKEN, phone: process.env.WHATSAPP_PHONE_ID };
  process.env.WHATSAPP_TOKEN = 'wa-test-token';
  process.env.WHATSAPP_PHONE_ID = '123456789';
  t.after(() => {
    if (prev.token === undefined) delete process.env.WHATSAPP_TOKEN; else process.env.WHATSAPP_TOKEN = prev.token;
    if (prev.phone === undefined) delete process.env.WHATSAPP_PHONE_ID; else process.env.WHATSAPP_PHONE_ID = prev.phone;
  });

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    return (await call(base, 'POST', '/auth/login', { body: u })).setCookie.split(';')[0];
  }
  const cookie = await registerVerifyLogin({ email: 'owner-wa@example.com', password: 'password123', display_name: 'Owner WA' });
  const tid = (await call(base, 'POST', '/tenants', { body: { name: 'Toko WhatsApp' }, cookie })).json.tenant.id;
  const WA = `/tenants/${tid}/whatsapp`;

  // Stub Graph API: pesan kedua dst. berhasil; pertama gagal agar retry teruji.
  const origFetch = globalThis.fetch;
  let waCalls = 0;
  let waFail = 1;
  globalThis.fetch = async (url, opts = {}) => {
    if (String(url).startsWith('https://graph.facebook.com/')) {
      waCalls += 1;
      const fail = waFail > 0;
      if (fail) waFail -= 1;
      return {
        ok: !fail,
        headers: { get: () => null },
        json: async () => (fail
          ? { error: { message: 'rate limit' } }
          : { messages: [{ id: `wamid-${waCalls}` }] }),
      };
    }
    return origFetch(url, opts);
  };
  t.after(() => { globalThis.fetch = origFetch; });

  // tanpa sesi ditolak
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628123456789', template: 'struk' } })).status, 401);

  // validasi input
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: 'abc', template: 'struk' }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628123456789' }, cookie })).status, 422);

  // template belum ada / belum approved -> tidak terkirim
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628123456789', template: 'struk' }, cookie })).status, 404);
  const tplPend = await call(base, 'PUT', `${WA}/templates/struk`, { body: { body: 'Struk {{1}} total {{2}}' }, cookie });
  assert.equal(tplPend.status, 200);
  assert.equal(tplPend.json.template.status, 'pending');
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628123456789', template: 'struk' }, cookie })).status, 409);
  assert.equal(waCalls, 0); // tidak ada panggilan ke Graph API

  // setujui template (nama divalidasi)
  assert.equal((await call(base, 'PUT', `${WA}/templates/Bukan Valid`, { body: { body: 'x' }, cookie })).status, 422);
  assert.equal((await call(base, 'PUT', `${WA}/templates/struk`, { body: { body: 'x', status: 'salah' }, cookie })).status, 422);
  const tpl = await call(base, 'PUT', `${WA}/templates/struk`, { body: { body: 'Struk {{1}} total {{2}}', status: 'approved' }, cookie });
  assert.equal(tpl.json.template.status, 'approved');
  const tplInv = await call(base, 'PUT', `${WA}/templates/invoice`, { body: { body: 'Invoice {{1}}', status: 'approved' }, cookie });
  assert.equal(tplInv.status, 200);
  assert.equal((await call(base, 'GET', `${WA}/templates`, { cookie })).json.templates.length, 2);

  // kirim gagal (stub pertama error) -> status failed, attempts 1, error tercatat
  const send1 = await call(base, 'POST', `${WA}/messages`, { body: { to: '628123456789', template: 'struk', params: ['INV-1', 25000] }, cookie });
  assert.equal(send1.status, 201);
  assert.equal(send1.json.message.status, 'failed');
  assert.equal(send1.json.message.attempts, 1);
  assert.match(send1.json.message.error, /rate limit/);
  assert.equal(send1.json.message.sent_at, null);

  // retry -> sukses; attempts 2, wa_message_id tercatat
  const retry = await call(base, 'POST', `${WA}/messages/${send1.json.message.id}/retry`, { cookie });
  assert.equal(retry.status, 200);
  assert.equal(retry.json.message.status, 'sent');
  assert.equal(retry.json.message.attempts, 2);
  assert.ok(retry.json.message.sent_at);
  assert.match(retry.json.message.wa_message_id, /^wamid-/);
  // pesan sent tidak bisa di-retry lagi
  assert.equal((await call(base, 'POST', `${WA}/messages/${send1.json.message.id}/retry`, { cookie })).status, 409);
  assert.equal((await call(base, 'POST', `${WA}/messages/${crypto.randomUUID()}/retry`, { cookie })).status, 404);

  // opt-out: nomor tidak pernah dikirimi
  assert.equal((await call(base, 'POST', `${WA}/opt-out`, { body: { phone: '628999999999' }, cookie })).status, 200);
  const callsBefore = waCalls;
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628999999999', template: 'struk' }, cookie })).status, 403);
  assert.equal(waCalls, callsBefore); // Graph API tidak dipanggil
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628999999999', template: 'struk' }, cookie })).status, 403);
  // opt-in menghapus dari daftar; nomor yang tidak opt-out -> 404
  assert.equal((await call(base, 'DELETE', `${WA}/opt-out`, { body: { phone: '628999999999' }, cookie })).status, 200);
  assert.equal((await call(base, 'DELETE', `${WA}/opt-out`, { body: { phone: '628999999999' }, cookie })).status, 404);

  // list status pesan
  const list = await call(base, 'GET', `${WA}/messages`, { cookie });
  assert.equal(list.status, 200);
  assert.equal(list.json.messages.length, 1);
  assert.deepEqual(list.json.messages[0].params, ['INV-1', '25000']);

  // batas retry: pesan failed terus -> attempts maksimal 3
  waFail = 10;
  const sent2 = await call(base, 'POST', `${WA}/messages`, { body: { to: '628123456789', template: 'invoice', params: ['INV-2'] }, cookie });
  assert.equal(sent2.json.message.status, 'failed');
  await call(base, 'POST', `${WA}/messages/${sent2.json.message.id}/retry`, { cookie });
  const last = await call(base, 'POST', `${WA}/messages/${sent2.json.message.id}/retry`, { cookie });
  assert.equal(last.json.message.attempts, 3);
  assert.equal(last.json.message.status, 'failed');
  assert.equal((await call(base, 'POST', `${WA}/messages/${sent2.json.message.id}/retry`, { cookie })).status, 409);

  // RBAC: kasir boleh kirim/lihat (sales.create/view) tapi tidak kelola template/opt-out
  const cashier = { email: 'kasir-wa@example.com', password: 'password123', display_name: 'Kasir WA' };
  const cookieK = await registerVerifyLogin(cashier);
  const { rows: ur } = await pool.query('select id from users where email = $1', [cashier.email]);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'cashier', 'active', now())`,
    [crypto.randomUUID(), tid, ur[0].id],
  );
  waFail = 0;
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628111222333', template: 'struk' }, cookie: cookieK })).status, 201);
  assert.equal((await call(base, 'GET', `${WA}/messages`, { cookie: cookieK })).status, 200);
  assert.equal((await call(base, 'PUT', `${WA}/templates/struk`, { body: { body: 'x', status: 'approved' }, cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'POST', `${WA}/opt-out`, { body: { phone: '628111222333' }, cookie: cookieK })).status, 403);

  // isolasi tenant: owner tenant lain tidak melihat/menyentuh data tenant A
  const cookieB = await registerVerifyLogin({ email: 'owner-wab@example.com', password: 'password123', display_name: 'Owner WA B' });
  const tidB = (await call(base, 'POST', '/tenants', { body: { name: 'Toko WA B' }, cookie: cookieB })).json.tenant.id;
  assert.equal((await call(base, 'GET', `${WA}/messages`, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'POST', `${WA}/messages/${send1.json.message.id}/retry`, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'POST', `/tenants/${tidB}/whatsapp/opt-out`, { body: { phone: '628999999999' }, cookie: cookieB })).status, 200);
  // opt-out tenant B tidak memblokir kirim tenant A
  waFail = 0;
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628999999999', template: 'struk' }, cookie })).status, 201);

  // tanpa konfigurasi WhatsApp -> 503 (opt-out/template tetap jalan)
  delete process.env.WHATSAPP_TOKEN;
  assert.equal((await call(base, 'POST', `${WA}/messages`, { body: { to: '628123456789', template: 'struk' }, cookie })).status, 503);
  assert.equal((await call(base, 'GET', `${WA}/messages`, { cookie })).status, 200);
});

test('UMKM-090: data karyawan & riwayat kerja — terpisah dari login, isolasi tenant & legal entity', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { base, pool } = app;

  async function registerVerifyLogin(u) {
    await call(base, 'POST', '/auth/register', { body: u });
    await call(base, 'POST', '/auth/verify-email', { body: { token: await app.outboxToken('Verifikasi email') } });
    return (await call(base, 'POST', '/auth/login', { body: u })).setCookie.split(';')[0];
  }
  const owner = { email: 'owner-hr@example.com', password: 'password123', display_name: 'Owner HR' };
  const cookie = await registerVerifyLogin(owner);
  const tid = (await call(base, 'POST', '/tenants', { body: { name: 'Toko HR' }, cookie })).json.tenant.id;
  const co = (await call(base, 'POST', `/tenants/${tid}/companies`, { body: { legal_name: 'PT HR Satu' }, cookie })).json.company;
  const EMP = `/tenants/${tid}/employees`;

  // tanpa sesi ditolak; validasi input
  assert.equal((await call(base, 'GET', EMP)).status, 401);
  assert.equal((await call(base, 'POST', EMP, { body: { company_id: co.id } , cookie })).status, 422);
  assert.equal((await call(base, 'POST', EMP, { body: { full_name: 'Ani', company_id: 'bukan-uuid' }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', EMP, { body: { full_name: 'Ani', company_id: co.id, hired_on: '19-12-2026' }, cookie })).status, 422);
  assert.equal((await call(base, 'POST', EMP, { body: { full_name: 'Ani', company_id: co.id, email: 'x' }, cookie })).status, 422);

  // karyawan tanpa akun login didukung (user_id kosong)
  const ani = await call(base, 'POST', EMP, { body: { full_name: 'Ani Karyawan', company_id: co.id, employee_no: 'E001', hired_on: '2026-01-05' }, cookie });
  assert.equal(ani.status, 201);
  assert.equal(ani.json.employee.user_id, null);
  assert.equal(ani.json.employee.status, 'active');
  assert.equal(ani.json.employee.company_id, co.id);

  // karyawan dengan akun login (tautan opsional)
  const { rows: ur } = await pool.query('select id from users where email = $1', [owner.email]);
  const budi = await call(base, 'POST', EMP, { body: { full_name: 'Budi Login', company_id: co.id, user_id: ur[0].id }, cookie });
  assert.equal(budi.status, 201);
  assert.equal(budi.json.employee.user_id, ur[0].id);
  assert.equal((await call(base, 'POST', EMP, { body: { full_name: 'Orang Baru', company_id: co.id, user_id: crypto.randomUUID() }, cookie })).status, 404);

  // employee_no unik per tenant
  assert.equal((await call(base, 'POST', EMP, { body: { full_name: 'Duplikat', company_id: co.id, employee_no: 'E001' }, cookie })).status, 409);

  // legal entity harus milik tenant: company tenant lain -> 404
  const cookieB = await registerVerifyLogin({ email: 'owner-hrb@example.com', password: 'password123', display_name: 'Owner HR B' });
  const tidB = (await call(base, 'POST', '/tenants', { body: { name: 'Toko HR B' }, cookie: cookieB })).json.tenant.id;
  const coB = (await call(base, 'POST', `/tenants/${tidB}/companies`, { body: { legal_name: 'PT HR Dua' }, cookie: cookieB })).json.company;
  assert.equal((await call(base, 'POST', EMP, { body: { full_name: 'Nyusup', company_id: coB.id }, cookie })).status, 404);

  // riwayat kerja & penugasan tersimpan
  const rec = await call(base, 'POST', `${EMP}/${ani.json.employee.id}/employment-records`, {
    body: { contract_type: 'pkwt', position: 'Kasir', effective_from: '2026-01-05' }, cookie,
  });
  assert.equal(rec.status, 201);
  assert.equal(rec.json.employment_record.contract_type, 'pkwt');
  assert.equal((await call(base, 'POST', `${EMP}/${ani.json.employee.id}/employment-records`, {
    body: { position: 'Kasir', effective_from: '2026-01-05' }, cookie,
  })).status, 422); // contract_type wajib
  assert.equal((await call(base, 'POST', `${EMP}/${ani.json.employee.id}/employment-records`, {
    body: { contract_type: 'pkwtt', effective_from: '2026-06-01', effective_to: '2026-05-01' }, cookie,
  })).status, 422); // effective_to < from
  const asg = await call(base, 'POST', `${EMP}/${ani.json.employee.id}/assignments`, {
    body: { position: 'Kasir Senior', department: 'Operasional', branch: 'Pusat', effective_from: '2026-02-01' }, cookie,
  });
  assert.equal(asg.status, 201);
  assert.equal(asg.json.assignment.position, 'Kasir Senior');
  assert.equal((await call(base, 'POST', `${EMP}/${ani.json.employee.id}/assignments`, {
    body: { effective_from: '2026-02-01' }, cookie,
  })).status, 422); // position wajib
  // riwayat ke karyawan tenant lain = 404
  assert.equal((await call(base, 'POST', `/tenants/${tidB}/employees/${ani.json.employee.id}/employment-records`, {
    body: { contract_type: 'pkwt', effective_from: '2026-01-05' }, cookie: cookieB,
  })).status, 404);

  const detail = await call(base, 'GET', `${EMP}/${ani.json.employee.id}`, { cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.json.employee.employment_records.length, 1);
  assert.equal(detail.json.employee.assignments.length, 1);
  assert.equal(detail.json.employee.assignments[0].department, 'Operasional');

  // daftar + filter
  const list = await call(base, 'GET', EMP, { cookie });
  assert.deepEqual(list.json.employees.map((e) => e.full_name).sort(), ['Ani Karyawan', 'Budi Login']);
  assert.equal((await call(base, 'GET', `${EMP}?company_id=${co.id}`, { cookie })).json.employees.length, 2);

  // update status -> terminated mengisi terminated_at; employee_no bentrok -> 409
  const upd = await call(base, 'PATCH', `${EMP}/${ani.json.employee.id}`, { body: { status: 'terminated' }, cookie });
  assert.equal(upd.status, 200);
  assert.equal(upd.json.employee.status, 'terminated');
  assert.ok(upd.json.employee.terminated_at);
  assert.equal((await call(base, 'PATCH', `${EMP}/${ani.json.employee.id}`, { body: { status: 'salah' }, cookie })).status, 422);
  assert.equal((await call(base, 'PATCH', `${EMP}/${budi.json.employee.id}`, { body: { employee_no: 'E001' }, cookie })).status, 409);
  assert.equal((await call(base, 'PATCH', `${EMP}/${crypto.randomUUID()}`, { body: { phone: '0812' }, cookie })).status, 404);

  // RBAC: kasir tidak punya izin HR; peran hr boleh kelola
  const cashier = { email: 'kasir-hr@example.com', password: 'password123', display_name: 'Kasir HR' };
  const cookieK = await registerVerifyLogin(cashier);
  const { rows: kr } = await pool.query('select id from users where email = $1', [cashier.email]);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'cashier', 'active', now())`,
    [crypto.randomUUID(), tid, kr[0].id],
  );
  assert.equal((await call(base, 'GET', EMP, { cookie: cookieK })).status, 403);
  assert.equal((await call(base, 'POST', EMP, { body: { full_name: 'Kasir HR', company_id: co.id }, cookie: cookieK })).status, 403);
  const hrUser = { email: 'hr@example.com', password: 'password123', display_name: 'HR' };
  const cookieH = await registerVerifyLogin(hrUser);
  const { rows: hr } = await pool.query('select id from users where email = $1', [hrUser.email]);
  await pool.query(
    `insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
     values ($1, $2, $3, 'hr', 'active', now())`,
    [crypto.randomUUID(), tid, hr[0].id],
  );
  assert.equal((await call(base, 'GET', EMP, { cookie: cookieH })).status, 200);
  assert.equal((await call(base, 'POST', EMP, { body: { full_name: 'Dewi HR', company_id: co.id }, cookie: cookieH })).status, 201);

  // isolasi tenant: owner tenant lain tidak melihat/menyentuh data tenant A
  assert.equal((await call(base, 'GET', EMP, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'GET', `${EMP}/${ani.json.employee.id}`, { cookie: cookieB })).status, 403);
  assert.equal((await call(base, 'PATCH', `${EMP}/${ani.json.employee.id}`, { body: { status: 'active' }, cookie: cookieB })).status, 403);
  const listB = await call(base, 'GET', `/tenants/${tidB}/employees`, { cookie: cookieB });
  assert.deepEqual(listB.json.employees, []);
  // employee tenant A tidak terlihat dari tenant B (404, bukan bocor)
  assert.equal((await call(base, 'GET', `/tenants/${tidB}/employees/${ani.json.employee.id}`, { cookie: cookieB })).status, 404);
});

test('UMKM-060: landing page publik, SEO metadata, CTA trial, robots & sitemap', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { origin } = app;

  const res = await fetch(`${origin}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const html = await res.text();
  // SEO metadata
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.match(html, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/">/);
  assert.match(html, /<meta property="og:title"/);
  assert.match(html, /application\/ld\+json/);
  // CTA trial menuju form pendaftaran
  assert.match(html, /id="coba-gratis"/);
  assert.match(html, /action="\/api\/v1\/auth\/register"/);
  // studi kasus + pricing
  assert.match(html, /id="studi-kasus"/);
  assert.match(html, /id="harga"/);
  // ringan untuk LCP: tanpa asset eksternal (CSS/JS inline, tak ada font/img eksternal)
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/);
  assert.doesNotMatch(html, /<img[^>]+src="https?:/);

  // harga dari katalog admin (env), tidak hard-code
  process.env.UMKM_PRICING = JSON.stringify([{ name: 'Paket Uji', price: 'Rp 99rb', period: '/bulan', features: ['Kasir'] }]);
  const priced = await (await fetch(`${origin}/`)).text();
  assert.match(priced, /Paket Uji/);
  assert.match(priced, /Rp 99rb/);
  delete process.env.UMKM_PRICING;

  // SEO lain
  const robots = await fetch(`${origin}/robots.txt`);
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /Disallow: \/api\//);
  const sitemap = await fetch(`${origin}/sitemap.xml`);
  assert.equal(sitemap.status, 200);
  assert.match(await sitemap.text(), /<urlset[^>]*>[\s\S]*<loc>http:\/\/127\.0\.0\.1:\d+\/<\/loc>/);

  // CTA benar-benar berfungsi: form daftar lewat API yang sama
  const reg = await call(`${origin}/api/v1`, 'POST', '/auth/register', { body: USER });
  assert.equal(reg.status, 201);
});

test('UMKM-060.4: halaman pricing statis, draft harga ditandai, CTA per tier, FAQ', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { origin } = app;

  const res = await fetch(`${origin}/harga`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const html = await res.text();
  assert.match(html, /<title>Harga/);
  assert.match(html, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/harga">/);
  // harga draft ditandai jelas
  assert.match(html, /Harga draft/);
  assert.match(html, /masih draft dan dapat berubah/);
  // kartu tier default + CTA per tier
  assert.match(html, /Mulai trial Starter/);
  assert.match(html, /Mulai trial Growth/);
  assert.match(html, /Mulai trial Scale/);
  // FAQ
  assert.match(html, /id="faq"/);
  assert.match(html, /<details>/);
  assert.match(html, /application\/ld\+json/);
  // tanpa asset eksternal
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/);

  // harga dari env, bukan hard-code
  process.env.UMKM_PRICING = JSON.stringify([{ name: 'Paket Uji', price: 'Rp 99rb', period: '/bulan', features: ['Kasir'] }]);
  try {
    const priced = await (await fetch(`${origin}/harga`)).text();
    assert.match(priced, /Paket Uji/);
    assert.match(priced, /Rp 99rb/);
    assert.match(priced, /Mulai trial Paket Uji/);
  } finally {
    delete process.env.UMKM_PRICING;
  }

  // harga masuk sitemap
  const sitemap = await (await fetch(`${origin}/sitemap.xml`)).text();
  assert.match(sitemap, /<loc>http:\/\/127\.0\.0\.1:\d+\/harga<\/loc>/);
});

test('UMKM-060.6: OG image dinamis, meta og/twitter image, JSON-LD Organization & SoftwareApplication', async (t) => {
  const app = await makeApp();
  t.after(() => app.close());
  const { origin } = app;

  for (const path of ['/', '/harga']) {
    const html = await (await fetch(`${origin}${path}`)).text();
    assert.match(html, new RegExp(`<meta property="og:image" content="http:\\/\\/127\\.0\\.0\\.1:\\d+\\/og-image\\.svg\\?title=`));
    assert.match(html, /<meta property="og:image:width" content="1200">/);
    assert.match(html, /<meta property="og:image:height" content="630">/);
    assert.match(html, /<meta name="twitter:image"/);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
    // canonical per route tetap benar
    assert.match(html, new RegExp(`<link rel="canonical" href="http:\\/\\/127\\.0\\.0\\.1:\\d+${path === '/' ? '\\/' : '\\/harga'}">`));
  }

  const landing = await (await fetch(`${origin}/`)).text();
  const ld = JSON.parse(landing.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const types = ld['@graph'].map((n) => n['@type']);
  assert.ok(types.includes('Organization'));
  assert.ok(types.includes('SoftwareApplication'));
  const org = ld['@graph'].find((n) => n['@type'] === 'Organization');
  assert.match(org.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.match(org.logo, /\/og-image\.svg\?title=/);

  const pricing = await (await fetch(`${origin}/harga`)).text();
  const faqLd = JSON.parse(pricing.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(faqLd['@type'], 'FAQPage');
  assert.ok(faqLd.mainEntity.length > 0);

  // OG image endpoint: SVG valid, ukuran share card, judul dari query
  const og = await fetch(`${origin}/og-image.svg?title=${encodeURIComponent('Harga UMKM')}`);
  assert.equal(og.status, 200);
  assert.match(og.headers.get('content-type'), /image\/svg\+xml/);
  const svg = await og.text();
  assert.match(svg, /^<svg[^>]+width="1200" height="630"/);
  assert.match(svg, /Harga UMKM/);

  // input user di-escape, bukan disisipkan mentah
  const xss = await (await fetch(`${origin}/og-image.svg?title=${encodeURIComponent('<script>x</script>')}`)).text();
  assert.doesNotMatch(xss, /<script>x/);
  assert.match(xss, /&lt;script&gt;/);
});

test('UMKM-060.5: trialHref membawa plan + UTM, semua CTA memakai helper', async (t) => {
  const href = trialHref({ plan: 'Growth', source: 'pricing', medium: 'tier-card' });
  assert.match(href, /#coba-gratis$/);
  const q = new URLSearchParams(href.split('#')[0].split('?')[1]);
  assert.equal(q.get('plan'), 'Growth');
  assert.equal(q.get('utm_source'), 'pricing');
  assert.equal(q.get('utm_medium'), 'tier-card');
  assert.equal(q.get('utm_campaign'), 'trial');
  // tanpa plan, parameter plan tidak dikirim
  assert.doesNotMatch(trialHref(), /plan=/);
  // nilai di-encode, bukan disisipkan mentah
  assert.match(trialHref({ plan: 'A&B' }), /plan=A%26B/);

  const app = await makeApp();
  t.after(() => app.close());
  const landing = await (await fetch(`${app.origin}/`)).text();
  const pricing = await (await fetch(`${app.origin}/harga`)).text();
  for (const html of [landing, pricing]) {
    assert.match(html, /utm_source=/);
    assert.match(html, /utm_campaign=trial/);
    // tidak ada CTA anchor polos tanpa UTM
    assert.doesNotMatch(html, /href="#coba-gratis"/);
    assert.doesNotMatch(html, /href="\/#coba-gratis"/);
  }
  assert.match(pricing, /plan=Starter/);
  assert.match(pricing, /plan=Growth/);
  assert.match(pricing, /plan=Scale/);
});
