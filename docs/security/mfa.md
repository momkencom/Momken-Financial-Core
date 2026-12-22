# Multi-factor authentication (TOTP)

MFC supports user-enrolled time-based one-time passwords (TOTP, RFC 6238) with six-digit codes and a 30-second period, plus optional company-wide and role-level mandatory MFA enforcement policies (see [MFA governance](mfa-governance.md)).

## Configuration

Set `MFC_MFA_ENCRYPTION_KEY` in the private deployment `.env` file. Generate a separate 32-byte key with `openssl rand -base64 32`. The API validates that the value is canonical base64 for exactly 32 bytes at startup and refuses to start with an invalid key in production (in non-production development without a valid key, an ephemeral 32-byte development key is generated at startup). TOTP seeds are encrypted at rest with AES-256-GCM using a fresh 96-bit nonce and authentication tag. Do not reuse the cookie signing key. Back up this key securely with the database: losing it prevents MFA-enabled users from authenticating, and key rotation requires a planned re-encryption procedure.

## Enrollment and management

All `POST` requests require the authenticated session, `Origin` validation, and the double-submit `__Host-MFC.CSRF` cookie / `x-mfc-csrf` header pair.

- `GET /api/auth/mfa/status` returns whether MFA is enabled and the number of unused recovery codes.
- `POST /api/auth/mfa/enrollment` requires the current password, creates a pending secret valid for 10 minutes, and returns the secret and `otpauth://` provisioning URI once. The response is marked `Cache-Control: no-store`; the client can display the URI/secret for manual authenticator entry or QR provisioning. The pending seed is encrypted in the database.
- `POST /api/auth/mfa/enrollment/confirm` accepts `{ "code": "123456" }`. A valid code enables MFA, creates ten random recovery codes, and returns those codes once in a `no-store` response. Store them securely; the API stores only SHA-256 hashes.
- `POST /api/auth/mfa/recovery-codes/regenerate` requires the current password and one fresh TOTP code or unused recovery code, invalidates prior unused recovery codes, and returns ten fresh recovery codes once in a `no-store` response.
- `POST /api/auth/mfa/disable` accepts the current password and exactly one fresh TOTP code or unused recovery code, so users can recover if their authenticator is unavailable. It is blocked whenever the active company or an assigned role requires MFA; otherwise it disables MFA, invalidates every session by incrementing `session_version`, and marks all remaining recovery codes used.

Enabling or disabling MFA invalidates existing sessions across all companies via `session_version`, including the session used for the operation. The user must sign in again.

## Login

For MFA-enabled users, `POST /api/auth/login` additionally accepts exactly one of:

- `totpCode`: six-digit current authenticator code.
- `recoveryCode`: one of the generated 32-hex-character recovery codes, displayed with separators.

A TOTP time step is accepted once only. Verification allows one 30-second step of clock skew in either direction. Recovery codes are single-use and installation/user scoped, so they work across that user's companies within the same installation. Invalid MFA attempts count toward the existing five-failure account lockout and IP throttling controls.

## Storage and isolation

Recovery-code rows contain only hashes, are protected by installation-scoped PostgreSQL RLS, and are consumed atomically. The encrypted TOTP seed and replay-prevention counter live on the installation-scoped user record. Enrollment, enablement, recovery-code regeneration, and disablement produce append-only audit events. Raw TOTP seeds and recovery codes are not written to audit metadata.

## Current boundaries

Administrator-assisted MFA reset without a recovery code, WebAuthn/passkeys, server-side QR image generation, and automated email delivery remain out of scope. Keep recovery codes and the encryption key outside ordinary logs and support tickets.
