# Local authentication and sessions

The API exposes cookie-based local authentication under `/api/auth`. HTTPS is mandatory: authentication cookies are always `Secure` and use the `__Host-` prefix, `Path=/`, no `Domain`, and `SameSite=Strict`.

## Configuration

Set `MFC_COOKIE_SIGNING_SECRET` to an independent cryptographically random secret of at least 32 bytes (for example, generate 48 random bytes with `openssl rand -base64 48`). Keep it outside source control and back it up through the customer's secret-management procedure. Rotating it invalidates all signed session cookies; users must sign in again. Do not reuse the bootstrap token, database password, or license signing keys.

## Endpoints

- `GET /api/auth/csrf`: creates a short-lived CSRF cookie and returns the matching request token.
- `POST /api/auth/login`: requires the CSRF cookie and `X-MFC-CSRF` header, plus `installationId`, `companyId`, `username`, and `password`. MFA-enabled users must additionally supply exactly one `totpCode` or `recoveryCode`.
- `GET /api/auth/me`: validates the signed session cookie and active database session/membership.
- `POST /api/auth/logout`: requires an authenticated session and CSRF header, revokes the database session, and expires the cookie.
- `GET /api/auth/sessions`: lists up to 100 active sessions belonging to the current user in the current company; marks the current session.
- `POST /api/auth/sessions/:sessionId/revoke`: revokes one of the current user's sessions in this company; use logout for the current session.
- `POST /api/auth/sessions/revoke-others`: revokes the current user's other active sessions in this company while retaining the current session.
- `GET /api/auth/mfa/status`, `POST /api/auth/mfa/enrollment`, `POST /api/auth/mfa/enrollment/confirm`, and `POST /api/auth/mfa/disable`: manage optional TOTP MFA and one-time recovery codes; see [MFA security](mfa.md).

The login installation/company identifiers are untrusted selectors only. They are not authorization claims: the password and active company membership are checked inside a transaction with the corresponding PostgreSQL tenant settings before a session is created.

## Session and password controls

- Session secrets are 256-bit random values. Only their SHA-256 hashes are stored in PostgreSQL.
- The cookie contains a signed payload binding the opaque session secret to installation, company and user IDs. Its HMAC-SHA-256 signature is verified before any database lookup.
- Sessions expire after 12 hours and are checked against PostgreSQL on every authenticated request. Revoked, expired, inactive-user and inactive-membership sessions are rejected.
- Passwords use salted scrypt hashes. Unknown usernames still perform a dummy scrypt operation to reduce account-enumeration timing differences.
- Five failed password or MFA verification attempts lock the account for 15 minutes. A PostgreSQL-backed atomic client-IP limiter allows five login requests per five-minute window across API processes and all companies in the same installation. Only an HMAC-SHA-256 digest of the IP is stored; expired limiter rows are pruned during login requests.
- CSRF uses a random double-submit token, `SameSite=Strict` cookies and a required `X-MFC-CSRF` header on state-changing authentication requests.

## Deployment notes and remaining hardening

- `MFC_TRUSTED_PROXY_CIDRS` optionally accepts comma-separated trusted proxy IPs/CIDRs. It is empty by default, so Express does not trust forwarded headers. Configure only the exact reverse proxies that connect to the API; never use `*` or trust arbitrary `X-Forwarded-For` values.
- Account invitation/activation, administrator-issued password reset, password change, installation-wide session-version invalidation, and append-only company-scoped audit events are implemented in [account lifecycle](account-lifecycle.md). Passkeys/WebAuthn, session device metadata, and automated email delivery remain out of scope. TOTP MFA is implemented as an optional user-enrolled control; mandatory installation/role policy is not yet available.
- Session listing and revocation are scoped to the authenticated user's current company. The API does not expose session token hashes or cookie values.
- Keep `mfc_admin` restricted to migrations and offline provisioning. The API must connect using the restricted `mfc_app` login and `mfc_runtime` role; never give the API the admin connection string.
