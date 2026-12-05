# ADR-0003: Local Identity and Authentication

- Status: Accepted
- Date: 2026-12-06

MFC provides its own local identity and authentication service. It supports MFA, passkeys, secure account recovery, per-device session management, and OAuth 2.0 / OpenID Connect for integrations. Keycloak is explicitly excluded. Authentication and authorization remain separate components.
