CREATE TABLE login_rate_limits (
  id UUID PRIMARY KEY,
  installation_id UUID NOT NULL,
  ip_hash VARCHAR(64) NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at TIMESTAMPTZ(6) NOT NULL,
  reset_at TIMESTAMPTZ(6) NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT login_rate_limits_installation_fk FOREIGN KEY (installation_id) REFERENCES installations(id) ON DELETE CASCADE,
  CONSTRAINT login_rate_limits_attempts_check CHECK (attempts >= 0),
  CONSTRAINT login_rate_limits_scope_ip_unique UNIQUE (installation_id,ip_hash)
);
CREATE INDEX login_rate_limits_reset_at_idx ON login_rate_limits(reset_at);
ALTER TABLE login_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_rate_limits FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON login_rate_limits USING (installation_id=nullif(current_setting('mfc.installation_id',true),'')::uuid) WITH CHECK (installation_id=nullif(current_setting('mfc.installation_id',true),'')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON login_rate_limits TO mfc_runtime;

CREATE INDEX sessions_user_created_idx ON sessions(installation_id,company_id,user_id,created_at DESC);
