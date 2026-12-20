# Product & Technical Detailed Specification — Framework
**Versi:** 0.1 | **Status:** Framework + baseline konseptual, bukan schema/API final

## 1. Template wajib setiap spesifikasi
Purpose/scope; actors/journeys; functional requirements IDs; business rules/invariants; entities/lifecycle/retention; API/events; UI states; permissions/scopes; approval; audit; offline behavior; security/privacy; observability; tests/acceptance; migration/rollout/rollback; dependencies/risks/open decisions.

## 2. ID convention
CORE, IAM, ORG, POS, INV, PUR, FIN, CRM, HRM, WF, AI, MSG, BILL, REF, PFIN, EXT, SEC, NFR. Contoh `IAM-FR-001`, `POS-BR-004`, `AI-AC-002`.

## 3. Domain model konseptual
**Identity/org:** `user_account`, `tenant`, `tenant_membership`, `legal_entity`, `business_unit`, `branch`, `warehouse`, `business_type_assignment`, `invitation`.

**Authorization:** `role`, `permission`, `role_permission`, `membership_role`, `access_scope`, `external_membership`, `authorization_decision_log`.

**Workflow:** `workflow_definition`, `workflow_version`, `workflow_trigger`, `workflow_step`, `approval_rule`, `approval_instance`, `approval_task`, `approval_action`, `delegation`, `escalation_policy`. Instance menyimpan versi definisi yang dipakai.

**Commerce/inventory:** `item`, `item_variant`, `unit_of_measure`, `unit_conversion`, `price_list`, `tax_rule`, `customer`, `supplier`, `sales_order`, `sales_order_line`, `payment`, `refund`, `inventory_location`, `stock_ledger`, `stock_reservation`, `stock_transfer`, `stock_count`, `purchase_order`, `goods_receipt`.

**Finance:** `chart_of_account`, `journal_entry`, `journal_line`, `fiscal_period`, `accounting_rule`, `cost_center`, `receivable`, `payable`, `cash_account`, `bank_statement`, `reconciliation`, `inventory_valuation`, `fixed_asset`. Posted journal immutable; koreksi melalui reversal/adjustment.

**HRM:** `employee`, `employment`, `position`, `department`, `attendance_record`, `shift`, `leave_request`, `pay_component`, `payroll_run`, `payslip`, `recruitment_vacancy`, `candidate`, `performance_review`.

**AI:** `ai_provider`, `ai_model`, `ai_policy`, `ai_conversation`, `ai_context_reference`, `ai_tool_definition`, `ai_tool_execution`, `ai_action_proposal`, `ai_approval`, `ai_usage_record`.

**Billing/referral:** `plan`, `plan_version`, `entitlement`, `addon`, `price_catalog`, `price_version`, `customer_offer`, `subscription`, `subscription_item`, `contract_snapshot`, `usage_meter`, `usage_record`, `invoice`, `referral_code`, `referral_attribution`, `commission_ledger`, `payout`.

**Personal finance:** `personal_finance_profile`, `personal_account`, `personal_transaction`, `personal_category`, `personal_budget`, `personal_reminder`, `receipt`. Terpisah dari company ledger.

## 4. Functional requirements & acceptance baseline

### IAM
- `IAM-FR-001`: satu akun dapat memiliki membership ke banyak tenant.
- `IAM-FR-002`: tenant context eksplisit pada setiap request bisnis.
- `IAM-FR-003`: membership dapat diundang, diaktifkan, ditangguhkan, dicabut.
- `IAM-FR-010`: built-in dan custom roles.
- `IAM-FR-011`: permission granular resource/action.
- `IAM-FR-012`: scope tenant/company/business unit/branch/warehouse, termasuk kombinasi.
- `IAM-FR-013`: authorization server-side; UI hiding bukan security control.
- `IAM-AC-001`: tenant A tidak dapat membaca data tenant B melalui API/UI/cache/export/AI.
- `IAM-AC-010`: keputusan akses konsisten pada UI, API, jobs, dan AI tools.

