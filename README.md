# Momken Financial Core (MFC)

On-premise-first financial platform designed for one customer installation, supporting multiple companies, legal entities, and branches.

## Approved platform decisions

- Backend: .NET 10 LTS / ASP.NET Core
- Frontend: Next.js + TypeScript
- Database: PostgreSQL with Entity Framework Core and Npgsql
- Identity: locally operated MFC Identity service; no Keycloak
- Authorization: RBAC + ABAC + Separation of Duties
- Deployment: Docker Compose
- Architecture: Modular Monolith with event-driven integration and transactional outbox
- Local licensing: Ed25519-signed entitlements
- Observability: local OpenTelemetry collection; no automatic external telemetry

## Repository status

This repository is the implementation workspace for MFC-PLAN-01 (Platform Foundation). The project is under active foundation development; no production-readiness or financial certification is implied by repository creation.

## Documentation

- [Architecture](docs/architecture/overview.md)
- [Security baseline](docs/security/baseline.md)
- [Infrastructure](docs/operations/infrastructure.md)
- [Foundation acceptance](docs/operations/foundation-acceptance.md)
- [Secure first-install bootstrap](docs/operations/initial-bootstrap.md)
- [Role-based access control](docs/security/rbac.md)
- [Architecture decisions](docs/decisions/)

## Local development

Prerequisites: .NET 10 SDK, Docker Engine with Compose, Git, and Node.js LTS for the web application (added in the relevant phase).

Never commit secrets, customer data, signing private keys, database dumps, or production configuration.
