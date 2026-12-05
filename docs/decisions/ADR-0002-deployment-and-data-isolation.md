# ADR-0002: Customer Deployment and Data Isolation

- Status: Accepted
- Date: 2026-12-06

Each customer receives a separate on-premise installation and PostgreSQL deployment. One installation can contain multiple companies, legal entities, and branches. Docker Compose is the baseline deployment mechanism. Development, staging, and production are isolated. Customer data remains local by default.
