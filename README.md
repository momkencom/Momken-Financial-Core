# Momken Financial Core (MFC)

On-premise-first financial platform designed for one customer installation, supporting multiple companies, legal entities, and branches.

## Platform

- Backend: NestJS 11 + TypeScript (Node.js 22 LTS)
- ORM and migrations: Drizzle ORM + Drizzle Kit
- Development database: local SQLite via libSQL (auto-migrated on startup; no Docker required)
- Production database: PostgreSQL 18 with transaction-scoped tenant context and RLS
- Admin Console: Built-in web console served at `/` (guided first-install bootstrap, sign-in, TOTP MFA, session management, organization CRUD, users/roles/permissions RBAC, and audit log filtering/export)
- API Reference: Interactive Swagger / OpenAPI documentation at `/api/docs` (JSON spec at `/api/docs-json`)
- Identity: locally operated MFC Identity service; no Keycloak
- Authorization: company-scoped RBAC + MFA enforcement policies
- Deployment: Docker Compose
- Architecture: Modular Monolith with transaction-scoped data isolation
- Local licensing: Ed25519-signed entitlements (planned)
- Observability: local OpenTelemetry collection; no automatic external telemetry (planned)

## Repository status

The .NET backend has been retired and removed. The NestJS + Drizzle ORM backend is the active implementation baseline and serves the built-in admin web console at `/`.

Implemented modules (backed by Drizzle ORM on both SQLite for development and PostgreSQL for production):

- **Health**: `/api/health/live` and `/api/health/ready`
- **First-install Bootstrap**: CLI (`bootstrap:provision`) and guided web setup (`/api/bootstrap/status`, `/api/bootstrap/initialize`, permanently locked once initialized)
- **Authentication & Sessions**: double-submit CSRF + Origin validation, rate-limited login, partitioned `HttpOnly` signed session cookies, active company switching, session listing/revocation, TOTP MFA enrollment, recovery codes, and account lockout
- **Organization**: tenant-scoped CRUD APIs for companies, legal entities, and branches (`/api/organization/*`)
- **RBAC & MFA Policies**: custom roles, permission catalog, membership status/role management, company and role mandatory MFA policies (`/api/rbac/*`), with CSRF protection on all mutations
- **Accounts & Audit**: user invitations, password activation/reset/change, and company-scoped audit event filtering plus CSV/JSON export (`/api/accounts/*`)
- **OpenAPI / Swagger**: interactive API documentation at `/api/docs`

Accounting ledger modules (chart of accounts, journal entries, fiscal periods) and licensing are planned for subsequent iterations. No production-readiness or financial certification is implied.

## Documentation

- [Architecture](docs/architecture/overview.md)
- [Security baseline](docs/security/baseline.md)
- [Infrastructure](docs/operations/infrastructure.md)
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

On first run against an empty SQLite database, the API automatically applies the Drizzle SQLite schema migration and serves the guided first-install setup screen at `/`. Interactive API documentation is available at `/api/docs`.

PostgreSQL production migrations are generated/applied explicitly using `npm run db:generate:postgres --workspace=apps/api` and `npm run db:migrate:postgres --workspace=apps/api` with an appropriately privileged migration connection; the API runtime must use the restricted `mfc_app` login with `mfc_runtime` role.

Never commit secrets, customer data, signing private keys, database dumps, or production configuration.

## Security operations

- [Secure first-install provisioning](docs/security/initial-provisioning.md)
- [Local authentication and session security](docs/security/authentication.md)
- [RBAC management API and security invariants](docs/security/rbac-management.md)
- [Account lifecycle, invitations, password reset and audit events](docs/security/account-lifecycle.md)
- [Multi-factor authentication (TOTP)](docs/security/mfa.md)
