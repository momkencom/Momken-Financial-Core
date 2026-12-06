ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
CREATE TABLE account_tokens (
 id UUID PRIMARY KEY, installation_id UUID NOT NULL, company_id UUID NOT NULL, user_id UUID NOT NULL,
 purpose VARCHAR(32) NOT NULL, token_hash VARCHAR(64) NOT NULL UNIQUE, expires_at TIMESTAMPTZ(6) NOT NULL,
 consumed_at TIMESTAMPTZ(6), created_by_user_id UUID, created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT account_tokens_user_fk FOREIGN KEY (installation_id,user_id) REFERENCES users(installation_id,id) ON DELETE RESTRICT,
 CONSTRAINT account_tokens_company_fk FOREIGN KEY (installation_id,company_id) REFERENCES companies(installation_id,id) ON DELETE RESTRICT,
 CONSTRAINT account_tokens_purpose_check CHECK (purpose IN ('INVITATION','PASSWORD_RESET'))
);
CREATE INDEX account_tokens_scope_user_purpose_idx ON account_tokens(installation_id,company_id,user_id,purpose);
ALTER TABLE account_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_tokens FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON account_tokens USING (installation_id=nullif(current_setting('mfc.installation_id',true),'')::uuid AND company_id=nullif(current_setting('mfc.company_id',true),'')::uuid) WITH CHECK (installation_id=nullif(current_setting('mfc.installation_id',true),'')::uuid AND company_id=nullif(current_setting('mfc.company_id',true),'')::uuid);
CREATE TABLE audit_events (
 id UUID PRIMARY KEY, installation_id UUID NOT NULL, company_id UUID NOT NULL, actor_user_id UUID, target_user_id UUID,
 action VARCHAR(100) NOT NULL, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT audit_events_company_fk FOREIGN KEY (installation_id,company_id) REFERENCES companies(installation_id,id) ON DELETE RESTRICT
);
CREATE INDEX audit_events_scope_created_idx ON audit_events(installation_id,company_id,created_at);
CREATE INDEX audit_events_target_created_idx ON audit_events(installation_id,target_user_id,created_at);
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON audit_events USING (installation_id=nullif(current_setting('mfc.installation_id',true),'')::uuid AND company_id=nullif(current_setting('mfc.company_id',true),'')::uuid) WITH CHECK (installation_id=nullif(current_setting('mfc.installation_id',true),'')::uuid AND company_id=nullif(current_setting('mfc.company_id',true),'')::uuid);

-- The runtime can append audit events but cannot rewrite or erase them.
CREATE FUNCTION reject_audit_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events are append-only' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_audit_event_mutation();
GRANT SELECT, INSERT, UPDATE ON account_tokens TO mfc_runtime;
GRANT SELECT, INSERT ON audit_events TO mfc_runtime;
