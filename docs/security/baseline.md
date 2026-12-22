# MFC Security Baseline

## Identity

MFC owns its local identity service. Keycloak is not used. The implementation uses maintained cryptographic primitives and standards (`node:crypto` `scrypt`, AES-256-GCM, HMAC-SHA-256, RFC 6238 TOTP) rather than custom cryptographic algorithms.

Implemented capabilities include salted `scrypt` password authentication, TOTP MFA, single-use recovery codes, mandatory company and role MFA governance policies, idle session timeout warning and token rotation, session listing/revocation, company context switching, and account invitation/reset lifecycle. Planned capabilities include WebAuthn/passkeys, refresh-token rotation for external integrations, and local OAuth 2.0 / OpenID Connect.

## Authorization

Authorization enforces company-scoped RBAC server-side with explicit customer installation, company, role, and permission context, plus server-side current-password re-verification for sensitive RBAC permission matrix changes. Deny-by-default applies. Branch-level ABAC and financial Separation of Duties workflows will expand alongside the upcoming ledger modules.

## Secrets and keys

Signing and encryption keys must be stored separately from PostgreSQL and protected by customer-controlled host security. Key backup, rotation, revocation, and recovery procedures must be tested. Private keys must never be committed.

## Audit

Security-sensitive events are recorded with actor, action, target, context, outcome, and timestamp. Audit storage is append-only (enforced by database permissions/triggers in PostgreSQL) with filtering and formula-safe CSV/JSON export. Hash chaining alone is not treated as a complete defense against host compromise.

## Operational controls

- HTTPS in deployed environments.
- `Secure`, `HttpOnly`, `SameSite=None`, `Partitioned` cookies for browser sessions paired with double-submit `x-mfc-csrf` and `Origin` validation on state-changing routes.
- No access or refresh tokens in browser local storage.
- Rate limiting and credential-stuffing protections.
- No production secrets or customer records in tests or demo seeds.
- No automatic export of customer telemetry or financial data.
