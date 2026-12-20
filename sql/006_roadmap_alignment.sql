-- 006 — Migrasi penyelarasan roadmap existing database ke baseline docs v0.1.
-- Aman dijalankan berulang. Jalankan setelah 005_seed.sql, atau langsung pada DB lama:
--   podman exec -i umkm-postgres psql -U umkm -d umkm < sql/006_roadmap_alignment.sql
-- Isi: update visi proyek, update judul/goal 11 fase, pindahkan task lama ke fase baru,
-- tambahkan task baru UMKM-105–UMKM-147, hitung ulang progress, catat memori & event.

begin;

update umkm.projects
set vision = 'Membangun All-in-One AI Business Operating System untuk UMKM: platform modular untuk operasional, transaksi, stok, keuangan, SDM, pelanggan, komunikasi, dan keputusan berbasis AI. ERP menjadi fondasi pencatatan dan pengendalian; AI menjadi lapisan kecerdasan dan otomasi yang tunduk pada konteks, izin, dan persetujuan.',
    updated_at = now()
where slug = 'saas-umkm';

insert into umkm.phases (project_id, seq, title, goal, status)
select p.id, v.seq, v.title, v.goal, v.status
from (
  values
    (0, 'Governance & discovery', 'Visi, decision register, glossary, persona, dan scope pilot.', 'active'),
    (1, 'Core SaaS', 'Identitas, tenant, organisasi, membership, role, permission, dan audit.', 'planned'),
    (2, 'Business operations', 'Katalog, POS online/offline, inventori, purchasing, gudang, dan cabang.', 'planned'),
    (3, 'Finance', 'Kas/bank, AR/AP, double-entry, period close, dan lokalisasi pajak.', 'planned'),
    (4, 'Customer growth', 'CRM, promosi, loyalitas, dan kanal pelanggan.', 'planned'),
    (5, 'People & workflow', 'HRM, approval engine, dan portal eksternal.', 'planned'),
    (6, 'AI & communication', 'AI gateway, tenant context, tools, approval, WhatsApp, dan usage metering.', 'planned'),
    (7, 'Industry packs', 'Pack industri retail, F&B, services, beauty, healthcare admin, automotive, manufacturing, agriculture, hospitality.', 'planned'),
    (8, 'SaaS monetization', 'Admin pricing, plan, entitlement, add-on, usage billing, referral.', 'planned'),
    (9, 'Ecosystem', 'API, plugin SDK, marketplace, white-label/reseller.', 'planned'),
    (10, 'Scale & regionalization', 'HA/DR, performa, dan country adapters.', 'planned')
) as v(seq, title, goal, status)
join umkm.projects p on p.slug = 'saas-umkm'
on conflict (project_id, seq) do update
set title = excluded.title,
    goal = excluded.goal;

-- Pindahkan task lama ke fase sesuai model 11 fase baru.
update umkm.tasks t
set phase_id = ph.id,
    updated_at = now()
from (
  values
    ('UMKM-001', 0),
    ('UMKM-002', 0),
    ('UMKM-003', 0),
    ('UMKM-004', 0),
    ('UMKM-005', 0),
    ('UMKM-006', 0),
    ('UMKM-105', 0),
    ('UMKM-106', 0),
    ('UMKM-107', 0),
    ('UMKM-010', 1),
    ('UMKM-011', 1),
    ('UMKM-012', 1),
    ('UMKM-013', 1),
    ('UMKM-016', 1),
    ('UMKM-017', 1),
    ('UMKM-018', 1),
    ('UMKM-108', 1),
    ('UMKM-109', 1),
    ('UMKM-110', 1),
    ('UMKM-111', 1),
    ('UMKM-020', 2),
    ('UMKM-021', 2),
    ('UMKM-022', 2),
    ('UMKM-023', 2),
    ('UMKM-024', 2),
    ('UMKM-030', 2),
    ('UMKM-031', 2),
    ('UMKM-032', 2),
    ('UMKM-033', 2),
    ('UMKM-034', 2),
    ('UMKM-112', 2),
    ('UMKM-113', 2),
    ('UMKM-114', 2),
    ('UMKM-115', 2),
    ('UMKM-116', 2),
    ('UMKM-040', 3),
    ('UMKM-041', 3),
    ('UMKM-042', 3),
    ('UMKM-043', 3),
    ('UMKM-044', 3),
    ('UMKM-053', 3),
    ('UMKM-117', 3),
    ('UMKM-118', 3),
    ('UMKM-119', 3),
    ('UMKM-120', 3),
    ('UMKM-121', 3),
    ('UMKM-122', 3),
    ('UMKM-060', 4),
    ('UMKM-061', 4),
    ('UMKM-062', 4),
    ('UMKM-063', 4),
    ('UMKM-123', 4),
    ('UMKM-124', 4),
    ('UMKM-125', 4),
    ('UMKM-126', 4),
    ('UMKM-080', 5),
    ('UMKM-081', 5),
    ('UMKM-082', 5),
    ('UMKM-083', 5),
    ('UMKM-084', 5),
    ('UMKM-085', 5),
    ('UMKM-090', 5),
    ('UMKM-091', 5),
    ('UMKM-092', 5),
    ('UMKM-093', 5),
    ('UMKM-094', 5),
    ('UMKM-095', 5),
    ('UMKM-096', 5),
    ('UMKM-097', 5),
    ('UMKM-100', 5),
    ('UMKM-101', 5),
    ('UMKM-102', 5),
    ('UMKM-103', 5),
    ('UMKM-104', 5),
    ('UMKM-050', 6),
    ('UMKM-127', 6),
    ('UMKM-128', 6),
    ('UMKM-129', 6),
    ('UMKM-130', 6),
    ('UMKM-131', 6),
    ('UMKM-132', 6),
    ('UMKM-133', 7),
    ('UMKM-134', 7),
    ('UMKM-135', 7),
    ('UMKM-136', 7),
    ('UMKM-014', 8),
    ('UMKM-015', 8),
    ('UMKM-019', 8),
    ('UMKM-137', 8),
    ('UMKM-138', 8),
    ('UMKM-139', 8),
    ('UMKM-140', 8),
    ('UMKM-051', 9),
    ('UMKM-052', 9),
    ('UMKM-054', 9),
    ('UMKM-141', 9),
    ('UMKM-142', 9),
    ('UMKM-143', 9),
    ('UMKM-144', 9),
    ('UMKM-064', 10),
    ('UMKM-070', 10),
    ('UMKM-071', 10),
    ('UMKM-072', 10),
    ('UMKM-073', 10),
    ('UMKM-074', 10),
    ('UMKM-145', 10),
    ('UMKM-146', 10),
    ('UMKM-147', 10)
) as m(key, new_seq)
join umkm.projects p on p.slug = 'saas-umkm'
join umkm.phases ph on ph.project_id = p.id and ph.seq = m.new_seq
where t.project_id = p.id
  and t.key = m.key
  and t.phase_id is distinct from ph.id;

