# Database foundation

- PostgreSQL is the authoritative relational database; EF Core 10 uses the Npgsql provider.
- One database is provisioned per customer installation. Do not multiplex unrelated customer installations into one shared database.
- A request must resolve a non-empty `InstallationScope` from authenticated server-side identity before constructing `MfcDbContext`; never accept scope identifiers as trusted client input.
- Company-owned rows carry both `InstallationId` and `CompanyId`. Composite keys and foreign keys prevent cross-owner relationships; EF Core query filters apply both identifiers by default.
- `IgnoreQueryFilters` is privileged infrastructure-only functionality and must not be exposed to ordinary application handlers.
- PostgreSQL RLS is enforced by the foundation migration and verified against a real PostgreSQL 18 instance. API request-scope resolution and mandatory use of the scoped unit-of-work still need to be wired into authenticated request handling before production use.
- Integration tests require `MFC_TEST_DB` pointing only to a disposable PostgreSQL database. Tests call `EnsureDeleted`; never point this variable at development, staging, or production data.

## PostgreSQL role separation and RLS request boundary

- `mfc_admin` is the installation/database administration identity used only for provisioning and migrations. Never use it from the API process.
- The init script provisions `mfc_app` as a non-superuser login and grants membership in `mfc_runtime`; the API connection string activates `mfc_runtime` at connection startup (`Options=-c role=mfc_runtime`).
- `mfc_runtime` is `NOLOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`, and `NOINHERIT`; it receives only CRUD privileges on the foundation tables. The API login is also non-superuser and `NOBYPASSRLS`.
- All four foundation tables have enabled and forced RLS. Company-owned rows require both transaction-local installation and company IDs. The installation table requires the transaction-local installation ID.
- Every unit of work that reads or writes scoped data must call `BeginScopedTransactionAsync` before issuing any query. API scope resolution uses the authenticated principal claims documented in `docs/security/installation-scope.md`. It sets both values using PostgreSQL `set_config(..., true)` (transaction-local). A query without the scoped transaction fails closed at the RLS layer. Commit/rollback clears the settings before a pooled connection can be reused.
- Never run normal API queries with the migration connection. Never use session-persistent `SET` for tenant identifiers.
- The Compose init script runs only when the PostgreSQL data directory is first initialized. Existing installations require an explicit, reviewed role-provisioning operation; changing Compose environment variables does not mutate an existing volume.
