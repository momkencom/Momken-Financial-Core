# Infrastructure and Operations Baseline

Docker Compose is the first-release deployment standard. PostgreSQL runs in a container with persistent volumes and is not exposed directly to public networks. Services use private container networks, health checks, pinned image versions, least privilege, and externalized secrets.

Development, staging, and production must be isolated. Demo data and credentials are development-only and cannot be promoted into customer production installations.

Backup design includes PostgreSQL base backups, WAL archiving, point-in-time recovery, encrypted off-host copies, document/object storage copies, and periodic restore drills. RPO 15 minutes and RTO 4 hours are target objectives that require measured validation for each deployment profile; they are not guarantees.

Updates are signed and versioned. Database migrations are rehearsed against staging copies. Rollback procedures must account for irreversible schema/data changes and must not claim that every migration is safely reversible.

Observability is local by default. OpenTelemetry data is retained within the customer environment unless the customer explicitly configures an external destination.
