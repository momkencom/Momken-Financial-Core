# Role-based access control

MFC is designed to use company-scoped role-based access control (RBAC). Authentication proves the user and current installation/company context; authorization independently evaluates persisted role assignments for each protected request.

## Permission catalog

Permissions are stable, code-based capabilities seeded by the initial Prisma SQL migration. The initial catalog covers identity administration, organization structure, chart of accounts, journal lifecycle, accounting periods, reporting, finance settings, and audit visibility. Future API endpoints must declare and enforce a named permission such as `ledger.journals.post`.

## Data isolation

- Roles, role grants, and membership-role assignments include installation and company identifiers.
- PostgreSQL RLS is enabled and forced on company-owned tables.
- Runtime queries must set transaction-local `mfc.installation_id` and `mfc.company_id` values before querying company-owned data.
- Runtime `mfc_runtime` can read the permission catalog but cannot change it.
- The permission catalog contains capability metadata only and is intentionally global to the installation schema.

## Initial administrator

The offline first-install bootstrap must create a system Administrator role in the initial company, assign it to the first administrator membership, and grant the complete seeded permission catalog in the same transaction as installation creation. This TypeScript bootstrap has not yet been implemented.

## Current scope and safeguards

The current NestJS foundation includes the Prisma persistence model and initial SQL migration only. Authentication, bootstrap, authorization policies/handlers, RBAC management endpoints, branch-level ABAC, and separation-of-duties workflows remain to be reimplemented and tested. Financial posting endpoints must explicitly require their own permission policies when introduced; authentication alone never authorizes financial actions.
