# Runbook Onboarding UMKM (manual)

Panduan langkah onboarding manual end-to-end untuk satu UMKM baru: import produk, set outlet, latihan kasir, verifikasi transaksi, dan laporan. Semua langkah memakai API yang sudah berjalan di `app/` (`/api/v1`).

Ringkas: [ ] registrasi & verifikasi [ ] tenant [ ] produk [ ] outlet & stok [ ] pajak [ ] latihan kasir [ ] verifikasi transaksi [ ] laporan [ ] checklist 100%

## 0. Persiapan

- App berjalan: `npm start --prefix app` (port `PORT`, default 3000) atau `node tools/deploy-app.mjs` (port 3000, healthcheck `/api/v1/health`).
- PostgreSQL aktif (schema otomatis dijalankan `app/index.js` dari `app/schema.sql`).
- Belum ada worker SMTP: email (verifikasi, reset, invoice) ditulis ke tabel `email_outbox`. Ambil token verifikasi dari sana saat onboarding manual.
- Tidak ada endpoint undang anggota: membership peran lain (`admin`, `cashier`, `warehouse`, `finance`, `hr`) saat ini dibuat lewat SQL langsung (lihat langkah 5).

Contoh variabel shell:

```bash
BASE=http://localhost:3000/api/v1
JAR=/tmp/umkm-cookies.txt   # cookie sesi (umkm_session)
```

## 1. Registrasi, verifikasi email, login

```bash
curl -s -X POST $BASE/auth/register -H 'content-type: application/json' \
  -d '{"email":"owner@toko.example","password":"password123","display_name":"Budi"}'

# token verifikasi (24 jam) ada di email_outbox:
#   psql -U umkm -d umkm -c "select body from email_outbox where subject = 'Verifikasi email' order by created_at desc limit 1"
curl -s -X POST $BASE/auth/verify-email -H 'content-type: application/json' \
  -d '{"token":"<token-dari-email>"}'

curl -s -c $JAR -X POST $BASE/auth/login -H 'content-type: application/json' \
  -d '{"email":"owner@toko.example","password":"password123"}'
```

Login menyetel cookie `umkm_session` (HttpOnly, SameSite=Lax, berlaku 30 hari). Simpan cookie dengan `-c` dan pakai `-b $JAR` di semua request berikutnya.

Cek sesi: `curl -s -b $JAR $BASE/me`.

## 2. Buat tenant (usaha)

```bash
curl -s -b $JAR -X POST $BASE/tenants -H 'content-type: application/json' \
  -d '{"name":"Toko Budi"}'
# -> {"tenant":{"id":"<TID>","name":"Toko Budi","role":"owner"}}
TID=<TID>
```

Pembuat otomatis menjadi `owner`. Daftar tenant: `curl -s -b $JAR $BASE/me/tenants` (berisi role + permission efektif).

## 3. Data dasar: badan usaha, outlet, produk

```bash
# badan usaha (wajib untuk invoice/laporan)
curl -s -b $JAR -X POST $BASE/tenants/$TID/companies -H 'content-type: application/json' \
  -d '{"legal_name":"CV Budi Makmur"}'

# outlet / gudang (minimal satu)
curl -s -b $JAR -X POST $BASE/tenants/$TID/outlets -H 'content-type: application/json' \
  -d '{"name":"Outlet Utama"}'
```

## 4. Import produk

Belum ada endpoint bulk import: kirim satu request per produk (atau skrip loop `jq`/`xargs` dari CSV). SKU unik per tenant.

```bash
curl -s -b $JAR -X POST $BASE/tenants/$TID/products -H 'content-type: application/json' \
  -d '{"name":"Kopi Susu","sku":"K01","price":13000,"barcode":"8991234567890"}'
```

- `name`, `sku` wajib; `price` >= 0; `barcode` dan `category_id` opsional.
- Kategori: `POST /tenants/$TID/categories` `{"name":"Minuman"}` lalu isi `category_id`.
- Varian: `POST /tenants/$TID/products/<PID>/variants`.
- SKU ganda -> `409`. Cek hasil: `GET /tenants/$TID/products?q=kopi`.

## 5. Set stok outlet & (opsional) akun kasir

```bash
# stok absolut (stock opname) per outlet
curl -s -b $JAR -X PUT $BASE/tenants/$TID/outlets/<OID>/stock \
  -H 'content-type: application/json' -d '{"product_id":"<PID>","qty":50}'

# transfer antar outlet (atomik; ditolak bila stok asal tidak cukup)
curl -s -b $JAR -X POST $BASE/tenants/$TID/stock-transfers \
  -H 'content-type: application/json' \
  -d '{"from_outlet_id":"<OID>","to_outlet_id":"<OID2>","items":[{"product_id":"<PID>","qty":5}]}'
```

Akun kasir: daftarkan user lewat `/auth/register` seperti biasa, lalu tambahkan membership (belum ada endpoint invite):

```sql
insert into tenant_memberships (id, tenant_id, user_id, role, status, joined_at)
values (gen_random_uuid(), '<TID>', '<USER_ID>', 'cashier', 'active', now());
```

Peran: `owner` (semua), `admin`, `finance`, `cashier` (jual + lihat stok), `warehouse` (kelola stok), `hr`.

## 6. Pajak & pengaturan

```bash
curl -s -b $JAR -X PATCH $BASE/tenants/$TID/settings \
  -H 'content-type: application/json' -d '{"tax_rate":0.11}'
```

