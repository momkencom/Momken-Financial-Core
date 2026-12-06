ALTER TABLE users
  ADD COLUMN mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN mfa_secret_encrypted VARCHAR(512),
  ADD COLUMN mfa_pending_secret_encrypted VARCHAR(512),
  ADD COLUMN mfa_pending_expires_at TIMESTAMPTZ(6),
  ADD COLUMN mfa_last_totp_step BIGINT;

ALTER TABLE users ADD CONSTRAINT users_mfa_state_check CHECK (
  (mfa_enabled = TRUE AND mfa_secret_encrypted IS NOT NULL) OR
  (mfa_enabled = FALSE AND mfa_secret_encrypted IS NULL)
);
ALTER TABLE users ADD CONSTRAINT users_mfa_pending_pair_check CHECK (
  (mfa_pending_secret_encrypted IS NULL AND mfa_pending_expires_at IS NULL) OR
  (mfa_pending_secret_encrypted IS NOT NULL AND mfa_pending_expires_at IS NOT NULL)
);
ALTER TABLE users ADD CONSTRAINT users_mfa_totp_step_check CHECK (mfa_last_totp_step IS NULL OR mfa_last_totp_step >= 0);

CREATE TABLE mfa_recovery_codes (
  id UUID PRIMARY KEY,
  installation_id UUID NOT NULL,
  user_id UUID NOT NULL,
  code_hash VARCHAR(64) NOT NULL,
  used_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT mfa_recovery_codes_user_fk FOREIGN KEY (installation_id,user_id) REFERENCES users(installation_id,id) ON DELETE CASCADE,
  CONSTRAINT mfa_recovery_codes_hash_unique UNIQUE (installation_id,user_id,code_hash),
  CONSTRAINT mfa_recovery_codes_hash_format_check CHECK (code_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX mfa_recovery_codes_lookup_idx ON mfa_recovery_codes(installation_id,user_id,used_at);
ALTER TABLE mfa_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE mfa_recovery_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON mfa_recovery_codes
  USING (installation_id=nullif(current_setting('mfc.installation_id',true),'')::uuid)
  WITH CHECK (installation_id=nullif(current_setting('mfc.installation_id',true),'')::uuid);
GRANT SELECT, INSERT, UPDATE ON mfa_recovery_codes TO mfc_runtime;
