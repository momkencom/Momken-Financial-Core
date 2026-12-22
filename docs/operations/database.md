# Database Operations

- PostgreSQL 18 is the authoritative relational database; Drizzle manages the typed schema and versioned SQL migrations.
- Company-owned rows carry installation and company identifiers. Composite foreign keys prevent cross-owner relationships.
- PostgreSQL RLS is enabled and forced for company-owned organization, identity-membership, session, RBAC, account-token and audit-event tables. The login-rate-limit table uses installation-level RLS so throttling is shared across companies within one installation.
- The API runtime uses a restricted non-superuser `mfc_runtime` role with no `BYPASSRLS`; the migration/admin identity is separate.
- Tenant GUC values must be transaction-local (`set_config(..., true)`) and must never be set as persistent session state on pooled connections.
- Never run runtime API traffic using the database administrator account.

- Login IP throttling uses an atomic PostgreSQL upsert under installation scope (shared across its companies); IP addresses are stored only as keyed HMAC digests. Expired rows are pruned during login requests.

- PostgreSQL integrity constraints, forced tenant RLS policies, append-only audit enforcement and runtime grants are installed by the second Drizzle migration (`0001_postgres_integrity_rls.sql`).
- Validate tenant isolation against dedicated disposable admin/runtime test credentials with `MFC_TEST_ADMIN_URL`, `MFC_TEST_RUNTIME_URL`, then run `npm run db:verify:rls --workspace=apps/api`. This is an integration check and is not part of the SQLite-only development test suite.
- For zero-Docker local development, when `DATABASE_URL` is unset in non-production (`NODE_ENV=development` or `NODE_ENV=test`), the API uses a local SQLite database via libSQL (`MFC_SQLITE_PATH`, defaulting to `.data/momken-dev.sqlite`) and automatically applies Drizzle SQLite migrations on startup.
