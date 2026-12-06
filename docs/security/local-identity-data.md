# Local Identity Data Protection

The active TypeScript implementation must use a maintained password-hashing library with Argon2id parameters calibrated for the customer deployment. Session secrets must be generated with a cryptographically secure random source; only one-way token hashes are persisted. Authentication cookies must be Secure, HttpOnly, and SameSite protected, with CSRF defenses on state-changing browser requests.

The former ASP.NET Core Identity implementation has been removed. Login, lockout, session validation/revocation, CSRF, key management, MFA, passkeys, account recovery, and OIDC flows must be reimplemented and covered by tests before use. Do not reuse or emulate framework cryptography with custom algorithms.
