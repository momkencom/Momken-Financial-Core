# RBAC management API

All routes are under `/api/rbac` and require a valid local session cookie. Every state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`) additionally enforces `x-mfc-csrf` double-submit CSRF validation and `Origin`/`Host` checks. Authorization is evaluated from the caller's active company membership and persisted role grants on every request; client-supplied role or permission claims are never trusted. PostgreSQL tenant scope and RLS remain active for each operation.

## Read APIs

- `GET /api/rbac/roles` — company roles, permission grants, and assignment counts (`roles.read`).
- `GET /api/rbac/permissions` — global permission catalog (`rbac.permissions.read`).
- `GET /api/rbac/users` — company memberships with account, MFA status, and role summaries (`users.read`).
- `GET /api/rbac/security/mfa/policy` — company and role MFA enforcement policies (Administrator only).

## Management APIs

- `POST /api/rbac/roles` `{ "name": "Finance Reviewer" }` — create a company role (`roles.manage`).
- `PATCH /api/rbac/roles/:roleId` `{ "name": "..." }` — rename a custom role (`roles.manage`).
- `DELETE /api/rbac/roles/:roleId` — delete an unassigned custom role (`roles.manage`).
- `PUT /api/rbac/roles/:roleId/permissions` `{ "permissionCodes": ["ledger.reports.read"], "currentPassword"?: "..." }` — replace the custom role's complete permission set (`roles.manage`). Sensitive changes require `currentPassword` (see below).
- `PUT /api/rbac/memberships/:membershipId/roles` `{ "roleIds": ["uuid"] }` — replace a membership's company role assignments (`roles.manage`).
- `PATCH /api/rbac/memberships/:membershipId/status` `{ "isActive": false }` — activate/deactivate a company membership (`users.manage`). Deactivation revokes sessions for that company membership.
- `PATCH /api/rbac/security/mfa/company-policy` and `PATCH /api/rbac/security/mfa/roles/:roleId` — toggle mandatory MFA policies (Administrator only).

## Security invariants & password re-verification

- All role and membership lookups include installation and company scope; PostgreSQL RLS is a second enforcement layer.
- `Administrator` is a protected system role: it cannot be renamed, deleted, or have its permissions changed.
- Only an active Administrator may delegate the system Administrator role or grant/revoke `roles.manage` or `users.manage` on a custom role.
- **Sensitive permissions matrix re-verification**: `PUT /api/rbac/roles/:roleId/permissions` requires server-side verification of `currentPassword` (matched against the caller's salted `scrypt` password hash) whenever adding or revoking sensitive permissions (`users.manage`, `roles.manage`, `organization.manage`, `finance.settings.manage`, `ledger.accounts.manage`, `ledger.periods.manage`, `ledger.journals.approve`, `ledger.journals.post`, `ledger.journals.reverse`, `audit.read`) OR modifying any permission on a role currently assigned to active members. Missing passwords return `403 Forbidden` and incorrect passwords return `401 Unauthorized`. In the admin console (`/`), submitting such changes opens a security confirmation dialog summarizing granted/revoked permissions before prompting for password re-verification. Audit events (`rbac.role.permissions_replaced`) record `addedPermissions`, `removedPermissions`, `sensitiveChange`, and `passwordReverified`.
- An actor cannot modify their own role assignments or deactivate their own company membership.
- The company must retain at least one active Administrator. Membership role changes and status changes take a company-scoped PostgreSQL advisory transaction lock before checking this invariant.
- Unknown permissions, duplicate role names, cross-company identifiers, and deletion of assigned roles are rejected.

## Related scope boundaries

User invitations, password activation/reset tokens, password change, and audit event filtering/export are implemented in [account lifecycle](account-lifecycle.md); TOTP MFA and MFA enforcement governance are implemented in [MFA security](mfa.md) and [MFA governance](mfa-governance.md). `PATCH /api/rbac/memberships/:membershipId/status` updates membership within the active company rather than deactivating the user's global account across other companies.
