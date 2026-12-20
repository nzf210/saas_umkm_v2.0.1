# Initial Delivery Backlog — SaaS UMKM AI
**Versi:** 0.1 | **Status:** Epic awal; belum diestimasi

| Epic | Workstream | Outcome | Dependency |
|---|---|---|---|
| EP-001 | Governance | Vision, register, glossary, scope | — |
| EP-002 | Pilot discovery | Persona, industry, workflow, success metrics | EP-001 |
| EP-003 | Identity | Global account, multi-tenant membership | EP-001 |
| EP-004 | Organization | Company, business unit, branch, warehouse | EP-003 |
| EP-005 | Authorization | Built-in/custom roles, permission, scopes | EP-003/004 |
| EP-006 | Security/audit | Audit, MFA, session, secrets, security controls | EP-003–005 |
| EP-007 | Catalog | Item/service, variant, unit, price list | EP-004 |
| EP-008 | POS online | Sales transaction and payment records | EP-005/007 |
| EP-009 | POS offline | Local queue, sync, conflict handling | EP-008 |
| EP-010 | Inventory | Stock ledger, count, transfer, reservation | EP-004/007 |
| EP-011 | Purchasing | Supplier, PO, receiving | EP-007/010 |
| EP-012 | Finance | Double-entry, AR/AP, cash/bank, reconciliation | EP-008/010/011 |
| EP-013 | Tax localization | Indonesia tax scope and reporting | EP-012 |
| EP-014 | CRM/promotion | Customer lifecycle and Promotion Engine | EP-008 |
| EP-015 | Workflow | Configurable approval engine | EP-005 |
| EP-016 | HRM | Employee, attendance, leave, payroll, recruitment | EP-005/015 |
| EP-017 | AI Gateway | Provider routing, tenant context, metering | EP-005/006 |
| EP-018 | AI actions | Tool registry, risk policy, approval, audit | EP-015/017 |
| EP-019 | WhatsApp | Shared/dedicated number routing, provider adapters | EP-017 |
| EP-020 | SaaS billing | Plans, entitlements, admin pricing, contract snapshot | EP-003 |
| EP-021 | Referral | Attribution, discount, commission, payout controls | EP-020 |
| EP-022 | Personal Finance | Personal transactions, budgets, reports | EP-003 |
| EP-023 | Industry packs | Capability/workflow templates | EP-007–016 |
| EP-024 | API/integrations | Versioned APIs, webhooks, partner integration | EP-003–023 |
| EP-025 | Marketplace/white-label | SDK, sandbox, review, reseller hierarchy | EP-024 |

## Definition of Ready
Problem/user/outcome defined; PRD and rules reviewed; dependencies/data ownership known; permission/audit requirements defined; testable acceptance criteria; UX/API contracts; risks/migration impact.

## Definition of Done
Code review and automated tests; tenant isolation and authorization tests; audit/observability; docs/OpenAPI; migration/rollback tested; security/privacy checks; acceptance verified; rollout/support notes.

Jangan menetapkan sprint duration, velocity, atau tanggal sebelum kapasitas tim dan estimasi task tersedia. Pecah epic menjadi stories setelah PRD modul dan detailed spec selesai.
