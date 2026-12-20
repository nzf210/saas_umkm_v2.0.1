# SaaS UMKM AI — Blueprint Addendum
## User Identity, Membership, Roles, Permission, HRM, Approval Workflow & External Portal

**Status:** Final product decisions recorded  
**Revision:** Addendum USER-01–USER-06  
**Scope:** Product architecture and technical blueprint  
**Note:** This is an insert-ready blueprint addendum. The previous master blueprint file was not available in the current project file search, so this addendum does not claim to overwrite or merge that original file.

---

## 1. Final Decision Register

| ID | Decision | Final choice |
|---|---|---|
| USER-01 | User identity | One global account with membership in multiple tenants/companies |
| USER-02 | Role system | Built-in roles + custom roles + granular permissions |
| USER-03 | Employee data | Full HRM, including payroll, leave, attendance, performance evaluation, recruitment, and related functions |
| USER-04 | Access scope | Multi-company, business unit, branch, warehouse, and combinations of scopes |
| USER-05 | Operational approvals | Configurable approval workflows based on transaction type, amount/value, role, and scope |
| USER-06 | External users | External users are supported, including dedicated portals with restricted access |

These six items are final product decisions. Detailed implementation policies below are architecture recommendations to operationalize those decisions; they do not silently create additional commercial or policy decisions.

## 2. Core identity and membership model

### 2.1 Global identity

A human user has one platform-wide identity (`user_id`) and can join multiple tenants and companies through explicit membership records.

- Authentication identity is separate from tenant membership.
- Email address and phone number are verified identity attributes, not tenant identifiers.
- A user may belong to several tenants and several companies, subject to invitations, acceptance, account status, and subscription entitlements.
- Signing out, changing the active tenant, or leaving one company must not affect memberships in other tenants.
- The active tenant/company context must be explicit in every authenticated business request.
- Tenant membership must never imply membership in every company or branch inside that tenant.

### 2.2 Recommended logical hierarchy

```text
Platform
└── Global User Identity
    ├── Tenant Membership A
    │   └── Company Membership(s)
    │       ├── Business Unit(s)
    │       ├── Branch / Outlet(s)
    │       └── Warehouse Scope(s)
    └── Tenant Membership B
        └── Company Membership(s)
            └── Assigned operational scopes
```

The business ownership hierarchy and the access hierarchy are related but must remain distinct. A tenant is the SaaS customer/account boundary; a legal company is the accounting/legal boundary; business units, branches, and warehouses are operational scopes.

### 2.3 Membership lifecycle

Support invitation, pending acceptance, active, suspended, revoked, and expired states. Record who invited, approved, changed, suspended, or revoked a membership, with timestamps and audit metadata.

A user's access must be revoked promptly when membership or employment ends. Revoking one membership must not disable the global identity or unrelated memberships.

## 3. Roles and granular authorization

### 3.1 Role model

Provide:
1. **Built-in roles** — maintained by the platform and supplied as templates.
2. **Custom roles** — created and maintained by authorized tenant/company administrators.
3. **Granular permissions** — explicit actions on resources, constrained by scope and policy.

Role names are convenience bundles, not the security boundary. The authorization engine must evaluate permissions and scope on every protected operation.

### 3.2 Permission dimensions

A permission decision should evaluate:

- **Subject:** global user, service identity, or external identity.
- **Tenant and membership:** active membership in the selected tenant.
- **Resource:** module, record type, and target record.
- **Action:** view, create, update, delete, approve, export, configure, and other explicit actions.
- **Scope:** company, business unit, branch, warehouse, department, or assigned records.
- **Context/policy:** transaction amount, status, ownership, time, separation-of-duties, and other configured conditions.
- **Entitlement:** subscription plan and add-ons may limit feature availability, but do not grant authorization by themselves.

### 3.3 Example

A cashier may have `sales.create` and `sales.refund.request` at Branch A. That does not automatically grant access to Branch B, company-wide financial reports, payroll, or refund approval. A supervisor may approve refunds only within a configured amount threshold and assigned branch scope.

### 3.4 Security requirements

