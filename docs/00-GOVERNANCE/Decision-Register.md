# Decision Register — SaaS UMKM AI
**Versi:** 0.1 | **Status:** Konsolidasi awal; audit arsip asli masih diperlukan

> Keputusan dikonsolidasikan dari riwayat proyek. Jika arsip keputusan asli yang lebih lengkap berbeda, catat konflik dan selesaikan; jangan menghapus riwayat.

## Produk & komersial
| ID | Keputusan | Status |
|---|---|---|
| PROD-01 | All-in-One AI Business Operating System; ERP sebagai fondasi, AI sebagai lapisan kecerdasan | Arah produk |
| PROD-02 | Indonesia dahulu, lalu Asia Tenggara | Dikonfirmasi |
| PROD-03 | Target lintas industri UMKM; satu tenant multi-business-type | Dikonfirmasi |
| PROD-04 | Pilot tertutup, sasaran awal 1–100 UMKM | Dikonfirmasi |
| PROD-05 | Arsitektur mendukung industri luas, kesiapan produksi bertahap | Rekomendasi |
| PROD-06 | Definisi MVP dan industri pilot pertama (retail) terkunci di `02-PRD/MVP-PRD.md` v1.0; scope hanya berubah lewat change control | PROPOSED, ratifikasi saat review |
| COM-01 | Harga dikustomisasi dan disesuaikan Admin; tidak di-hard-code | FINAL |
| COM-02 | Snapshot harga/kontrak saat accepted; katalog baru tidak diam-diam mengubah kontrak aktif | Rekomendasi pengaman, perlu ratifikasi |
| COM-03 | SaaS + AI usage fees + add-on/layanan | Dikonfirmasi prinsip |
| COM-04 | Referral memberi diskon ke referred customer dan komisi kepada referrer selama pelanggan tetap berlangganan | Dikonfirmasi prinsip; parameter OPEN |

## User, organisasi, akses, HRM
| ID | Keputusan | Status |
|---|---|---|
| USER-01 | Satu akun global memiliki membership di banyak tenant/perusahaan | FINAL |
| USER-02 | Built-in roles + custom roles + granular permissions | FINAL |
| USER-03 | HRM lengkap: payroll, cuti, absensi, performance, recruitment, dan lainnya | FINAL |
| USER-04 | Scope lintas perusahaan, unit bisnis, cabang, gudang, dan kombinasi | FINAL |
| USER-05 | Approval workflow berdasarkan tipe transaksi, nilai, role, dan scope | FINAL |
| USER-06 | External users didukung, termasuk portal khusus dengan akses terbatas | FINAL |
| USER-07 | Tenant dibuat lewat self-service onboarding (pembuat menjadi tenant owner); bergabung tenant lain hanya via undangan | FINAL (default), ratifikasi review |
| USER-08 | Tenant owner, company owner, dan billing owner boleh orang berbeda; v1 default satu orang, pemisahan via role `billing_admin` | FINAL (default), ratifikasi review |
| USER-09 | Katalog built-in role: owner, admin, manager, finance, cashier, warehouse, hr, employee + role portal per tipe pihak; built-in terlindungi dari hapus/ubah, boleh di-clone | FINAL (default), ratifikasi review |
| USER-10 | Custom role per tenant, di-assign lintas company dalam tenant, bisa di-clone, tanpa ekspor/impor v1; tidak melebihi otoritas pembuatnya | FINAL (default), ratifikasi review |
| USER-11 | Permission `<resource>.<action>` dengan verb tetap (view/create/update/delete/approve/export/configure/execute); scope bukan bagian nama; warisan scope eksplisit via `include_children` (company→business_unit→branch); warehouse/department tidak diwarisi implisit | FINAL (default), ratifikasi review |
| USER-12 | Seat = tenant_membership aktif ber-role; employee tanpa login tidak dihitung; portal eksternal add-on metered terpisah | FINAL (default), ratifikasi review |
| USER-13 | Payroll Indonesia v1: PPh 21 (TER), BPJS Kesehatan & Ketenagakerjaan, THR, payslip PDF, ekspor pajak; e-filing via adapter menyusul | FINAL (default), ratifikasi review |
| USER-14 | HRM rilis pertama: employee master, employment, attendance, shift, leave, timesheet, payroll core, payslip, ESS; recruitment & performance fase lanjutan | FINAL (default), ratifikasi review |
| USER-15 | Default approval: sequential, timeout 48 jam → eskalasi level atas, delegation berbatas waktu, SoD wajib untuk high-risk, emergency override `admin` + audit | FINAL (default), ratifikasi review |
| USER-16 | Prioritas portal: customer → supplier → franchisee/partner/auditor; permission portal didefinisikan per rilis | FINAL (default), ratifikasi review |
| USER-17 | Akun portal eksternal add-on metered per akun aktif per bulan, harga diatur Admin (sesuai COM-01/COM-02) | FINAL (default), ratifikasi review |
| USER-18 | Retensi: finansial/pajak/payroll 7 tahun; data personal HR non-statutori dihapus/dianonimkan ≤ 90 hari pasca offboarding; override per yurisdiksi via konfigurasi | FINAL (default), ratifikasi review |

