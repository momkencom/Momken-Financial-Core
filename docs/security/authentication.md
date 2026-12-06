# Local authentication and sessions

The API exposes cookie-based local authentication under `/api/auth`. HTTPS is mandatory: authentication cookies are always `Secure` and use the `__Host-` prefix, `Path=/`, no `Domain`, and `SameSite=Strict`.

## Configuration

Set `MFC_COOKIE_SIGNING_SECRET` to an independent cryptographically random secret of at least 32 bytes (for example, generate 48 random bytes with `openssl rand -base64 48`). Keep it outside source control and back it up through the customer's secret-management procedure. Rotating it invalidates all signed session cookies; users must sign in again. Do not reuse the bootstrap token, database password, or license signing keys.

## Endpoints

- `GET /api/auth/csrf`: creates a short-lived CSRF cookie and returns the matching request token.
- `POST /api/auth/login`: requires the CSRF cookie and `X-MFC-CSRF` header, plus `installationId`, `companyId`, `username`, and `password`.
- `GET /api/auth/me`: validates the signed session cookie and active database session/membership.
- `POST /api/auth/logout`: requires an authenticated session and CSRF header, revokes the database session, and expires the cookie.

The login installation/company identifiers are untrusted selectors only. They are not authorization claims: the password and active company membership are checked inside a transaction with the corresponding PostgreSQL tenant settings before a session is created.

## Session and password controls

- Session secrets are 256-bit random values. Only their SHA-256 hashes are stored in PostgreSQL.
- The cookie contains a signed payload binding the opaque session secret to installation, company and user IDs. Its HMAC-SHA-256 signature is verified before any database lookup.
- Sessions expire after 12 hours and are checked against PostgreSQL on every authenticated request. Revoked, expired, inactive-user and inactive-membership sessions are rejected.
- Passwords use salted scrypt hashes. Unknown usernames still perform a dummy scrypt operation to reduce account-enumeration timing differences.
- Five failed password attempts lock the account for 15 minutes. A per-process client-IP limiter allows five login requests per five-minute window.
- CSRF uses a random double-submit token, `SameSite=Strict` cookies and a required `X-MFC-CSRF` header on state-changing authentication requests.

## Deployment notes and remaining hardening

- The IP limiter is process-local and resets when the API restarts. Before horizontal scaling, replace it with a shared, atomic limiter (for example PostgreSQL or Redis) and configure trusted proxy IP handling explicitly. Do not trust arbitrary forwarded headers.
- Account invitation/activation, administrator-issued password reset, password change, installation-wide session-version invalidation, and append-only company-scoped audit events are implemented in [account lifecycle](account-lifecycle.md). MFA/TOTP, passkeys/WebAuthn, session listing/revocation UI, and automated email delivery remain out of scope.
- Keep `mfc_admin` restricted to migrations and offline provisioning. The API must connect using the restricted `mfc_app` login and `mfc_runtime` role; never give the API the admin connection string.
