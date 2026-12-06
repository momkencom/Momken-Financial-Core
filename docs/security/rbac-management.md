# RBAC management API

All routes are under `/api/rbac` and require a valid local session cookie. Authorization is evaluated from the caller's active company membership and persisted role grants on every request; client-supplied role or permission claims are never trusted. PostgreSQL tenant scope and RLS remain active for each operation.

## Read APIs

- `GET /roles` — company roles, permission grants, and assignment counts (`roles.read`).
- `GET /permissions` — global permission catalog (`rbac.permissions.read`).
- `GET /users` — company memberships with account and role summaries (`users.read`).

## Management APIs

- `POST /roles` `{ "name": "Finance Reviewer" }` — create a company role (`roles.manage`).
- `PATCH /roles/:roleId` `{ "name": "..." }` — rename a custom role.
- `DELETE /roles/:roleId` — delete an unassigned custom role.
- `PUT /roles/:roleId/permissions` `{ "permissionCodes": ["ledger.reports.read"] }` — replace the custom role's complete permission set.
- `PUT /memberships/:membershipId/roles` `{ "roleIds": ["uuid"] }` — replace a membership's company role assignments.
- `PATCH /memberships/:membershipId/status` `{ "isActive": false }` — activate/deactivate a company membership (`users.manage`). Deactivation revokes sessions for that company membership.

## Security invariants

- All role and membership lookups include installation and company scope; PostgreSQL RLS is a second enforcement layer.
- `Administrator` is a protected system role: it cannot be renamed, deleted, or have its permissions changed.
- Only an active Administrator may delegate the system Administrator role or grant `roles.manage` / `users.manage` to a custom role.
- An actor cannot modify their own role assignments or deactivate their own company membership.
- The company must retain at least one active Administrator. Membership role changes and status changes take a company-scoped PostgreSQL advisory transaction lock before checking this invariant.
- Unknown permissions, duplicate role names, cross-company identifiers, and deletion of assigned roles are rejected.

## Explicitly not included in this stage

User invitations, password activation/reset tokens, MFA, audit event persistence, and global user-account deactivation are not implemented here. The status endpoint changes the membership in the selected company, not the user's global account state. Invitation flow must be implemented with a hashed, single-use, expiring activation token before allowing user creation through the management API.
