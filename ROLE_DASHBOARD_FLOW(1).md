# Role-Based Access Control and Role-Based Dashboards Flow

This document describes role-based access control (RBAC), data scoping, routing, and the role-based dashboards in `zen-ops-cmdb` strictly as implemented in the source code.

---

## 1. All Roles and Demo Users

### 1.1 Canonical Roles (`ProfessionalRoleId`)
Defined in `src/types/auth.ts`, `src/lib/roles.ts` (`ROLES`), and `src/data/mockData.ts` (`ROLE_PERMISSIONS`, `ROLE_SCOPE`, `ROLE_AUDIT_SCOPE`, `ROLE_META`).

| Role ID | Label (`src/lib/roles.ts`) | `dashboard` Label (`src/lib/roles.ts`) | `view` Tag (`src/lib/roles.ts`) | `LEGACY_ROLE` Map (`src/lib/access.ts`) | Blurb (`src/lib/roles.ts`) |
| --- | --- | --- | --- | --- | --- |
| `cmdb_manager` | CMDB Manager | Team dashboard | `manager` | `manager` | Owns the CMDB: coverage, trust targets, quality work and the team behind it. |
| `cmdb_administrator` | CMDB Administrator | Organization dashboard | `admin` | `admin` | Runs the CMDB day to day: classes, rules, sources, settings and access. |
| `data_steward` | Data Steward | Team dashboard | `manager` | `manager` | Keeps records accurate and complete, and resolves duplicates and stale data. |
| `discovery_admin` | Discovery / Integration Admin | IT infrastructure dashboard | `it_admin` | `discovery` | Connects discovery sources, schedules scans, rotates credentials and reads the feed. |
| `ci_owner` | CI Owner | My workspace | `employee` | `employee` | Confirms and maintains the configuration items assigned to you. |
| `service_owner` | Service Owner | Team dashboard | `manager` | `manager` | Owns the business services, their CIs, criticality and revenue at risk. |
| `service_desk_agent` | Service Desk Agent | Support desk dashboard | `it_support` | `employee` | Uses the CMDB to triage tickets and see what a caller's service depends on. |
| `change_manager` | Change Manager | Team dashboard | `manager` | `manager` | Assesses change risk against dependencies, impact and ownership. |
| `incident_analyst` | Incident / Problem Analyst | Support desk dashboard | `it_support` | `employee` | Follows impact maps to find what broke, what depends on it and why. |
| `auditor` | Auditor | My workspace | `employee` | `employee` | Reads the evidence: attestations, health targets and the audit trail. |
| `executive_viewer` | Executive / Report Viewer | Organization dashboard | `admin` | `employee` | Watches overall health, trust and coverage without changing records. |

### 1.2 Legacy Role Aliases and Fallback Normalization
- **Legacy IDs (`LegacyRoleId`)**: `admin` → `cmdb_administrator`, `manager` → `cmdb_manager`, `employee` → `ci_owner`, `it_admin` → `discovery_admin`, `it_support` → `service_desk_agent`, `other` → `ci_owner` (`src/types/auth.ts`, `src/lib/roles.ts` `LEGACY_ROLE_IDS`).
- **`roleById(id)`**: Matches `ROLES` by `id`, then `LEGACY_ROLE_IDS[id || ""]`, and falls back to `ROLES[0]` (`cmdb_manager`) (`src/lib/roles.ts`).
- **`normalizeRoleId(id)`**: Returns `"ci_owner"` if `id` is falsy; otherwise returns `roleById(id).id` (`src/lib/roles.ts`).

### 1.3 Demo Personas (`PERSONAS` — used by "Demo: view as" switcher and store defaults)
Defined in `src/data/mockData.ts` (`PERSONAS`):

| Persona ID | Name | Email | Role | `personId` | `groups` | `services` | `company` | Title |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `u-maya` | Maya Chen | `maya.chen@zenops.example` | `cmdb_manager` | — | `[]` | `[]` | `all` | Leads the CMDB practice |
| `u-raj` | Raj Patel | `raj.patel@zenops.example` | `cmdb_administrator` | — | `[]` | `[]` | `all` | Runs the CMDB day to day |
| `u-lena` | Lena Ortiz | `lena.ortiz@zenops.example` | `data_steward` | — | `[]` | `[]` | `all` | Owns record quality |
| `u-tom` | Tom Becker | `tom.becker@zenops.example` | `discovery_admin` | — | `[]` | `[]` | `all` | Runs discovery and integrations |
| `u-priya` | Aisha Khan | `aisha.khan@zenops.example` | `ci_owner` | `p10` | `["Order Systems"]` | `[]` | `all` | Owns Order Systems CIs |
| `u-carlos` | Carlos Diaz | `carlos.diaz@zenops.example` | `service_owner` | — | `[]` | `["svc-portal"]` | `all` | Owns the Customer Web Portal |
| `u-dev` | Dev Sharma | `dev.sharma@zenops.example` | `service_desk_agent` | — | `[]` | `[]` | `all` | Front line service desk |
| `u-anita` | Anita Rao | `anita.rao@zenops.example` | `change_manager` | — | `[]` | `[]` | `all` | Chairs the change board |
| `u-sam` | Sam Lee | `sam.lee@zenops.example` | `incident_analyst` | — | `[]` | `[]` | `all` | Incident and problem analysis |
| `u-neha` | Neha Kapoor | `neha.kapoor@zenops.example` | `auditor` | — | `[]` | `[]` | `all` | Independent audit |
| `u-head` | IT Head | `it.head@zenops.example` | `executive_viewer` | — | `[]` | `[]` | `all` | Executive reporting |

- Default initial session/account/store fallback persona is `PERSONAS[0]` (`u-maya`, Maya Chen, `cmdb_manager`) (`src/lib/demoSession.ts`, `src/lib/account.ts`, `src/lib/cmdbStore.tsx`).

### 1.4 Seeded Login Demo Users (`DEMO_USERS`)
Defined in `src/mocks/users.ts` (`DEMO_USERS`), used by `signIn()` (`src/lib/demoAuth.ts`):

| Email | Full Name | Raw `role` | Normalized Role (`normalizeRoleId`) | Title | Department / Team | Location | Company |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `priya.menon@zendev.io` | Priya Menon | `admin` | `cmdb_administrator` | Head of IT Operations | IT / IT Operations | Bengaluru | ZenDev Software Technologies |
| `aarav.sharma@zendev.io` | Aarav Sharma | `manager` | `cmdb_manager` | Engineering Manager | Engineering / Platform Engineering | Bengaluru | SpaceZen LLC |
| `meera.iyer@zendev.io` | Meera Iyer | `employee` | `ci_owner` | Financial Analyst | Finance / Finance Operations | Chennai | Choose My Career |
| `rohan.gupta@zendev.io` | Rohan Gupta | `it_admin` | `discovery_admin` | IT Infrastructure Lead | IT / IT Infrastructure | Pune | ZenDev Software Technologies |
| `sara.khan@zendev.io` | Sara Khan | `it_support` | `service_desk_agent` | Service Desk Engineer | Support / Service Desk | Hyderabad | ZenDev Software Technologies |

- **Google demo button**: Uses `DEMO_GOOGLE_EMAIL = "priya.menon@zendev.io"` (`src/components/auth/parts.tsx`).
- **Any other email**: Resolved via `profileForEmail(email)` (`src/mocks/users.ts`) with `role: "employee"` (normalized to `ci_owner`), `full_name` derived from the email local-part, and `company.name: "ZenOps Demo Workspace"`.
- **Server-side / database user records**: Not in code (all auth and data are client-side in-memory / `localStorage` per `src/lib/demoSession.ts`, `src/lib/account.ts`, `src/lib/cmdbStore.tsx`, `src/mocks/users.ts`).

---

## 2. Permissions and Scope of Each Role

### 2.1 Permission Catalog (`PERMISSIONS`, `PERMISSION_CATEGORIES`, `ALIAS`, `ACTION_PERMISSIONS`)
- **Defined in `src/data/mockData.ts`** (`PERMISSIONS`, `PERMISSION_CATEGORIES`):
  - `dashboard.view` (Overview) — "See dashboards"
  - `ci.view` (CI data) — "View configuration items"
  - `ci.edit` (CI data) — "Edit configuration items"
  - `ci.notes` (CI data) — "Add notes and links"
  - `ci.merge` (CI data) — "Merge duplicate CIs"
  - `retire.review` (Governance) — "Review retirement Change"
  - `ci.retire` (CI data) — "Execute retirement"
  - `ci.attest` (CI data) — "Confirm attestations"
  - `task.approve` (Governance) — "Approve work"
  - `rules.approve` (Rules) — "Approve matching rules"
  - `rules.edit` (Rules) — "Edit matching rules"
  - `discovery.configure` (Discovery) — "Configure discovery"
  - `audit.view` (Audit) — "Read the audit trail"
  - `roles.manage` (Security) — Listed in `PERMISSION_CATEGORIES` and `SOD_RULES` (`src/data/mockData.ts`), not in `PERMISSIONS` and not assigned to any role in `ROLE_PERMISSIONS`.
- **Permission Aliases (`ALIAS` in `src/lib/access.ts`)**:
  - `"retire.execute"` → `"ci.retire"`
  - `"topology.view"` → `"ci.view"`
  - `"duplicates.review"` → `"ci.merge"`
  - `"staging.write"` → `"discovery.configure"`
  - `"work.view"` → `null` (always allowed when `persona` is present)
- **Action-to-Permission Mapping (`ACTION_PERMISSIONS` in `src/lib/access.ts`)**:
  - `addSource`, `triggerScan`, `rotateSecret`, `manageSource`, `stagingDecide` → `"discovery.configure"`
  - `applyFix`, `approveTask` → `"task.approve"`
  - `retireCi`, `retireExecute` → `"ci.retire"`
  - `retireRequest` → `"ci.edit"` (special-cased in `can()` for `ci_owner` vs `ci.retire`)
  - `addNote` → `"ci.notes"`
  - `mergeRecords` → `"ci.merge"`
  - `assignOwner` → `"ci.edit"`
  - `createCampaign`, `attest` → `"ci.attest"`
  - `publishRules` → `"rules.approve"`
  - `editRules` → `"rules.edit"`

### 2.2 Role Permission Matrix, Record Scope, and Audit Scope
Defined in `src/data/mockData.ts` (`ROLE_PERMISSIONS`, `ROLE_SCOPE`, `ROLE_AUDIT_SCOPE`), `src/lib/access.ts` (`holds`, `hasPermission`, `can`, `isRecordInUserScope`, `derivedOwnedServiceIds`), `src/lib/cmdbStore.tsx` (`base` and `scoped` memos), and `src/lib/auditScope.ts` (`auditEntryVisible`).

| Role | `ROLE_PERMISSIONS` (`src/data/mockData.ts`) | `ROLE_SCOPE` (`src/data/mockData.ts`) | `ROLE_AUDIT_SCOPE` (`src/data/mockData.ts`) | Records Visible in `state` (`src/lib/cmdbStore.tsx`, `src/lib/auditScope.ts`) |
| --- | --- | --- | --- | --- |
| `cmdb_manager` | `ci.view`, `ci.merge`, `retire.review`, `ci.retire`, `task.approve`, `rules.approve`, `audit.view`, `dashboard.view` | `company` ("Whole company") | `all` ("Every entry") | All CIs, services, relationships, tasks, retirements, approvals (non-retirement), sources, staging, rules, duplicates, campaigns, secrets, people, and all audit entries (subject to header company & scope filters). |
| `cmdb_administrator` | `ci.view`, `ci.edit`, `ci.merge`, `ci.retire`, `discovery.configure`, `rules.edit`, `audit.view`, `dashboard.view` | `company` ("Whole company") | `all` ("Every entry") | Same full company record visibility as `cmdb_manager`. Also `admin = true` in `useClockProfile` (`src/lib/TimezoneProvider.jsx`), allowing organization default time zone changes. |
| `data_steward` | `ci.view`, `ci.edit`, `ci.merge`, `retire.review`, `ci.retire`, `task.approve`, `dashboard.view` | `company` ("Whole company") | `none` ("No audit access") | All CIs, services, relationships, tasks, retirements, approvals, and store lists; audit trail page is blocked (`audit.view` absent) and `auditEntryVisible` returns `false`. |
| `discovery_admin` | `ci.view`, `discovery.configure`, `audit.view`, `dashboard.view` | `company` ("Whole company") | `connectors` ("Connector and discovery events") | All CIs, services, relationships, tasks, retirements, sources, staging, secrets; audit trail filtered to `entry.source === "Discovery" \|\| entry.group === "discovery" \|\| entry.sourceModule === "Discovery"`. |
| `ci_owner` | `ci.view`, `ci.edit`, `ci.attest`, `task.approve` | `own` ("CIs I own") | `none` ("No audit access") | Only CIs where `ci.ownerId === ownerPerson \|\| ci.ownerName === currentUser.name` (`ownerPerson` from `currentUser.personId` or `state.people` match by email/name); only services linked to those CIs; only relationships where both `from` and `to` are in those CIs; only tasks and retirements for those CIs. (Note: `approvals` in `base` filters only by company, not CI ownership.) No audit access. |
| `service_owner` | `ci.view`, `ci.edit`, `ci.attest`, `task.approve` | `services` ("My services only") | `none` ("No audit access") | Only services in `derivedOwnedServiceIds(currentUser, state.services)` (`currentUser.services` union services where `businessOwner.name` or `technicalOwner.name` equals `currentUser.name`); only CIs with `ci.serviceId` in those owned services; only relationships, tasks, and retirements within those CIs. No audit access. |
| `service_desk_agent` | `ci.view` | `company` ("Whole company · read-only") | `none` ("No audit access") | All company CIs, services, relationships, tasks, retirements (read-only). No audit access. |
| `change_manager` | `ci.view`, `retire.review`, `audit.view` | `company` ("Whole company · change records") | `governance` ("Change-related records") | All company CIs, services, relationships, tasks, retirements; audit trail filtered to `group` in `["lifecycle", "governance"]`, `sourceModule === "Retirement"`, or truthy `changeRecordId`. |
| `incident_analyst` | `ci.view`, `ci.notes` | `company` ("Whole company · read-only") | `none` ("No audit access") | All company CIs, services, relationships, tasks, retirements; can add CI notes (`ci.notes`). No audit access. |
| `auditor` | `ci.view`, `audit.view`, `dashboard.view` | `company` ("Whole company · read-only") | `all` ("Every entry") | All company CIs, services, relationships, tasks, retirements, and all audit entries (read-only). |
| `executive_viewer` | `dashboard.view` | `summary` ("Dashboards and metrics only") | `none` ("No audit access") | `isRecordInUserScope` returns `false` (`src/lib/access.ts`). Store `base` retains all company CIs/services/tasks/relationships so aggregate metrics compute, while `canOpen()` restricts navigation strictly to `/` and `/dashboard`, `AppShell` renders `RoleConsole` on `/`, `TopBar` hides search/region/notifications, and `HealthDashboardPage` disables CI/task/service/discovery/people drill-downs when `!allow("ci.view")`. |

