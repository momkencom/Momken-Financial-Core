# Account lifecycle and security events

All endpoints are under `/api`. Authenticated state-changing requests require the `x-mfc-csrf` header paired with the `__Host-MFC.CSRF` cookie and matching `Origin`/`Host` validation. The browser must obtain a token from `GET /api/auth/csrf` first.

## Endpoints

- `POST /api/accounts/invitations` — requires `users.manage`; body: `{ "username": "new.user", "roleIds": [] }`. Creates an inactive installation user, an active membership in the caller's company, optional custom-role assignments, and a 256-bit one-time invitation token. Returns the token once to the authorized administrator for secure out-of-band handoff. The token expires after 24 hours.
- `POST /api/auth/activate` — public one-time activation; body: `{ "token": "...", "password": "..." }`. Requires CSRF. Sets the initial password and activates the user.
- `POST /api/accounts/password-resets` — requires `users.manage`; body: `{ "membershipId": "..." }`. Issues a one-time password reset token for an active membership. Returns the token once for secure out-of-band handoff; it expires after 30 minutes.
- `POST /api/auth/reset-password` — public one-time reset; body: `{ "token": "...", "password": "..." }`. Requires CSRF.
- `POST /api/accounts/me/password` — authenticated password change; body: `{ "currentPassword": "...", "newPassword": "..." }`. Revokes the current session cookie after success.
- `GET /api/accounts/audit-events` — returns filtered, paginated company audit events (`action`, `actorUserId`, `targetUserId`, `from`, `to`, `search`, `limit`, `offset`) plus available action types; requires `audit.read`.
- `GET /api/accounts/audit-events/export` — exports filtered company audit events (`format=csv|json`, applying formula-injection neutralization on CSV cells); requires `audit.read`.

## Security controls

- Invitation and reset tokens contain installation/company scope selectors plus 256 bits of random entropy. Only SHA-256 token digests are persisted. Scope values are untrusted selectors; tenant scope and PostgreSQL RLS are enforced before token lookup.
- Tokens are purpose-bound, expire, and are consumed with a conditional database update inside the same transaction as the account change. Replays and concurrent double consumption fail.
- New invitees are inactive and have no password hash until activation. Usernames are unique per installation and normalized to uppercase.
- Passwords must be 12–256 characters and contain upper-case, lower-case and numeric characters. Passwords use per-user salted `scrypt` hashes.
- Password reset and password change increment the user's installation-wide `session_version`. Authentication compares the session's stored version with the current user version, invalidating sessions in every company without bypassing company RLS. Sessions in the current company are also explicitly revoked.
- Audit events are written in the same transaction as the account change. PostgreSQL RLS scopes them by installation and company. The runtime role can read and append events but cannot update or delete them; a database trigger rejects mutation attempts.
- Account tokens are tenant-scoped by PostgreSQL RLS. The runtime role has select/insert/update only; no delete permission.

## Delivery limitation

No SMTP or email provider is configured in this deployment. Invitation and reset APIs therefore return the one-time raw token to an authorized administrator for secure manual delivery. Do not paste tokens into tickets, chat, source control, or ordinary logs. Configure an authenticated mail/outbox delivery service before enabling automated email workflows. Tokens are not written to audit metadata.

## Scope limitations

- Reset tokens are issued by an administrator with `users.manage`; public unauthenticated reset-request endpoints are intentionally not provided, avoiding account enumeration until a delivery service is integrated.
- Account state changes and session-version invalidation apply to the installation-wide user; membership activation/deactivation remains company-scoped.
- TOTP MFA and recovery codes are implemented separately in [MFA security](mfa.md) and [MFA governance](mfa-governance.md). Passkeys/WebAuthn, password history, breached-password screening, email verification, and automated mail delivery remain out of scope.
