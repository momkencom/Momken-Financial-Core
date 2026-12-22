# Local authentication and sessions

The API exposes cookie-based local authentication under `/api/auth`. Cookies use the `__Host-` prefix, `Path=/`, no `Domain`, `HttpOnly` (for session cookies), `Secure`, `SameSite=None`, and `Partitioned` (enabling embedded preview/iframe support while pairing every state-changing request with double-submit CSRF tokens and `Origin`/`Host` verification).

## Configuration

Set `MFC_COOKIE_SIGNING_SECRET` to an independent cryptographically random secret of at least 32 bytes (for example, generate 48 random bytes with `openssl rand -base64 48`). Keep it outside source control and back it up through the customer's secret-management procedure. Rotating it invalidates all signed session cookies; users must sign in again. Do not reuse the bootstrap token, database password, or license signing keys. In non-production development without a configured secret, an ephemeral in-memory development secret is generated at startup. Optionally configure `MFC_SESSION_IDLE_SECONDS` (60 to 43200 seconds; defaults to `900` / 15 minutes) to tune the idle session expiration window.

## Endpoints

- `GET /api/auth/csrf`: creates a short-lived CSRF cookie (`__Host-MFC.CSRF`) and returns the matching request token.
- `POST /api/auth/login`: requires the CSRF cookie and `x-mfc-csrf` header, plus `installationId`, `companyId`, `username`, and `password`. MFA-enabled users must additionally supply exactly one `totpCode` or `recoveryCode`.
- `GET /api/auth/me`: validates the signed session cookie and returns user context, active company, accessible companies, roles, resolved permission codes, and live session expiration timing.
- `POST /api/auth/session/extend`: requires an authenticated session and CSRF header; cryptographically rotates the session token hash, emits a fresh signed session cookie, extends the idle window up to the 12-hour maximum lifetime, and records `auth.session.extended`.
- `POST /api/auth/switch-company`: validates active membership and MFA requirements in the target company and issues a fresh session cookie scoped to that company.
- `POST /api/auth/logout`: requires an authenticated session and CSRF header, revokes the database session, and expires the cookie.
- `GET /api/auth/sessions`: lists up to 100 active sessions belonging to the current user in the current company; marks the current session.
- `POST /api/auth/sessions/:sessionId/revoke`: revokes one of the current user's sessions in this company; use logout for the current session.
- `POST /api/auth/sessions/revoke-others`: revokes the current user's other active sessions in this company while retaining the current session.
- `GET /api/auth/mfa/status`, `POST /api/auth/mfa/enrollment`, `POST /api/auth/mfa/enrollment/confirm`, `POST /api/auth/mfa/recovery-codes/regenerate`, and `POST /api/auth/mfa/disable`: manage TOTP MFA and one-time recovery codes; see [MFA security](mfa.md) and [MFA governance](mfa-governance.md).

The login installation/company identifiers are untrusted selectors only. They are not authorization claims: the password and active company membership are checked inside a transaction with the corresponding tenant settings before a session is created.

## Session and password controls

- Session secrets are 256-bit random values. Only their SHA-256 hashes are stored in the database.
- The cookie contains a signed payload binding the opaque session secret to installation, company and user IDs. Its HMAC-SHA-256 signature is verified before any database lookup.
- Sessions use a configurable idle expiration window (default 15 minutes, capped at a 12-hour maximum session lifetime) and are checked against the database on every authenticated request. The admin console displays an idle session timeout warning banner before expiry with a 1-click **Extend Token** button (`POST /api/auth/session/extend`) that rotates the session token and invalidates the previous token hash. Revoked, expired, inactive-user and inactive-membership sessions are rejected.
- Passwords use per-user salted `scrypt` hashes. Unknown usernames still perform a dummy `scrypt` operation to reduce account-enumeration timing differences.
- Five failed password or MFA verification attempts lock the account for 15 minutes. A database-backed atomic client-IP limiter allows five login requests per five-minute window across API processes and all companies in the same installation. Only an HMAC-SHA-256 digest of the IP is stored; expired limiter rows are pruned during login requests.
- CSRF protection enforces both the double-submit `__Host-MFC.CSRF` cookie / `x-mfc-csrf` header and `Origin` host matching against `X-Forwarded-Host` or `Host` on every state-changing `POST`/`PUT`/`PATCH`/`DELETE` request.

## Deployment notes and remaining scope

- `MFC_TRUSTED_PROXY_CIDRS` optionally accepts comma-separated trusted proxy IPs/CIDRs. When unset, Express trusts the immediate reverse proxy hop (`trust proxy = 1`); configure explicit CIDRs in production deployments behind known proxies.
- Account invitation/activation, administrator-issued password reset, password change, installation-wide session-version invalidation, and append-only company-scoped audit events are implemented in [account lifecycle](account-lifecycle.md). TOTP MFA and company/role mandatory MFA governance policies are implemented in [MFA security](mfa.md) and [MFA governance](mfa-governance.md). Passkeys/WebAuthn, session device metadata, and automated email delivery remain out of scope.
- Session listing and revocation are scoped to the authenticated user's current company. The API does not expose session token hashes or cookie values.
- Keep `mfc_admin` restricted to migrations and offline provisioning in PostgreSQL deployments. The API must connect using the restricted `mfc_app` login and `mfc_runtime` role; never give the API the admin connection string.