### 2.3 Hardcoded RBAC Rules, Overrides, and Unused/Partial Definitions
- **CMDB Administrator Separation of Duties (`src/lib/access.ts`)**: `holds()` returns `false` for `task.approve` when `persona.role === "cmdb_administrator"`. `can()` explicitly blocks `cmdb_administrator` on `"task.approve"`, `"approveTask"`, and `"applyFix"` with hint `"CMDB Administrators cannot approve data tasks."`.
- **CI Owner Retirement Rules (`src/lib/access.ts`, `src/lib/retirementAccess.ts`, `src/lib/retirementRules.js`)**:
  - `can(user, "retireRequest", record)`: for `ci_owner`, requires `ci.edit` and `isRecordInUserScope`; for all other roles, requires `ci.retire` and `isRecordInUserScope`.
  - `can(user, "retireExecute" | "retireCi" | "ci.retire")`: explicitly denied for `ci_owner` with hint `"CI Owners may request retirement only; a Manager, Administrator, or Data Steward completes it."`.
  - `mayReview(user, ci)` (`src/lib/retirementRules.js`): Production CIs can only be reviewed (`RETIRE_DECIDE`) by `change_manager`. Second approval (`RETIRE_SECOND_APPROVE`) requires `task.approve`, `independentReviewer`, and `can(persona, "task.approve", ci)`. Cancellation (`canCancel`) is blocked for `executive_viewer` and allowed only for `cmdb_manager` or the requester.
- **Production Merge Two-Person Rule (`src/lib/access.ts`, `src/lib/cmdbStore.tsx`)**: `MERGE_CIS` and `can(..., "mergeRecords", ...)` on Production CIs require `secondApprover !== user.name`, an approver holding `ci.merge`, and an existing approval item in `Awaiting second approver` status.
- **Impact Map Scope (`src/lib/impactAccess.ts`)**: `canOpenImpact` requires `ci.view`; `impactMode(persona)` returns `"summary"` if `scopeFor(persona.role).key === "summary"`, else `"full"`; `canManageRelationships` requires `ci.edit`; `canOpenCiRecords` requires `ci.view`.
- **Additional `groups` scope branch (`src/lib/cmdbStore.tsx`)**: `base` includes `else if (roleScope === "groups")` filtering by `currentUser.groups.includes(ci.supportGroup)`, though no role in `ROLE_SCOPE` uses `key: "groups"`.
- **Additional `auditEntryVisible` cases (`src/lib/auditScope.ts`)**: Implements `"own-actions"`, `"own-cis"`, `"own-services"`, though no role in `ROLE_AUDIT_SCOPE` uses those keys.
- **`SECURITY_READERS` (`src/data/mockData.ts`)**: Defined as `["cmdb_manager", "auditor"]` with a comment referencing a Security & access page; no `/security` route or component reading `SECURITY_READERS` exists in the codebase (**Not in code**).
- **Company & Header Scope Filtering (`src/lib/cmdbStore.tsx`, `src/lib/scope.ts`)**: On top of role scope, `base` filters `cis`, `services`, and `approvals` by the selected `CompanyMenu` company (`All companies` by default), and `scoped` filters `cis`, `services`, `retirements`, and `tasks` by active header `scopeFilter` (`environment`, `region`, `localZone`, `site`, `rack`). `UNSCOPED_ROUTES` is exported as `["/reconciliation", "/profile", "/audit"]` in `src/data/scopeData.ts`.

---

## 3. Flow: Login or Role Switch → Permission Check → Which Dashboard Opens

### 3.1 Initial Load & Auth Gate
1. **Session & Account Hydration (`src/components/providers/AppProviders.tsx`, `src/lib/sessionProvider.tsx`, `src/lib/demoSession.ts`, `src/lib/account.ts`)**:
   - `AppProviders` wraps the app with `ThemeProvider`, `SessionProvider`, `AppProvider`, `CmdbProvider`, `AttestationProvider`, and `Toaster`.
   - `SessionProvider` runs `hydrateSession()` (reads `localStorage["zenops-session-v1"]`) and `hydrateAccount()` (reads `localStorage["zenops-account-v1"]`) in `useEffect` and returns `null` until the first `requestAnimationFrame` completes.
   - If `localStorage["zenops-session-v1"]` is empty or `{ signedOut: true }`, `session` is `null`.
2. **Auth Guard (`src/app/(dashboard)/layout.tsx`, `src/components/auth/AuthGate.tsx`)**:
   - Every dashboard route under `src/app/(dashboard)/` renders inside `AuthGate` → `AppShell`.
   - If `!session`, `AuthGate` redirects via `router.replace("/login")` and renders `"Opening your workspace..."`.
   - If `session.needs_onboarding && !hasOnboarded()`, `AuthGate` redirects via `router.replace("/onboarding")` and renders `"Opening your workspace..."`.

### 3.2 Login Flow (`src/app/(auth)/login/page.tsx`, `src/components/auth/LoginPage.tsx`, `src/components/auth/parts.tsx`, `src/lib/demoAuth.ts`)
1. Submitting the email/password form on `/login` calls `signIn(email, "/dashboard")` (`LoginPage.tsx` passes `"/dashboard"` literally, ignoring `returnTo` on submit; `GoogleButton` in `LoginPage.tsx` also passes `returnTo="/dashboard"` with `DEMO_GOOGLE_EMAIL = "priya.menon@zendev.io"`).
2. `signIn(email, returnTo)` calls `resolvePersonaForEmail(clean)`:
   - Matches `PERSONAS` by email (case-insensitive) → uses that persona's role.
   - Else if `stored = getAccount()` matches `email` → uses `PERSONAS.find(p => p.role === normalizeRoleId(stored.role))` or builds persona with `normalizeRoleId(stored.role)`.
   - Else if `findDemoUser(clean)` (`DEMO_USERS`) matches → builds persona with `normalizeRoleId(seeded.role)`.
   - Else uses `profileForEmail(clean)` (`role: "employee"` → `ci_owner`).
3. Calls `saveAccount(...)` and `startSession(..., { role: persona.role })` (`needs_onboarding: false`).
4. Calls `afterAuthPath(returnTo)` (`src/lib/account.ts`), which returns `returnTo && returnTo !== "/" ? returnTo : "/dashboard"`, and `goToAuthPath(router, path)` navigates via `router.replace(path || "/dashboard")`.
   - **Result**: Logging in always lands on **`/dashboard`** (except on `/register` where `GoogleButton` receives `returnTo` from `?returnTo=`).

### 3.3 Registration & Onboarding Flow (`src/components/auth/RegisterPage.tsx`, `src/components/onboarding/OnboardingGate.tsx`, `src/components/onboarding/OnboardingFlow.tsx`)
1. Submitting `/register` advances to the 6-digit OTP step; submitting any 6 characters calls `clearAccount()`, `startSession(email, undefined, { needsOnboarding: true })` (defaulting `role` to `"ci_owner"`), and `router.replace("/onboarding")`.
2. Submitting `/onboarding` (`OnboardingFlow`) resolves `assignedRole = normalizeRoleId(existing?.role || session?.role || "ci_owner")`, calls `saveAccount(...)`, and navigates via `router.push("/dashboard")`.

### 3.4 Role Switch Flow (`src/components/shell/PersonaSwitcher.tsx`, `src/components/shell/topbar/ViewAsList.tsx`, `src/lib/cmdbStore.tsx`)
1. The user selects any of the 11 `PERSONAS` from **Demo: view as** in the TopBar (`PersonaSwitcher`) or inside `AccountMenu` (`ViewAsList`).
2. `choose(persona)` calls `setPersona(persona)` (`src/lib/cmdbStore.tsx`), which:
   - Normalizes role via `normalizeRoleId(persona.role)`.
   - Updates session (`syncSessionIdentity`) and account (`saveAccount`) in memory + `localStorage`.
   - Dispatches `SET_PERSONA` via `act(...)`, updating `state.currentUser` and showing a Flashbar toast (`"Viewing as <name> · <role>. Menus, buttons and data follow the role."`) with an Undo button.
3. `choose(persona)` checks `if (!canOpen(persona, pathname)) router.replace(homeFor(persona))`:
   - `homeFor(persona)` (`src/lib/access.ts`) checks `["/dashboard", "/my-work", "/profile"].find((path) => canOpen(persona, path)) || "/dashboard"`, which always resolves to **`/dashboard`**.
   - If `canOpen(persona, pathname)` is `true` (e.g., already on `/dashboard` or `/` for roles with `dashboard.view`), the user stays on `pathname` and the view re-renders immediately for the new role.
   - Note: `CmdbProvider` also exports `setRole(role)` (`src/lib/cmdbStore.tsx`), which dispatches `SET_ROLE`, but no UI component calls `setRole`.

### 3.5 Permission Check & Dashboard Selection (`src/components/shell/AppShell.tsx`, `src/components/shell/AccessGuard.tsx`, `src/components/dashboards/RoleDashboard.tsx`)
1. `CmdbProvider` syncs `session` → `state.currentUser` via `SYNC_SESSION_USER` (`src/lib/cmdbStore.tsx`). While `AppShell` detects a mismatch between `currentUser` and `session`, it renders `"Opening your workspace..."`.
2. `AppShell` and `AccessGuard` compute `blocked = pathname !== "/403" && !canOpen(currentUser, pathname)`.
   - `canOpen(persona, pathname)` (`src/lib/access.ts`):
     - If `persona?.role === "executive_viewer"`, returns `pathname === "/" || pathname === "/dashboard"`.
     - Otherwise looks up `permission = permissionForPath(pathname)` from `ROUTE_REGISTRY` / `MATCH_PREFIXES` (`src/lib/routes.ts`) and returns `!permission || hasPermission(persona, permission)`.
3. **Which dashboard opens**:
   - **On `/dashboard` (`src/app/(dashboard)/dashboard/page.tsx` → `RoleDashboard` in `src/components/dashboards/RoleDashboard.tsx`)**:
     - `cmdb_manager` → `<ManagerConsole />` (`src/components/dashboards/manager/ManagerConsole.tsx`)
     - `cmdb_administrator` → `<AdminConsole />` (`src/components/dashboards/admin/AdminConsole.tsx`)
     - `ci_owner` → `<OwnerWorkspace />` (`src/components/dashboard/owner/OwnerWorkspace.tsx`)
     - `data_steward`, `discovery_admin`, `service_owner`, `service_desk_agent`, `change_manager`, `incident_analyst`, `auditor`, `executive_viewer` → `<RoleConsole />` (`src/components/dashboards/RoleConsole.tsx`), which selects `byRole[currentUser.role] || byRole.executive_viewer`.
     - (Note: `RoleConsole.tsx` also defines `byRole.cmdb_manager` and `byRole.ci_owner` entries, which are bypassed by `RoleDashboard.tsx`.)
   - **On `/` (`src/app/(dashboard)/page.tsx` → `HealthDashboardPage` via `AppShell.tsx`)**:
     - `cmdb_manager`, `cmdb_administrator`, `data_steward`, `discovery_admin`, `auditor` (all hold `dashboard.view`) → `<HealthDashboardPage />` (`src/components/dashboard/HealthDashboardPage.tsx`).
     - `executive_viewer` → `AppShell.tsx` explicitly overrides `/` with `<RoleConsole />` (`{currentUser.role === "executive_viewer" && pathname === "/" ? <RoleConsole /> : children}`).
     - `ci_owner`, `service_owner`, `service_desk_agent`, `change_manager`, `incident_analyst` (lack `dashboard.view`) → **Blocked**; redirected to `/403?from=%2F&perm=dashboard.view`.

---

## 4 & 5. Role-Based Dashboards: Widgets, Data, Filtering, Calculations, and Click Targets

All dashboard items below are listed in **exact top-to-bottom, left-to-right screen order** as rendered inside `AppShell` (`src/components/shell/AppShell.tsx`).

### 4.1 Shared Top Chrome (`TopBar`, `SideNav`, `MobileNav` — `src/components/shell/`)
Rendered around every dashboard page:
- **TopBar (`src/components/shell/TopBar.tsx`)**:
  - Mobile menu button (`<Menu>`) → opens `MobileNav`/`SideNav` drawer.
  - Brand logo (`ZenOps Service management platform`) → links to `/`.
  - Search bar (`Search CIs, pages, owners…` `⌘K`) → hidden when `currentUser.role === "executive_viewer"`; opens `CommandPalette` (`src/components/shell/CommandPalette.tsx`).
  - `CompanyMenu` (`src/components/shell/topbar/CompanyMenu.tsx`) → filters `base.cis`, `base.services`, and `base.approvals` (`All companies`, `Choose My Career`, `SpaceZen LLC`, `ZenDev Software Technologies`).
  - `PersonaSwitcher` (`Demo: view as`) → switches active persona across `PERSONAS`.
  - `EnvironmentMenu` (`src/components/shell/scope/EnvironmentMenu.tsx`) → filters `scoped.cis` by `Production`, `Staging`, `Test`, `Dev`, `QA`, `DR`, showing CI counts per environment from `base.cis`.
  - `RegionMenu` (`src/components/shell/scope/RegionMenu.tsx`) → hidden when `currentUser.role === "executive_viewer"`; filters `scoped.cis` by `site`, `rack`, `region`, `localZone`.
  - `TimeZoneMenu` (`src/components/shell/scope/ClockSelector.jsx`), `CurrencyMenu` (`src/components/shell/scope/CurrencyMenu.tsx`), `DisplaySettings` (mobile/tablet popover containing Time zone, Currency, and Theme; only `cmdb_administrator` sees `"Organization default time zone"`), `ThemeToggle` (`src/components/shell/topbar/ThemeToggle.tsx`).
  - `NotificationsMenu` (`src/components/shell/topbar/NotificationsMenu.tsx`) → hidden when `currentUser.role === "executive_viewer"`; displays unread count from `buildNotifications(scoped, currentUser)`.
  - `AccountMenu` (`src/components/shell/topbar/AccountMenu.tsx`) → shows name, email, role, scope, `ViewAsList` search/persona switcher, `My dashboard` (`/dashboard`), and (when `role !== "executive_viewer"`) `My profile` (`/profile`), `Replay the dashboard tour` (`startTour("dashboard")`), `Attestation` (`/attestation`), plus `Sign out` (`endSession()` → `/login`).

