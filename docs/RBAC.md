# ZenOps CMDB Role-Based Access Control (RBAC) Setup & Architecture Guide

This document defines the canonical RBAC model for ZenOps CMDB.

> **Architecture Note:** Frontend RBAC is UX-only. Real enforcement (API checks, DB RLS, SCIM, SSO) is implemented in the backend project; `policy.ts` is the contract.

---

## 1. Architectural Decisions (D1 – D4)

| Decision | Summary | Implementation |
| :--- | :--- | :--- |
| **D1 (#7)** | Auto-granted `ci_owner` / `service_owner` **keeps `ci.attest`** for owned CIs/services. `attestation_submitter_cannot_approve` stays active so owners can attest but never approve their own items. | `src/lib/rbac/policy.ts` (`resolveEffectiveRoles`), `src/lib/rbac/rules.ts` |
| **D2 (#9)** | Legacy alias `"Editor"` no longer maps to `data_steward`. Mapped to deprecated role **`legacy_editor`** (`ci.view`, `ci.edit`, `location.view` — no merge/retire/approve) with a `"Deprecated, migrate"` badge in `/settings/security/roles`. | `src/lib/rbac/roles.ts`, `src/app/settings/security/roles/page.tsx` |
| **D3 (#10)** | Removed `location.view` from **`executive`** so its effective grants match the hard policy filter (`dashboard.view` + `service.revenue.view` only). | `src/lib/rbac/roles.ts`, `src/lib/rbac/policy.ts` |
| **D4 (#15)** | **Intentional split**: **CMDB Administrator** holds `roles.define` (defines role blueprints & policies) while **CMDB Manager** holds `roles.assign` (grants roles to principals). Prevents single-person role creation + self-assignment. | `src/lib/rbac/roles.ts`, `/settings/security/matrix`, `docs/RBAC.md` |

---

## 2. Permission Catalog (`src/lib/rbac/permissions.ts`)

| Domain | Permission Keys |
| :--- | :--- |
| **CI Inventory** | `ci.view`, `ci.edit`, `ci.notes`, `ci.merge`, `ci.retire`, `ci.attest` |
| **Governance & Approvals** | `task.approve`, `rules.edit`, `rules.approve`, `attestation.manage`, `attestation.approve`, `attestation.view` |
| **Discovery & Telemetry** | `discovery.configure`, `staging.write` |
| **Security & Administration** | `roles.define`, `roles.assign`, `audit.view` |
| **Dashboards & Metadata** | `dashboard.view`, `location.view`, `service.revenue.view` |

---

## 3. System Roles, Scopes & Governance (`src/lib/rbac/roles.ts`)

System roles (`isSystem: true`) are baseline templates protected against direct editing in the UI and `saveCustomRole()`. Custom roles clone a system role into a new custom key with `owner`, `reviewDate`, and `nextReviewDue`.

| Role Key | Display Name | Granted Permissions | Scope Rule | Audit Scope |
| :--- | :--- | :--- | :--- | :--- |
| `cmdb_admin` | CMDB Administrator | `ci.view`, `ci.edit`, `ci.merge`, `ci.retire`, `discovery.configure`, `rules.edit`, `roles.define`, `audit.view`, `dashboard.view`, `location.view`, `service.revenue.view`, `attestation.manage`, `attestation.view` | Whole Tenant | Whole Tenant |
| `cmdb_manager` | CMDB Manager | `ci.view`, `ci.merge`, `ci.retire`, `task.approve`, `rules.approve`, `roles.assign`, `audit.view`, `dashboard.view`, `location.view`, `service.revenue.view`, `attestation.manage`, `attestation.approve`, `attestation.view` | Whole Tenant | Whole Tenant |
| `data_steward` | Data Steward | `ci.view`, `ci.edit`, `ci.merge`, `ci.retire`, `task.approve`, `dashboard.view`, `location.view`, `attestation.approve`, `attestation.view` | Whole Tenant (Production requires Four-Eyes) | — |
| `discovery_admin` | Discovery / Integration Admin | `ci.view`, `discovery.configure`, `audit.view`, `dashboard.view`, `location.view` | Connector Staging | Discovery / Connector Logs Only |
| `ci_owner` | CI Owner *(auto-grant / explicit)* | `ci.view`, `ci.edit`, `ci.attest`, `task.approve`, `location.view` | Owned by My Groups (`owner_group IN $user.groups` or `owner`) | Owned CIs Only |
| `service_owner` | Service Owner *(auto-grant / explicit)* | `ci.view`, `ci.edit` *(service fields allow-list only)*, `ci.attest`, `task.approve`, `service.revenue.view`, `location.view` | Service Scoped (`service IN $user.services`) | Owned Services Only |
| `support_group_manager` | Support Group Manager | `ci.view`, `ci.attest`, `location.view` | Owned by My Groups | Owned CIs Only |
| `service_desk_agent` | Service Desk Agent | `ci.view`, `location.view` | Whole Tenant | — |
| `change_manager` | Change Manager | `ci.view`, `audit.view`, `location.view` | Whole Tenant | Change / Relationship Logs Only |
| `problem_analyst` | Incident / Problem Analyst | `ci.view`, `ci.notes`, `location.view` | Whole Tenant | — |
| `auditor` | Auditor | `ci.view`, `audit.view`, `dashboard.view`, `location.view`, `service.revenue.view`, `attestation.view` | Whole Tenant (Read-Only) | Whole Tenant |
| `executive` | Executive / Report Viewer | `dashboard.view`, `service.revenue.view` | Whole Tenant | — |
| `legacy_editor` *(Deprecated)* | Legacy Editor | `ci.view`, `ci.edit`, `location.view` | Whole Tenant | — |
| `integration_service_account` | Integration Service Account | `staging.write` | Connector Scoped (1 account per connector) | — |
| `integration_reader_service_account` | Integration Reader Service Account | `ci.view` | Whole Tenant (Read-only, IP allow-listed) | — |
| `break_glass_admin` | Break-glass Administrator | All Permissions | Whole Tenant (triggers 24h SLA `pending_review` alert) | Whole Tenant |

### Service Owner Editable Field Allow-List (`SERVICE_OWNER_EDITABLE_FIELDS`)
`service_owner` `ci.edit` is constrained to service-level fields:
`serviceTier`, `businessCriticality`, `supportGroup`, `dependencies`, `relationships`, `description`, `businessOwner`, `technicalOwner`, `slaCommitment`, `revenuePerHour`, `rtoMinutes`, `rpoMinutes`.

---

## 4. Separation of Duties (SoD) Rules (`src/lib/rbac/rules.ts`)

1. **`admin_cannot_approve`**: Blocks `roles.define` / `CMDB Administrator` principals from `task.approve`, `rules.approve`, or `attestation.approve` (`SOD_VIOLATION_BLOCKED`).
2. **`four_eyes_for_production`**: Production `ci.merge` and `ci.retire` require a second approver (`task.approve`, same tenant, distinct from requester, non-admin).
3. **`discovery_admin_cannot_merge`**: Blocks `discovery_admin` from `ci.merge` and `ci.retire`.
4. **`service_account_cannot_login`**: Blocks non-human service accounts from `dashboard.view` interactive UI logins.
5. **`break_glass_alert`**: Emits a critical `break_glass_used` alert (`pending_review`, 24h SLA, reviewer must differ from break-glass actor).
6. **`rule_author_cannot_approve`**: Blocks a reconciliation rule author from approving their own rule.
7. **`attestation_submitter_cannot_approve`**: Blocks attestation submitters from approving their own Changed / Retire / Critical-CI submissions.

---

## 5. Auditability, Auth Hardening & Rollout Safety

- **Zero Render Spam**: UI hooks (`usePermission`) invoke `can(..., { audit: false })`. Mutations, mutation denials, role/policy changes, approvals, break-glass events, and sensitive reads (`audit.view`, `service.revenue.view`) are logged without cap in the mock audit store.
- **Scoped Audit & Pagination**: `AccessAuditService.queryLog()` applies `isAuditEntryVisibleToUser()` filtering and pagination (`page`, `pageSize`, `user`, `role`, `decision`, `from`, `to`).
- **Rollout Mode (`audit-only` vs `enforce`)**: Preserved in `policy.ts`; tenant boundary isolation (404 Not Found on cross-tenant access) is **always enforced** regardless of rollout mode.
- **Demo Accounts**: Seeded demo accounts and mock session helpers support UI role switching cleanly.
