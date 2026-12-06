# ADR-0005: Drizzle ORM with SQLite Development and PostgreSQL Production

- Status: Accepted
- Date: 2026-12-07
- Supersedes the ORM/database selection in ADR-0004

## Decision

Use Drizzle ORM and Drizzle Kit for all NestJS persistence. Local development uses a file-backed SQLite database through the asynchronous libSQL client; it must run directly on the developer machine without Docker. Production uses PostgreSQL 18 through the node-postgres driver. Maintain separate Drizzle schema and migration histories where dialect differences require it.

## Security and portability requirements

- PostgreSQL remains the production authority for composite tenant constraints, row-level security, forced RLS, runtime roles, and transaction-local tenant context.
- SQLite development must preserve domain behavior and uniqueness/relational constraints where supported, but it is not a substitute for PostgreSQL RLS integration tests.
- Every tenant-owned read and write must explicitly constrain installation and company identifiers in application queries. PostgreSQL RLS provides an independent enforcement boundary.
- Do not use Docker for development. Production Docker Compose remains a deployment option only.
- Do not switch application modules to SQLite until their Prisma data access has been migrated and equivalent tests pass.

## Migration status

The Drizzle dual-dialect adapters, 16-table initial schema declarations, generated migration baselines, and SQLite smoke tests are established. Authentication, bootstrap, accounts, and RBAC services remain on Prisma during staged migration. PostgreSQL migration generation has not yet been applied to a production or persistent database. Schema constraints and RLS parity must be completed and tested before Prisma dependencies or files are removed.