---

### 4.2 CMDB Manager Dashboard (`/dashboard` — `ManagerConsole`)
File: `src/components/dashboards/manager/ManagerConsole.tsx` (opened by `cmdb_manager` on `/dashboard`).

1. **Header (`PageHeader`, `src/components/shell/PageHeader.tsx`)**:
   - Breadcrumbs: `Overview > My dashboard`.
   - Title: `Manager console`.
   - Description: `"Trust across the estate, the services that are short of target, and the decisions only you can take."`
   - Meta chips (`ChipRow`): Role (`CMDB Manager`), Scope (`Whole company`), Zone (`state.zone`), `"Demo data"`.
   - Right-side controls: `TimeZoneMenu` (`live`), `"Explain this page"` button → opens `HelpPanel` (`src/components/help/HelpPanel.tsx`).
2. **Row 1 KPI Cards (`ManagerKpis`, `src/components/dashboards/manager/ManagerKpis.tsx`)** — 4 non-clickable `<article>` cards (`to` is not passed):
   1. **Overall CMDB Trust**:
      - Data: SVG `TrustRing` showing `model.avgTrust` `/100`, target tick at `TRUST_TARGET` (`70`), status `Pill` (`bandOf(avgTrust).label`), text `"Target 70 · weighted across every CI in the company"`.
      - Calculation (`src/lib/cmdbDerive.ts` `modelFor`): Mean of `trustScore` across `activeCis` (`!["Retired", "Disposed"].includes(ci.lifecycle)` in `scoped.cis`), rounded.
      - Click: None (static card).
   2. **Services Below Target**:
      - Data: `model.belowTarget.length` `"of {services.length} services"`, pill `"Needs attention"` (warning) or `"All above target"` (success), subtitle `"Below the trust target of 70"`.
      - Calculation: Count of `services` (from `serviceRows(scoped)`) with `trustScore < 70`.
      - Click: None (static card).
   3. **Pending Rule Approvals**:
      - Data: `rulesPending` `"matching rules"`, pill `"Awaiting approval"` (warning) or `"Nothing pending"` (success), subtitle `"Not active until a manager publishes them"`.
      - Calculation: `state.rules.filter(r => r.status !== "Active").length` (unfiltered by `base`/`scoped` in store).
      - Click: None (static card).
   4. **Pending Approvals**:
      - Data: `approvalsPending + awaitingSecond` `"decisions open"`, pill `"Pending"` (blue) or `"Queue clear"` (success), subtitle `"{awaitingSecond} need a second approver"`.
      - Calculation: From `scoped.approvals`, sum of `status === "Pending"` + `status === "Awaiting second approver"`.
      - Click: None (static card).
3. **Row 2 KPI Cards (`ManagerKpisExtra`, `src/components/dashboards/manager/ManagerKpisExtra.tsx`)** — 4 clickable `<Link>` cards:
   1. **Open Quality Tasks**: `model.summary.open` `"tasks"`, pill `"{overdue} overdue"` or `"None overdue"`. Filtered/calculated from `scoped.tasks` where status is in `["pending", "approved", "snoozed"]`. Click → `/data-quality`.
   2. **Stale**: `model.kpis.find(k => k.key === "stale")?.value || 0` `"CIs"`, pill `"Not recently synced"` or `"All fresh"`. Calculation: `staleCis(scoped.cis).length` (active CIs with `lastSeenDays > PART_C_STALE_DAYS[classKey] || 30`). Click → `/data-quality`.
   3. **Owner Coverage**: `model.coverage.find(c => c.label === "Owner coverage")?.value || 0` `"% named owner"`, pill `"{unownedCis} unowned"` or `"Every record owned"` (`model.cis.filter(ci => !ci.ownerId).length`). Click → `/people`.
   4. **Discovery Sources**: `sources.healthy` `"of {sources.rows.length} healthy"`, pill `"{sources.failed} failing"` or `"All reporting"`. Derived from `sourceSummary(scoped)` (`src/lib/cmdbDerive.ts`). Click → `/discovery`.
4. **Attention Required Card (`AttentionRequired`, `src/components/dashboards/manager/AttentionRequired.tsx`)**:
   - Header: `"Attention Required"`, right badge `"{items.length} open"`.
   - Data & Calculation (`ManagerConsole.tsx`): Combines `services.filter(s => s.band.key === "critical")` (priority `Critical`, link `/services`), `model.priorityTasks.slice(0, 3)` (priority from `SEVERITY_LEVELS[t.severity].label`, link `/data-quality`), static approvals summary row (`"{approvalsPending + awaitingSecond} approvals are waiting"`, priority `High`, link `/approvals`), and static rules summary row (`"{rulesPending} matching rules are not active"`, priority `Medium`, link `/reconciliation`); sorted by `PRIORITY_ORDER` (`Critical: 0`, `High: 1`, `Medium: 2`, `Low: 3`) and sliced to 6 items.
   - Click: Each row links to its `to` route (`/services`, `/data-quality`, `/approvals`, or `/reconciliation`).
5. **Middle 2-Column Grid**:
   - Left (`ServiceHealthOverview`, `src/components/dashboards/manager/ServiceHealthOverview.tsx`):
     - Header: `"Service Health Overview"`, description `"{belowTarget} of {serviceTotal} services sit below the trust target of 70. Lowest first."`, action link `"Open targets"` → `/governance/targets`.
     - Data & Calculation: Lowest 3 services (`[...services].sort((a, b) => a.trustScore - b.trustScore).slice(0, 3)`), showing `service.name`, `band` pill, `Tier {tier} · {businessOwner.team}`, `{trustScore} / 70`, gap text, and horizontal bar with target marker at `70%`.
     - Click: Service name links to `/services/[serviceId]` (`linkToService`).
   - Right (`PendingDecisions`, `src/components/dashboards/manager/PendingDecisions.tsx`):
     - Header: `"Pending Decisions & Approvals"`, action link `"Open approvals"` → `/approvals`.
     - Rows (all clickable links):
       1. `Quality Task Approvals`: `state.tasks.filter(t => t.status === "pending").length`, status `"Awaiting review"` / `"Clear"` → `/approvals`.
       2. `Rule Approvals`: `rulesPending`, status `"Not active"` / `"Clear"` → `/reconciliation`.
       3. `Second Approver Queue`: `awaitingSecond`, status `"Needs second approver"` / `"Clear"` → `/approvals`.
6. **Analytics 2-Column Grid**:
   - Left (`TrustDistribution`, `src/components/dashboards/manager/TrustDistribution.tsx`):
     - Header: `"Trust Distribution"`, action link `"Open CIs"` → `/ci`.
     - Chart/List: Stacked horizontal bar + 3 band rows (`Healthy` 80–100, `At risk` 60–79, `Critical` 0–59) from `model.bands` (`activeCis` counts and percentages). Hovering/focusing a segment or row renders `ChartTooltip` with band count, percentage, estate average, and delta vs `70`.
     - Click: Non-clickable (`tabIndex={0}` hover/focus only).
   - Right (`QualityBySeverity`, `src/components/dashboards/manager/QualityBySeverity.tsx`):
     - Header: `"Quality Queue by Severity"`, description `"{open} open tasks · {overdue} past their due date. Critical first."`, action link `"Open queue"` → `/data-quality`.
     - Chart: 4 horizontal bars (`critical`, `high`, `medium`, `low`) counting `state.tasks` with status in `ACTIVE_TASK_STATUSES` (`["pending", "approved", "snoozed"]`), scaled relative to `max(1, ...counts)`. Hover/focus opens `ChartTooltip` showing open tasks, share %, and past-due count (`taskOverdueDays(task) > 0`).
     - Click: Non-clickable rows (`tabIndex={0}` hover/focus only).
7. **Coverage Card (`CoveragePanel`, `src/components/dashboards/manager/CoveragePanel.tsx`)**:
   - Header: `"Coverage"`.
   - Data & Calculation: 5 cards from `model.coverage` (`Owner coverage`, `Relationship coverage`, `Source coverage`, `Attestation coverage`, `Service tag coverage`) with percentage bar and `90%` benchmark tick (`BENCHMARK = 90`). Note: `modelFor` uses `cis` (all `scoped.cis`, including retired) for these percentages, and `"Source coverage"` uses `discovery.healthy / discovery.rows.length`. Hover/focus opens `ChartTooltip` showing value, benchmark `90%`, gap, and explanatory note.
   - Click: Non-clickable cards (`tabIndex={0}` hover/focus only; does not use `measure.to`).
8. **CMDB Trust Trend Card (`TrustTrendCard`, `src/components/dashboards/manager/TrustTrendCard.tsx`)**:
   - Header: `"CMDB Trust Trend"`, range toggle buttons: `7 Days`, `30 Days` (default), `90 Days`, `Custom Range`.
   - Stat strip (4 cells): `Current` (`points.at(-1)`), `Started` (`points[0]` + window delta), `30-day improvement` (`full.at(-1) - full.at(-31)`), `Target` (`70` + delta).
   - Conditional custom date inputs (`From`, `To`) when `range === "custom"`.
   - Chart (`src/components/charts/TrustTrendChart.tsx`): Interactive SVG area/line chart reading `state.trend[90]` (falling back to `TRENDS[90]`) with its last point replaced by `model.avgTrust`. Supports pointer move/down and `ArrowLeft`/`ArrowRight`/`Escape` keyboard navigation, showing `ChartTooltip` per day.
   - Click: Range buttons change displayed slice; chart interaction updates tooltip.

---

### 4.3 CMDB Administrator Dashboard (`/dashboard` — `AdminConsole`)
File: `src/components/dashboards/admin/AdminConsole.tsx` (opened by `cmdb_administrator` on `/dashboard`).

1. **Header (`PageHeader`)**:
   - Breadcrumbs: `Overview > My dashboard`.
   - Title: `"CMDB Administrator workspace"`.
   - Description: `"Discovery ingestion, reconciliation rule authoring and inventory operations."`
   - Meta `Pill`s: `CMDB Administrator`, `Whole company`, `state.zone`, `Demo data`.
   - Controls: `TimeZoneMenu`, `"Explain this page"` button.
2. **KPI Tiles (`SummaryTile` x 4, `AdminConsole.tsx`)** — all 4 clickable `<Link>` tiles:
   1. **Staging inbox**: `state.staging.filter(r => !r.decision && r.status === "Needs review").length`, sub `"Ingested records awaiting triage"`, badge `Whole company`, click → `/discovery/staging`.
   2. **Active matching rules**: `state.rules.filter(r => r.status === "Active").length`, sub `"{total - active} draft rules"`, click → `/reconciliation`.
   3. **Open quality tasks**: `state.tasks.filter(t => t.status === "pending").length`, sub `"Steward & owner approval queue"`, click → `/data-quality`. (Note: counts only `"pending"`, unlike `model.summary.open` which includes `"approved"` and `"snoozed"`.)
   4. **Discovery sources**: `sources.rows.length`, sub `"{sources.failed} failing"`, badge `Whole company`, click → `/discovery`.
3. **Attention Required Card (`AdminAttention`, `src/components/dashboards/admin/AdminAttention.tsx` & `AdminAttentionDetail.tsx`)**:
   - Header: `"Attention required"`, right label `"{items.length} open · whole company"`.
   - Filter buttons: `All`, `Critical`, `Warning` (each shows count).
   - Data & Calculation (`AdminConsole.tsx`):
     - Failed discovery sources (`sources.rows.filter(r => r.health.key === "failed")`), rank `0`, severity `"critical"`, status `"Source failed"`, action `"Run scan now"` (`RUN_SOURCE`, permission `discovery.configure`).
     - Expiring secrets (`state.secrets.filter(s => s.expiresInDays <= 30)`), rank `1` (`<= 14d`, `"critical"`) or `2` (`> 14d`, `"warning"`), status `"Secret expiring"`, action `"Rotate now"` (`ROTATE_SECRET`, permission `discovery.configure`).
     - Sorted by `rank` ascending.
   - Click behavior: Clicking any row opens the `AdminAttentionDetail` slide-over drawer (`DrawerShell`) with `"Why this is here"`, `"Details"`, optional `"Time remaining"`, optional `"Reported errors"`, `"Open discovery"` link → `/discovery`, and footer action button (`"Run scan now"` / `"Rotate now"`), which opens a confirmation `Modal` and dispatches `act(type, payload, flash)` when confirmed.
4. **Middle 2-Column Panel Grid (`AdminConsole.tsx`)**:
   - Left (`Reconciliation & governance`): CTA `"Open reconciliation"` → `/reconciliation`. 3 clickable rows:
     1. `Active matching rules`: `activeRules` → `/reconciliation`
     2. `Open quality tasks`: `openTasks` (`status === "pending"`) → `/data-quality`
     3. `Attestation campaigns`: `state.campaigns.length` → `/attestation`
   - Right (`Discovery configuration`): CTA `"Open discovery"` → `/discovery`. 3 clickable rows:
     1. `Healthy sources`: `"{sources.healthy} of {sources.rows.length}"` → `/discovery`
     2. `Expiring credentials`: `expiringSecrets.length` → `/discovery`
     3. `Records in staging`: `stagedRecords` → `/discovery/staging`
5. **Bottom 2-Column Grid**:
   - Left (`AdminSourceHealth`, `src/components/dashboards/admin/AdminSourceHealth.tsx`):
     - Header: `"Source health"`, toggle button `"Show as table"` / `"Show as chart"`.
     - Data: Groups `sources.rows` across `["healthy", "late", "failed", "paused", "maintenance", "planned"]` (`SOURCE_STATE`). Chart mode shows a proportional stacked bar + 6 status rows with count and `%`; table mode shows Status / Sources / Share + Total row.
     - Click: Only the chart/table toggle button is clickable.
   - Right (`AdminRecentAudit`, `src/components/dashboards/admin/AdminRecentAudit.tsx`):
     - Header: `"Recent audit entries"`, CTA `"Open audit trail"` → `/audit`.
     - Data: Top 5 entries from `[...state.audit].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 5)` showing action, `"Risky"` pill if `entry.risky`, actor, source, and `bothZones(entry.at, zone)`.
     - Click: Every entry links to `/audit`.

---

