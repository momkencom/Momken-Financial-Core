# Authenticated installation and company scope

MFC data access must be resolved only from the authenticated server-side principal. Request payloads, query parameters, route values, and arbitrary headers are never trusted as the final authorization scope.

The authenticated identity carries exactly one non-empty UUID for each claim:

- `mfc:installation_id`
- `mfc:company_id`

The authentication service must issue these claims only after validating that the subject is an active member of the selected installation and company. Claim shape validation does not replace membership authorization.

The API connects with a restricted runtime login that assumes `mfc_runtime`. Every company-owned database unit of work must use `DatabaseService.withTenantScope`, which sets transaction-local `mfc.installation_id` and `mfc.company_id` values before executing queries. Never set tenant values as persistent connection/session state because pooled connections may be reused. Missing scope fails closed through PostgreSQL RLS.

Migration/admin credentials are reserved for deployment and offline provisioning and must never be registered for request data access.
