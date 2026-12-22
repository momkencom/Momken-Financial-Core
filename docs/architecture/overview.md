# MFC Architecture Overview

## Product boundary

MFC is a separately deployable commercial product. Each customer receives an isolated installation and database deployment. An installation may host multiple companies, legal entities, and branches. Customer financial and identity data remains under customer control.

## Architecture style

The backend is a NestJS 11 / TypeScript modular monolith using Drizzle ORM for persistence, with PostgreSQL as the authoritative production store and local SQLite (via libSQL) for zero-Docker development. Modules communicate through explicit application contracts. Cross-module asynchronous work uses domain/integration events and a transactional outbox; direct database writes by external systems are prohibited.

## Initial bounded contexts

- Identity and Access: users, credentials, MFA (TOTP + recovery codes), sessions, company switching, RBAC authorization policies, branch-level ABAC scoping (`ALL` / `RESTRICTED`), and password re-verification for sensitive permission updates.
- Tenant and Organization: customer installation, companies, legal entities, branches, and CRUD management APIs (`/api/organization/*`).
- Finance and Accounting Ledger: company finance settings, fiscal period management (`OPEN`/`CLOSED`/`LOCKED`), Chart of Accounts, balanced double-entry journals with Segregation-of-Duties approval & reversal workflows, Trial Balance, Income Statement (P&L), Balance Sheet, and Account Ledger statements (`/api/finance/*`, `/api/ledger/*`).
- Licensing: Ed25519-signed offline entitlements, company/user quota checks, and grace/expiry enforcement (`/api/licensing/*`).
- Audit: append-only hash-chained security and business audit records, integrity verification (`/api/accounts/audit-events/verify`), filtering, and formula-neutralized CSV/JSON export.
- Platform Operations: health, CLI and guided web first-install bootstrap, configuration, backup/restore coordination, upgrade metadata.
- API & Admin Console: REST endpoints, interactive OpenAPI/Swagger documentation at `/api/docs`, and the built-in bilingual (EN/AR) mobile-first admin web console at `/`.

## Data isolation

A customer installation has its own PostgreSQL deployment in production (or local SQLite database in development). Within it, company/entity/branch context is explicit, mandatory, and enforced in server-side authorization and data-access boundaries. PostgreSQL row-level security is defense in depth, not a replacement for application authorization. Drizzle operations on company-owned data must run inside `withTenantScope(...)`, which executes a transaction setting transaction-local `mfc.installation_id` and `mfc.company_id` values on PostgreSQL. Tests must attempt cross-company and cross-entity access.

## Security boundaries

- No secrets in source control or container images.
- Signing and MFA encryption keys are separate from the application database.
- External integrations receive distinct identities and narrowly scoped permissions.
- Authentication and authorization are separate concerns.
- Sensitive RBAC permission matrix changes require a security confirmation dialog and server-side current-password re-verification.
- Financially sensitive actions require human-authorized approval workflows.
- Audit hash chains provide tamper evidence, not protection against a fully compromised host and all signing keys.

## Deployment

Docker Compose is the baseline deployment. Development, staging, and production are separate environments with separate credentials, databases, keys, and data. Kubernetes may be an optional future deployment profile, not a first-release dependency. In local development (`npm run dev`), the API listens on port `3000`; in Node production it defaults to `PORT` (`8080`); in the reference Docker Compose deployment, the API runtime is bound to loopback on host port `8081` and PostgreSQL is only reachable on the private Compose network.

## Data ownership boundary

Each customer installation is a separately deployed MFC instance with its own PostgreSQL database. Within an installation, a company is the mandatory data-access boundary; legal entities and branches are children of that company. Composite primary/foreign keys preserve the same ownership boundary in the relational model. RLS is enabled and forced on company-owned tables; the API connects through a non-superuser, non-BYPASSRLS role.
