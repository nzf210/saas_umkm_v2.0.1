# Technical Architecture Baseline — SaaS UMKM AI
**Versi:** 0.1 | **Status:** Konseptual; belum deployment-ready

## 1. Logical architecture
```mermaid
flowchart TB
 C[Web / PWA / Mobile / POS] --> E[DNS TLS WAF Rate Limit]
 E --> API[API Gateway / Backend]
 API --> IAM[Identity and Authorization]
 API --> CORE[Business Domains]
 CORE --> DB[(PostgreSQL)]
 CORE --> CACHE[(Redis)]
 CORE --> OBJ[(Object Storage)]
 CORE --> BUS[Event Broker / Jobs]
 BUS --> WORK[Workers and Integrations]
 API --> AI[AI Gateway]
 AI --> CTX[Tenant-scoped Context]
 AI --> TOOL[Permission-aware Tools]
 TOOL --> WF[Approval Workflow]
 TOOL --> CORE
 WORK --> MSG[WhatsApp Email Payments APIs]
 API --> OBS[Logs Metrics Traces Audit]
 CORE --> OBS
 AI --> OBS
```

## 2. Principles
Domain boundaries around business capabilities; all operations through authenticated services; explicit tenant/authorization context; PostgreSQL as transactional source of truth; Redis is not durable source; tenant-aware object storage; jobs with retry/dead-letter/idempotency; AI tools never write directly to business tables; versioned OpenAPI; minimum necessary offline data.

## 3. Bounded contexts
Identity/Membership; Tenant/Organization; Authorization/Scope; Workflow/Approval; Catalog/Pricing; POS/Sales; Inventory/Warehouse; Procurement; Finance/Accounting; CRM/Promotion; HRM; AI Gateway/Action; Messaging/Notification; Subscription/Entitlement/Usage; Referral/Partner; Personal Finance; Integration/Marketplace; Audit/Reporting.

Deployment recommendation: start with well-separated modules and contracts; split to services only when scale, isolation, or team boundaries justify operational cost. Final topology OPEN.

## 4. Tenant context
Every request/job carries tenant_id, actor identity, membership/role context, authorized scopes, correlation ID, and source/purpose. Background jobs revalidate authorization or use narrow service identities with recorded initiator. Never trust client-supplied tenant/role claims without server validation.

## 5. AI control plane
Resolve user/tenant → retrieve authorized context → filter tools by permission → create typed proposal and risk level → obtain confirmation/approval → revalidate policy/invariants at execution → invoke domain service → audit and meter. High-risk actions: payments, journal changes, deletion, stock transfers, access changes, payroll release, price/subscription changes.

## 6. Offline POS
Local queue with stable client IDs; sync states pending/syncing/synced/conflict/failed; server idempotency; explicit conflict policies; offline permission/cache expiry; device revocation and local purge; exception dashboard. Do not promise global stock consistency across disconnected devices.

## 7. Security baseline
MFA, secure sessions, TLS, encryption at rest, key rotation, deny-by-default authorization, audit, WAF/DDoS/rate limit, malware scanning, network/container hardening, CI/CD supply-chain controls, backup/PITR, incident response.

## 8. Resilience/operations
Health/readiness probes; structured logs/metrics/traces; correlation IDs; bounded retries and dead-letter; idempotent consumers; tested backup/restore; DR runbooks; SLO/RPO/RTO/capacity targets OPEN before production pilot.

## 9. Data rules
Posted journals append-only; stock ledger auditable; workflow pins definition version; contract snapshots immutable; personal finance separate; tenant boundary applies to derived datasets and all stores; HR/medical/PII classification and retention explicit.

## 10. Open decisions
Modular monolith vs services; PostgreSQL tenancy/RLS; API idempotency conflict; search/vector stack; AI provider routing/data retention; WhatsApp provider; payment/tax integration; multi-region DR; device/offline matrix.
