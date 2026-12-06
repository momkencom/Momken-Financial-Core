ALTER TABLE companies ADD COLUMN mfa_required BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE roles ADD COLUMN mfa_required BOOLEAN NOT NULL DEFAULT false;

-- MFA policy changes are audited through the existing append-only audit event table.
-- The existing tenant RLS policies on companies and roles continue to constrain updates.
