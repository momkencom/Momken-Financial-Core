# Role-based access control

MFC uses company-scoped role-based access control (RBAC). Authentication proves the user and current installation/company context; authorization independently evaluates persisted role assignments for each protected request.

## Permission catalog

Permissions are stable, code-based capabilities seeded by EF Core migrations. The initial catalog covers identity administration, organization structure, chart of accounts, journal lifecycle, accounting periods, reporting, finance settings, and audit visibility. API endpoints declare a named policy such as Permission:ledger.journals.post.

The dynamic policy provider creates an authenticated permission requirement. The authorization handler loads the user's role assignments and role grants from PostgreSQL at request time. It requires an active company membership and an exact permission code match. Missing, malformed, unknown, inactive, or unassigned permissions are denied.

## Data isolation

- Roles, role grants, and membership-role assignments include installation and company identifiers.
- PostgreSQL RLS is enabled and forced on all three tables.
- Runtime queries set transaction-local mfc.installation_id and mfc.company_id values before querying.
- Runtime mfc_runtime can read the permission catalog but cannot change it.
- The permission catalog contains capability metadata only and is intentionally global to the installation schema.

## Initial administrator

The offline first-install bootstrap creates a system Administrator role in the initial company, assigns it to the first administrator membership, and grants the complete seeded permission catalog in the same serializable transaction as installation creation. The administrator is therefore authorized immediately after successful login.

## Current scope and safeguards

This phase provides the permission catalog, persistence model, initial administrator assignment, dynamic policy provider, authorization handler, a protected permission-catalog endpoint, and database isolation tests.

Role CRUD, user invitations/deactivation, role assignment management endpoints, branch-level ABAC, and separation-of-duties workflows are not yet exposed. Do not treat the initial all-permissions administrator role as a substitute for SoD controls. Those controls are separate implementation phases. Financial posting endpoints must explicitly require their own permission policies when introduced; authentication alone never authorizes financial actions.
