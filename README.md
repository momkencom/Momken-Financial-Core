# Momken Financial Core (MFC)

On-premise-first financial platform designed for one customer installation, supporting multiple companies, legal entities, and branches.

## Platform

- Backend: NestJS 11 + TypeScript (Node.js 22 LTS)
- ORM and migrations (target): Drizzle ORM + Drizzle Kit
- Development database (target): local SQLite via libSQL; no Docker required
- Production database (target): PostgreSQL 18 with transaction-scoped tenant context and RLS
- Database: PostgreSQL 18
- Frontend: Next.js + TypeScript (separate application)
- Identity: locally operated MFC Identity service; no Keycloak
- Authorization: RBAC + ABAC + Separation of Duties
- Deployment: Docker Compose
- Architecture: Modular Monolith with event-driven integration and transactional outbox
- Local licensing: Ed25519-signed entitlements
- Observability: local OpenTelemetry collection; no automatic external telemetry

## Repository status

The .NET backend has been retired and removed. The NestJS backend is the active implementation baseline. The current TypeScript API slice provides liveness/readiness checks and the initial Drizzle database adapters and SQLite/PostgreSQL schema migrations; application modules are still being migrated from Prisma and the SQLite development workflow is not yet the active end-to-end API datastore for installation, company, organization, identity, sessions, and company-scoped RBAC. Authentication, secure bootstrap, management APIs, and accounting modules must be reimplemented and revalidated before the platform is production-ready. No production-readiness or financial certification is implied.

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

Prerequisites for the in-progress Drizzle development workflow: Node.js 22 LTS, npm, and Git. Docker is not required for local development.

```bash
cd apps/api
npm ci
npm run db:migrate:sqlite
npm run start:dev
```

Note: the database adapter and schema groundwork is in place, but the existing authentication, bootstrap, account, and RBAC services still use Prisma. Do not treat SQLite-only development as fully enabled until those modules have been migrated and the integration suite passes.

The API listens on port 8080 and exposes `/api/health/live` and `/api/health/ready`. PostgreSQL production migrations are generated/applied explicitly using `npm run db:generate:postgres` and `npm run db:migrate:postgres` with an appropriately privileged migration connection; the API runtime must use the restricted `mfc_app` login with `mfc_runtime` role.

Never commit secrets, customer data, signing private keys, database dumps, or production configuration.

## Security operations

- [Secure first-install provisioning](docs/security/initial-provisioning.md)

- [Local authentication and session security](docs/security/authentication.md)

- [RBAC management API and security invariants](docs/security/rbac-management.md)

- [Account lifecycle, invitations, password reset and audit events](docs/security/account-lifecycle.md)
- [Authentication, session management and security hardening](docs/security/authentication.md)
- [Multi-factor authentication (TOTP)](docs/security/mfa.md)
