# Local identity data model

The local identity persistence foundation stores user accounts, password credential hashes, company memberships, and refresh-session hashes inside the installation database.

## Security properties

- Usernames and normalized emails are unique within an installation, not globally.
- Passwords are never represented as plaintext columns. The credential table stores only an encoded password hash and a concurrency stamp.
- Refresh tokens are never represented as plaintext columns. Sessions store only a token hash.
- All identity tables have forced PostgreSQL row-level security scoped to `mfc.installation_id`; the runtime role is non-superuser and cannot bypass RLS.
- Membership rows are installation-scoped rather than company-scoped so an authenticated user can enumerate their own eligible companies during company selection. The identity/application service MUST verify the specific `(installation, company, user)` active membership before issuing a company-scoped identity or changing the active company. RLS does not replace that authorization check.
- The API's current claim resolver is not yet an authentication system. No login endpoint, token issuance, MFA, passkeys, recovery, or OIDC flow is enabled by this schema stage.

## Deferred security work

Password hashing parameters and rehash policy, credential verification, lockout/rate limiting, login-safe installation resolution, session rotation/reuse detection, token signing/key rotation, MFA secret encryption/key management, recovery codes, and WebAuthn must be implemented and tested before exposing authentication endpoints.
