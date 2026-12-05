# Authenticated installation and company scope

MFC data access is resolved only from the authenticated server-side ClaimsPrincipal. Request payloads, query parameters, route values, and arbitrary headers are never accepted as scope sources.

The resolver requires exactly one non-empty GUID for each signed identity claim:

- mfc:installation_id
- mfc:company_id

It rejects unauthenticated principals, missing or duplicate claims, malformed identifiers, and empty GUIDs. The immutable InstallationScope is registered as a request-scoped dependency and injected into MfcDbContext.

MFC_DB_CONNECTION must use the restricted runtime login and activate mfc_runtime at PostgreSQL connection startup. MFC_MIGRATION_CONNECTION is reserved for deployment and migration operations and must never be registered for request data access.

The authentication service must issue these claims only after validating that the authenticated subject is an active member of the selected installation and company. The resolver validates claim shape and authentication state; it does not replace membership authorization. Until the identity service is connected, no business endpoint should consume MfcDbContext.

Every database unit of work must begin through MfcDbContext.BeginScopedTransactionAsync before issuing scoped queries or writes. Missing transaction-local context returns no rows or rejects writes by policy.