## Modul operasional
| ID | Keputusan | Status |
|---|---|---|
| OPS-01 | POS online dan offline | Dikonfirmasi |
| OPS-02 | Berbagai model inventory dan multi-unit | Dikonfirmasi |
| OPS-03 | Purchasing lengkap termasuk PO dan receiving | Dikonfirmasi |
| OPS-04 | Auto-reorder dan AI stock prediction diharapkan sejak awal | Kebutuhan dikonfirmasi; batas MVP OPEN |
| FIN-01 | Double-entry accounting dan pembukuan lengkap | Dikonfirmasi |
| FIN-02 | Pelaporan pajak Indonesia wajib | Dikonfirmasi; cakupan regulasi/integrasi OPEN |
| PROMO-01 | Promotion stacking diatur Admin | FINAL |
| PROMO-02 | Masa berlaku diskon locked | FINAL |
| PROMO-03 | Persetujuan campaign oleh creator | FINAL |
| WA-01 | WhatsApp jalur A, opsi C: nomor pusat bersama dan nomor khusus toko sesuai paket | FINAL sesuai riwayat |
| WA-02 | Unified Inbox hanya untuk jalur/provider tertentu | Dikonfirmasi; matriks fitur OPEN |
| AI-01 | Multi-model/provider | Dikonfirmasi |
| AI-02 | Konteks AI terisolasi per tenant | FINAL |
| AI-03 | AI dapat bertindak dengan persetujuan pengguna | Dikonfirmasi; risk matrix OPEN |
| PFIN-01 | Personal expense recording masuk arah produk | Dikonfirmasi; kedalaman fitur OPEN |

## Keputusan teknis tercatat
| ID | Area | Pilihan |
|---|---|---|
| TECH-01 | File storage | C |
| TECH-02 | Event broker/background jobs | A |
| TECH-03 | Redis/cache | B |
| TECH-04 | API architecture | A |
| TECH-05 | API auth/token | C |
| TECH-06 | Rate limiting/abuse protection | C |
| TECH-07 | Observability | B |
| TECH-08 | CI/CD | A |
| TECH-09 | Environment architecture | B |
| TECH-10 | Automated testing | B |
| TECH-11 | PWA/offline storage | A |
| TECH-12 | Git branching | A; SemVer MAJOR.MINOR.PATCH |
| TECH-13 | DB migrations | A |
| TECH-14 | Go DB access layer | A |
| TECH-15 | Go HTTP router/framework | A |
| TECH-16 | OpenAPI/code generation | A |
| TECH-17 | Request validation | A |
| TECH-18 | API error standard | A |
| TECH-19 | Pagination | A |
| TECH-20 | Filtering/sorting | A |
| TECH-21 | API idempotency | **KONFLIK A vs C**; verifikasi keputusan asli |
| TECH-22 | DB concurrency | A |
| TECH-23 | PostgreSQL pooling | A |
| TECH-24 | PostgreSQL isolation | A |
| TECH-25 | PostgreSQL backup/PITR | A |
| TECH-26 | Backup retention | A; weekly recovery test, monthly full recovery drill, DR simulation per 3 bulan |
| TECH-27 | Secrets management | A |
| TECH-28 | Data encryption | A |
| TECH-29 | App encryption key management | A |
| TECH-30 | Audit logging | A |
| TECH-31 | MFA | A |
| TECH-32 | Session/device trust | A |
| TECH-33 | Password security | A |
| TECH-34 | Authorization engine | A |
| TECH-35 | Tenant context propagation | A |
| TECH-36 | Permission cache | A |
| TECH-37 | CSRF/CORS | A |
| TECH-38 | File upload/malware | A |
| TECH-39 | Privacy/retention/deletion | A |
| TECH-40 | Incident response | A |
| TECH-41 | Vulnerability/security testing | A |
| TECH-42 | WAF/DDoS/edge | A |
| TECH-43 | Network segmentation | A |
| TECH-44 | Host hardening | A |
| TECH-45 | Docker runtime hardening | A |
| TECH-46 | Image supply chain/registry | A |
| TECH-47 | Zero-downtime deployment | A |
| TECH-48 | IaC/config management | A |
| TECH-49 | Environment isolation | A |
| TECH-50 | Production DR/failover | D |
| TECH-51 | DNS failover | A |
| TECH-52 | DNS/domain management | A |
| TECH-53 | TLS certificate management | D |
| TECH-54 | Transactional email | C |
| TECH-55 | Notification engine | A |
| TECH-56 | Real-time communication | A |

