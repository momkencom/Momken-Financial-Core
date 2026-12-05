# MFC-PLAN-01 Foundation Acceptance Criteria

Every gate is mandatory. A passing average cannot compensate for a failed critical security or data-integrity test.

1. Architecture: modular boundaries, explicit contracts, versioned configuration.
2. Identity: login, MFA, passkeys, recovery, session lifecycle, token rotation and reuse detection.
3. Authorization: RBAC + ABAC + SoD; server-side enforcement and cross-company negative tests.
4. Data: PostgreSQL migrations, constraints, transaction behavior, idempotency, tenant isolation.
5. Licensing: offline verification of Ed25519-signed entitlements; safe behavior after expiry that preserves customer data access/export according to policy.
6. Audit and keys: integrity verification, key separation, rotation and recovery evidence.
7. API and UI: OpenAPI, validation, versioning, Arabic/English and RTL/LTR responsive behavior.
8. Infrastructure: Compose deployment, environment separation, health checks, least privilege.
9. Recovery: encrypted backup and successful restore/PITR rehearsal with measured RPO/RTO.
10. Operations: local monitoring, signed upgrade validation, migration rehearsal, rollback evidence.
11. Independent review: evidence review and unresolved defect register.

Certification is issued only after test reports, configuration evidence, security review, and operational drills are attached. Foundation certification does not mean the full financial product is commercially ready.
