# Master Product Roadmap — SaaS UMKM AI
**Versi:** 0.1 | **Status:** Draft rekomendasi; tanggal rilis belum ditetapkan

## Strategi
Pisahkan cakupan arsitektur luas dari kesiapan operasional. Desain mendukung banyak industri, tetapi release gate memastikan setiap modul/industry pack benar-benar siap. Prioritas: stabilitas, keamanan, skalabilitas jangka panjang, dan biaya operasi.

## Fase
| Fase | Fokus | Deliverable | Exit gate |
|---|---|---|---|
| 0 | Governance & discovery | Vision, decision register, glossary, persona, pilot scope | MVP dan target pilot disetujui |
| 1 | Core SaaS | Identity, tenant, organization, membership, roles, permissions, audit | Isolasi tenant/access lulus security tests |
| 2 | Business operations | Catalog, POS online/offline, inventory, purchasing, warehouse, branch | Transaksi dan stok dapat direkonsiliasi; offline recovery teruji |
| 3 | Finance | Cash/bank, AR/AP, double-entry, period close, tax localization | Jurnal seimbang, audit dan rekonsiliasi lulus |
| 4 | Customer growth | CRM, promotion, loyalty, channels | Campaign dan lifecycle terkontrol |
| 5 | People & workflow | HRM, approval engine, external portals | Scope dan approval lintas organisasi teruji |
| 6 | AI & communication | AI gateway, tenant context, tools, approval, WhatsApp, usage metering | AI tidak bypass permission; biaya dan audit tercatat |
| 7 | Industry packs | Retail, F&B, services, beauty, healthcare admin, automotive, manufacturing, agriculture, hospitality | Tiap pack punya acceptance suite sendiri |
| 8 | SaaS monetization | Admin pricing, plans, entitlements, add-ons, usage billing, referral | Contract snapshot dan invoice teruji |
| 9 | Ecosystem | APIs, plugin SDK, marketplace, white-label/reseller | Sandbox, permission manifest, versioning, review siap |
| 10 | Scale & regionalization | HA/DR, performance, country adapters | SLO, DR, compliance, support, unit economics memenuhi target |

## Urutan pilot yang direkomendasikan
1. **Foundation Alpha:** global account, tenant/company/branch/warehouse dasar, membership, role/permission minimum, catalog, audit, onboarding, backup, observability.
2. **Transaction Core:** POS online, offline/PWA, inventory, multi-unit, stock adjustment/transfer approval, PO/receiving, cash management.
3. **Financial Control:** double-entry, AR/AP, cash/bank, inventory accounting, reconciliation, period close, pajak sesuai scope.
4. **Customer & AI Assist:** CRM dasar, Promotion Engine sesuai keputusan, AI read-only/recommendation, WhatsApp path terpilih, usage metering.
5. **Expansion:** HRM bertahap, workflow configurable, industry packs lebih dalam, AI actions dengan approval, referral/add-ons.

## Cross-cutting
Security/privacy/audit; data migration; UX/localization; test automation; DevOps/observability/DR; support/onboarding; cost and unit economics.

## Dependency sketch
```mermaid
flowchart TD
 A[Governance] --> B[Core SaaS]
 B --> C[Business Operations]
 C --> D[Finance]
 B --> E[Workflow and HRM]
 C --> F[CRM and Promotion]
 B --> G[AI Gateway]
 D --> G
 F --> G
 G --> H[AI Actions and Messaging]
 C --> I[Industry Packs]
 B --> J[Billing and Entitlements]
 J --> K[Referral and Reseller]
 B --> L[API and Marketplace]
 I --> L
 L --> M[Regional Expansion]
```

## Governance
Jangan mengunci tanggal sebelum estimasi engineering, kapasitas tim, dan dependency tervalidasi. Setiap fase harus memiliki owner, scope baseline, risiko, acceptance criteria, migration/rollback, security review, backup/restore, observability, dan support readiness. Status industry pack dibedakan: configured, pilot-ready, production-ready.

## Belum final
Durasi/tanggal fase, industri pilot, MVP feature set, target SLO/capacity, ukuran tim, biaya, serta apakah payroll/pajak penuh masuk pilot.
