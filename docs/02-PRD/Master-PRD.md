# Master PRD — SaaS UMKM AI
**Versi:** 0.1 | **Status:** Draft baseline; perlu PRD per modul

## 1. Ringkasan
Platform operasi bisnis multi-tenant untuk berbagai UMKM: ERP, POS, inventory, finance/accounting, CRM, HRM, workflow, AI, komunikasi, dan industry packs.

## 2. Masalah
UMKM menggunakan aplikasi dan pencatatan terpisah sehingga data transaksi, stok, keuangan, pelanggan, SDM, dan keputusan tidak terhubung. Platform harus menjadi sumber data operasional yang terkontrol dan dapat diaudit.

## 3. Tujuan
- Menyatukan proses inti bisnis.
- Satu akun global dapat menjadi anggota banyak tenant/perusahaan.
- Mendukung banyak perusahaan, unit bisnis, cabang, gudang, dan business type.
- POS online/offline dan sinkronisasi andal.
- Inventory, purchasing, accounting, finance, tax, CRM, promotion, HRM.
- AI dengan tenant context, permission, approval, audit.
- Monetisasi SaaS fleksibel dan harga admin-configurable.
- API/integrasi/marketplace yang aman.

## 4. Non-goals baseline
Tidak semua industri production-ready pada satu rilis; AI tidak boleh lintas tenant atau bypass permission; personal finance tidak otomatis masuk general ledger perusahaan; harga tidak di-hard-code; fitur WhatsApp tidak diasumsikan seragam.

## 5. Persona
Owner; company admin; manager; cashier/operator; warehouse staff; finance/accountant; HR; sales/marketing; employee; external supplier/customer/franchisee; platform admin; reseller/partner; third-party developer.

## 6. Functional scope

### 6.1 Core SaaS, identity, organization
Global account, tenant, membership, legal entity, business unit, branch, warehouse, business type assignment, invitations, subscription and entitlements. Satu tenant multi-business-type; satu perusahaan multi-branch. **Trace:** USER-01, USER-04.

### 6.2 Roles, permissions, scopes, external access
Built-in + custom roles, granular resource/action permissions, scope tenant/company/business unit/branch/warehouse, multi-role membership, external portal terbatas, audit. **Trace:** USER-02, USER-04, USER-06.

### 6.3 Approval workflow
Configurable by transaction type, amount, role, scope; sequential/parallel approval, delegation, escalation, reject/revise, timeout, audit. Integrasi stock transfer, PO, campaign, journal adjustment, payroll, AI action. Delegation/escalation defaults OPEN. **Trace:** USER-05, PROMO-03.

### 6.4 POS & sales
Online/offline POS; retail, wholesale, credit/AR, preorder, reservation, table/delivery orders, kiosk, omnichannel; cash, QRIS, bank transfer, e-wallet, gateway; shift/cash drawer, refund, void, discount, tax, receipt. Device matrix OPEN.

### 6.5 Inventory & purchasing
Multi-warehouse, transfers, multi-unit conversion, variants, batch/lot/expiry/serial where needed, stock count/adjustment/reservation/reorder, PO, receiving, supplier invoice matching. Auto-reorder dan AI stock prediction adalah kebutuhan; batas MVP OPEN.

### 6.6 Finance & accounting
Double-entry; industry COA templates; cash/bank, AR/AP, payment allocation, inventory costing, fixed assets, expenses, budgets, cashflow, close, consolidation by permission. Personal Finance terpisah. Pelaporan pajak Indonesia wajib; cakupan dan integrasi OPEN.

### 6.7 CRM, promotion, loyalty
Customer profiles, segmentation, lifecycle, follow-up; stacking Admin; discount validity locked; campaign approval by creator; loyalty templates per industry; sales channels bertahap.

### 6.8 HRM
Employee lifecycle, attendance, shifts, leave, overtime, payroll, payslip, compensation/benefit, recruitment, onboarding, performance, training, employee self-service. Akses data HR sensitif dibatasi. **Trace:** USER-03.

### 6.9 AI platform
Multi-provider AI Gateway; tenant-isolated retrieval/context; permission-aware tools; summaries, Q&A, predictions, recommendations, action proposals; approval for impactful actions; prompt/tool/action audit and usage metering; text/voice/WhatsApp as supported.

### 6.10 WhatsApp & notification
Nomor pusat bersama dan nomor khusus toko sesuai paket. Capability matrix per provider/path; Unified Inbox hanya pada jalur yang mendukung. Notification engine; kanal lain diputuskan bertahap.

### 6.11 SaaS management
Plans, feature entitlements, limits, add-ons, usage billing, admin-configurable price catalog, customer-specific offers, enterprise negotiation, accepted contract snapshots, referral attribution/commission ledger/anti-fraud. Role separation pricing/billing/sales OPEN.

### 6.12 Personal Finance
Personal income/expense, categories, budgets, reminders, receipt OCR, reports, AI categorization. Tidak otomatis mem-post ke company ledger; reimbursement diproses melalui workflow perusahaan.

### 6.13 Industry packs
Industry → Business Type → Capability → Workflow Template. Shared POS/accounting engines dengan konfigurasi per industri. Kandidat: retail, F&B, services, beauty, healthcare admin, automotive, manufacturing, agriculture, hospitality, distribution. Medical scope perlu kajian khusus.

### 6.14 API, integrations, marketplace, white-label
Versioned APIs, OAuth/token policy, rate limits, idempotency, webhooks, plugin manifest, permission scopes, sandbox, versioning, review/revoke. Reseller hierarchy dan ownership rules OPEN.

## 7. Non-functional requirements
Tenant isolation across DB/cache/object storage/search/logs/analytics/AI; least privilege; audit; availability/latency/throughput/RPO/RTO set before pilot; offline sync conflict resolution; backup/PITR; privacy retention/export/deletion; Indonesia localization (IDR, timezone, tax); multi-currency-ready.

## 8. Cross-module acceptance criteria
1. Request tanpa tenant context valid ditolak.
2. User tidak dapat mengakses data di luar membership/scope.
3. Financial postings balance atau ditolak.
4. Retry tidak membuat duplikasi setelah idempotency policy final.
5. Offline POS sync tanpa kehilangan/duplikasi.
6. AI tool menggunakan identitas dan permission pengguna.
7. AI action pending approval tidak dieksekusi sebelum sah.
8. Update price catalog tidak mengubah accepted contract.
9. Approval dan perubahan kritis diaudit.
10. Backup dapat dipulihkan melalui prosedur teruji.

## 9. Risiko
Scope terlalu luas; kompleksitas multi-entity; offline conflict; provider WhatsApp berbeda; AI action safety; pajak/payroll; biaya AI/messaging/storage/support; plugin attack surface.

## 10. PRD turunan
Setiap modul harus memiliki tujuan, persona, journey, scope, business rules, permission, states, edge cases, analytics, acceptance criteria, dependencies, rollout, migration, dan open questions.

PRD turunan pertama: [MVP-PRD.md](MVP-PRD.md) — scope rilis pertama, non-goals, dan kriteria rilis.
