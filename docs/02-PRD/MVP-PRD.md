# MVP PRD — SaaS UMKM AI
**Versi:** 1.0 | **Status:** Scope terkunci; menunggu approval owner | **Tanggal:** 19 Desember 2026
**Trace:** `Product-Vision.md`, `Decision-Register.md` (PROD-04, PROD-05, OPS-01–04, FIN-01–02), `Master-Roadmap.md` (pilot 1–3), `Master-PRD.md`.

## 1. Masalah
UMKM mencatat transaksi, stok, dan keuangan di aplikasi/berkas terpisah. Data tidak terhubung, rekonsiliasi manual, laporan terlambat, dan tidak ada audit. Rilis penuh visi (ERP + AI + HRM + marketplace) terlalu luas untuk rilis pertama; tanpa batas eksplisit, scope melebar dan rilis tertunda.

## 2. Solusi MVP
Platform SaaS multi-tenant untuk **industri retail** (pilot pertama, PROD-04) yang menjadi sumber data operasional tunggal: katalog, POS online/offline, inventory, purchasing, kas, dan akuntansi double-entry — dengan isolasi tenant, role/permission minimum, audit, backup, dan observability sejak awal. MVP = gabungan pilot 1–3 di `Master-Roadmap.md` (Foundation Alpha + Transaction Core + Financial Control). Satu tenant multi-cabang/multi-gudang didukung; multi-business-type dirancang tapi tidak diekspos di MVP.

## 3. Fitur MVP (scope terkunci)
1. **Identitas & organisasi:** akun global, tenant, company/branch/warehouse, membership, undangan, role built-in minimum (owner/admin/manager/cashier/warehouse/finance), permission per resource/action, scope cabang/gudang. (USER-01, USER-02, USER-04)
2. **Katalog:** produk, varian, multi-unit conversion, harga per cabang.
3. **POS:** online + offline (PWA) dengan sinkronisasi teruji; tunai, transfer, QRIS; shift/cash drawer; diskon, pajak, retur/void, struk. (OPS-01)
4. **Inventory:** multi-gudang, stok masuk/keluar, transfer antar-gudang (dengan approval sederhana), stock count & adjustment, reservation dasar. (OPS-02)
5. **Purchasing:** PO, receiving, pencocokan invoice supplier dasar. (OPS-03)
6. **Finance:** double-entry, COA template retail, kas/bank, AR/AP, inventory costing, rekonsiliasi, period close, laporan pajak dasar Indonesia (perhitungan & rekap; integrasi e-Faktur di luar MVP). (FIN-01, FIN-02)
7. **Platform:** onboarding tenant, audit log, backup/PITR, observability dasar, laporan inti (penjualan, stok, keuangan), pelaporan pajak & lokalisasi IDR/Asia-Jakarta.
8. **Monetisasi MVP:** penagihan manual oleh Admin (paket & harga di katalog Admin, tanpa self-serve billing). (COM-01)

## 4. Non-goals MVP (eksplisit)
| Non-goal | Rilis |
|---|---|
| AI (rekomendasi, Q&A, action) dan AI Gateway | Fase 6 |
| CRM, promotion, loyalty | Fase 4 |
| WhatsApp/notifikasi channel eksternal | Fase 6 |
| HRM, payroll, approval engine configurable (MVP hanya approval sederhana transfer stok/PO) | Fase 5 |
| Industry packs lain (F&B, jasa, beauty, dst.) | Fase 7 |
| Auto-reorder dan AI stock prediction (OPS-04: batas MVP OPEN → tidak masuk MVP) | Fase 6+ |
| Personal Finance | Fase terpisah |
| API publik, plugin/marketplace, white-label/reseller | Fase 9 |
| Self-serve billing, usage metering, add-on otomatis, referral payout | Fase 8 |
| External portal (supplier/customer/franchisee) | Fase 5 |
| Multi-currency, negara selain Indonesia | Fase 10 |
| Integrasi e-Faktur/Coretax otomatis | Pasca-MVP |

## 5. Kriteria rilis MVP
Semua wajib lulus sebelum pilot:
1. Isolasi tenant/access lulus security tests (exit gate fase 1).
2. Transaksi dan stok dapat direkonsiliasi; offline recovery POS teruji (exit gate fase 2).
3. Jurnal seimbang; rekonsiliasi dan audit lulus (exit gate fase 3).
4. Acceptance criteria 1–10 `Master-PRD.md` §8 dipenuhi untuk scope MVP (termasuk: request tanpa tenant context ditolak; retry tanpa duplikasi; offline sync tanpa kehilangan).
5. Backup teruji dipulihkan (TECH-25/26); observability menampilkan error & latensi inti.
6. Pilot: 1–10 tenant retail (subset sasaran PROD-04) aktif mencatat transaksi harian ≥2 minggu tanpa kehilangan data.

## 6. Perubahan scope
Scope MVP hanya berubah melalui `Decision-Register.md` (ID baru, status, alasan). Permintaan fitur di luar daftar §3 ditolak untuk MVP dan dicatat sebagai kandidat pasca-MVP.