`tax_rate` 0-1 (0.11 = PPN 11%), dipakai otomatis saat checkout dan invoice.

## 7. Latihan kasir (transaksi)

```bash
# transaksi
curl -s -b $JAR -X POST $BASE/tenants/$TID/sales -H 'content-type: application/json' \
  -d '{"items":[{"product_id":"<PID>","qty":2}],"discount":{"type":"percent","value":10}}'
# -> {"sale":{"id":"<SID>",...,"total":...}}

# pembayaran tunai (langsung paid)
curl -s -b $JAR -X POST $BASE/tenants/$TID/sales/<SID>/payments \
  -H 'content-type: application/json' -d '{"method":"cash"}'
```

- Diskon: `percent` (maks 100) atau `amount`; tidak boleh melebihi subtotal.
- `method:"qris"` butuh `MIDTRANS_SERVER_KEY` (tanpa itu `503`). QRIS menghasilkan `pending`; status berubah lewat webhook Midtrans `POST /payments/webhook` atau rekonsiliasi `POST /sales/<SID>/payments/<PAYID>/reconcile`.
- Satu sale hanya boleh punya satu pembayaran aktif (`409` bila dobel).

## 8. Verifikasi transaksi

```bash
curl -s -b $JAR $BASE/tenants/$TID/sales            # 100 transaksi terakhir
curl -s -b $JAR $BASE/tenants/$TID/sales/<SID>      # detail: item + payment
```

Yang dicek manual: total = subtotal - diskon + pajak; status sale `paid` setelah pembayaran tunai; item sesuai qty kasir.

## 9. Laporan

```bash
R=$BASE/tenants/$TID/reports
curl -s -b $JAR "$R/daily?from=2026-12-01&to=2026-12-20"        # per tanggal (WIB)
curl -s -b $JAR "$R/top-products?limit=10"
curl -s -b $JAR "$R/stock-card?outlet_id=<OID>&product_id=<PID>"
curl -s -b $JAR -o harian.xls "$R/daily?format=xls"             # export Excel
```

Tanggal memakai WIB (Asia/Jakarta); `to` inklusif. Angka laporan harus cocok dengan transaksi di langkah 8 (rekonsiliasi manual).

## 10. Invoice & hutang/piutang (opsional)

```bash
curl -s -b $JAR -X POST $BASE/tenants/$TID/invoices -H 'content-type: application/json' \
  -d '{"customer_name":"Pelanggan A","customer_email":"a@example.com","items":[{"description":"Kopi","qty":3,"unit_price":10000}]}'
# PDF: GET /tenants/$TID/invoices/<IID>/pdf | kirim: POST .../send (outbox) | lunas: POST .../pay

curl -s -b $JAR -X POST $BASE/tenants/$TID/debts -H 'content-type: application/json' \
  -d '{"direction":"receivable","party_name":"Pelanggan A","amount":50000,"due_date":"2026-12-31"}'
# bayar: POST /tenants/$TID/debts/<DID>/payments | jatuh tempo: GET /tenants/$TID/debts?overdue=true | aging: GET /tenants/$TID/debts/aging
```

## 11. Checklist onboarding

Halaman/JSON checklist dihitung dari data nyata tenant (company, outlet, produk, pajak):

```bash
curl -s -b $JAR $BASE/tenants/$TID/onboarding                    # JSON
curl -s -b $JAR -H 'accept: text/html' $BASE/tenants/$TID/onboarding  # halaman checklist
```

Onboarding selesai bila `progress.percent` 100 / `completed: true`. Video panduan per langkah dari env `UMKM_ONBOARDING_VIDEO_COMPANY|OUTLET|PRODUCT|TAX` (URL opsional).

## 12. Troubleshooting

| Gejala | Penyebab / solusi |
|---|---|
| `401 tidak terautentikasi` | Cookie sesi hilang/kedaluwarsa; login ulang (`-c $JAR`). |
| `403 bukan anggota tenant` | Membership tidak ada/dicabut atau tenant id salah. |
| `403 tidak punya izin ...` | Peran tidak punya permission (mis. kasir tidak boleh `settings.manage`). |
| `409 sku sudah dipakai` / `outlet sudah ada` | Ganti SKU/nama atau pakai data yang sudah ada. |
| `422` | Validasi payload: lihat `error` (harga angka >= 0, qty > 0, format tanggal `YYYY-MM-DD`). |
| `503 Midtrans belum dikonfigurasi` | Isi `MIDTRANS_SERVER_KEY` atau pakai pembayaran `cash`. |
| `503 WhatsApp belum dikonfigurasi` | Isi `WHATSAPP_TOKEN`/`WHATSAPP_PHONE_ID`. |
| Email verifikasi tidak diterima | Belum ada worker SMTP: baca token dari `email_outbox` di database. |

## Ceklis ringkas per tenant

- [ ] Akun owner terverifikasi dan bisa login
- [ ] Tenant dibuat (owner)
- [ ] Badan usaha dan minimal satu outlet
- [ ] Produk (SKU + harga) terimport, stok outlet diisi
- [ ] Pajak diatur (bila perlu)
- [ ] Kasir dilatih: satu transaksi tunai berhasil
- [ ] Transaksi diverifikasi ke detail sale
- [ ] Laporan harian cocok dengan transaksi
- [ ] Halaman onboarding 100%
