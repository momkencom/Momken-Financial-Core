# ADR-0004: NestJS and Prisma Backend (Superseded)

- Status: Superseded by ADR-0005
- Date: 2026-12-06
- Supersedes: ADR-0001

## Decision

Historical decision: use NestJS 11 with TypeScript on Node.js 22 LTS and Prisma 6 for PostgreSQL data access and migrations. Keep PostgreSQL 18 and Docker Compose. The architecture remains an on-premise modular monolith.

## Rationale

The project standardizes its backend on TypeScript, allowing shared language conventions, validation patterns, tooling, and developer workflows with the Next.js frontend. Prisma provides a typed data model and versioned SQL migrations while PostgreSQL remains authoritative for constraints and row-level security.

## Security constraints

- Runtime database access uses a dedicated non-superuser login that assumes the restricted `mfc_runtime` role; it must never use the migration/admin credentials.
- PostgreSQL RLS is enabled and forced on company-owned tables. Tenant context is set transaction-locally and missing context fails closed.
- Cross-company foreign keys remain composite and include installation/company ownership.
- Prisma is not treated as a substitute for database constraints, authorization, or security tests.
- Authentication, secure first-install provisioning, RBAC management, ABAC, SoD, and financial controls must be implemented and tested in the TypeScript backend before production use.

## Consequences

The former .NET implementation and EF Core migrations are retired. This decision was superseded by ADR-0005; Drizzle schemas and migrations are now authoritative. Existing .NET tests do not transfer automatically; equivalent TypeScript and PostgreSQL integration tests are required.
