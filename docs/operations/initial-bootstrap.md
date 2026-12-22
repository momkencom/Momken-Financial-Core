# Secure First-Install Bootstrap

The first installation and initial administrator can be created either through the offline operator CLI (`npm run bootstrap:provision --workspace=apps/api`) or through the one-time guided web bootstrap endpoints (`GET /api/bootstrap/status` and `POST /api/bootstrap/initialize`, surfaced at `/` only while the database contains zero installations).

Both paths enforce the following acceptance and security controls:

- Verifies the database has no existing installation inside a serialized transaction (PostgreSQL advisory lock + serializable isolation; SQLite atomic transaction) and permanently locks once initialized.
- Enforces `MFC_BOOTSTRAP_TOKEN` (minimum 32 bytes / 256-bit secret) via constant-time digest comparison whenever configured, and **requires** it in `NODE_ENV=production` for HTTP initialization (`POST /api/bootstrap/initialize` also enforces CSRF and Origin validation).
- Creates the installation, first company, initial legal entity, initial branch, initial administrator (14+ character password hashed with salted scrypt), membership, protected system `Administrator` role, and all 18 permission grants atomically.
- Keeps the API runtime bound to the restricted `mfc_runtime` role when connecting to PostgreSQL; CLI provisioning accepts the dedicated administrative/migration connection (`DATABASE_URL`) separately when PostgreSQL RLS blocks unscoped runtime writes.
- Never exposes bootstrap secrets, tokens, or password hashes in logs, command output, audit metadata, or API responses.
