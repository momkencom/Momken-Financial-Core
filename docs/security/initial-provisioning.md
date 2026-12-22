# Secure first-install provisioning

Initial provisioning supports both an offline administrative CLI (`bootstrap:provision`) for production PostgreSQL operator workflows and a one-time guided web bootstrap wizard at `/` (`GET /api/bootstrap/status`, `POST /api/bootstrap/initialize`) for fresh environments.

## Offline CLI preconditions (PostgreSQL production)

1. Start the PostgreSQL service and apply the checked-in Drizzle PostgreSQL migrations using the dedicated `mfc_admin` database account.
2. Run the provisioning command once from a trusted administrative shell. Set `DATABASE_URL` to the migration/admin connection (not the restricted `mfc_app` runtime connection). The CLI does not print secrets.
3. Generate a high-entropy one-time token with `openssl rand -hex 32` and pass the exact same value as `MFC_BOOTSTRAP_TOKEN` to the CLI environment.
4. Supply installation, company, legal-entity, branch and initial administrator fields through the `MFC_*` environment variables. The administrator password must be at least 14 characters.

Example (use a secret manager or protected shell environment; do not save these values in source control or shell history):

```sh
export DATABASE_URL='postgresql://mfc_admin:<admin-secret>@127.0.0.1:5432/mfc?schema=public'
export MFC_BOOTSTRAP_TOKEN="$(openssl rand -hex 32)"
export MFC_INSTALLATION_NAME='Momken Finance'
export MFC_COMPANY_CODE='MAIN'
export MFC_COMPANY_NAME='Main Company'
export MFC_LEGAL_ENTITY_CODE='LE-1'
export MFC_LEGAL_ENTITY_NAME='Main Legal Entity'
export MFC_BRANCH_CODE='HQ'
export MFC_BRANCH_NAME='Head Office'
export MFC_ADMIN_USERNAME='admin'
export MFC_ADMIN_PASSWORD='<unique-strong-password-of-14-or-more-characters>'
npm run bootstrap:provision --workspace=apps/api
unset MFC_BOOTSTRAP_TOKEN MFC_ADMIN_PASSWORD DATABASE_URL
```

## Guided web bootstrap (`POST /api/bootstrap/initialize`)

- When the database has zero installations, `GET /api/bootstrap/status` reports `{ initialized: false, requiresBootstrapToken }`, and the console at `/` opens the three-step setup wizard.
- In production (`NODE_ENV=production`) or whenever `MFC_BOOTSTRAP_TOKEN` (>= 32 bytes) is configured, `POST /api/bootstrap/initialize` requires a matching `bootstrapToken` alongside `x-mfc-csrf` and Origin validation.
- Once the initial installation is persisted, initialization locks permanently and subsequent calls to `POST /api/bootstrap/initialize` fail closed (`409 Conflict`).

## Security properties

- Token validation uses constant-time digest comparison and refuses tokens shorter than 256 bits when enforced.
- A PostgreSQL transaction-scoped advisory lock (or SQLite transaction) serializes concurrent first-install attempts; serializable isolation and an existing-installation check prevent reinitialization.
- Installation, company, legal entity, branch, administrator, membership, the protected system `Administrator` role, all 18 permission grants, and the consumed bootstrap-token hash are committed atomically.
- The token is stored only as SHA-256; the administrator password is stored as a salted scrypt hash. Neither secret is returned or logged.
- For PostgreSQL runtime isolation, keep `mfc_admin` separate from the API's restricted `mfc_runtime` role after offline provisioning. After successful provisioning, remove temporary bootstrap secrets from the shell/secret manager.
