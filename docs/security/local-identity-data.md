# Local identity and authentication

The local identity service uses the installation database and does not depend on a cloud identity provider.

## Implemented in this stage

- Username/password login with ASP.NET Core `PasswordHasher<TUser>` encoded password hashes and rehash-on-success support.
- Installation and company IDs are accepted only as an untrusted login lookup scope. They do not become authenticated claims until the password and active company membership have both been verified.
- Five failed password attempts trigger a 15-minute account lockout. A concurrency stamp protects account lockout counters against lost updates.
- Successful login creates a random 256-bit session secret. Only its SHA-256 hash is stored in `user_sessions`; the secret is carried only inside the protected, encrypted authentication cookie.
- Authentication cookie: `__Host-MFC.Auth`, HttpOnly, Secure, SameSite=Strict, 12-hour lifetime. The cookie is validated against the live database session and the user's current enabled status and active company membership on every authenticated request.
- Logout revokes the database session and expires the cookie. Revoked, expired, disabled-user, and inactive-membership sessions are rejected.
- Login and logout require an antiforgery request token from `GET /auth/csrf`, sent in the `X-MFC-CSRF` header. The antiforgery cookie is HttpOnly, Secure, and SameSite=Strict.
- Login attempts are limited to five per client IP per five-minute window.
- Data Protection keys are persisted to the named Docker volume at `/var/lib/mfc/keys` in the Compose deployment. Protect and back up this volume separately from the database; loss of keys invalidates existing authentication cookies.

## Routes

- `GET /auth/csrf` — issue antiforgery cookie and request token.
- `POST /auth/login` — authenticate user and active company membership.
- `GET /auth/me` — return the authenticated identity and active scope.
- `POST /auth/logout` — revoke the current session.

## Important limitations

- No self-service registration or initial administrator bootstrap endpoint is exposed.
- MFA/TOTP, passkeys/WebAuthn, recovery codes, password reset, session refresh/rotation and reuse detection, OIDC/OAuth provider flows, role/permission authorization, and security event audit logging are not yet implemented.
- The 12-hour session is deliberately bounded; this stage does not claim to provide a refresh-token lifecycle.
- The API must be served over HTTPS. Secure cookies are not sent over plain HTTP.
- Data Protection key encryption-at-rest and key rotation/backup procedures remain deployment-hardening work. Restrict filesystem access to the API service account.
- The API still requires a trusted provisioning process to create the initial installation, company, administrator, password credential, and active membership.

## Tenant and database controls

- All identity tables have forced PostgreSQL row-level security scoped to `mfc.installation_id`; the runtime role is non-superuser and cannot bypass RLS.
- Membership rows are installation-scoped to support company selection, but the login and cookie-validation paths verify the exact active `(installation, company, user)` membership before issuing or accepting a company-scoped identity.
- The login lookup scope is not authorization. It only narrows database rows; no authenticated claims are emitted until credentials and membership pass.
