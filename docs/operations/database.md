# Database foundation

- PostgreSQL is the authoritative relational database; EF Core 10 uses the Npgsql provider.
- One database is provisioned per customer installation. Do not multiplex unrelated customer installations into one shared database.
- A request must resolve a non-empty `InstallationScope` from authenticated server-side identity before constructing `MfcDbContext`; never accept scope identifiers as trusted client input.
- Company-owned rows carry both `InstallationId` and `CompanyId`. Composite keys and foreign keys prevent cross-owner relationships; EF Core query filters apply both identifiers by default.
- `IgnoreQueryFilters` is privileged infrastructure-only functionality and must not be exposed to ordinary application handlers.
- PostgreSQL RLS policies, non-owner application roles, migrations, transaction-local session context, and pooled-connection reset tests remain a mandatory follow-up before production use. This slice does not claim RLS enforcement.
- Integration tests require `MFC_TEST_DB` pointing only to a disposable PostgreSQL database. Tests call `EnsureDeleted`; never point this variable at development, staging, or production data.
