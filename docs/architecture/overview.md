# MFC Architecture Overview

## Product boundary

MFC is a separately deployable commercial product. Each customer receives an isolated installation and database deployment. An installation may host multiple companies, legal entities, and branches. Customer financial and identity data remains under customer control.

## Architecture style

The first release uses a modular monolith implemented with ASP.NET Core on .NET 10 LTS. Modules communicate through explicit application contracts. Cross-module asynchronous work uses domain/integration events and a transactional outbox; direct database writes by external systems are prohibited.

## Initial bounded contexts

- Identity and Access: users, credentials, MFA, passkeys, sessions, clients, authorization policies.
- Tenant and Organization: customer installation, companies, legal entities, branches, organizational context.
- Licensing: signed local entitlements and feature evaluation.
- Audit: append-only security and business audit records, integrity verification.
- Platform Operations: health, configuration, backup/restore coordination, upgrade metadata.
- API: versioned REST endpoints and OpenAPI contracts.

Accounting domains will be introduced in MFC-PLAN-02, not prematurely implemented in the platform foundation.

## Data isolation

A customer installation has its own PostgreSQL deployment. Within it, company/entity/branch context is explicit, mandatory, and enforced in server-side authorization and data-access boundaries. PostgreSQL row-level security is defense in depth, not a replacement for application authorization. Tests must attempt cross-company and cross-entity access.

## Security boundaries

- No secrets in source control or container images.
- Signing keys are separate from the application database.
- External integrations receive distinct identities and narrowly scoped permissions.
- Authentication and authorization are separate concerns.
- Financially sensitive actions require human-authorized approval workflows.
- Audit hash chains provide tamper evidence, not protection against a fully compromised host and all signing keys.

## Deployment

Docker Compose is the baseline deployment. Development, staging, and production are separate environments with separate credentials, databases, keys, and data. Kubernetes may be an optional future deployment profile, not a first-release dependency.

## Data ownership boundary

Each customer installation is a separately deployed MFC instance with its own PostgreSQL database. Within an installation, a company is the mandatory data-access boundary; legal entities and branches are children of that company. `InstallationScope` is required by `MfcDbContext`, and EF Core global filters scope company-owned records to both the active installation and company. Composite primary/foreign keys preserve the same ownership boundary in the relational model. Database-level row security is a separate defense-in-depth requirement and is not yet certified by this foundation slice.
