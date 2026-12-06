# Docker Compose Operations

The reference Compose stack contains the NestJS API and PostgreSQL. PostgreSQL is reachable only on the private Compose network. The API is bound to loopback on host port 8081 for local reverse-proxy integration. Do not expose this port publicly without a hardened HTTPS reverse proxy.

Apply the initial Prisma migration explicitly after starting PostgreSQL:

```bash
docker compose up -d postgres
docker compose --profile manual run --rm migrate
docker compose up -d api
```

The migration profile uses the database administrator connection. The API runtime uses the restricted `mfc_app` login and `mfc_runtime` role. Never give the API container the administrator credentials.
