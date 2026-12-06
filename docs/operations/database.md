# Database Operations

- PostgreSQL 18 is the authoritative relational database; Prisma manages the typed model and versioned SQL migrations.
- Company-owned rows carry installation and company identifiers. Composite foreign keys prevent cross-owner relationships.
- PostgreSQL RLS is enabled and forced for company-owned organization, identity-membership, session, and RBAC tables.
- The API runtime uses a restricted non-superuser `mfc_runtime` role with no `BYPASSRLS`; the migration/admin identity is separate.
- Tenant GUC values must be transaction-local (`set_config(..., true)`) and must never be set as persistent session state on pooled connections.
- Never run runtime API traffic using the database administrator account.
