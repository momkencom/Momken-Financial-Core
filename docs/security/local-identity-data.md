# Local Identity Data Protection

The active TypeScript implementation hashes passwords using Node.js `crypto.scrypt` with per-user 16-byte random salts (`64-byte` derived keys) and constant-time `timingSafeEqual` verification, including a dummy `scrypt` path for unknown usernames. Session secrets, CSRF tokens, invitation/reset tokens, and MFA recovery codes are generated from `crypto.randomBytes`; only SHA-256 hashes are persisted for tokens and recovery codes, and TOTP seeds are encrypted at rest with AES-256-GCM (`MFC_MFA_ENCRYPTION_KEY`).

Authentication cookies use `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned`, and `__Host-` naming, paired with double-submit `x-mfc-csrf` + `Origin` validation on all state-changing browser requests. Login, account lockout, IP throttling, session management, company switching, MFA governance, and account lifecycle flows are implemented and covered by automated tests; WebAuthn/passkeys and OAuth 2.0 / OIDC provider flows remain planned.
