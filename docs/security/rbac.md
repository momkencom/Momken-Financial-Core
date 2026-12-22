# Role-based access control

MFC is designed to use company-scoped role-based access control (RBAC). Authentication proves the user and current installation/company context; authorization independently evaluates persisted role assignments for each protected request.

## Permission catalog

Permissions are stable, code-based capabilities (`MFC_PERMISSIONS` — 18 permissions across `identity`, `organization`, `ledger`, `reporting`, `finance`, and `security`) seeded atomically during installation bootstrap and stored in Drizzle-managed tables. The catalog covers identity administration, organization structure, chart of accounts, journal lifecycle, accounting periods, reporting, finance settings, and audit visibility. All API endpoints must declare and enforce explicit permission checks such as `organization.manage`, `roles.manage`, or `ledger.journals.post`.

## Data isolation

- Roles, role grants, and membership-role assignments include installation and company identifiers.
- PostgreSQL RLS is enabled and forced on company-owned tables.
- Runtime queries must set transaction-local `mfc.installation_id` and `mfc.company_id` values via `DatabaseService.withTenantScope(...)` before querying company-owned data.
- Runtime `mfc_runtime` can read the permission catalog but cannot change it.
- The permission catalog contains capability metadata only and is intentionally global to the installation schema.

## Initial administrator

Both the offline bootstrap CLI (`bootstrap:provision`) and the one-time guided web bootstrap (`POST /api/bootstrap/initialize`) create the protected system `Administrator` role in the initial company, assign it to the first administrator membership, and grant the complete seeded permission catalog in the same atomic transaction as installation creation.

## Current scope and safeguards

Authentication, bootstrap, company-scoped RBAC management (`/api/rbac/*`), CSRF + Origin validation, current-password re-verification for sensitive RBAC permission matrix changes, MFA governance policies, organization CRUD, and audit log filtering/export are implemented and tested on Drizzle ORM (SQLite for development, PostgreSQL with RLS for production). Future financial ledger endpoints must explicitly enforce their own permission, branch-level ABAC, and separation-of-duties workflows when introduced; authentication alone never authorizes financial actions.