-- Tambahkan task baru; task lama yang sudah ada tidak ditimpa.
insert into umkm.tasks (
  project_id, phase_id, key, title, description, type, priority, status,
  estimate_hours, acceptance_criteria
)
select
  p.id, ph.id, v.key, v.title, v.description, v.type,
  v.priority::integer, v.status, v.hours::numeric, v.ac::jsonb
from (
  values
    ('UMKM-001', 0, 'Riset 20 calon pengguna UMKM', 'Wawancara pemilik warung, toko kelontong, kafe, dan jasa. Catat pain point stok, kasir, dan laporan.', 'research', 1, 'ready', 8, '["20 wawancara tercatat","3 pain point utama terprioritas","ringkasan tersimpan di memori proyek"]'),
    ('UMKM-002', 0, 'Definisikan persona dan JTBD', 'Susun 3 persona utama beserta jobs-to-be-done dan metrik keberhasilan.', 'research', 1, 'ready', 6, '["3 persona final","JTBD per persona","metrik keberhasilan disepakati"]'),
    ('UMKM-003', 0, 'PRD v1 dan scope MVP', 'Tulis PRD ringkas: masalah, solusi, fitur MVP, non-goals, dan kriteria rilis. Selaraskan dengan Master-PRD.', 'docs', 1, 'ready', 10, '["PRD disetujui","scope MVP terkunci","non-goals eksplisit"]'),
    ('UMKM-004', 0, 'Arsitektur teknis dan ERD', 'Tentukan modul, model data multi-tenant, dan alur integrasi pembayaran sesuai Architecture-Baseline.', 'docs', 2, 'backlog', 12, '["ERD final","ADR teknologi","diagram alur pembayaran"]'),
    ('UMKM-005', 0, 'Setup repo, CI, dan environment dev', 'Monorepo, lint, test, Docker Compose, dan pipeline CI dasar.', 'chore', 2, 'backlog', 8, '["repo jalan","CI hijau","docker compose up berhasil"]'),
    ('UMKM-006', 0, 'Finalisasi keputusan USER-01–06 dan desain ERD/RLS', 'Tutup 12 open decisions blueprint: pembuatan tenant, pemilik billing, katalog role, penamaan permission, warisan scope, hitungan seat, cakupan payroll, rilis HRM, default approval, portal prioritas, harga portal, dan retensi data. Hasilkan ERD, strategi RLS, dan kontrak API.', 'docs', 1, 'ready', 16, '["12 keputusan terbuka blueprint ditutup atau diberi pemilik","ERD identity, membership, approval, HRM, portal tersedia","strategi RLS dan kontrak API direview"]'),
    ('UMKM-105', 0, 'Decision Register, glossary, dan change control', 'Kelola keputusan produk/teknis dengan ID, status, owner, dampak, dan riwayat penggantian; susun glossary istilah domain (tenant, legal entity, business unit, branch, warehouse, scope, entitlement).', 'docs', 1, 'backlog', 8, '["seluruh keputusan baseline punya ID dan status","glossary domain disepakati","aturan change control (PROPOSED/CONFIRMED/FINAL/SUPERSEDED/REJECTED/OPEN) dipakai"]'),
    ('UMKM-106', 0, 'Pilot scope, industri pertama, dan success metrics', 'Pilih industri pilot pertama, definisikan MVP feature set, target 1–100 UMKM, dan metrik aktivasi/retensi/akurasi.', 'research', 1, 'backlog', 8, '["industri pilot pertama dipilih","MVP feature set terkunci","metrik keberhasilan pilot disepakati"]'),
    ('UMKM-107', 0, 'Ratifikasi open decisions arsitektur', 'Pulihkan dan ratifikasi deskripsi opsi A/B/C/D untuk TECH-01–56; selesaikan konflik API idempotency (TECH-21); tetapkan tenant strategy/RLS, event/job, search/vector, payment/tax, dan WhatsApp provider.', 'docs', 1, 'backlog', 16, '["deskripsi opsi arsitektur A/B/C/D terdokumentasi","konflik API idempotency diputuskan","open decisions arsitektur punya owner dan target keputusan"]'),
    ('UMKM-010', 1, 'Autentikasi pengguna', 'Register, login, reset password, verifikasi email, dan session yang aman.', 'feature', 1, 'backlog', 20, '["register/login/reset berfungsi","email terverifikasi","test e2e auth lulus"]'),
    ('UMKM-011', 1, 'Multi-tenant dan isolasi data', 'Tenant_id di semua tabel bisnis, RLS atau guard aplikasi, dan test isolasi.', 'feature', 1, 'backlog', 24, '["tidak ada kebocoran antar tenant","test isolasi lulus","dokumentasi strategi tenant"]'),
    ('UMKM-012', 1, 'RBAC owner/admin/kasir/gudang', 'Peran dan permission granular untuk operasi harian.', 'feature', 1, 'backlog', 16, '["matriks permission","guard di API dan UI","test per peran"]'),
    ('UMKM-013', 1, 'Onboarding tenant dan data demo', 'Wizard daftar usaha, pilih outlet, dan seed data contoh.', 'feature', 2, 'backlog', 16, '["tenant baru siap pakai < 5 menit","data demo bisa dihapus"]'),
    ('UMKM-016', 1, 'Identitas global & membership multi-perusahaan', 'Pisahkan identitas login global dari membership tenant/company. Dukung undangan, pending, active, suspended, revoked, expired; konteks tenant aktif eksplisit di tiap request; pencabutan satu membership tidak mematikan akun global.', 'feature', 1, 'backlog', 24, '["1 akun global bisa join beberapa tenant/company","membership punya siklus undangan/pending/active/suspended/revoked/expired","mencabut satu membership tidak memengaruhi membership lain","semua perubahan membership tercatat di audit"]'),
    ('UMKM-017', 1, 'Custom role & permission granular', 'Role bawaan + custom role + permission granular (view/create/update/delete/approve/export/configure). Evaluasi izin server-side: deny by default, cegah eskalasi saat edit custom role, lindungi izin berisiko tinggi, catat keputusan otorisasi.', 'feature', 1, 'backlog', 24, '["role bawaan dan custom role dapat dikelola","permission granular dievaluasi di server (bukan hanya UI)","admin tidak bisa memberi izin melebihi kewenangannya","log keputusan otorisasi untuk operasi sensitif tersedia"]'),
    ('UMKM-018', 1, 'Scope akses multi-dimensi', 'Scope assignment untuk tenant, legal company, business unit, branch/outlet, warehouse, department, dan assigned records. Izin efektif = irisan permission, membership, scope, policy, dan entitlement; warisan scope eksplisit dengan default aman.', 'feature', 1, 'backlog', 20, '["role dapat dipakai ulang di scope berbeda","user branch A tidak bisa akses branch B lewat manipulasi parameter","akses warehouse/department tidak otomatis dari branch","test isolasi lintas scope lulus"]'),
    ('UMKM-108', 1, 'Organization: legal entity, company, business unit, branch, warehouse', 'Modelkan hierarki organisasi dan business type assignment; satu tenant multi-company, satu company multi-branch; relasi ownership dan access dipisahkan.', 'feature', 1, 'backlog', 24, '["legal entity, company, business unit, branch, warehouse dapat dikelola","business type assignment per company/branch tersedia","hierarki ownership dan access terpisah","data terisolasi per tenant"]'),
    ('UMKM-109', 1, 'Audit trail, MFA, session, dan security baseline', 'Audit event untuk operasi sensitif; MFA, session/device trust, password policy, secrets, enkripsi, dan authorization decision log.', 'feature', 1, 'backlog', 24, '["audit event operasi sensitif tercatat","MFA dan session policy tersedia","authorization decision log tersedia","test negative auth lulus"]'),
    ('UMKM-110', 1, 'Tenant context propagation & permission cache', 'Setiap request/job membawa tenant_id, actor, membership, scope, correlation ID; validasi server-side; cache permission tidak bocor lintas tenant.', 'feature', 1, 'backlog', 16, '["tenant context wajib pada request bisnis","klaim client tidak dipercaya tanpa validasi","cache permission terisolasi per tenant","test cross-tenant context lulus"]'),
    ('UMKM-111', 1, 'Konfigurasi tenant, business type & industry profile', 'Tenant dapat memiliki beberapa jenis usaha; konfigurasi modul/capability per business type tanpa membuat aplikasi terpisah.', 'feature', 2, 'backlog', 16, '["satu tenant dapat mengelola beberapa business type","capability per business type dapat dikonfigurasi","konfigurasi tidak mengubah data historis"]'),
    ('UMKM-020', 2, 'CRUD produk, kategori, dan varian', 'Produk dengan SKU, barcode, harga, dan varian.', 'feature', 1, 'backlog', 24, '["CRUD lengkap","validasi SKU unik per tenant","pencarian cepat"]'),
    ('UMKM-021', 2, 'Multi-outlet dan gudang', 'Outlet, gudang, dan pemetaan stok per lokasi.', 'feature', 1, 'backlog', 20, '["outlet CRUD","stok per outlet","transfer antar outlet"]'),
    ('UMKM-022', 2, 'Mutasi stok dan stok opname', 'Stok masuk/keluar, penyesuaian, dan opname dengan audit trail.', 'feature', 1, 'backlog', 24, '["mutasi tercatat","opname menghasilkan selisih","audit trail"]'),
    ('UMKM-023', 2, 'Import dan export CSV produk', 'Template CSV, validasi baris, dan laporan error.', 'feature', 2, 'backlog', 12, '["import 1000 baris < 30 detik","error per baris jelas"]'),
    ('UMKM-024', 2, 'Alert stok menipis', 'Ambang batas per produk dan notifikasi ke pemilik.', 'feature', 2, 'backlog', 8, '["ambang batas per produk","notifikasi terkirim","daftar stok kritis"]'),
    ('UMKM-030', 2, 'Layar kasir (cart, diskon, pajak)', 'POS cepat dengan keyboard shortcut dan kalkulasi diskon/pajak.', 'feature', 1, 'backlog', 32, '["checkout < 3 detik","diskon nominal/persen","pajak dapat dikonfigurasi"]'),
    ('UMKM-031', 2, 'Pembayaran tunai dan QRIS', 'Integrasi Midtrans QRIS, status pembayaran real-time, dan fallback tunai.', 'feature', 1, 'backlog', 28, '["QRIS dinamis","webhook idempoten","rekonsiliasi status"]'),
    ('UMKM-032', 2, 'Shift kasir dan cash drawer', 'Buka/tutup shift, kas awal/akhir, dan selisih kas.', 'feature', 2, 'backlog', 16, '["rekap per shift","selisih kas terlihat","cetak rekap"]'),
    ('UMKM-033', 2, 'Struk digital dan printer thermal', 'Kirim struk via WhatsApp/email dan dukung printer 58mm.', 'feature', 2, 'backlog', 16, '["struk WA/email","layout thermal rapi","retry kirim"]'),
    ('UMKM-034', 2, 'Refund dan void transaksi', 'Pembatalan dengan alasan, otorisasi, dan jurnal koreksi.', 'feature', 2, 'backlog', 16, '["void butuh izin","stok kembali","audit trail"]'),
    ('UMKM-112', 2, 'POS offline, antrean lokal & sinkronisasi konflik', 'POS offline-aware dengan client-generated ID, status sync pending/syncing/synced/conflict/failed, idempotensi server, dan exception queue.', 'feature', 1, 'backlog', 32, '["transaksi offline punya client ID stabil","retry sync tidak menggandakan penjualan","konflik stok/harga/izin masuk exception queue","offline permission/cache expiry dan device revocation tersedia"]'),
    ('UMKM-113', 2, 'Purchasing: supplier, PO, receiving & supplier invoice', 'Kelola supplier, purchase order, goods receipt, dan pencocokan invoice supplier.', 'feature', 1, 'backlog', 28, '["PO dan receiving dapat direkonsiliasi","supplier invoice matching tersedia","status dan approval PO tercatat","stok masuk dari receiving"]'),
    ('UMKM-114', 2, 'Multi-unit conversion, batch/lot/expiry/serial', 'Unit of measure dan konversi tervalidasi; batch/lot/expiry/serial untuk produk yang membutuhkan.', 'feature', 2, 'backlog', 20, '["stok dicatat dalam base unit","konversi unit tervalidasi","batch/lot/expiry/serial dapat dilacak","laporan traceability tersedia"]'),
    ('UMKM-115', 2, 'Auto-reorder & AI stock prediction', 'Aturan reorder otomatis dan prediksi stok; batas MVP ditetapkan bersama pemilik produk.', 'feature', 2, 'backlog', 20, '["aturan reorder per produk/lokasi","rekomendasi prediksi stok tampil","keputusan otomatis mengikuti approval","batas MVP terdokumentasi"]'),
    ('UMKM-116', 2, 'Reservation, preorder, table/delivery order', 'Dukung reservasi, preorder, pesanan meja, dan pengiriman untuk F&B/retail.', 'feature', 3, 'backlog', 24, '["reservasi dan preorder tercatat","pesanan meja/pengiriman terhubung ke POS","status pesanan dapat dilacak","stok dan pembayaran konsisten"]'),
    ('UMKM-040', 3, 'Invoice dan penawaran', 'Buat invoice, kirim, dan lacak status pembayaran.', 'feature', 1, 'backlog', 24, '["PDF invoice","status terkirim/dibayar","template bisa diubah"]'),
    ('UMKM-041', 3, 'Hutang dan piutang', 'Catat hutang supplier dan piutang pelanggan dengan jatuh tempo.', 'feature', 1, 'backlog', 20, '["daftar jatuh tempo","pembayaran partial","aging report"]'),
    ('UMKM-042', 3, 'Laporan penjualan dan stok', 'Laporan harian, produk terlaris, dan kartu stok.', 'feature', 1, 'backlog', 24, '["filter tanggal/outlet","export Excel","angka cocok dengan transaksi"]'),
    ('UMKM-043', 3, 'Export Excel/PDF dan jadwal laporan', 'Export dan kirim laporan otomatis ke email/WhatsApp.', 'feature', 2, 'backlog', 16, '["export terjadwal","file tersimpan","retry gagal"]'),
    ('UMKM-044', 3, 'Dashboard KPI', 'Omzet, transaksi, rata-rata keranjang, dan stok kritis.', 'feature', 2, 'backlog', 16, '["KPI akurat","filter periode","loading < 2 detik"]'),
    ('UMKM-053', 3, 'Rekonsiliasi pembayaran otomatis', 'Cocokkan transaksi QRIS dengan mutasi payout.', 'feature', 2, 'backlog', 20, '["selisih terdeteksi","laporan rekonsiliasi"]'),
    ('UMKM-117', 3, 'Double-entry ledger, COA & journal', 'Chart of accounts per industri, journal entry/line, posting immutable, reversal/adjustment, dan audit.', 'feature', 1, 'backlog', 32, '["debit sama dengan kredit","posted journal tidak diedit langsung","COA template per industri tersedia","jurnal dapat diaudit"]'),
    ('UMKM-118', 3, 'Cash/bank, reconciliation & period close', 'Kas/bank, mutasi, rekonsiliasi, dan tutup periode dengan reopen/adjustment terotorisasi.', 'feature', 1, 'backlog', 24, '["saldo kas/bank dapat direkonsiliasi","period close mencegah posting tanpa otorisasi","reopen/adjustment tercatat","laporan rekonsiliasi tersedia"]'),
    ('UMKM-119', 3, 'Tax localization Indonesia', 'Aturan pajak Indonesia, faktur pajak, dan pelaporan; cakupan regulasi/integrasi ditetapkan.', 'feature', 1, 'backlog', 24, '["aturan pajak dapat dikonfigurasi dan diberi versi","perhitungan pajak diuji","laporan pajak sesuai cakupan yang disepakati","perubahan aturan tidak mengubah transaksi lama"]'),
    ('UMKM-120', 3, 'Personal finance (terpisah dari company ledger)', 'Pencatatan pemasukan/pengeluaran pribadi, kategori, budget, reminder, OCR struk, dan AI categorization; tidak otomatis mem-posting ke ledger perusahaan.', 'feature', 3, 'backlog', 20, '["transaksi personal tersimpan di domain personal","tidak otomatis menjadi jurnal perusahaan","sharing/consent eksplisit","reimbursement melalui workflow perusahaan"]'),
    ('UMKM-121', 3, 'Fixed assets, budgets & cashflow', 'Aset tetap, penyusutan, budget, dan proyeksi cashflow.', 'feature', 3, 'backlog', 20, '["aset tetap dan penyusutan tercatat","budget per periode/unit tersedia","proyeksi cashflow dihitung","laporan dapat diekspor"]'),
    ('UMKM-122', 3, 'Inventory costing & valuation', 'Metode costing, valuasi persediaan, dan rekonsiliasi ke general ledger.', 'feature', 2, 'backlog', 20, '["nilai persediaan dapat dihitung","subledger inventory rekonsiliasi ke GL","perubahan metode terdokumentasi","laporan valuasi tersedia"]'),
    ('UMKM-060', 4, 'Landing page, pricing, dan SEO', 'Halaman publik dengan studi kasus dan CTA trial.', 'feature', 1, 'backlog', 20, '["LCP < 2.5s","SEO metadata","CTA ke trial"]'),
    ('UMKM-061', 4, 'Onboarding wizard dan panduan', 'Panduan langkah demi langkah dan checklist setup.', 'feature', 1, 'backlog', 16, '["checklist progress","tooltip kontekstual","video singkat"]'),
    ('UMKM-062', 4, 'Analytics produk', 'Instrumentasi PostHog untuk funnel onboarding dan fitur.', 'feature', 2, 'backlog', 8, '["event utama","dashboard funnel","privacy-safe"]'),
    ('UMKM-063', 4, 'Beta launch 30 UMKM', 'Rekrut 30 UMKM, onboarding manual, dan kumpulkan feedback.', 'chore', 1, 'backlog', 24, '["30 tenant aktif","NPS awal","daftar perbaikan"]'),
    ('UMKM-123', 4, 'CRM: profil pelanggan, segmentasi & lifecycle', 'Profil pelanggan, segmentasi, lifecycle, follow-up, dan riwayat interaksi.', 'feature', 1, 'backlog', 24, '["profil dan riwayat pelanggan tersedia","segmentasi dan lifecycle dapat dikonfigurasi","follow-up tercatat","data pelanggan terisolasi per tenant"]'),
    ('UMKM-124', 4, 'Promotion engine: stacking, validity & campaign approval', 'Diskon/promosi dengan aturan stacking Admin, masa berlaku locked, dan approval campaign oleh creator.', 'feature', 1, 'backlog', 24, '["stacking diatur Admin","masa berlaku diskon terkunci","campaign disetujui creator","promosi diterapkan konsisten di POS"]'),
    ('UMKM-125', 4, 'Loyalty & membership pelanggan', 'Poin, tier, reward, dan program loyalitas per industri.', 'feature', 2, 'backlog', 16, '["poin dan tier berjalan","reward dapat ditukar","template per industri tersedia","laporan loyalitas tersedia"]'),
    ('UMKM-126', 4, 'Sales channels & omnichannel', 'Kanal penjualan (offline, online, marketplace) dan sinkronisasi pesanan/stok bertahap.', 'feature', 3, 'backlog', 24, '["kanal penjualan dapat dikonfigurasi","pesanan dari kanal masuk ke antrean","sinkronisasi stok/status tercatat","konflik kanal ditangani eksplisit"]'),
    ('UMKM-080', 5, 'Definisi & konfigurasi approval workflow', 'Workflow definition mendukung versi dan effective date; kriteria tipe transaksi, nominal/mata uang, scope, role, risiko; pola sequential/parallel/quorum; delegasi dan eskalasi.', 'docs', 1, 'backlog', 16, '["workflow definition mendukung versi & effective date","kriteria tipe transaksi, nominal/mata uang, scope, role, risiko","pola sequential, parallel, quorum, delegasi, eskalasi","versi lama tetap dapat diaudit"]'),
    ('UMKM-081', 5, 'Engine approval & request immutable', 'State draft → submitted → pending → approved/rejected → executed/closed. Approval terikat versi request immutable; edit material me-restart approval; approval bukan eksekusi.', 'feature', 1, 'backlog', 32, '["approval terikat ke versi request spesifik","perubahan material setelah approval membatalkan/me-restart sesuai konfigurasi","eksekusi hanya oleh service berwenang setelah approved","daftar approval tersimpan dengan audit"]'),
    ('UMKM-082', 5, 'Approval inbox, keputusan & riwayat', 'Antrian approval dan aksi approve, reject, return-for-revision, cancel, resubmit. Catat identitas approver, keputusan, waktu, komentar, dan versi request yang disetujui.', 'feature', 1, 'backlog', 20, '["approver melihat antrian dan detail request","aksi reject/return/cancel/resubmit tersedia","riwayat keputusan lengkap dan dapat diaudit"]'),
    ('UMKM-083', 5, 'Delegasi, timeout, eskalasi & notifikasi', 'Delegasi approval, timeout otomatis, eskalasi, quorum, dan notifikasi ke approver.', 'feature', 1, 'backlog', 16, '["delegasi dibatasi scope & periode","timeout dan eskalasi berjalan otomatis","notifikasi terkirim dengan retry"]'),
    ('UMKM-084', 5, 'Integrasi approval ke transaksi berisiko', 'Pasang approval pada refund, journal posting/reversal, finalisasi payroll, stock adjustment, transfer antar cabang, perubahan role/permission, dan export data sensitif. Separation of duties; AI tidak boleh bypass izin/approval.', 'feature', 1, 'backlog', 24, '["transaksi berisiko wajib approval sesuai policy","requester tidak dapat menyetujui transaksi berisiko sendiri","AI hanya menyiapkan/merekomendasikan, tidak mengeksekusi tanpa approval user","setiap eksekusi tercatat hasil dan approver-nya"]'),
    ('UMKM-085', 5, 'Test & hardening approval workflow', 'Uji matriks nominal, role, scope, separation of duties, versi immutable, delegasi, timeout, eskalasi, dan audit.', 'test', 1, 'backlog', 16, '["matrix test amount/role/scope lulus","approved request tidak bisa dimodifikasi lalu dieksekusi","test delegasi/timeout/eskalasi lulus","audit trail terverifikasi"]'),
    ('UMKM-090', 5, 'Data karyawan & riwayat kerja', 'Employee master data dan riwayat kerja, terpisah dari identitas login global; tidak semua karyawan punya akun login; relasi karyawan/konsultan/partner dimodelkan terpisah; data dilingkupi tenant dan legal entity.', 'feature', 1, 'backlog', 24, '["employee terpisah dari user login","karyawan tanpa akun login didukung","riwayat kerja dan penugasan tersimpan","data HR terisolasi per tenant & legal entity"]'),
    ('UMKM-091', 5, 'Struktur organisasi, posisi & lokasi kerja', 'Departemen, posisi, reporting line, lokasi kerja, dan employee assignment.', 'feature', 1, 'backlog', 16, '["departemen, posisi, dan reporting line dapat dikelola","lokasi kerja dan penugasan karyawan tersedia","struktur dapat berubah tanpa merusak riwayat"]'),
    ('UMKM-092', 5, 'Kehadiran, shift, cuti, izin & lembur', 'Jadwal, shift, absensi, timesheet, lembur, cuti, izin, hari libur, dan ketidakhadiran.', 'feature', 1, 'backlog', 28, '["absensi dan shift tercatat per karyawan","pengajuan cuti/izin dengan persetujuan berjalan","lembur dan timesheet terhitung benar","hari libur dapat dikonfigurasi"]'),
    ('UMKM-093', 5, 'Payroll Indonesia & payslip', 'Komponen gaji, tunjangan, potongan, pajak, kontribusi sosial, payroll run, dan payslip. Aturan payroll/versi per yurisdiksi; izin ketat dan audit trail; lokalisasi Indonesia, negara lain via adapter.', 'feature', 1, 'backlog', 40, '["payroll run menghasilkan payslip","aturan pajak/BPJS dapat diverifikasi dan diberi versi","hanya role berwenang yang dapat mengakses/menjalankan payroll","payroll finalization mendukung approval & audit"]'),
    ('UMKM-094', 5, 'Rekrutmen, onboarding & offboarding', 'Pipeline kandidat, onboarding/offboarding, dan pencabutan akses tepat waktu saat hubungan kerja berakhir.', 'feature', 2, 'backlog', 24, '["pipeline kandidat dan tahapan rekrutmen tersedia","checklist onboarding/offboarding berjalan","offboarding mencabut membership/aplikasi terkait"]'),
    ('UMKM-095', 5, 'Performa, pelatihan & kompetensi', 'Goals, review/evaluasi performa, pelatihan, skill, dan sertifikasi.', 'feature', 2, 'backlog', 20, '["goal dan siklus review performa tersedia","pelatihan, skill, dan sertifikasi tercatat","riwayat evaluasi dapat dilihat sesuai izin"]'),
    ('UMKM-096', 5, 'Employee self-service portal', 'Portal karyawan untuk profil, absensi, cuti, payslip, dan pengajuan, hanya data milik sendiri.', 'feature', 2, 'backlog', 20, '["karyawan melihat dan memperbarui data terbatas","pengajuan cuti/absensi dari portal berfungsi","akses data hanya milik sendiri"]'),
    ('UMKM-097', 5, 'Keamanan, privasi & laporan HR', 'Isolasi data HR per legal entity, izin/audit lebih ketat untuk payroll dan data sensitif, laporan HR dan workforce analytics, dukungan retensi/offboarding sesuai yurisdiksi.', 'feature', 1, 'backlog', 16, '["data payroll/sensitif dibatasi permission khusus","laporan HR dan workforce analytics tersedia","audit akses data sensitif tercatat","kebijakan retensi & offboarding tersedia"]'),
    ('UMKM-100', 5, 'Identitas eksternal, undangan & portal grants', 'Pisahkan identitas/membership eksternal dari workforce; undangan eksplisit, scoped, dan time-bounded; shared record grants; persetujuan berbagi data.', 'feature', 1, 'backlog', 24, '["external party & membership terpisah dari user internal","undangan punya masa berlaku dan dapat dicabut","portal grant hanya membuka record yang dibagikan eksplisit","external user tidak otomatis mendapat izin karyawan"]'),
    ('UMKM-101', 5, 'Portal supplier/vendor', 'Konfirmasi purchase order, penjadwalan pengiriman, pengajuan invoice, dan request layanan dari supplier/vendor.', 'feature', 2, 'backlog', 24, '["supplier dapat acknowledge PO","penjadwalan pengiriman dan pengajuan invoice berfungsi","data hanya untuk PO/record yang dibagikan"]'),
    ('UMKM-102', 5, 'Portal pelanggan', 'Pelacakan pesanan, status invoice/pembayaran, dan riwayat transaksi yang dibagikan ke pelanggan.', 'feature', 2, 'backlog', 20, '["pelanggan dapat melacak pesanan dan status invoice","hanya transaksi yang dibagikan yang terlihat","tidak ada kebocoran data pelanggan lain"]'),
    ('UMKM-103', 5, 'Portal auditor, franchise & mitra', 'Akses laporan read-only untuk auditor, laporan franchise, dan service request mitra sesuai scope.', 'feature', 2, 'backlog', 20, '["auditor hanya dapat membaca laporan yang dibagikan","franchise/partner melihat data scope sendiri","service request mitra tercatat"]'),
    ('UMKM-104', 5, 'Keamanan portal eksternal & audit akses', 'MFA untuk partner sensitif, anti-enumeration, pembatasan data, pencabutan akses langsung, access review, dan audit log; akses kedaluwarsa/dicabut harus ditolak.', 'feature', 1, 'backlog', 20, '["MFA tersedia untuk akses partner sensitif","grant kedaluwarsa/dicabut langsung ditolak","access review dan audit log portal tersedia","test anti-enumeration & cross-tenant leakage lulus"]'),
    ('UMKM-050', 6, 'Notifikasi WhatsApp', 'Kirim struk, invoice, dan alert stok via WhatsApp Cloud API.', 'feature', 1, 'backlog', 20, '["template disetujui","retry dan status","opt-out dihormati"]'),
    ('UMKM-127', 6, 'AI Gateway multi-provider & routing', 'Gateway AI multi-provider/model dengan kebijakan routing, fallback, kuota, dan pencatatan penggunaan.', 'feature', 1, 'backlog', 28, '["provider/model dapat dikonfigurasi","routing/fallback berjalan","kuota dan biaya tercatat","kebijakan data provider terdokumentasi"]'),
    ('UMKM-128', 6, 'Konteks AI terisolasi per tenant & retrieval', 'Retrieval dan konteks AI hanya dari tenant/user yang diizinkan; filter permission sebelum konteks dikirim.', 'feature', 1, 'backlog', 24, '["konteks tidak lintas tenant","permission filter diterapkan","sumber konteks dapat diaudit","prompt injection diuji"]'),
    ('UMKM-129', 6, 'Permission-aware AI tools & action approval', 'Tool registry, risk level, proposal bertipe, approval untuk aksi berdampak, revalidasi saat eksekusi.', 'feature', 1, 'backlog', 28, '["tool mengikuti permission user","aksi berisiko pending sampai approval","eksekusi melalui domain service, bukan direct DB","tool call dan hasil tercatat dengan correlation ID"]'),
    ('UMKM-130', 6, 'AI usage metering, cost control & audit', 'Meter penggunaan token/model, biaya per hasil, budget, dan audit prompt/aksi.', 'feature', 1, 'backlog', 16, '["penggunaan per tenant/model tercatat","budget dan overage dapat dikonfigurasi","laporan biaya tersedia","audit prompt/aksi tersimpan"]'),
    ('UMKM-131', 6, 'Unified Inbox & notification engine', 'Inbox terpadu untuk kanal yang mendukung, notifikasi multi-kanal, template, retry, dan opt-out.', 'feature', 2, 'backlog', 24, '["inbox menampilkan percakapan per kanal","notifikasi multi-kanal dengan retry","opt-out dihormati","matriks fitur per provider terdokumentasi"]'),
    ('UMKM-132', 6, 'WhatsApp routing: nomor pusat/khusus & provider adapter', 'Dukungan nomor pusat bersama dan nomor khusus toko sesuai paket; adapter provider dan capability matrix.', 'feature', 1, 'backlog', 24, '["routing nomor pusat/khusus berjalan","adapter provider dapat ditambah","capability matrix per provider tersedia","status pengiriman dan retry tercatat"]'),
    ('UMKM-133', 7, 'Industry pack framework', 'Struktur Industry → Business Type → Capability → Workflow Template; pack dapat dikonfigurasi tanpa aplikasi terpisah.', 'feature', 1, 'backlog', 24, '["pack dapat didefinisikan dan dipasang per tenant","capability dan workflow template terhubung","konfigurasi pack tidak mengubah data historis","versi pack tercatat"]'),
    ('UMKM-134', 7, 'Pilot industry pack: retail/F&B', 'Pack pertama untuk retail dan F&B: COA, alur POS, stok, promo, dan laporan.', 'feature', 1, 'backlog', 32, '["pack retail/F&B dapat dipakai pilot","alur end-to-end lulus","acceptance suite pack tersedia","feedback pilot tercatat"]'),
    ('UMKM-135', 7, 'Industry pack acceptance suite & readiness status', 'Setiap pack punya acceptance suite; status configured/pilot-ready/production-ready.', 'test', 1, 'backlog', 16, '["acceptance suite per pack berjalan di CI","status kesiapan pack terdokumentasi","regression pack tidak memecah pack lain","kriteria production-ready disepakati"]'),
    ('UMKM-136', 7, 'Additional industry packs', 'Services, beauty, healthcare admin, automotive, manufacturing, agriculture, hospitality, distribution; medical scope melalui kajian khusus.', 'feature', 3, 'backlog', 40, '["pack tambahan dapat dikonfigurasi","scope healthcare/medical dikaji terpisah","setiap pack punya acceptance suite","status kesiapan dicatat"]'),
    ('UMKM-014', 8, 'Billing langganan dan trial', 'Paket harga, trial 14 hari, integrasi Midtrans, dan status langganan.', 'feature', 2, 'backlog', 28, '["trial otomatis","webhook pembayaran idempoten","invoice langganan"]'),
    ('UMKM-015', 8, 'Admin console internal', 'Kelola tenant, langganan, dan impersonate untuk support.', 'feature', 3, 'backlog', 16, '["daftar tenant","audit aksi admin","impersonate aman"]'),
    ('UMKM-019', 8, 'Entitlement langganan & audit akses', 'Hubungkan plan/add-on ke batas jumlah user, employee, company, branch, portal account, dan fitur HRM. Entitlement bukan pemberian izin; hitung identitas global sesuai aturan tenant; sediakan access review dan audit event.', 'feature', 2, 'backlog', 16, '["batas plan/add-on diterapkan sebagai entitlement, bukan permission","identitas global dihitung konsisten per tenant","access review dan audit event tersedia","pricing tetap dikelola admin, tidak di-hardcode"]'),
    ('UMKM-137', 8, 'Price catalog admin-configurable & contract snapshot', 'Admin mengelola katalog harga, plan version, dan customer offer; kontrak accepted menyimpan snapshot harga/diskon/entitlement/periode.', 'feature', 1, 'backlog', 24, '["harga tidak di-hard-code","offer khusus punya validity","contract snapshot immutable","perubahan katalog tidak mengubah kontrak aktif"]'),
    ('UMKM-138', 8, 'Add-on, usage metering & usage billing', 'Add-on, satuan metering, usage record, overage, dan invoice penggunaan.', 'feature', 1, 'backlog', 24, '["add-on dapat dijual per tenant","usage meter dan record tercatat","overage dihitung sesuai kontrak","invoice penggunaan teruji"]'),
    ('UMKM-139', 8, 'Referral: attribution, diskon, komisi & anti-fraud', 'Kode referral, atribusi, diskon referred customer, commission ledger, payout threshold/hold/reversal, dan anti-fraud.', 'feature', 2, 'backlog', 24, '["atribusi referral tercatat","diskon dan komisi dihitung","payout threshold/hold/reversal berjalan","parameter komersial dapat dikonfigurasi"]'),
    ('UMKM-140', 8, 'Plan limits & seat counting policy', 'Batas perusahaan/cabang/gudang/user/device/portal account per paket; hitungan seat untuk employee tanpa login dan external portal.', 'feature', 2, 'backlog', 16, '["limit per paket diterapkan sebagai entitlement","seat counting policy terdokumentasi","employee tanpa login dan portal account dihitung sesuai aturan","audit perubahan limit tersedia"]'),
    ('UMKM-051', 9, 'Webhook dan API key publik', 'API key per tenant, rate limit, dan dokumentasi endpoint.', 'feature', 2, 'backlog', 20, '["API key rotasi","rate limit","dokumentasi OpenAPI"]'),
    ('UMKM-052', 9, 'Sinkronisasi marketplace (fase 2)', 'Sinkron stok dan pesanan Shopee/Tokopedia.', 'feature', 4, 'backlog', 40, '["stok dua arah","pemetaan SKU","log sinkronisasi"]'),
    ('UMKM-054', 9, 'Template otomasi n8n untuk tenant', 'Contoh workflow: alert stok, laporan harian, follow-up piutang.', 'feature', 3, 'backlog', 16, '["3 template siap pakai","panduan import"]'),
    ('UMKM-141', 9, 'Public API v1, OpenAPI & versioning', 'API versioned, OpenAPI contract, auth/token, rate limit, pagination/filter/sort, error standard, deprecation.', 'feature', 1, 'backlog', 24, '["OpenAPI v1 tersedia","auth dan rate limit berjalan","pagination/filter/sort konsisten","kebijakan deprecation terdokumentasi"]'),
    ('UMKM-142', 9, 'Webhook/event platform & idempotent consumer', 'Event broker/job, webhook keluar, retry/dead-letter, idempotency, dan correlation ID.', 'feature', 1, 'backlog', 24, '["event/webhook terkirim dengan retry","consumer idempoten","dead-letter dan replay tersedia","audit event tersimpan"]'),
    ('UMKM-143', 9, 'Plugin SDK, sandbox & marketplace review', 'Manifest plugin, permission scope, sandbox, versioning, review/revoke, dan monetisasi marketplace.', 'feature', 2, 'backlog', 32, '["plugin manifest dan permission scope","sandbox terisolasi","review/revoke berjalan","developer rights terdokumentasi"]'),
    ('UMKM-144', 9, 'White-label & reseller hierarchy', 'White-label scope, reseller hierarchy, ownership rules, dan billing relasi.', 'feature', 3, 'backlog', 24, '["white-label scope dapat dikonfigurasi","hierarki reseller dan ownership terdokumentasi","billing/komisi reseller berjalan","branding tidak bocor lintas tenant"]'),
    ('UMKM-064', 10, 'Hardening keamanan dan backup', 'Rate limit, audit log, backup harian, dan uji restore.', 'chore', 1, 'backlog', 20, '["backup harian","restore teruji","audit log"]'),
    ('UMKM-070', 10, 'Observability', 'Log terstruktur, metrics, tracing, dan alert.', 'chore', 2, 'backlog', 16, '["dashboard uptime","alert error rate","SLO terdokumentasi"]'),
    ('UMKM-071', 10, 'Performa dan caching', 'Optimasi query, index, dan cache Redis.', 'chore', 2, 'backlog', 20, '["p95 API < 300ms","query lambat teridentifikasi"]'),
    ('UMKM-072', 10, 'PWA dan mobile app', 'PWA installable dan rencana aplikasi mobile.', 'feature', 3, 'backlog', 32, '["PWA offline dasar","push notification"]'),
    ('UMKM-073', 10, 'Multi-bahasa dan multi-currency', 'Indonesia/Inggris dan format mata uang.', 'feature', 3, 'backlog', 20, '["i18n lengkap","format angka lokal"]'),
    ('UMKM-074', 10, 'Kepatuhan dan keamanan data', 'Kebijakan privasi, retensi data, dan UU PDP.', 'docs', 3, 'backlog', 16, '["kebijakan privasi","DPA","prosedur hapus data"]'),
    ('UMKM-145', 10, 'HA/DR, failover & backup/PITR drill', 'Backup/PITR, recovery test mingguan, full recovery drill bulanan, DR simulation per 3 bulan, failover.', 'feature', 1, 'backlog', 24, '["backup/PITR berjalan","recovery test terjadwal","DR simulation dan runbook tersedia","RPO/RTO terukur"]'),
    ('UMKM-146', 10, 'SLO, capacity planning & unit economics', 'Tetapkan SLO, kapasitas, biaya AI/messaging/storage/support, dan unit economics.', 'chore', 1, 'backlog', 16, '["SLO dan RPO/RTO disepakati","capacity plan tersedia","biaya per tenant/hasil diukur","alert SLO berjalan"]'),
    ('UMKM-147', 10, 'Country adapters & regional expansion readiness', 'Adapter negara untuk pajak, payroll, mata uang, bahasa, dan kepatuhan; negara ekspansi pertama ditetapkan.', 'feature', 3, 'backlog', 32, '["adapter negara dapat ditambahkan","lokalisasi pajak/payroll per negara","negara ekspansi pertama dipilih","compliance checklist tersedia"]')
) as v(key, seq, title, description, type, priority, status, hours, ac)
join umkm.projects p on p.slug = 'saas-umkm'
join umkm.phases ph on ph.project_id = p.id and ph.seq = v.seq
on conflict (project_id, key) do nothing;