### Workflow
- `WF-FR-001`: trigger berdasarkan tipe transaksi, nilai, role, scope.
- `WF-FR-002`: instance pin workflow version dan rule snapshot.
- `WF-FR-003`: audit actor, waktu, keputusan, komentar, konteks.
- `WF-AC-001`: transaksi tidak final sebelum approval terpenuhi.

### POS/offline
- `POS-FR-001`: online dan offline sesuai capability device.
- `POS-FR-002`: transaksi offline memiliki client-generated ID dan sync metadata.
- `POS-FR-003`: konflik stok/harga/izin ditangani eksplisit, tidak silent overwrite.
- `POS-AC-001`: retry sync tidak menggandakan penjualan.
- `POS-AC-002`: konflik unresolved masuk exception queue.

### Inventory/purchasing
- `INV-FR-001`: stok dicatat base unit dengan konversi tervalidasi.
- `INV-FR-002`: perubahan stok menghasilkan stock ledger event.
- `INV-FR-003`: transfer memiliki status, approval, dispatch, receipt sesuai kebijakan.
- `PUR-FR-001`: PO dan receiving dapat direkonsiliasi.
- `INV-AC-001`: saldo stok dapat ditelusuri ke ledger.

### Accounting
- `FIN-FR-001`: debit harus sama dengan kredit.
- `FIN-FR-002`: posted journal tidak diedit langsung.
- `FIN-FR-003`: subledger dapat direkonsiliasi ke general ledger.
- `FIN-AC-001`: jurnal tidak seimbang ditolak.
- `FIN-AC-002`: period close mencegah posting tanpa reopen/adjustment terotorisasi.

### AI action
- `AI-FR-001`: context hanya dari tenant dan user yang diizinkan.
- `AI-FR-002`: tools memanggil domain services, bukan direct DB writes.
- `AI-FR-003`: proposal menyertakan target, parameter, dampak, risk level.
- `AI-FR-004`: action requiring approval pending sampai approval sah.
- `AI-AC-001`: AI tidak dapat menaikkan permission sendiri atau bertindak lintas tenant.
- `AI-AC-002`: tool call, approval, execution, result tercatat dengan correlation ID.

### Pricing
- `BILL-FR-001`: Admin mengelola price catalog.
- `BILL-FR-002`: offer dapat punya harga khusus dan validity.
- `BILL-FR-003`: accepted contract menyimpan snapshot harga, diskon, entitlement, periode.
- `BILL-AC-001`: katalog berubah tidak mengubah kontrak aktif tanpa mekanisme sah.

### Personal finance
- `PFIN-FR-001`: personal transactions tersimpan di domain personal.
- `PFIN-FR-002`: tidak otomatis menjadi company journal.
- `PFIN-AC-001`: data personal tidak dibagikan tanpa sharing/consent eksplisit.

## 5. API specification checklist
Method/path; auth; tenant context; scope; permission code; request/response; validation; idempotency; errors; pagination/filter/sort; rate limit; audit; OpenAPI; compatibility/deprecation. Contoh path ilustratif: `/v1/tenants/{tenant_id}/memberships`, `/v1/companies/{company_id}/branches`, `/v1/branches/{branch_id}/sales`, `/v1/workflows/{workflow_id}/approvals`.

## 6. Security checklist
Tenant isolation di DB/cache/object storage/search/analytics/logs/AI; MFA/session/token lifecycle; deny-by-default; encryption/key rotation; file scanning; audit; rate limits/WAF; secrets rotation; retention/export/deletion/consent; incident response.

## 7. Testing checklist
Unit/domain; DB/provider integration; API/webhook contract; end-to-end critical paths; tenant isolation/negative auth; concurrency/idempotency; offline sync/conflict; accounting invariants; AI prompt injection/tool authorization; backup restore/DR; load/soak/cost.

## 8. Open technical decisions
Tenant strategy and PostgreSQL RLS; API idempotency A vs C; exact event/job implementation; offline conflict per entity; AI provider data policy; SLO/RPO/RTO; search/vector store; payment/tax provider; WhatsApp lifecycle; plugin sandbox.
