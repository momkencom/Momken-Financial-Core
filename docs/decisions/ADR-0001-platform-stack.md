# ADR-0001: Platform Technology Stack

- Status: Accepted
- Date: 2026-12-06

## Decision

Use .NET 10 LTS / ASP.NET Core for the backend, Next.js + TypeScript for the web frontend, PostgreSQL with Entity Framework Core and Npgsql, Docker Compose for baseline deployment, and a locally owned MFC Identity service. Use a modular monolith with event-driven integration and transactional outbox.

## Context

MFC is a long-lived, on-premise financial core requiring strong transaction handling, maintainability, local operation, and clear module boundaries.

## Consequences

Backend implementation uses C# and .NET. Keycloak, NestJS, and Prisma are not part of the approved baseline. Security-sensitive protocols must rely on maintained standards-based libraries rather than custom cryptography.
