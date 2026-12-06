# Secure First-Install Bootstrap

The first installation and initial administrator must be created by a local operator-controlled bootstrap command. There must be no anonymous public bootstrap endpoint, and the API must never receive the database administrator connection string.

The former .NET bootstrap executable has been removed. Its secure behavior is a required TypeScript/NestJS reimplementation and is not yet available in the current backend foundation. Until that work is complete, do not treat the installation schema as provisionable or production-ready.

Required acceptance properties:

- Runs locally or through a controlled one-time operator process.
- Verifies the database has no existing installation.
- Consumes a high-entropy one-time bootstrap secret and stores only its hash.
- Creates installation, first company, initial administrator, membership, system Administrator role, and complete permission grants atomically.
- Uses a migration/admin database identity distinct from the runtime role.
- Does not expose bootstrap secrets in logs, command history, or API responses.
