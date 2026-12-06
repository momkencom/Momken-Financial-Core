# Secure first-install bootstrap

The first installation and initial administrator are created only by the offline `Mfc.Bootstrap` console tool. The API exposes no anonymous bootstrap endpoint and never receives the database administrator connection string.

## Prerequisites

- PostgreSQL is running and the database has been created.
- The `mfc_admin` database-administration login is available only to the installation operator. In the reference Compose deployment this is the PostgreSQL initialization superuser; do not use it as the API login.
- The API uses only `mfc_app` with `Options=-c role=mfc_runtime`. The bootstrap tool applies pending migrations using the isolated `mfc_admin` connection.
- Docker Compose is available for the reference deployment, or .NET 10 SDK is available for direct operator execution.

## Run the one-time bootstrap

The Compose bootstrap service is disabled by default under the manual profile. It is an ephemeral operator tool on the private internal network; it has no published ports and is not part of the API service. The tool checks that the database has no existing installation, applies pending EF migrations with the isolated mfc_admin connection, and then performs the one-time bootstrap.

Create a high-entropy token file readable only by the operator account:

~~~bash
umask 077
openssl rand -base64 48 > /secure/path/mfc-bootstrap.token
chmod 600 /secure/path/mfc-bootstrap.token
export MFC_BOOTSTRAP_TOKEN_HOST_PATH=/secure/path/mfc-bootstrap.token
~~~

Start PostgreSQL and run the ephemeral bootstrap service interactively:

~~~bash
docker compose up -d postgres
docker compose run --rm --build -it bootstrap
~~~

The tool verifies the token file's permissions and asks the operator to type the token. It then prompts for installation/company/administrator details. Password and token input are not echoed. The initial password must contain at least 14 characters.

After success, remove the token file according to the host's storage policy and store the administrator credentials in the customer's approved password manager. The database stores only the SHA-256 hash of the setup token. The tool never prints the password or token.

For environments outside Compose, the same console executable can be run directly with MFC_MIGRATION_CONNECTION and MFC_BOOTSTRAP_TOKEN_FILE set in the trusted operator environment.

## Security properties

- Bootstrap is a local console operation; there is no HTTP route or remotely callable setup API.
- The tool rejects any connection not authenticated as the dedicated mfc_admin superuser. The API container receives only MFC_DB_CONNECTION for mfc_app / mfc_runtime; the admin connection is available only to the ephemeral manual bootstrap service.
- A PostgreSQL transaction plus a database advisory lock serializes concurrent bootstrap attempts.
- Before applying migrations, the tool checks for an existing installation and refuses to migrate or bootstrap a populated database.
- Bootstrap is allowed only when both the installation table and singleton bootstrap marker are empty. Existing installations and completed bootstrap markers permanently block the operation.
- Installation, initial company, administrator account, password hash, active company membership, and consumed-token hash are committed atomically.
- bootstrap_state has a singleton constraint and no privileges for PUBLIC, mfc_runtime, or mfc_app.
- The operation creates no role assignments yet. Authorization roles and permissions are provisioned in the RBAC phase.
- Do not run the tool against a database containing customer data. Do not expose the migration connection to the API process.
