# MFA governance

MFA remains user-enrollable, with optional enforcement policies scoped to a company or role.

## Policy controls

All `PATCH` policy mutations require an active company Administrator session, `Origin` validation, and the `x-mfc-csrf` header paired with `__Host-MFC.CSRF`.

- `GET /api/rbac/security/mfa/policy` returns current company and role policies (Administrator only).
- `PATCH /api/rbac/security/mfa/company-policy` with `{ "required": true | false }` controls company-wide enforcement.
- `PATCH /api/rbac/security/mfa/roles/:roleId` with `{ "required": true | false }` controls role enforcement.
- Only an active company Administrator may read or change policies. Changes are audited.
- Enabling a policy is rejected while any active user in its scope is not enrolled. Role assignment to an MFA-required role is rejected for unenrolled users. MFA cannot be disabled while a company or assigned role requires it.
- While company-wide MFA is mandatory, invitations are paused because new users need authenticated enrollment. Enroll existing users before enabling the policy.

## Recovery codes

`POST /api/auth/mfa/recovery-codes/regenerate` (requires CSRF + Origin validation) requires the current password and exactly one fresh TOTP or unused recovery code. It consumes the supplied recovery code when used, invalidates all previous codes, creates ten new hashed one-time codes, and audits rotation. The response is `no-store`; codes are returned once.

Recovery codes are scoped to the user and installation, so they work across that user’s companies within one installation but never across installations.