-- Hitung ulang progress tiap fase dari status task terkini.
update umkm.phases ph
set progress = sub.pct,
    status = case
      when sub.total > 0 and sub.done = sub.total then 'done'
      when sub.pct > 0 then 'active'
      else ph.status
    end
from (
  select t.phase_id,
         round(100.0 * count(*) filter (where t.status = 'done') / greatest(count(*), 1))::integer as pct,
         count(*) as total,
         count(*) filter (where t.status = 'done') as done
  from umkm.tasks t
  where t.phase_id is not null
    and t.status <> 'cancelled'
  group by t.phase_id
) sub
where ph.id = sub.phase_id;

insert into umkm.memories (project_id, kind, title, content, tags, source, metadata)
select
  p.id,
  'decision',
  'Roadmap diselaraskan dengan baseline dokumen v0.1',
  'Roadmap dan seed task diselaraskan dengan docs/README.md: 11 fase (0 Governance & discovery s.d. 10 Scale & regionalization), Master-PRD, Specification-Framework, Architecture-Baseline, dan Delivery Backlog EP-001–EP-025. Task lama tetap memakai key UMKM-xxx; task baru memakai UMKM-105–UMKM-147. Seed ada di sql/005_seed.sql; database lama dimigrasikan lewat sql/006_roadmap_alignment.sql.',
  array['roadmap', 'governance', 'docs'],
  'migration:006_roadmap_alignment',
  '{"phases":11,"tasks":108,"epics":25}'::jsonb
from umkm.projects p
where p.slug = 'saas-umkm'
  and not exists (
    select 1 from umkm.memories m
    where m.project_id = p.id and m.title = 'Roadmap diselaraskan dengan baseline dokumen v0.1'
  );

insert into umkm.events (project_id, type, payload)
select
  p.id,
  'roadmap.aligned',
  '{"baseline":"docs/README.md","phases":11,"tasks":108}'::jsonb
from umkm.projects p
where p.slug = 'saas-umkm';

commit;
