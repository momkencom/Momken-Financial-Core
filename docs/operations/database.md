# Database Operations

- PostgreSQL 18 is the authoritative relational database; Prisma manages the typed model and versioned SQL migrations.
- Company-owned rows carry installation and company identifiers. Composite foreign keys prevent cross-owner relationships.
- PostgreSQL RLS is enabled and forced for company-owned organization, identity-membership, session, RBAC, account-token and audit-event tables. The login-rate-limit table uses installation-level RLS so throttling is shared across companies within one installation.
- The API runtime uses a restricted non-superuser `mfc_runtime` role with no `BYPASSRLS`; the migration/admin identity is separate.
- Tenant GUC values must be transaction-local (`set_config(..., true)`) and must never be set as persistent session state on pooled connections.
- Never run runtime API traffic using the database administrator account.

- Login IP throttling uses an atomic PostgreSQL upsert under installation scope (shared across its companies); IP addresses are stored only as keyed HMAC digests. Expired rows are pruned during login requests.