### 4.4 CI Owner Dashboard (`/dashboard` — `OwnerWorkspace`)
Files: `src/components/dashboard/owner/OwnerWorkspace.tsx`, `src/lib/ownerWorkspace.ts` (`buildOwnerData`), and `src/components/dashboard/owner/*`. Opened by `ci_owner` on `/dashboard`.

Data source: `buildOwnerData(state, model)` reads `model.cis` (already filtered to `ci_owner`'s `"own"` scope in `cmdbStore.tsx`) plus `state.tasks`, `state.campaigns`, `state.attestations`, `state.relationships`, `state.services`, and `CI_EVENT_SEED` (`src/data/mockData.ts`) filtered to `ids = new Set(cis.map(c => c.id))`.

1. **Header (`OwnerHeader`, `src/components/dashboard/owner/OwnerHeader.tsx`)**:
   - Breadcrumbs: `Dashboards > My CI workspace`. Title: `"My CI workspace"`. Description greets first name.
   - Meta chips: `CI Owner`, `scope.label` (`CIs I own`), company name, scope summary text, live clock.
   - Button: `Refresh` → calls `window.location.reload()`.
2. **KPI Grid (`OwnerKpis`, `src/components/dashboard/owner/OwnerKpis.tsx`)** — 6 clickable `<button>` tiles (smooth-scroll to section IDs):
   1. `My configuration items`: `data.cis.length`, sub `"{services} business services · {classes} classes"`, scroll → `#portfolio`.
   2. `Healthy CIs`: `data.healthy / {data.cis.length}`, sub `"{pct}% of my scope at trust 80+"`, scroll → `#analytics`.
   3. `Requiring attention`: `data.warning + data.critical`, sub `"{critical} critical · {warning} at risk"`, scroll → `#lowest-trust`.
   4. `Attestation pending`: `data.pendingAttestation.length` (rows in `attestationRows` with status `"Pending"` or `"Overdue"`), sub `"{overdueAttest} overdue"` / `"Nothing overdue"`, scroll → `#attestation`.
   5. `My open tasks`: `data.openTasks.length` (`state.tasks` for `ids` with status in `ACTIVE_TASK_STATUSES`), sub `"{overdueTasks} overdue"` / `"Nothing overdue"`, scroll → `#quality`.
   6. `My trust score`: `data.trustScore / 100` (`model.avgTrust` across owned active CIs), sub `"{bandLabel} · target 70"`, scroll → `#analytics`.
3. **My CI Portfolio (`OwnerPortfolio` & `PortfolioTable` — `src/components/dashboard/owner/OwnerPortfolio.tsx`, `PortfolioTable.tsx`, `#portfolio`)**:
   - Collapsible `Section` (`ChevronDown` toggle button), header count `"{sorted.length} of {rows.length}"`.
   - Controls: Search input (matches `name` or `id`), 6 `<select>` dropdowns (`Class`, `Environment`, `Region`, `Operational status`, `Lifecycle`, `Trust`), conditional `Clear` button (when any filter or non-`"all"` segment is active), and 6 segment pill buttons (`All my CIs`, `Healthy`, `Warning`, `Critical`, `Stale`, `Pending verification`) with live counts.
   - Table (`PortfolioTable`): Sortable on `Trust`, `Last discovered`, `Last updated` (default `trustScore` asc); 12 columns; pagination (`Rows`: `10`/`25`/`50`, `Previous`, `Next`).
   - Clicks: Clicking a table row opens `CiDrawer` (`OwnerWorkspace.tsx`); `"Open"` link → `/ci/[ciId]`; `"Edit"` button/link (shown only when `allow("ci.edit")` is `true`) → `/ci/[ciId]`.
4. **CI Health & Analytics (`OwnerAnalytics` — `src/components/dashboard/owner/OwnerAnalytics.tsx`, `#analytics`)**:
   - Collapsible `Section`.
   - Sub-widget 1: `Health distribution` SVG `Donut` (`Healthy` 80+, `At risk` 60–79, `Critical` <60) + `Legend`.
   - Sub-widget 2: `Trust score overview` — 2 `Metric` tiles (`Weighted trust`, `Target 70 · {belowTarget} CIs below target`) + `Bars` (`High · 80–100`, `Medium · 60–79`, `Low · below 60`).
   - Sub-widget 3: `Data quality breakdown` — 6 `Metric` tiles (`Missing ownership`, `Stale records`, `Duplicate suspects`, `Conflicting attributes`, `Orphan records`, `Missing mandatory attributes` where `components.identity < 100`).
   - Sub-widget 4: `Workspace trust trend` — toggle button `"Show as table"` / `"Show as chart"`, showing last 10 points of `state.trend[30]` as SVG `Sparkline` or `TrendTable` (explicitly annotated as whole-workspace, unfiltered to CI scope).
   - Clicks: Only the section collapse button and chart/table toggle button are clickable.
5. **Attestation Center (`OwnerAttestation` — `src/components/dashboard/owner/OwnerAttestation.tsx`, `#attestation`)**:
   - Collapsible `Section`, right count `"{data.attestation.length} records in campaign scope"`.
   - 5 `Metric` tiles: `Campaigns`, `Pending`, `Confirmed`, `Rejected`, `Overdue`.
   - `CampaignProgress`: Progress bars per campaign (`done / total`).
   - Table: Columns `Campaign`, `CI name` (link → `/ci/[ciId]`), `CI ID`, `Owner group`, `Period`, `Due`, `Status`, `Last confirmed`, `Action`.
   - Buttons/Clicks: When `row.status` is `"Pending"` or `"Overdue"` and `allow("ci.attest")` is `true`, renders `Confirm` and `Reject` buttons, opening a confirmation `Modal` that dispatches `act("ATTEST", { campaignId, ciId, answer: "Confirmed" | "Changed", by: ownerGroup })`. Otherwise renders `"View CI"` link → `/ci/[ciId]`.
6. **My Data Quality & Approvals (`OwnerQuality` — `src/components/dashboard/owner/OwnerQuality.tsx`, `#quality`)**:
   - Collapsible `Section`, right count `"{data.openTasks.length} open"`.
   - 6 `Metric` tiles: `Open tasks`, `Critical`, `Warning`, `Overdue`, `Awaiting approval` (`status` `"pending"` or `"approved"`), `Recently resolved` (`status === "applied"`).
   - Filters: 3 `<select>` dropdowns (`Task type`, `Severity`, `Status`) + `"{rows.length} of {data.tasks.length} tasks"`.
   - Table: 10 columns; `Related CI` links → `/ci/[ciId]`; `Action` button `"Review"` (if open) or `"Details"` opens a `Modal`.
   - Modal buttons: When `review.open && allow("task.approve")`, shows `"Approve fix"` (dispatches `APPLY_TASK`), `"Reject"` (dispatches `DISMISS_TASK` with selected `REJECT_REASONS` `<select>`), else `"Close"`.
7. **Relationships & Business Service Impact (`OwnerRelationships` — `src/components/dashboard/owner/OwnerRelationships.tsx`, `#relationships`)**:
   - Collapsible `Section` with `"Summary"` / `"Dependency view"` mode toggle buttons.
   - 6 `Metric` tiles: `Relationships` (touching owned CIs), `Valid` (`Active`), `Requiring attention` (`!== Active`), `Missing` (owned CIs with no link), `Connected services`, `CIs in those services`.
   - Summary mode: Table of up to 20 relationships (`From`, `Type`, `To`, `Provenance`, `Status`, `Last confirmed`). Clicking a row opens `CiDrawer` for the owned CI endpoint.
   - Dependency view mode: `Focus record` `<select>`, 2-column upstream (`Depends on / runs on`) and downstream (`Used by / hosts`) cards, and focus banner with `"Open record"` link → `/ci/[ciId]`.
   - Footer strip: `"Business services behind my CIs"` pill links → `/services/[serviceId]`.
8. **Discovery & Freshness (`OwnerFreshness` — `src/components/dashboard/owner/OwnerFreshness.tsx`, `#freshness`)**:
   - Collapsible `Section`.
   - 5 `Metric` tiles (`Fresh`, `Late`, `Stale`, `Unknown`, `No source`), computed via `freshnessOf` (`PART_C_STALE_DAYS[classKey] || 14`).
   - Table: Top 15 records in `data.portfolio` sorted by `freshness.age` descending; `"Verify"` link on each row → `/ci/[ciId]`.
9. **Lifecycle & Operational Status (`OwnerLifecycle` — `src/components/dashboard/owner/OwnerLifecycle.tsx`, `#lifecycle`)**:
   - Collapsible `Section`, right count `"{inTransition.length} in transition"`.
   - Two `Bars` charts (`Operational status`, `Lifecycle stage`), 4 transitional stage `Metric` tiles (`Requested`, `Ordered`, `Built/Installed`, `In Maintenance`), and lifecycle history table from `CI_EVENT_SEED` filtered to `ids` and `field === "Lifecycle"`.
   - Clicks: Only section collapse button.
10. **Lowest Trust & What Would Fix It (`OwnerLowestTrust` — `src/components/dashboard/owner/OwnerLowestTrust.tsx`, `#lowest-trust`)**:
    - Collapsible `Section`.
    - Table of up to 8 lowest-trust CIs (`buildOwnerData` sorts by `trustScore` asc, slices 8), showing `CI name`, `Trust`, all 5 weighted component bars (`Freshness`, `Completeness`, `Consistency`, `Relationships`, `Ownership`), `Main reason` (worst weighted loss), `Recommended correction`, and action link `"Fix in record"` (if `canEdit`) or `"Open record"` → `/ci/[ciId]`.
11. **Bottom 2-Column Grid (`src/components/dashboard/owner/OwnerActivity.tsx`, `OwnerWork.tsx`)**:
    - Left (`OwnerActivity`, `#activity`): Collapsible `Section`; table of up to 8 newest `CI_EVENT_SEED` events for `ids` (`CI` links → `/ci/[ciId]`), plus `"Recently added records"` list (top 5 newest CIs in scope, each links → `/ci/[ciId]`).
    - Right (`OwnerWork`, `#work`): Collapsible `Section`; 6 `Metric` tiles (`Due today`, `Due this week`, `Overdue`, `Pending attestations`, `Deadlines ≤ 14 days`, `Awaiting approval`) and `"Next deadlines"` list (up to 6 combined attestation-soon + due-week items, each links → `/ci/[ciId]`).
12. **CI Detail Slide-over (`CiDrawer`, `OwnerWorkspace.tsx`)**:
    - Opens when clicking a row in `PortfolioTable` or `OwnerRelationships` Summary table. Displays badges, `TrustRing`, owner/group/region, 5 trust component bars, discovery/update/verify/sources `<dl>`, issue pill, and footer `"Open full record"` link → `/ci/[ciId]` when `canOpen(currentUser, "/ci")` is `true`.

---

### 4.5 `RoleConsole` Dashboards (`/dashboard` for 8 roles; `/` also for `executive_viewer`)
File: `src/components/dashboards/RoleConsole.tsx`.

Common structure across all `RoleConsole` views:
1. **Header (`PageHeader`)**: Breadcrumbs `Overview > My dashboard`, role-specific `title` and `description`, 4 meta `Pill`s (`role.label`, `scope.label`, `zone`, `"Demo data"`), `TimeZoneMenu`, `"Explain this page"` button.
2. **4 KPI Tiles (`SummaryTile`)**: Static display cards (no `to` or `onClick` passed in `RoleConsole`).
3. **2 `Panel` Cards (`SectionCard`)**: Each has a title, description, optional top-right `cta` link, and a list of `PanelItem` rows (clickable `<Link>` with `ArrowRight` if `to` is defined, static `<li>` otherwise).

Exact per-role contents in `RoleConsole.tsx`:

#### A. Data Steward (`data_steward` on `/dashboard`)
- **Header**: Title `"Data steward console"`; description `"Record quality: what is open, what is duplicated and what conflicts."`
- **4 KPI Tiles**:
  1. `Open quality tasks`: `model.summary.open`, sub `"{model.summary.overdue} overdue"`.
  2. `Duplicates to review`: `state.duplicates.filter(d => !d.decision).length`, sub `"Pairs awaiting a decision"`.
  3. `Conflicts`: `state.tasks.filter(t => /conflict/i.test(t.type)).length` (all statuses), sub `"Two sources, two answers"`.
  4. `Staged records`: `state.staging.filter(r => !r.decision && r.status === "Needs review").length`, sub `"Waiting in the inbox"`.
- **Panel 1 — `Quality queue`** (CTA `"Open quality tasks"` → `/data-quality`):
  1. `Critical`: `state.tasks.filter(t => t.severity === "critical" && t.status !== "applied").length` → `/data-quality`
  2. `Stale telemetry`: `state.tasks.filter(t => t.type === "Stale").length` → `/data-quality`
  3. `Missing owner`: `cis.filter(c => !c.ownerId).length` → `/people`
- **Panel 2 — `Duplicates & staging`** (CTA `"Review duplicates"` → `/data-quality/duplicates`):
  1. `Duplicate pairs`: `duplicatesPending` → `/data-quality/duplicates`
  2. `Staged records`: `stagedRecords` → `/discovery/staging`
  3. `My work`: `state.tasks.filter(t => t.assignedTo === currentUser.name).length` → `/my-work`

#### B. Discovery / Integration Admin (`discovery_admin` on `/dashboard`)
- **Header**: Title `"Discovery console"`; description `"Source health, failed runs and the secrets behind them."`
- **4 KPI Tiles**:
  1. `Source health`: `"{sources.healthy}/{sources.rows.length}"`, sub `"{sources.late} late, {sources.failed} failing"`.
  2. `Failed runs (24h)`: `sources.errors24h`, sub `"Errors reported by sources"`.
  3. `Expiring secrets`: `state.secrets.filter(s => s.expiresInDays <= 30).length`, sub `"{authFailures} auth failures"`.
  4. `Records ingested`: `sources.ingested.toLocaleString("en-US")`, sub `"{sources.uniqueCis} unique after reconciliation"`.
- **Panel 1 — `Source health`** (CTA `"Open sources"` → `/discovery`):
  - First 5 items of `sources.rows.slice(0, 5)`: `label: s.name`, `value: s.health.label` → `/discovery`.
- **Panel 2 — `Secrets & staging`** (CTA `"Open staging"` → `/discovery/staging`):
  1. `Secrets expiring in 30 days`: `expiringSecrets` → `/discovery`
  2. `Staged records`: `stagedRecords` → `/discovery/staging`
  3. `Catalogue entries`: `sources.rows.length` → `/discovery/catalog`

#### C. Service Owner (`service_owner` on `/dashboard`)
- **Header**: Title `"Service owner console"`; description `"Your services, the revenue behind them and the gaps in their map."`
- **4 KPI Tiles** (all computed from `services` / `cis` scoped to `ownedServices`):
  1. `My services`: `services.length`, sub `scope.label` (`My services only`).
  2. `Revenue at risk`: `money.fmt(sum of converted revenueRisk.amount for services where s.belowTarget, { from: money.code })`, sub `"Per hour, services below target"`.
  3. `Dependency gaps`: `services.filter(s => s.dependentCiCount === 0 || s.openTasks > 0).length`, sub `"Services with thin or unresolved maps"`.
  4. `Trust score`: `model.avgTrust` `"/100"`, sub `"Across my services"`.
- **Panel 1 — `My services`** (CTA `"Open services"` → `/services`):
  - Top 3 lowest-trust scoped services (`[...services].sort((a, b) => a.trustScore - b.trustScore).slice(0, 3)`): `label: s.name`, `value: s.trustScore` → `/services`.
- **Panel 2 — `Dependencies & attestation`** (CTA `"Open topology"` → `/topology`):
  1. `CIs in my services`: `cis.length` → `/topology`
  2. `Attestation pending`: `Object.entries(state.attestations).filter(([, v]) => v !== "Confirmed").length` → `/attestation`
  3. `My tasks`: `myTasks.length` → `/my-work`

#### D. Service Desk Agent (`service_desk_agent` on `/dashboard`)
- **Header**: Title `"Service desk console"`; description `"Read-only lookups: find the record, find the owner, see what changed."`
- **4 KPI Tiles**:
  1. `CIs in the CMDB`: `cis.length`, sub `"Whole company, read-only"`.
  2. `Without an owner`: `cis.filter(c => !c.ownerId).length`, sub `"Escalate to the steward"`.
  3. `Open quality tasks`: `model.summary.open`, sub `"Known data issues"`.
  4. `Change Approved`: `retirements.filter(r => r.status === "Change Approved").length`, sub `"Leaving service soon"`.
- **Panel 1 — `Look something up`** (CTA `"Search CIs"` → `/ci`):
  1. `Configuration items`: `cis.length` → `/ci`
  2. `Business services`: `services.length` → `/services`
  3. `People & teams`: `state.people.length` → `/people`
- **Panel 2 — `My work`** (CTA `"Open my work"` → `/my-work`):
  1. `My tasks`: `myTasks.length` → `/my-work`
  2. `Services below target`: `model.belowTarget.length` → `/services`

#### E. Change Manager (`change_manager` on `/dashboard`)
- **Header**: Title `"Retirement governance console"`; description `"Retirement requests waiting on a decision, and what is about to leave service."`
- **4 KPI Tiles** (all computed from `state.retirements` in `scoped`):
  1. `Waiting for Change approval`: `retirementPending.length` (`status === "Waiting for Change approval"`), sub `"Retirement requests"`.
  2. `Change Approved`: `retirementApproved.length` (`status === "Change Approved"`), sub `"Ready to retire"`.
  3. `Retired`: `retirements.filter(r => r.status === "Retired").length`, sub `"Kept for history"`.
  4. `Returned`: `retirements.filter(r => r.status === "Returned").length`, sub `"Returned by Change"`.
- **Panel 1 — `Retirement queue`** (CTA `"Open CI retirement"` → `/retirement`):
  - Oldest 4 items in `retirementPending` sorted by `requestedAt` asc: `label: "${r.id} · ${r.ciName}"`, `value: r.requestedBy || "—"` → `/retirement`.
- **Panel 2 — `Impact analysis`** (CTA `"Open topology"` → `/topology`):
  1. `Relationships mapped`: `state.relationships.length` → `/topology`
  2. `Retirement requests open`: `retirementPending.length + retirementApproved.length` → `/retirement`

#### F. Incident / Problem Analyst (`incident_analyst` on `/dashboard`)
- **Header**: Title `"Analyst console"`; description `"Records with open problems, and where to look next."`
- **4 KPI Tiles**:
  1. `Open quality tasks`: `model.summary.open`, sub `"Known record problems"`.
  2. `Critical tasks`: `state.tasks.filter(t => t.severity === "critical").length` (all statuses), sub `"Fix first"`.
  3. `CIs in scope`: `cis.length`, sub `scope.label` (`Whole company · read-only`).
  4. `Services below target`: `model.belowTarget.length`, sub `"of {services.length}"`.
- **Panel 1 — `Records to analyse`** (CTA `"Open services"` → `/services`):
  - Top 3 services sorted by `b.openTasks - a.openTasks`: `label: s.name`, `value: s.openTasks` → `/services`.
- **Panel 2 — `My work`** (CTA `"Open my work"` → `/my-work`):
  1. `My tasks`: `myTasks.length` → `/my-work`
  2. `Configuration items`: `cis.length` → `/ci`

#### G. Auditor (`auditor` on `/dashboard`)
- **Header**: Title `"Auditor console"`; description `"Read-only: the events that matter and the gaps around them."`
- **4 KPI Tiles**:
  1. `Risky events`: `state.audit.filter(a => a.risky || /merge|retire|policy/i.test(a.action || "")).length`, sub `"Merges, retirements, policy changes"`.
  2. `Waiting for Change approval`: `retirementPending.length`, sub `"Governance decisions"`.
  3. `Audit entries`: `state.audit.length.toLocaleString("en-US")`, sub `"Full trail, read-only"`.
  4. `CIs in scope`: `cis.length`, sub `scope.label` (`Whole company · read-only`).
- **Panel 1 — `Audit trail`** (CTA `"Open audit trail"` → `/audit`):
  - First 4 items of `state.audit.slice(0, 4)`: `label: a.action || a.detail || "Event N"`, `value: a.actor || "system"` → `/audit`.
- **Panel 2 — `Where to look`** (CTA `"Open topology"` → `/topology`):
  1. `Topology & impact`: `state.relationships.length` → `/topology`
  2. `Configuration items`: `cis.length` → `/ci`

#### H. Executive / Report Viewer (`executive_viewer` on `/dashboard` AND on `/`)
- **Header**: Title `"Executive console"`; description `"The four numbers that say whether the CMDB can be trusted."`
- **4 KPI Tiles**:
  1. `Trust average`: `model.avgTrust` `"/100"`, sub `"Weighted across all CIs"`.
  2. `Stale CIs`: `state.tasks.filter(t => t.type === "Stale").length`, sub `"No sync in 14 days"`.
  3. `Owner coverage`: `Math.round(((cis.length - unownedCis) / cis.length) * 100)` `"%"` (or `0%`), sub `"{unownedCis} records unowned"`.
  4. `Services below target`: `model.belowTarget.length` `" of {services.length}"`, sub `"Under the 70 trust target"`.
- **Panel 1 — `Trust distribution`** (no CTA):
  - `model.bands.map(b => ({ label: b.label, value: "${b.count} (${b.pct}%)" }))` — static rows (no `to`, no click).
- **Panel 2 — `Services below target`** (no CTA):
  - `worst.map(s => ({ label: s.name, value: "${s.trustScore}", note: "Below trust target" }))` — static rows (no `to`, no click).

*(Note: `RoleConsole.tsx` also contains `byRole.cmdb_manager` and `byRole.ci_owner` object definitions, which are never rendered because `RoleDashboard.tsx` routes `cmdb_manager` to `ManagerConsole` and `ci_owner` to `OwnerWorkspace`.)*

---

### 4.6 Shared "CMDB health" Dashboard (`/` — `HealthDashboardPage`)
File: `src/components/dashboard/HealthDashboardPage.tsx`, model `src/lib/useHealthModel.ts` (`buildHealthModel`), vitals `src/lib/healthVitals.ts` (`computeVitals`).
Opened at `/` by `cmdb_manager`, `cmdb_administrator`, `data_steward`, `discovery_admin`, `auditor`. (For `executive_viewer`, `AppShell.tsx` replaces `/` with `RoleConsole`; roles without `dashboard.view` are blocked to `/403`.)

Screen order of widgets:

1. **Header (`PageHeader`, `src/components/shell/PageHeader.tsx`, `src/components/dashboard/HealthDashboardPage.tsx`)**:
   - Breadcrumbs: `Overview > CMDB health`. Title: `"CMDB health"`.
   - Unit button (`UNIT_PAGES` includes `/`): `"Times in {zoneShort(zone)} · Amounts in {displayCurrency}"` → dispatches `"zenops:display-settings"` event.
   - Meta chips: `"Updated {zoneClock} {zoneShort}"`, `"Company · {company.name}"`.
   - Actions: `TimeZoneMenu`, `"Explain this page"` button, `"Refresh data"` button (650ms simulated refresh → updates `refreshedAt` and shows `"Dashboard refreshed from mock data (demo)."` flash).
2. **Section Jump Nav (`SectionNav`, `src/components/ui-kit/SectionNav.tsx`)**:
   - 5 anchor buttons (`How much`, `What to fix first`, `How good`, `The estate`, `Where it comes from`) → smooth-scrolls to `#how-much`, `#fix-first`, `#how-good`, `#estate`, `#sources`.
3. **Executive summary mode banner (`HealthDashboardPage.tsx`)**:
   - Rendered only if `!allow("ci.view")` (`!canSeeCis`). (Note: not reached under current `AppShell` routing because `executive_viewer` gets `RoleConsole` on `/` and every other role allowed on `/` holds `ci.view`.)
4. **Getting Started Checklist (`GettingStartedChecklist`, `src/components/dashboard/GettingStartedChecklist.tsx`)**:
   - Header: `"Getting started"`, `"{done} of 6 done"`, `"Collapse"`/`"Expand"` toggle button (default open when `steps.length - done > 1`), progress bar.
   - 6 `StepChip` links (or disabled `<span>` if `!canOpen(currentUser, step.to)`):
     1. `Connect a discovery source` (`state.sources.length > 0`) → `/discovery`
     2. `Publish a matching rule` (`rules.filter(status === "Active").length > 0`) → `/reconciliation`
     3. `Review your first staged records` (`staging.filter(status in ["Accepted", "Matched"]).length > 0`) → `/discovery/staging`
     4. `Give every CI an owner` (`owned === active.length`) → `/data-quality`
     5. `Map business services to CIs` (`mapped === services.length`) → `/services`
     6. `Set health targets` (`state.campaigns.length > 0`) → `/governance/targets`
   - `NextStep` callout (shown when expanded and first incomplete step exists): shows reason, CTA button → `step.to`, optional `"See unowned CIs"` link → `/ci` (for `owners` step), and progress bar.
5. **Verdict Banner (`VerdictBanner`, `src/components/dashboard/VerdictBanner.tsx`)**:
   - Shows `hm.verdict.line` (`"{band.label}: trust {avgTrust} vs target 70, {belowTarget} services below target, {lateOrFailed} sources late or failed."`) and `"How this is worked out"` popover button.
6. **Section `#how-much` (`SixVitalsStrip` + `HealthKpis`)**:
   - **Six Vitals Strip (`SixVitalsStrip`, `src/components/health/SixVitalsStrip.tsx`)**:
     - Summary line: `"{onTarget} of 6 vitals on target · Start here ({START_LABEL[sort]}): {start.formal}, {start.fixText}"`, link `"Open Health targets"` → `/governance/targets`.
     - 6 clickable `VitalItem` ring cards (`Discovery`, `Freshness`, `Owners`, `Relationships`, `Trust`, `Impact map` sorted by `useVitalsSort` — default `"gap"`), computed by `computeVitals(state)` (`src/lib/healthVitals.ts`) from active `scoped.cis`, enabled `state.sources`, `state.relationships`, `serviceRows`, and `state.impactVotes`. Each links to `/governance/targets?vital=<id>` when `allow("dashboard.view")`.
   - **Six Health KPIs (`HealthKpis`, `src/components/dashboard/HealthKpis.tsx`)**:
     - 6 tiles (`KpiTile`) built in `buildHealthModel` (`src/lib/useHealthModel.ts`), clickable `<Link>` when `canOpen(currentUser, kpi.to)` (otherwise disabled `<div>` `"Summary only"`):
       1. `Total CIs`: `totalCis`, change vs 30 days ago (`countPoints[len - 5]`), click → `/ci`
       2. `Avg trust score`: `avgTrust` of 100 (mean of `activeCis`), change vs `trustTrends[30][0]`, click → `/services`
       3. `Stale CIs`: `staleVital.value` `%`, target `< 5%`, click → `/ci?vital=stale`
       4. `Missing owner`: `ownerVital.listCount` `CIs`, target `0`, click → `/ci?vital=owner`
       5. `Duplicate suspects`: `duplicateSuspects(state).length`, target `0`, click → `/data-quality/duplicates`
       6. `Open tasks`: `model.summary.open`, detail `"{overdue} overdue · {pending} pending"`, target `0`, click → `/data-quality`
7. **Section `#fix-first` ("What to fix first")**:
   - Left (`Priority tasks`, `PriorityTaskList`, `src/components/dashboard/PriorityTaskList.tsx`):
     - Header action `"Open queue"` → `/data-quality` (or `summaryDisabled` if `!canSeeCis`); footer `"View all open tasks"` → `/data-quality`.
     - Data: `model.priorityTasks` (top 5 active `scoped.tasks` sorted by severity rank then age desc). Each row shows severity pill, type, CI name link → `/ci/[ciId]`, confidence/owner/age metadata, and `"Fix"` button → `/data-quality?task=<id>&fromPath=/&fromLabel=CMDB%20health`. (If `!canSeeCis`, renders 4 severity count tiles without individual tasks.)
   - Right (`Business services`, `ServicesHealthCard`, `src/components/dashboard/ServicesHealthCard.tsx`):
     - Header action `"All services"` → `/services` (or `summaryDisabled`); footer `"Open all services"` → `/services`.
     - Controls: 3 band count pills (`healthy`, `atRisk`, `critical`), filter buttons (`All services (N)`, `Below target (N)`), search input, sort `<select>` (`Lowest trust first`, `Name (A–Z)`, `Most CIs first`).
     - List: Filtered/sorted `services` (`serviceRows(scoped)`). Each row links to `/services/[serviceId]` (`linkToService`) when `canOpenServices` (`allow("ci.view")`), else non-clickable `<div>`.
8. **Section `#how-good` ("How good is it")**:
   - Top-left (`Overall trust score`, `src/components/dashboard/TrustScoreGauge.tsx`, `TrustBandsPanel.tsx`): `TrustScoreGauge` SVG (`hm.avgTrust`, target `70`, tick marks at `60` and `80`) + `TrustBandsPanel` (3 band progress bars linking to `/ci?band=<key>` when `canOpen(currentUser, "/ci")`, plus Target `70` progress bar).
   - Top-right (`Trust score distribution`, `src/components/dashboard/TrustHistogram.tsx`, `HistogramBucketCis.tsx`): Header action `"Open CI list"` → `/ci`; `TrustHistogram` (`buckets` from `trustHistogram(activeCis)`: `0-20`, `20-40`, `40-60`, `60-80`, `80-100`). Clicking a bar toggles `HistogramBucketCis` list below the chart (each CI links to `/ci/[ciId]`); `"Show as table"` / `"Show as chart"` button toggles a 5-row table.
   - Bottom-left (`What builds the score`, `src/components/dashboard/TrustComponents.tsx`): `TrustComponents` — 5 weighted component rows (`Freshness` 30%, `Completeness` 25%, `Consistency` 20%, `Relationship` 15%, `Ownership` 10%) averaging `activeCis` components, each with `InfoTip` button.
   - Bottom-right (`Trust trend`): Range buttons `7d`, `14d`, `30d` (default `30d`) + `"Show as table"` / `"Show as chart"` toggle button; headline `latest` + delta vs 30 days ago; `TrustTrendChart` (`src/components/dashboard/TrustTrendChart.tsx`) interactive SVG chart over `hm.trustTrends[trendRange]` (last point replaced with `avgTrust`), or 5-row table of last 5 days.
9. **Section `#estate` ("The estate")**:
   - Card 1 (`Total CIs`, `CiTrendCard`, `src/components/dashboard/CiTrendCard.tsx`): `4W`/`8W`/`12W` buttons, `TrendChart` SVG over `ciTrend(state).points` (count of `scoped.cis` with `createdDaysAgo >= (11 - i) * 7`) or weekly table, `"Show as table"`/`"Show as chart"` toggle, dismissible anomaly banner (`X` button).
   - Card 2 (`CIs by class`, `ClassBreakdown`, `src/components/dashboard/ClassBreakdown.tsx`): Sorted rows from `classRows(state)` + `"Uncategorized"` if any, showing count, `%`, and warning icon when `1 <= count <= 2`.
   - Card 3 (`By operational status`, `StatusBreakdown`, `src/components/dashboard/StatusBreakdown.tsx`): Stacked segment bar + 4 rows (`Operational`, `Degraded`, `Non-operational`, `Unknown`) from `statusRows(state)`.
10. **Section `#sources` ("Where it comes from")**:
    - Card 1 (`Data pipeline`, `PipelineFlow`, `src/components/dashboard/PipelineFlow.tsx`): `"Hide"`/`"Show"` toggle button; 5 stages from `model.pipeline` (`Discovery sources`, `Staging (raw)` needs review, `CMDB (clean CIs)`, `Trust and tasks`, `Consumers` hardcoded `5`), non-clickable.
    - Card 2 (`Connected discovery sources`, `DiscoverySourcesCard`, `src/components/dashboard/DiscoverySourcesCard.tsx`): Header `"Sources"` → `/discovery`; 4 `ChipRow` pills (`OK`, `late`, `failed`, `paused`); scrollable list of `hm.discovery.rows`; ingestion/reconciliation/overlap summary line; footer `"Open discovery sources"` → `/discovery`.
    - Card 3 (`Ownership coverage`, `CoverageKpis`, `src/components/dashboard/CoverageKpis.tsx`): 3 inset figures (`Assigned`, `Unassigned`, `Coverage` `%`), Owner coverage progress bar, `"More coverage measures (4)"` toggle expanding `hm.coverage` rows excluding `"owner"` (each clickable to `/topology`, `/discovery`, `/attestation`, `/ci` if `canOpen`), and `"Open people & teams"` link → `/people`.
    - Card 4 (`Recently added CIs`, `RecentlyAddedCard`, `src/components/dashboard/RecentlyAddedCard.tsx`): CIs in `hm.cis` with `createdDaysAgo <= 84` sorted newest first; each row links to `/ci/[ciId]`, footer `"View all CIs"` → `/ci`.

---

## 6. Menu Items and Pages Each Role Can or Cannot Open, and Blocked Page Behavior

### 6.1 Navigation Filtering (`SideNav`, `MobileNav`, `CommandPalette`, `AccountMenu`)
- **Desktop / Drawer `SideNav` (`src/components/shell/SideNav.tsx`)**: Builds groups from `NAV_GROUPS` (`src/lib/routes.ts`) and filters items via `canOpen(currentUser, item.to)`. Groups with 0 allowed items are omitted.
- **`MobileNav` (`src/components/shell/MobileNav.tsx`)**: Shows bottom tabs for `/dashboard` ("Home"), `/ci` ("CIs"), `/my-work` ("My work"), `/approvals` ("Approvals") plus `"More"` (opens drawer).
  - For `executive_viewer`, filters down to `/dashboard` ("Home") + `"More"`.
  - For other roles, if `item.permission && !allow(item.permission)`, renders a disabled `"Restricted"` button instead of a `<Link>`.
- **`CommandPalette` (`src/components/shell/CommandPalette.tsx`)**: Hidden in `TopBar` for `executive_viewer`. Filters `PALETTE_ROUTES` via `canOpen(currentUser, r.path)`, hides CIs/Services/People/Tasks if `!allow("ci.view")`, and hides Discovery sources if `!allow("discovery.configure")`.
- **`AccountMenu` (`src/components/shell/topbar/AccountMenu.tsx`)**: Hides `My profile`, `Replay the dashboard tour`, and `Attestation` when `currentUser.role === "executive_viewer"`.

### 6.2 Complete Route & Menu Access Matrix (`src/lib/routes.ts`, `src/lib/access.ts`)
Abbreviations: `MGR` = `cmdb_manager`, `ADM` = `cmdb_administrator`, `STW` = `data_steward`, `DSC` = `discovery_admin`, `CIO` = `ci_owner`, `SVO` = `service_owner`, `SDA` = `service_desk_agent`, `CHG` = `change_manager`, `INC` = `incident_analyst`, `AUD` = `auditor`, `EXE` = `executive_viewer`. (`✅` = Allowed, `❌` = Blocked → `/403`).

| Route (Menu Group / Label) | Required Permission (`src/lib/routes.ts`) | MGR | ADM | STW | DSC | CIO | SVO | SDA | CHG | INC | AUD | EXE |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/dashboard` (Overview: My dashboard) | `null` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `/` (Overview: CMDB health) | `dashboard.view` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅* |
| `/ci` (CMDB: Configuration items) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/ci/new` (Palette only: Create CI) | `ci.edit` | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/ci/[ciId]` (Detail: CI record) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/topology` (CMDB: Topology & impact) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/services` (CMDB: Business services) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/services/[serviceId]` (Detail: Business service detail) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/import` (CMDB: Import from file) | `ci.edit` | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/data-quality` (Data quality: Quality tasks) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/data-quality/duplicates` (Data quality: Duplicate review) | `ci.merge` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/discovery` (alias `/sources`) (Discovery: Sources) | `discovery.configure` | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/discovery/catalog` (alias `/sources/catalogue`) (Discovery: Source catalogue) | `discovery.configure` | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/discovery/staging` (alias `/staging`) (Discovery: Staging inbox) | `discovery.configure` | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/reconciliation` (Reconciliation: Matching rules) | `rules.approve` or `rules.edit` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/attestation` (alias `/governance`) (Governance: Attestation) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/governance/rules` (Governance: Lifecycle & rules) | `rules.edit` | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/governance/targets` (Governance: Health targets) | `dashboard.view` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌** |
| `/retirement` (Governance: CI retirement) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/audit` (Governance: Audit trail) | `audit.view` | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ❌ |
| `/my-work` (Work: My work) | `null` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌** |
| `/approvals` (Work: Approvals) | `task.approve`, `ci.merge`, or `rules.approve` | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/notifications` (Work: Notifications) | `null` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌** |
| `/people` (Work: People & teams) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/people/[personId]` (Detail: Person detail) | `ci.view` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/profile` (Account: Profile) | `null` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌** |
| `/403` (Hidden: No access) | `null` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅*** |

\* `AppShell.tsx` intercepts `/` for `executive_viewer` and renders `<RoleConsole />` instead of `<HealthDashboardPage />`.
\** Even though `ROUTE_REGISTRY` marks `summaryAllowed: true` on `/governance/targets`, `/my-work`, `/notifications`, `/profile`, and `/403`, `canOpen()` (`src/lib/access.ts`) returns `pathname === "/" || pathname === "/dashboard"` for `executive_viewer`, blocking all other routes.
\*** `AccessGuard.tsx` and `AppShell.tsx` explicitly exempt `pathname !== "/403"` from `blocked`, so `/403` renders `ForbiddenView` for all roles.

### 6.3 What Happens on a Blocked Page (`AppShell.tsx`, `AccessGuard.tsx`, `ForbiddenView.tsx`, `cmdbStore.tsx`)
1. **Immediate Render Protection (`src/components/shell/AppShell.tsx`)**: `AppShell` checks `blocked = pathname !== "/403" && !canOpen(currentUser, pathname)`. When `true`, it renders `<ForbiddenView blockedPath={pathname} missingPermission={permissionForPath(pathname)} />` instead of `{children}`.
2. **Audit Logging & Redirect (`src/components/shell/AccessGuard.tsx`, `src/lib/cmdbStore.tsx`)**:
   - In `useEffect`, `AccessGuard` deduplicates `${currentUser.role}:${pathname}` in a `ref` `Set` and dispatches `DENIED` (`{ page: pathname, permission: firstPerm }`), adding an entry to `state.audit` (`actionType: "Denied"`, `group: "governance"`, `source: "Manual"`, `sourceModule: "Access"`, `severity: "Medium"`, `denied: true`, detail `"<name> (<role>) was denied page <pathname> — needs <permissionLabel>."`).
   - Calls `router.replace("/403?from=<pathname>&perm=<permKey>")`.
3. **Blocked Page UI (`src/components/auth/ForbiddenView.tsx`, `src/app/(dashboard)/403/page.tsx`)**:
   - Header: Breadcrumbs `Access > No access`, title `"No access for this role"`, description naming the role, blocked page title/path, and missing permission label.
   - Left card (`"Who you are viewing as"`): User initials avatar, name, role + scope label, highlighted box with `Blocked page` and `Required permission`, and `Pill` list of every permission held by `currentUser.role`.
   - Right card (`"Where you can go"`): Lock message (`"Your role keeps its own dashboards and lists. Nothing was changed by opening this address."`), extra `"Summary only"` callout when `scope.key === "summary"`, `"Pages you can open"` pill links (`PALETTE_ROUTES.filter(p => canOpen(currentUser, p.path))`), `"Back to my home"` button → `homeFor(currentUser)` (`/dashboard`), and `"Profile"` button → `/profile` (note: rendered even for `executive_viewer`, who gets redirected back to `/403` if clicking `/profile`).
4. **Blocked In-Page Action (`src/lib/cmdbStore.tsx`)**:
   - Every `act(...)`, `applyCIChange(...)`, `applyCiCreate(...)`, and reducer dispatch runs `canDispatchAction` / `checkCan`.
   - If denied, `CmdbProvider` calls `flash(guard.hint, { type: "error" })`, dispatches `DENIED` (`{ action: type, permission: guard.permission }`) to write a `"Denied"` audit entry (or appends a `Denied` retirement audit entry in `reducer` for `RETIRE_*`), and leaves domain state unchanged.

---

## 7. Empty, Loading, and Error States

### 7.1 Loading States
- **Session / Account Hydration (`src/lib/sessionProvider.tsx`, `src/components/auth/AuthGate.tsx`, `src/components/shell/AppShell.tsx`)**:
  - `SessionProvider` returns `null` on first mount until `requestAnimationFrame` completes hydration.
  - `AuthGate` renders `<p role="status" className="p-6 text-sm">Opening your workspace...</p>` while `!session` or `needsOnboarding`.
  - `AppShell` renders `<p role="status" className="p-6 text-sm">Opening your workspace...</p>` until `ready` is true and `currentUser` matches `session`.
- **Onboarding Gate (`src/components/onboarding/OnboardingGate.tsx`)**: Returns `null` while redirecting `!session` or `alreadyOnboarded`.
- **Next.js Route Loading (`src/app/(dashboard)/loading.jsx`)**: Renders `<section role="status" className="zo-card p-6">` with `"Loading workspace..."` and 4 skeleton rectangles.
- **CMDB Health Refresh / Loading (`src/components/dashboard/HealthDashboardPage.tsx`, `src/components/dashboard/DashStates.tsx`)**: When `!hm || refreshing`, hides `SectionNav` and renders 3 `CardShell` cards (`"Refreshing CMDB health"` or `"Loading CMDB health"`) each containing `<CardSkeleton rows={4} />`.
- **Async Mock Pages (`src/hooks/useAsyncData.ts`, `src/components/common/SkeletonBlock.tsx`)**:
  - `CatalogPageView` (`src/components/discovery/CatalogPageView.tsx`): renders `<SkeletonRows rows={8} />` while `loading || !catalogData`.
  - `GovernanceRulesTable` (`src/components/governance/lifecycle/GovernanceRulesTable.tsx`): renders `<SkeletonRows rows={5} />` while `loading || !rules`.
  - `ServiceDetailPageView` (`src/components/services/detail/ServiceStates.tsx`): renders `<ServiceDetailSkeleton />` when `!allServices.length`.
- **Suspense Fallbacks**: `ForbiddenView` (`src/components/auth/ForbiddenView.tsx`), `CurrencyQuerySync` (`src/lib/cmdbStore.tsx`), and `page.tsx` wrappers use `<Suspense fallback={null}>`.

### 7.2 Empty States
- **Global Empty Scope Banner (`src/components/shell/AppShell.tsx`)**: When `scopeIsActive && scopeCount === 0`, renders `<div role="status">No CIs match this scope. <button>Clear filters</button></div>` above the page content.
- **CMDB Health (`/`, `HealthDashboardPage.tsx`, `DashStates.tsx`, and child widgets)**:
  - Zero total CIs (`!hm.totalCis`): `CardShell` `"CMDB health"` with `<DataNotAvailable hint="Add or discover configuration items and the health view fills in on its own." />`.
  - `PriorityTaskList` empty: `<DataNotAvailable title="No priority tasks — all clear" hint="Nothing in the store needs a fix right now." />`.
  - `ServicesHealthCard` empty: `"Every service is at or above the target of 70."` (on `below` filter), `"No service matches “<q>”."` (on search), or `"No business services are mapped yet."`.
  - `TrustHistogram` empty: `<DataNotAvailable hint="Trust score ranges appear as soon as records are scored." />`; `HistogramBucketCis` empty: `"No records sit in this range right now."`.
  - `TrustTrendChart` (`src/components/dashboard/TrustTrendChart.tsx`) empty: `<DataNotAvailable hint="Daily trust points appear once the store has more than one day of history." />`.
  - `TrendChart` (`src/components/dashboard/TrendChart.tsx`) empty: `"No points in this range yet."`.
  - `ClassBreakdown` empty: `<DataNotAvailable hint="Class counts appear once records are in the CMDB." />`.
  - `StatusBreakdown` empty: `<DataNotAvailable hint="Operational status appears once records are in the CMDB." />`.
  - `DiscoverySourcesCard` empty: `<DataNotAvailable title="No sources connected yet" hint="Connect a discovery source and it will be listed here." />`.
  - `CoverageKpis` empty: `<DataNotAvailable hint="Owner counts appear once records are in the CMDB." />` and `"No other measures yet"`.
  - `RecentlyAddedCard` empty: `"No configuration items have been added yet."` (or `"Summary only"` placeholder if `!allow("ci.view")`).
- **ManagerConsole (`src/components/dashboards/manager/AttentionRequired.tsx`)**:
  - `AttentionRequired` empty (`items.length === 0`): `"Nothing needs attention. Every queue is clear."` (Note: `ManagerConsole` always includes `approvals` and `rules` summary items, so `items.length >= 2` when rendered by `ManagerConsole`.)
  - Other `ManagerConsole` panels (`ServiceHealthOverview`, `TrustDistribution`, `QualityBySeverity`, `CoveragePanel`, `PendingDecisions`, `TrustTrendCard`): No dedicated empty-state component (**Not in code**).
- **AdminConsole (`src/components/dashboards/admin/`)**:
  - `AdminAttention`: `<EmptyState compact title="Nothing at <filter> level" description={EMPTY_COPY[filter]} action={<button>Show all {items.length}</button>} />` when filtered list is empty; `<EmptyState compact title="Nothing needs attention" description="Every source is running and no secret expires within 30 days." />` when `items.length === 0`.
  - `AdminSourceHealth`: `<EmptyState compact title="No discovery sources" description="Nothing is reporting yet, so there is no health to show." />`.
  - `AdminRecentAudit`: `<EmptyState compact title="No audit entries yet" description="The trail records the first change made in this workspace." />`.
- **OwnerWorkspace (`src/components/dashboard/owner/`)**:
  - `PortfolioTable` (`OwnerPortfolio`): `<Empty>No configuration items available in your scope.</Empty>`.
  - `OwnerAttestation`: `<Empty>No attestation campaigns cover your CIs yet.</Empty>`.
  - `OwnerQuality`: `<Empty>No quality tasks match these filters.</Empty>`.
  - `OwnerRelationships`: `<Empty>No relationships recorded for your CIs yet.</Empty>`; Dependency view renders `"Nothing recorded upstream."` / `"Nothing recorded downstream."`.
  - `OwnerFreshness`: `<Empty>No configuration items available in your scope.</Empty>`.
  - `OwnerLifecycle`: `<Empty>No lifecycle changes recorded for your records.</Empty>`.
  - `OwnerLowestTrust`: `<Empty>No configuration items available in your scope.</Empty>`.
  - `OwnerActivity`: `<Empty>No recorded changes for your records yet.</Empty>`.
  - `OwnerWork`: omits `"Next deadlines"` block when `deadlines.length === 0`; `OwnerAnalytics` omits sparkline/table when `points.length === 0`.
- **RoleConsole (`src/components/dashboards/RoleConsole.tsx`)**:
  - `Panel` renders `"Nothing waiting. This queue is clear."` when `items.length === 0`.
- **CommandPalette / ViewAsList / Notifications / Audit**:
  - `CommandPalette`: `"Nothing matches “<query>”."`
  - `ViewAsList`: `"Nobody matches that search."`
  - `NotificationsView`: `"You're all caught up"` (`all`), `"Nothing needs your action"` (`action`), `"No updates yet"` (`updates`), `"Nothing unread"` (`unread`).
  - `AuditPageView`: `"No activities match"` (`"The trail holds N activities in total."`).

### 7.3 Error States
- **Dashboard Route Error Boundary (`src/app/(dashboard)/error.jsx`)**: Renders `<section role="alert" className="zo-card p-6">` with `"This page could not load"`, `"Try again or return to your dashboard."`, `"Try again"` button calling `(retry || reset)()`, and `"Home"` `<a href="/dashboard">`.
- **Global Error Boundary (`src/app/global-error.tsx`)**: Renders `"Something went wrong"`, `error?.message || "An unexpected client error occurred."`, `"Try again"` (`reset()`), and `"Home"` link (`/`).
- **404 Not Found (`src/app/not-found.tsx`, `src/components/NotFound.tsx`)**: Renders `404`, `"That page does not exist in this workspace."`, `"Go back"` button, and `"Go to dashboard"` link (`/dashboard`).
- **403 Blocked Route (`src/app/(dashboard)/403/page.tsx`, `src/components/auth/ForbiddenView.tsx`)**: Renders `"No access for this role"` with blocked page, missing permission, held permissions, and allowed pages.
- **Permission Denied Action Flash (`src/lib/cmdbStore.tsx`, `src/components/shell/Flashbar.tsx`)**: Dispatches error flash toast (`type: "error"`, auto-dismissed after 2000ms) and logs a `DENIED` audit event.
- **Auth & Onboarding Form Errors**:
  - `LoginPage`: `AuthError` (`role="alert"`) `"Could not start your session in this browser"` or `"Unable to continue with Google"`.
  - `RegisterPage`: `"Passwords do not match"`, `"Enter the 6-digit code"`, `"Could not start your session in this browser"`.
  - `ResetPasswordPage`: `"Passwords do not match"`, or `"Invalid reset link"` when `?token=` is missing.
  - `OnboardingFlow`: `"A workspace name is required."`, `"Choose your company size."`.
- **Time Zone Storage Error (`src/lib/TimezoneProvider.jsx`, `src/components/shell/scope/ClockSelector.jsx`)**: When `localStorage.setItem` throws, sets `error = true` and renders `<p role="alert">Could not save to browser storage.</p>`.
- **`useAsyncData` error rendering in dashboards/async pages**: `useAsyncData` (`src/hooks/useAsyncData.ts`) stores `error` in state, but neither `CatalogPageView` nor `GovernanceRulesPageView` renders an error UI for it (**Not in code**).
- **Role-specific dashboard error boundaries**: **Not in code** (only the shared `src/app/(dashboard)/error.jsx` and `src/app/global-error.tsx` exist).

---

## 8. File Path Index

- **Roles, Users, Seed Data & Matrix**: `src/types/auth.ts`, `src/lib/roles.ts`, `src/mocks/users.ts`, `src/data/mockData.ts`, `src/data/scopeData.ts`
- **RBAC, Scoping & Audit Visibility**: `src/lib/access.ts`, `src/lib/routes.ts`, `src/lib/scope.ts`, `src/lib/auditScope.ts`, `src/lib/impactAccess.ts`, `src/lib/retirementAccess.ts`, `src/lib/retirementRules.js`, `src/lib/notificationModel.ts`, `src/lib/TimezoneProvider.jsx`
- **Auth, Session, Onboarding & Store**: `src/components/providers/AppProviders.tsx`, `src/lib/sessionProvider.tsx`, `src/lib/demoSession.ts`, `src/lib/demoAuth.ts`, `src/lib/account.ts`, `src/lib/appStore.tsx`, `src/lib/cmdbStore.tsx`, `src/lib/cmdbDerive.ts`, `src/lib/cmdbInsights.ts`, `src/lib/authReturnTo.ts`, `src/components/auth/AuthGate.tsx`, `src/components/auth/LoginPage.tsx`, `src/components/auth/RegisterPage.tsx`, `src/components/auth/ForgotPasswordPage.tsx`, `src/components/auth/ResetPasswordPage.tsx`, `src/components/auth/parts.tsx`, `src/components/auth/ForbiddenView.tsx`, `src/components/onboarding/OnboardingGate.tsx`, `src/components/onboarding/OnboardingFlow.tsx`
- **App Shell, Guards & Menus**: `src/app/(dashboard)/layout.tsx`, `src/app/(dashboard)/page.tsx`, `src/app/(dashboard)/dashboard/page.tsx`, `src/app/(dashboard)/403/page.tsx`, `src/app/(dashboard)/loading.jsx`, `src/app/(dashboard)/error.jsx`, `src/app/global-error.tsx`, `src/app/not-found.tsx`, `src/components/NotFound.tsx`, `src/components/shell/AppShell.tsx`, `src/components/shell/AccessGuard.tsx`, `src/components/shell/TopBar.tsx`, `src/components/shell/SideNav.tsx`, `src/components/shell/MobileNav.tsx`, `src/components/shell/CommandPalette.tsx`, `src/components/shell/PersonaSwitcher.tsx`, `src/components/shell/PageHeader.tsx`, `src/components/shell/Flashbar.tsx`, `src/components/shell/topbar/AccountMenu.tsx`, `src/components/shell/topbar/ViewAsList.tsx`, `src/components/shell/topbar/CompanyMenu.tsx`, `src/components/shell/topbar/NotificationsMenu.tsx`, `src/components/shell/scope/EnvironmentMenu.tsx`, `src/components/shell/scope/RegionMenu.tsx`, `src/components/shell/scope/ClockSelector.jsx`, `src/components/shell/scope/CurrencyMenu.tsx`
- **Role Dashboards**: `src/components/dashboards/RoleDashboard.tsx`, `src/components/dashboards/RoleConsole.tsx`, `src/components/dashboards/DashParts.tsx`, `src/components/dashboards/manager/ManagerConsole.tsx`, `src/components/dashboards/manager/ManagerKpis.tsx`, `src/components/dashboards/manager/ManagerKpisExtra.tsx`, `src/components/dashboards/manager/AttentionRequired.tsx`, `src/components/dashboards/manager/ServiceHealthOverview.tsx`, `src/components/dashboards/manager/PendingDecisions.tsx`, `src/components/dashboards/manager/TrustDistribution.tsx`, `src/components/dashboards/manager/QualityBySeverity.tsx`, `src/components/dashboards/manager/CoveragePanel.tsx`, `src/components/dashboards/manager/TrustTrendCard.tsx`, `src/components/dashboards/manager/parts.tsx`, `src/components/charts/TrustTrendChart.tsx`, `src/components/dashboards/admin/AdminConsole.tsx`, `src/components/dashboards/admin/AdminAttention.tsx`, `src/components/dashboards/admin/AdminAttentionDetail.tsx`, `src/components/dashboards/admin/AdminSourceHealth.tsx`, `src/components/dashboards/admin/AdminRecentAudit.tsx`
- **CI Owner Workspace**: `src/lib/ownerWorkspace.ts`, `src/components/dashboard/owner/OwnerWorkspace.tsx`, `src/components/dashboard/owner/OwnerHeader.tsx`, `src/components/dashboard/owner/OwnerKpis.tsx`, `src/components/dashboard/owner/OwnerPortfolio.tsx`, `src/components/dashboard/owner/PortfolioTable.tsx`, `src/components/dashboard/owner/OwnerAnalytics.tsx`, `src/components/dashboard/owner/OwnerAttestation.tsx`, `src/components/dashboard/owner/OwnerQuality.tsx`, `src/components/dashboard/owner/OwnerRelationships.tsx`, `src/components/dashboard/owner/OwnerFreshness.tsx`, `src/components/dashboard/owner/OwnerLifecycle.tsx`, `src/components/dashboard/owner/OwnerLowestTrust.tsx`, `src/components/dashboard/owner/OwnerActivity.tsx`, `src/components/dashboard/owner/OwnerWork.tsx`, `src/components/dashboard/owner/parts.tsx`
- **CMDB Health Dashboard (`/`)**: `src/lib/useHealthModel.ts`, `src/lib/healthInsights.ts`, `src/lib/healthVitals.ts`, `src/components/dashboard/HealthDashboardPage.tsx`, `src/components/dashboard/GettingStartedChecklist.tsx`, `src/components/dashboard/VerdictBanner.tsx`, `src/components/health/SixVitalsStrip.tsx`, `src/components/dashboard/HealthKpis.tsx`, `src/components/dashboard/PriorityTaskList.tsx`, `src/components/dashboard/ServicesHealthCard.tsx`, `src/components/dashboard/TrustScoreGauge.tsx`, `src/components/dashboard/TrustBandsPanel.tsx`, `src/components/dashboard/TrustHistogram.tsx`, `src/components/dashboard/HistogramBucketCis.tsx`, `src/components/dashboard/TrustComponents.tsx`, `src/components/dashboard/TrustTrendChart.tsx`, `src/components/dashboard/CiTrendCard.tsx`, `src/components/dashboard/TrendChart.tsx`, `src/components/dashboard/ClassBreakdown.tsx`, `src/components/dashboard/StatusBreakdown.tsx`, `src/components/dashboard/PipelineFlow.tsx`, `src/components/dashboard/DiscoverySourcesCard.tsx`, `src/components/dashboard/CoverageKpis.tsx`, `src/components/dashboard/RecentlyAddedCard.tsx`, `src/components/dashboard/DashStates.tsx`
- **Other Referenced Views & Hooks**: `src/hooks/useAsyncData.ts`, `src/components/common/SkeletonBlock.tsx`, `src/components/common/EmptyState.tsx`, `src/components/common/SummaryTile.tsx`, `src/components/notifications/NotificationsView.tsx`, `src/components/audit/AuditPageView.tsx`, `src/components/discovery/CatalogPageView.tsx`, `src/components/governance/lifecycle/GovernanceRulesPageView.tsx`, `src/components/governance/lifecycle/GovernanceRulesTable.tsx`, `src/components/services/detail/ServiceStates.tsx`

---

## Summary Table

| Role | Dashboard | Widgets | Actions | Hidden items |
| --- | --- | --- | --- | --- |
| `cmdb_manager` (Maya Chen / Aarav Sharma) | `/dashboard` (`ManagerConsole`) and `/` (`HealthDashboardPage`) | **On `/dashboard`**: `ManagerKpis` (4 tiles: Overall CMDB Trust ring, Services Below Target, Pending Rule Approvals, Pending Approvals); `ManagerKpisExtra` (4 tiles: Open Quality Tasks, Stale, Owner Coverage, Discovery Sources); `AttentionRequired` (up to 6 items); `ServiceHealthOverview` (worst 3 services); `PendingDecisions` (3 rows); `TrustDistribution` (stacked bar + 3 band rows + tooltip); `QualityBySeverity` (4 severity bars + tooltip); `CoveragePanel` (5 coverage measures + tooltip); `TrustTrendCard` (4 stats + `TrustTrendChart`).<br>**On `/`**: `GettingStartedChecklist`, `VerdictBanner`, `SixVitalsStrip`, `HealthKpis` (6), `PriorityTaskList`, `ServicesHealthCard`, `TrustScoreGauge` + `TrustBandsPanel`, `TrustHistogram`, `TrustComponents`, `TrustTrendChart`, `CiTrendCard`, `ClassBreakdown`, `StatusBreakdown`, `PipelineFlow`, `DiscoverySourcesCard`, `CoverageKpis`, `RecentlyAddedCard`. | Navigate via KPI/panel/card links (`/services`, `/services/[serviceId]`, `/governance/targets`, `/approvals`, `/reconciliation`, `/data-quality`, `/people`, `/discovery`, `/ci`, `/ci/[ciId]`, `/topology`, `/attestation`); toggle `7 Days`/`30 Days`/`90 Days`/`Custom Range` (`ManagerConsole`), `7d`/`14d`/`30d` & chart/table toggles (`HealthDashboardPage`), checklist collapse, histogram bucket drill-down, `Refresh data`, `Explain this page`, header scope/company/persona/theme/currency/timezone controls. (Across app: approve quality tasks, approve matching rules, merge duplicates, review/execute retirements, view full audit trail.) | SideNav/Palette routes requiring `ci.edit`, `discovery.configure`, or `rules.edit` (`/ci/new`, `/import`, `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/governance/rules`). Cannot edit/create/import CIs (`ci.edit`), configure discovery (`discovery.configure`), edit rules (`rules.edit`), or attest (`ci.attest`). `DisplaySettings`: Organization default time zone hidden. |
| `cmdb_administrator` (Raj Patel / Priya Menon) | `/dashboard` (`AdminConsole`) and `/` (`HealthDashboardPage`) | **On `/dashboard`**: 4 `SummaryTile`s (`Staging inbox`, `Active matching rules`, `Open quality tasks`, `Discovery sources`); `AdminAttention` (filterable failed sources & expiring secrets + `AdminAttentionDetail` drawer); `Reconciliation & governance` panel (3 rows); `Discovery configuration` panel (3 rows); `AdminSourceHealth` (stacked bar / table); `AdminRecentAudit` (5 newest entries).<br>**On `/`**: Same 17 `HealthDashboardPage` widgets as `cmdb_manager`. | Navigate via all 4 KPI tiles, panel rows/CTAs, and audit links (`/discovery/staging`, `/reconciliation`, `/data-quality`, `/discovery`, `/attestation`, `/audit`, plus all `/` drill-downs); filter `AdminAttention` (`All`/`Critical`/`Warning`), open detail drawer and execute `Run scan now` (`RUN_SOURCE`) or `Rotate now` (`ROTATE_SECRET`) via confirmation modal; toggle `AdminSourceHealth` chart/table; set `Organization default time zone` in `DisplaySettings`. (Across app: edit/create/import/merge/retire CIs, configure discovery, edit rules, view full audit.) | No SideNav/Palette route is hidden (`/approvals` is visible via `ci.merge` and `/reconciliation` via `rules.edit`). Action-level: blocked by SoD from approving quality tasks (`task.approve`/`applyFix`/`approveTask`), reviewing retirement changes (`retire.review`), publishing matching rules (`rules.approve`), or attesting (`ci.attest`). |
| `data_steward` (Lena Ortiz) | `/dashboard` (`RoleConsole`) and `/` (`HealthDashboardPage`) | **On `/dashboard`**: 4 non-clickable `SummaryTile`s (`Open quality tasks`, `Duplicates to review`, `Conflicts`, `Staged records`); `Quality queue` panel (3 rows); `Duplicates & staging` panel (3 rows).<br>**On `/`**: Same 17 `HealthDashboardPage` widgets as `cmdb_manager` (with discovery links disabled via `canOpenDiscovery === false`). | **On `/dashboard`**: Navigate via panel links & CTAs (`/data-quality`, `/people`, `/data-quality/duplicates`, `/discovery/staging` [redirects to `/403` when clicked], `/my-work`).<br>**On `/`**: Navigate to CI/service/quality/people/targets/attestation/topology drill-downs and use chart/range/checklist controls. (Across app: edit/create/import/merge/retire CIs, review retirements, approve tasks.) | SideNav/Palette routes: `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/reconciliation`, `/governance/rules`, `/audit`. On `/`: `"Sources"` / `"Open discovery sources"` links in `HealthDashboardPage`/`DiscoverySourcesCard` render `"Summary only"` (`canOpenDiscovery === false`), and `GettingStartedChecklist` disables discovery/reconciliation/staging chips via `!canOpen`. `DisplaySettings`: Organization default time zone hidden. |
| `discovery_admin` (Tom Becker / Rohan Gupta) | `/dashboard` (`RoleConsole`) and `/` (`HealthDashboardPage`) | **On `/dashboard`**: 4 non-clickable `SummaryTile`s (`Source health`, `Failed runs (24h)`, `Expiring secrets`, `Records ingested`); `Source health` panel (top 5 sources); `Secrets & staging` panel (3 rows).<br>**On `/`**: Same 17 `HealthDashboardPage` widgets as `cmdb_manager`. | **On `/dashboard`**: Navigate via panel rows & CTAs (`/discovery`, `/discovery/staging`, `/discovery/catalog`).<br>**On `/`**: Same `/` chart/filter/drill-down interactions, including `/discovery` links; `GettingStartedChecklist` disables `/reconciliation` chip. (Across app: configure discovery sources/staging/secrets, view CIs/services/topology, view connector audit entries.) | SideNav/Palette routes: `/ci/new`, `/import`, `/data-quality/duplicates`, `/reconciliation`, `/governance/rules`, `/approvals`. `DisplaySettings`: Organization default time zone hidden. |
| `ci_owner` (Aisha Khan / Meera Iyer) | `/dashboard` (`OwnerWorkspace`) | `OwnerHeader`; `OwnerKpis` (6 scroll tiles); `OwnerPortfolio` (`PortfolioTable` + search + 6 selects + 6 segment pills + pagination + `CiDrawer`); `OwnerAnalytics` (Health `Donut`, Trust `Bars`, 6 DQ `Metric`s, Workspace trend sparkline/table); `OwnerAttestation` (5 `Metric`s + `CampaignProgress` + table + confirm/reject modal); `OwnerQuality` (6 `Metric`s + 3 filter selects + table + review/approve/reject modal); `OwnerRelationships` (6 `Metric`s + Summary table / Dependency view + service pills); `OwnerFreshness` (5 `Metric`s + 15-row table); `OwnerLifecycle` (2 `Bars` + 4 `Metric`s + change table); `OwnerLowestTrust` (top 8 lowest-trust table); `OwnerActivity` (activity table + recently added list); `OwnerWork` (6 `Metric`s + next deadlines list). | `Refresh` (`window.location.reload()`); smooth-scroll KPI tiles; search/filter/segment/sort/paginate portfolio; open `CiDrawer`; link to `/ci/[ciId]` & `/services/[serviceId]`; toggle analytics trend chart/table; `Confirm` / `Reject` attestations (`ATTEST`); filter quality tasks & `Approve fix` (`APPLY_TASK`) / `Reject` (`DISMISS_TASK`); toggle `Summary` / `Dependency view` & select focus CI; collapse/expand sections. | SideNav/Palette routes: `/` (CMDB health), `/data-quality/duplicates`, `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/reconciliation`, `/governance/rules`, `/governance/targets`, `/audit`. Records outside `"own"` scope (`ownerId`/`ownerName`) are hidden across `scoped`. Cannot execute retirements (`ci.retire` blocked for `ci_owner`), merge CIs, configure discovery, or view audit trail. `DisplaySettings`: Organization default time zone hidden. |
| `service_owner` (Carlos Diaz) | `/dashboard` (`RoleConsole`) | 4 non-clickable `SummaryTile`s (`My services`, `Revenue at risk`, `Dependency gaps`, `Trust score`); `My services` panel (worst 3 scoped services); `Dependencies & attestation` panel (3 rows). | Navigate via panel rows & CTAs (`/services`, `/topology`, `/attestation`, `/my-work`), plus header controls (`CompanyMenu`, `PersonaSwitcher`, scope menus, notifications, `AccountMenu`). (Across app: edit CIs in owned services, attest, approve tasks, import/create CIs.) | Same SideNav/Palette routes hidden as `ci_owner`: `/`, `/data-quality/duplicates`, `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/reconciliation`, `/governance/rules`, `/governance/targets`, `/audit`. Records outside `derivedOwnedServiceIds` are hidden across `scoped`. `DisplaySettings`: Organization default time zone hidden. |
| `service_desk_agent` (Dev Sharma / Sara Khan) | `/dashboard` (`RoleConsole`) | 4 non-clickable `SummaryTile`s (`CIs in the CMDB`, `Without an owner`, `Open quality tasks`, `Change Approved`); `Look something up` panel (3 rows); `My work` panel (2 rows). | Navigate via panel rows & CTAs (`/ci`, `/services`, `/people`, `/my-work`), plus header controls. (Read-only lookups across whole company.) | SideNav/Palette routes: `/`, `/ci/new`, `/import`, `/data-quality/duplicates`, `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/reconciliation`, `/governance/rules`, `/governance/targets`, `/audit`, `/approvals`. All write/edit/approve/merge/retire/discovery actions disabled/denied. `DisplaySettings`: Organization default time zone hidden. |
| `change_manager` (Anita Rao) | `/dashboard` (`RoleConsole`) | 4 non-clickable `SummaryTile`s (`Waiting for Change approval`, `Change Approved`, `Retired`, `Returned`); `Retirement queue` panel (oldest 4 waiting requests); `Impact analysis` panel (2 rows). | Navigate via panel rows & CTAs (`/retirement`, `/topology`), plus header controls. (Across app: review Production & non-Production retirement Change approvals `retire.review`, view governance/change/retirement audit entries.) | SideNav/Palette routes: `/`, `/ci/new`, `/import`, `/data-quality/duplicates`, `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/reconciliation`, `/governance/rules`, `/governance/targets`, `/approvals`. Non-governance audit entries hidden by `ROLE_AUDIT_SCOPE` (`governance`). `DisplaySettings`: Organization default time zone hidden. |
| `incident_analyst` (Sam Lee) | `/dashboard` (`RoleConsole`) | 4 non-clickable `SummaryTile`s (`Open quality tasks`, `Critical tasks`, `CIs in scope`, `Services below target`); `Records to analyse` panel (top 3 services by `openTasks`); `My work` panel (2 rows). | Navigate via panel rows & CTAs (`/services`, `/my-work`, `/ci`), plus header controls. (Across app: read-only whole-company lookups + add CI notes `ci.notes` / task comments.) | SideNav/Palette routes: `/`, `/ci/new`, `/import`, `/data-quality/duplicates`, `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/reconciliation`, `/governance/rules`, `/governance/targets`, `/audit`, `/approvals`. All write/edit/approve/merge/retire/discovery actions disabled/denied (except `ci.notes`). `DisplaySettings`: Organization default time zone hidden. |
| `auditor` (Neha Kapoor) | `/dashboard` (`RoleConsole`) and `/` (`HealthDashboardPage`) | **On `/dashboard`**: 4 non-clickable `SummaryTile`s (`Risky events`, `Waiting for Change approval`, `Audit entries`, `CIs in scope`); `Audit trail` panel (top 4 entries); `Where to look` panel (2 rows).<br>**On `/`**: Same 17 `HealthDashboardPage` widgets as `cmdb_manager` (with discovery links disabled via `canOpenDiscovery === false`). | **On `/dashboard`**: Navigate via panel rows & CTAs (`/audit`, `/topology`, `/ci`).<br>**On `/`**: Read-only health analytics, CI/service/quality/people/targets/attestation/topology drill-downs (`GettingStartedChecklist` disables `/discovery`, `/reconciliation`, `/discovery/staging`; `DiscoverySourcesCard` shows `"Summary only"`). (Across app: read whole-company records and all audit entries, export audit CSV/PDF.) | SideNav/Palette routes: `/ci/new`, `/import`, `/data-quality/duplicates`, `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/reconciliation`, `/governance/rules`, `/approvals`. All write/edit/approve/merge/retire/discovery/attest actions disabled/denied. `DisplaySettings`: Organization default time zone hidden. |
| `executive_viewer` (IT Head) | `/dashboard` (`RoleConsole`) and `/` (`AppShell` renders `RoleConsole`) | 4 non-clickable `SummaryTile`s (`Trust average`, `Stale CIs`, `Owner coverage`, `Services below target`); `Trust distribution` panel (3 band rows, non-clickable); `Services below target` panel (worst 3 services, non-clickable). | `CompanyMenu`, `PersonaSwitcher`, `EnvironmentMenu`, `TimeZoneMenu`, `CurrencyMenu`, `DisplaySettings` (excluding Organization default time zone), `ThemeToggle`, `AccountMenu` (`My dashboard`, `Demo: view as`, `Sign out`), `PageHeader` `"Explain this page"` button. All dashboard tiles and panel rows are non-clickable. | **TopBar**: Search bar, `CommandPalette`, `RegionMenu`, `NotificationsMenu`.<br>**AccountMenu**: `My profile`, `Replay the dashboard tour`, `Attestation`.<br>**MobileNav**: All tabs except `Home` (`/dashboard`) and `More`.<br>**SideNav & All Routes except `/` and `/dashboard`**: `/ci`, `/ci/new`, `/ci/[ciId]`, `/topology`, `/services`, `/services/[serviceId]`, `/import`, `/data-quality`, `/data-quality/duplicates`, `/discovery`, `/discovery/catalog`, `/discovery/staging`, `/reconciliation`, `/attestation`, `/governance/rules`, `/governance/targets`, `/retirement`, `/audit`, `/my-work`, `/approvals`, `/notifications`, `/people`, `/people/[personId]`, `/profile` (all redirect to `/403`). Note: `HealthDashboardPage` itself is also replaced by `RoleConsole` on `/` in `AppShell.tsx`. |
