# Momken Financial Core (MFC)

On-premise-first financial platform designed for one customer installation, supporting multiple companies, legal entities, and branches.

## Platform

- Backend: NestJS 11 + TypeScript (Node.js 22 LTS)
- ORM and migrations: Drizzle ORM + Drizzle Kit
- Development database: local SQLite via libSQL (auto-migrated on startup; no Docker required)
- Production database: PostgreSQL 18 with transaction-scoped tenant context and RLS
- Admin Console: Bilingual (EN/AR, LTR/RTL) mobile-first web console served at `/` (guided first-install bootstrap, sign-in, TOTP MFA, idle session warning & token extension, organization CRUD, accounting & ledger workspace, users/roles/branch ABAC/permissions RBAC with password re-verification, local licensing, and tamper-evident audit logs)
- API Reference: Interactive Swagger / OpenAPI documentation at `/api/docs` (JSON spec at `/api/docs-json`)
- Identity: locally operated MFC Identity service; no Keycloak
- Authorization: company-scoped RBAC + branch-level ABAC scoping (`ALL` / `RESTRICTED`) + mandatory MFA enforcement policies + password re-verification for sensitive permission matrix changes
- Deployment: Docker Compose
- Architecture: Modular Monolith with transaction-scoped data isolation
- Local licensing: Ed25519-signed offline entitlements (`/api/licensing/*`) with company/user quota enforcement and read/audit-export preservation on expiry
- Observability: local OpenTelemetry collection; no automatic external telemetry (planned)

## Repository status

The .NET backend and Prisma persistence layer have been retired and removed. The NestJS + Drizzle ORM backend is the active implementation baseline and serves the built-in mobile-first admin web console at `/`.

Implemented modules (backed by Drizzle ORM on both SQLite for development and PostgreSQL for production):

- **Health**: `/api/health/live` and `/api/health/ready`
- **First-install Bootstrap**: CLI (`npm run bootstrap:provision --workspace=apps/api`) and guided web setup (`/api/bootstrap/status`, `/api/bootstrap/initialize`, permanently locked once initialized)
- **Authentication & Sessions**: double-submit CSRF (`x-mfc-csrf`) + Origin validation, rate-limited login, partitioned `HttpOnly` signed session cookies, active company switching, session listing/revocation, TOTP MFA enrollment, recovery code rotation, and account lockout
- **Organization**: tenant-scoped CRUD APIs for companies, legal entities, and branches (`/api/organization/*`)
- **RBAC, Branch ABAC & MFA Policies**: custom roles, permission catalog, membership status/role management, branch-level ABAC scoping (`GET`/`PUT /api/rbac/memberships/:membershipId/branches`), company and role mandatory MFA policies (`/api/rbac/*`), CSRF protection on all mutations, and server-side current-password re-verification before saving sensitive permission matrix changes
- **Accounts & Tamper-Evident Audit**: user invitations, password activation/reset/change, hash-chained company audit events with optional HMAC verification (`GET /api/accounts/audit-events/verify`), and formula-safe CSV/JSON export (`/api/accounts/*`)
- **Finance & Accounting Ledger**: base currency/decimal settings, fiscal year period generation and lifecycle (`OPEN`/`CLOSED`/`LOCKED`) under `/api/finance/*`; chart of accounts, starter CoA seeding, balanced double-entry journals with maker-checker approval and reversal workflows, Trial Balance, Income Statement (P&L), Balance Sheet, and Account Ledger statements under `/api/ledger/*`
- **Local Licensing**: Ed25519-signed entitlement installation, quota enforcement, and grace/expiry state evaluation under `/api/licensing/*`
- **OpenAPI / Swagger**: interactive API documentation at `/api/docs`

No production-readiness or statutory financial certification is implied.

## Documentation

- [Architecture](docs/architecture/overview.md)
- [Security baseline](docs/security/baseline.md)
- [Infrastructure](docs/operations/infrastructure.md)
- [Database operations](docs/operations/database.md)
- [Docker Compose operations](docs/operations/docker-compose.md)
- [Foundation acceptance](docs/operations/foundation-acceptance.md)
- [Secure first-install bootstrap](docs/operations/initial-bootstrap.md)
- [Role-based access control](docs/security/rbac.md)
- [MFA governance and recovery](docs/security/mfa-governance.md)
- [Architecture decisions](docs/decisions/)

## Local development

Prerequisites: Node.js 22 LTS, npm (or Bun), and Git. Docker is not required for local development.

```bash
npm install
npm run dev
```

Verification scripts:

```bash
npm run build
npm run lint
npm test
```

On first run against an empty SQLite database (defaults to a local file when `DATABASE_URL` is unset in non-production), the API automatically applies the Drizzle SQLite schema migration and serves the guided first-install setup screen at `/`. Interactive API documentation is available at `/api/docs`.

PostgreSQL production migrations are generated/applied explicitly using `npm run db:generate:postgres --workspace=apps/api` and `npm run db:migrate:postgres --workspace=apps/api` with an appropriately privileged migration connection; the API runtime must use the restricted `mfc_app` login with `mfc_runtime` role. In production, the API refuses to start when `DATABASE_URL` is missing; it never falls back to the development SQLite database.

Never commit secrets, customer data, signing private keys, database dumps, or production configuration.

## Security operations

- [Secure first-install provisioning](docs/security/initial-provisioning.md)
- [Installation scope](docs/security/installation-scope.md)
- [Local authentication and session security](docs/security/authentication.md)
- [Local identity data protection](docs/security/local-identity-data.md)
- [RBAC management API and security invariants](docs/security/rbac-management.md)
- [Account lifecycle, invitations, password reset and audit events](docs/security/account-lifecycle.md)
- [Multi-factor authentication (TOTP)](docs/security/mfa.md)
