# MFC Security Baseline

## Identity

MFC owns its local identity service. Keycloak is not used. The implementation will use maintained security libraries and standards rather than custom cryptographic or authentication protocols.

Planned capabilities include password authentication, TOTP MFA, recovery codes, WebAuthn/passkeys, account recovery, per-device sessions, refresh-token rotation and reuse detection, and local OAuth 2.0 / OpenID Connect for integrations.

## Authorization

Authorization combines RBAC, ABAC, and Separation of Duties. Policies are evaluated server-side with explicit customer installation, company, legal entity, branch, role, and action context. Deny-by-default applies.

## Secrets and keys

Signing and encryption keys must be stored separately from PostgreSQL and protected by customer-controlled host security. Key backup, rotation, revocation, and recovery procedures must be tested. Private keys must never be committed.

## Audit

Security-sensitive events are recorded with actor, action, target, context, outcome, and timestamp. Audit storage is append-only at the application boundary with integrity verification. Hash chaining alone is not treated as a complete defense against host compromise.

## Operational controls

- HTTPS in deployed environments.
- Secure, HttpOnly, SameSite cookies for browser sessions.
- No access or refresh tokens in browser local storage.
- Rate limiting and credential-stuffing protections.
- No production secrets or customer records in tests or demo seeds.
- No automatic export of customer telemetry or financial data.