- Deny by default; grant only explicit permissions.
- Enforce tenant isolation and scope checks server-side, not only in the UI.
- Never trust client-supplied role names, tenant IDs, or scope claims without validating them against authoritative membership data.
- Prevent privilege escalation through custom-role editing.
- Protect high-impact permissions such as user administration, payroll, bank/payment actions, accounting configuration, data export, and audit-log access.
- Maintain authorization decision logs for sensitive operations.
- Use the existing project authorization engine and tenant-context propagation decisions as foundational architecture; extend them for membership and scope evaluation.

## 4. Multi-dimensional access scope

The access system must support assignments at multiple levels:

- Tenant
- Legal company
- Business unit / business type profile
- Branch / outlet / location
- Warehouse
- Department
- Assigned records or work queues

A membership may have one or more scope assignments. A role may be reused across different scopes. The effective permission set is the intersection of granted permissions, valid membership, selected scope, policy conditions, and feature entitlements.

Do not assume that access to a branch automatically grants access to every warehouse or department. Scope inheritance must be explicit and configurable, with safe defaults.

## 5. HRM — Full Human Resource Management

The product decision includes full HRM. The HRM domain should be a first-class business module, not merely a user-profile screen.

### 5.1 Recommended capability groups

- Employee master data and employment history
- Organization structure: departments, positions, reporting lines, work locations
- Recruitment and candidate pipeline
- Onboarding and offboarding
- Attendance, schedules, shifts, overtime, and timesheets
- Leave, permissions, holidays, and absence management
- Payroll, allowances, deductions, tax/social contribution configuration, payslips, and payroll runs
- Performance goals, reviews, and evaluations
- Training, skills, certifications, and competency records
- Employee self-service portal
- HR reports and workforce analytics

### 5.2 HRM boundaries and privacy

- Employee records are distinct from global login identities. Not every employee must have a login account.
- A person may be an employee in one company and an external consultant or partner in another context; relationships must be modeled separately.
- Payroll and sensitive HR records require stricter permissions and audit trails than ordinary employee directory data.
- HR data must be tenant-isolated and scoped to the employing legal entity.
- Payroll calculations, tax rules, statutory contributions, and payslip formats must be localized and versioned by jurisdiction. Indonesia is the initial market; other Southeast Asian countries require country-specific adapters and compliance validation.
- Do not assume payroll rules are identical across industries or countries.

## 6. Configurable approval workflow

Approval workflow is a shared platform capability usable by sales, purchasing, inventory, finance, accounting, HRM, promotions, and administration.

### 6.1 Configuration dimensions

A workflow definition may be selected by:

- Transaction or request type
- Amount/value thresholds and currency
- Company, business unit, branch, warehouse, or department scope
- Requester's role or permission
- Risk level or configured business conditions
- Sequential, parallel, or quorum approval pattern
- Required number of approvals
- Delegation and escalation rules
- Effective date and workflow version

### 6.2 Required workflow behavior

- Draft → submitted → pending approval → approved/rejected → executed/closed, with configurable states where needed.
- Approval must be bound to a specific immutable request/version. Material edits after approval invalidate or restart approval as configured.
- Record approver identity, decision, timestamp, comments, and the exact request version approved.
- Support rejection, return-for-revision, cancellation, delegation, escalation, timeout, and resubmission.
- Enforce separation of duties where configured; for example, a requester cannot approve their own high-risk transaction.
- Approval is not the same as execution. After approval, the authorized business service performs the operation and records the result.
- AI may prepare or recommend actions, but the existing product decision requiring user approval for AI automatic actions remains in force. AI must not bypass permission or approval policy.

### 6.3 High-risk examples

Payment release, journal posting or reversal, payroll finalization, large refunds, stock adjustments, inter-branch transfers, role/permission changes, and sensitive data exports should be eligible for stricter approval policies.

## 7. External users and dedicated portals

Support external identities and purpose-built portals for parties such as:

- Suppliers and vendors
- Customers
- Franchise partners
- Auditors
- Consultants
- Logistics or delivery partners
- Other approved business partners

External portal access must be explicitly invited, scoped, and time-bounded where appropriate. External users must not receive employee permissions by default.

Portal capabilities may include supplier purchase-order acknowledgement, delivery scheduling, invoice submission, customer order tracking, franchise reporting, auditor read-only access, and partner service requests. These are candidate capabilities; each portal's exact feature scope should be defined by module and release phase.

Security requirements:
- Separate external identity/membership type and policy from workforce access.
- Restrict data to explicitly shared records and actions.
- Apply MFA or stronger authentication to sensitive partner access.
- Support invitation expiry, revocation, access review, and audit logs.
- Prevent enumeration and cross-tenant data leakage.
- Provide explicit consent and data-sharing controls where personal data is involved.

