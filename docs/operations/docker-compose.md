# Docker Compose Deployment

The baseline Compose stack contains the ASP.NET Core API and PostgreSQL. PostgreSQL is only reachable on the private Compose network; the API is bound to loopback on host port 8081 for local reverse-proxy integration. Do not expose this port publicly without a hardened HTTPS reverse proxy.

Create a local `.env` from `.env.example` and replace the placeholder with a unique random database password before starting the stack. `.env` is excluded from Git. Do not use the example placeholder as a credential.

The PostgreSQL data volume uses the PostgreSQL 18 data-directory layout. Backups must be configured independently; Docker volumes are persistence, not backups.

The Compose file is configuration-validated during this phase. The stack is not started automatically on the shared development server; starting persistent services requires a separate deployment decision and resource review.