**Penting:** Deskripsi opsi asli A/B/C/D tidak seluruhnya tersedia pada konsolidasi ini. Huruf dipertahankan, makna tidak ditebak.

## Open decisions
1. ~~Definisi MVP dan industri pilot pertama.~~ Ditutup oleh PROD-06 (`02-PRD/MVP-PRD.md`); ratifikasi pending.
2. Kedalaman healthcare/medical records dan data pasien.
3. Legal entity/ownership scenarios pada rilis awal.
4. Limit perusahaan, cabang, gudang, user, device per paket.
5. Device/OS support matrix.
6. AI quota, overage, provider policy, data retention.
7. WhatsApp feature matrix per provider dan nomor.
8. Kanal notifikasi selain WhatsApp untuk rilis awal.
9. Referral: diskon, komisi, durasi, payout threshold, hold, reversal, pajak, anti-fraud.
10. Personal Finance: manual entry atau bank sync; personal/family sharing.
11. Add-on metering unit: account/tenant/company/branch/user/usage.
12. White-label scope dan reseller hierarchy.
13. Marketplace review, sandbox, monetization, developer rights.
14. Negara ekspansi pertama setelah Indonesia.
15. ~~Tenant creation/invitation; company owner vs billing owner.~~ Ditutup oleh USER-07 & USER-08 (`04-TECHNICAL-ARCHITECTURE/Identity-ERD-RLS.md`).
16. ~~Built-in role catalog, permission naming, scope inheritance.~~ Ditutup oleh USER-09, USER-10, USER-11 (dokumen sama).
17. ~~Payroll legal/statutory scope (BPJS, PPh 21, etc.).~~ Ditutup oleh USER-13 (dokumen sama).
18. ~~Approval delegation, escalation, timeout, emergency override.~~ Ditutup oleh USER-15 (dokumen sama).
19. ~~External portal pertama: supplier/customer/franchisee/partner.~~ Ditutup oleh USER-16 (dokumen sama).
20. ~~Seat counting untuk employee tanpa login dan external portal.~~ Ditutup oleh USER-12 & USER-17 (dokumen sama).
21. Konflik API idempotency.
22. Pulihkan deskripsi opsi arsitektur A/B/C/D dari catatan sumber.
23. Retensi data & kebijakan penghapusan per yurisdiksi: default ditetapkan USER-18; verifikasi hukum per yurisdiksi ekspansi masih terbuka.

## Change control
Keputusan baru harus punya ID, tanggal, owner, alasan, dampak, status (PROPOSED/CONFIRMED/FINAL/SUPERSEDED/REJECTED/OPEN). Keputusan lama tidak dihapus; tandai SUPERSEDED dan tautkan penggantinya.