## 8. Suggested logical domain entities

The following are conceptual entities, not a final physical database schema:

| Domain | Suggested entities |
|---|---|
| Identity | `users`, `user_emails`, `user_phones`, `identity_sessions` |
| Tenant membership | `tenant_memberships`, `membership_invitations` |
| Organization | `companies`, `business_units`, `branches`, `warehouses`, `departments`, `positions` |
| Workforce | `employees`, `employment_records`, `employee_assignments` |
| Authorization | `roles`, `permissions`, `role_permissions`, `membership_roles`, `scope_assignments`, `policy_rules` |
| Approval | `workflow_definitions`, `workflow_versions`, `workflow_steps`, `approval_instances`, `approval_decisions` |
| External access | `external_parties`, `external_memberships`, `portal_grants`, `shared_record_grants` |
| Audit | `audit_events`, `authorization_events`, `access_reviews` |

Physical table design, keys, indexes, row-level security strategy, and migrations must be validated against the existing database architecture before implementation.

## 9. Subscription and entitlement integration

The user model must integrate with the existing feature-based plan and add-on decisions.

- Plan limits may govern the number of active users, employees, companies, branches, external portal accounts, or HRM features.
- These limits are billing entitlements, not permission grants.
- A user can have one global identity while being counted according to the applicable tenant subscription rules.
- The commercial counting unit for users, employees, and external portal identities remains a separate billing-policy item unless explicitly decided.
- Admin-configurable pricing and tenant-specific contracts remain in force; do not hard-code prices.

## 10. Integration with existing architecture decisions

This addendum extends, and does not replace, existing decisions for:

- Multi-tenant isolation and tenant-context propagation
- Authorization engine and permission cache
- MFA, session management, audit trail, encryption, and privacy
- Centralized notifications and real-time communication
- AI action approval and tenant-isolated AI context
- Feature entitlements, plans, add-ons, and custom admin-managed pricing

Any implementation must preserve those controls and update relevant API contracts, database migrations, tests, observability, and operational runbooks.

## 11. Open implementation decisions (not yet final)

> **Status 2026-12-19:** seluruh 12 item di bawah telah ditutup sebagai `FINAL (default)` — lihat USER-07 s.d. USER-18 di `Decision-Register.md` beserta ERD, RLS, dan kontrak API di `04-TECHNICAL-ARCHITECTURE/Identity-ERD-RLS.md`. Revisi lewat change control, riwayat dipertahankan.

The six product decisions above are final. The following details remain to be designed and approved before implementation:

1. Whether one global user can create a new tenant or only join by invitation/self-service onboarding.
2. Whether tenant owner, legal-company owner, and billing owner can be different people.
3. Built-in role catalogue and which roles are protected from deletion or modification.
4. Whether custom roles can be cloned, shared across companies, or exported/imported.
5. Exact permission naming convention and scope inheritance rules.
6. Whether employees without login accounts count toward subscription user limits.
7. Payroll scope and statutory integrations for Indonesia's initial release.
8. Whether recruitment and performance management launch in the first HRM release or a later phase.
9. Approval delegation, timeout, escalation, and separation-of-duties defaults.
10. Which external portals launch first and the exact permissions available to each party type.
11. Counting and pricing rules for external portal accounts and HRM seats.
12. Data retention, employee offboarding, and legal deletion/archival policy by jurisdiction.

## 12. Acceptance criteria

The architecture is not complete until tests demonstrate that:

- One global user can securely switch between multiple authorized tenants without data leakage.
- Membership in one tenant does not grant access to another tenant.
- A user can be assigned different roles and scopes across companies and branches.
- Custom roles cannot exceed the authority of the administrator creating them.
- A branch-scoped user cannot access another branch by changing client parameters.
- HR/payroll records are restricted to authorized HR/payroll scopes.
- Approval rules correctly enforce amount, role, scope, and separation-of-duties conditions.
- Approved requests cannot be silently modified and executed as if the original version had been approved.
- External portal users can access only explicitly shared records and actions.
- Revoked or expired memberships and portal grants are denied promptly.
- All sensitive membership, permission, HR, approval, and external-access changes are auditable.

---
**End of addendum**
