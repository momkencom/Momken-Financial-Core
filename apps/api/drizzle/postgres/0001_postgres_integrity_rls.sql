-- Preserve relational ownership boundaries formerly installed by Prisma migrations.
CREATE UNIQUE INDEX memberships_installation_id_company_id_id_key
  ON memberships(installation_id, company_id, id);
--> statement-breakpoint
CREATE UNIQUE INDEX roles_installation_id_company_id_id_key
  ON roles(installation_id, company_id, id);
--> statement-breakpoint
ALTER TABLE companies ADD CONSTRAINT companies_installation_id_fkey
  FOREIGN KEY (installation_id) REFERENCES installations(id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE legal_entities ADD CONSTRAINT legal_entities_installation_id_company_id_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE branches ADD CONSTRAINT branches_installation_id_company_id_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT users_installation_id_fkey
  FOREIGN KEY (installation_id) REFERENCES installations(id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE memberships ADD CONSTRAINT memberships_installation_id_company_id_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE memberships ADD CONSTRAINT memberships_installation_id_user_id_fkey
  FOREIGN KEY (installation_id, user_id) REFERENCES users(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE sessions ADD CONSTRAINT sessions_installation_id_company_id_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE sessions ADD CONSTRAINT sessions_installation_id_user_id_fkey
  FOREIGN KEY (installation_id, user_id) REFERENCES users(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE roles ADD CONSTRAINT roles_installation_id_company_id_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE role_permissions ADD CONSTRAINT role_permissions_installation_id_company_id_role_id_fkey
  FOREIGN KEY (installation_id, company_id, role_id) REFERENCES roles(installation_id, company_id, id) ON DELETE CASCADE ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE role_permissions ADD CONSTRAINT role_permissions_permission_code_fkey
  FOREIGN KEY (permission_code) REFERENCES permissions(code) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE membership_roles ADD CONSTRAINT membership_roles_installation_id_company_id_membership_id_fkey
  FOREIGN KEY (installation_id, company_id, membership_id) REFERENCES memberships(installation_id, company_id, id) ON DELETE CASCADE ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE membership_roles ADD CONSTRAINT membership_roles_installation_id_company_id_role_id_fkey
  FOREIGN KEY (installation_id, company_id, role_id) REFERENCES roles(installation_id, company_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE bootstrap_states ADD CONSTRAINT bootstrap_states_installation_id_fkey
  FOREIGN KEY (installation_id) REFERENCES installations(id) ON DELETE CASCADE ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE account_tokens ADD CONSTRAINT account_tokens_user_fk
  FOREIGN KEY (installation_id, user_id) REFERENCES users(installation_id, id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE account_tokens ADD CONSTRAINT account_tokens_company_fk
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE audit_events ADD CONSTRAINT audit_events_company_fk
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE login_rate_limits ADD CONSTRAINT login_rate_limits_installation_fk
  FOREIGN KEY (installation_id) REFERENCES installations(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE mfa_recovery_codes ADD CONSTRAINT mfa_recovery_codes_user_fk
  FOREIGN KEY (installation_id, user_id) REFERENCES users(installation_id, id) ON DELETE CASCADE;
--> statement-breakpoint

-- Restore data-domain checks previously enforced by PostgreSQL.
ALTER TABLE users ADD CONSTRAINT users_mfa_state_check CHECK (
  (mfa_enabled = TRUE AND mfa_secret_encrypted IS NOT NULL) OR
  (mfa_enabled = FALSE AND mfa_secret_encrypted IS NULL)
);
--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT users_mfa_pending_pair_check CHECK (
  (mfa_pending_secret_encrypted IS NULL AND mfa_pending_expires_at IS NULL) OR
  (mfa_pending_secret_encrypted IS NOT NULL AND mfa_pending_expires_at IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT users_mfa_totp_step_check
  CHECK (mfa_last_totp_step IS NULL OR mfa_last_totp_step >= 0);
--> statement-breakpoint
ALTER TABLE account_tokens ADD CONSTRAINT account_tokens_purpose_check
  CHECK (purpose IN ('INVITATION', 'PASSWORD_RESET'));
--> statement-breakpoint
ALTER TABLE mfa_recovery_codes ADD CONSTRAINT mfa_recovery_codes_hash_format_check
  CHECK (code_hash ~ '^[0-9a-f]{64}$');
--> statement-breakpoint

CREATE INDEX account_tokens_scope_user_purpose_idx
  ON account_tokens(installation_id, company_id, user_id, purpose);
--> statement-breakpoint

-- Fail closed unless the authenticated request installs both tenant settings.
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE companies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON companies
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE users FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON users
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE legal_entities ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE legal_entities FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON legal_entities
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE branches FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON branches
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON memberships
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON sessions
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON roles
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON role_permissions
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE membership_roles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE membership_roles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON membership_roles
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE account_tokens ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE account_tokens FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON account_tokens
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON audit_events
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE login_rate_limits ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE login_rate_limits FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON login_rate_limits
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE mfa_recovery_codes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE mfa_recovery_codes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON mfa_recovery_codes
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid);
--> statement-breakpoint

-- Audit events are append-only for all application roles.
CREATE FUNCTION reject_audit_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events are append-only' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_audit_event_mutation();
--> statement-breakpoint

-- Seed the permission catalog; runtime access remains read-only.
INSERT INTO permissions (code, description, module) VALUES
  ('users.read','View users','identity'),
  ('users.manage','Manage users','identity'),
  ('roles.read','View roles','identity'),
  ('roles.manage','Manage roles and assignments','identity'),
  ('rbac.permissions.read','View permission catalog','identity'),
  ('organization.read','View organization structure','organization'),
  ('organization.manage','Manage organization structure','organization'),
  ('ledger.accounts.read','View chart of accounts','ledger'),
  ('ledger.accounts.manage','Manage chart of accounts','ledger'),
  ('ledger.journals.read','View journal entries','ledger'),
  ('ledger.journals.create','Create journal drafts','ledger'),
  ('ledger.journals.approve','Approve journal entries','ledger'),
  ('ledger.journals.post','Post journal entries','ledger'),
  ('ledger.journals.reverse','Reverse posted journal entries','ledger'),
  ('ledger.periods.manage','Manage accounting periods','ledger'),
  ('ledger.reports.read','View financial reports','reporting'),
  ('finance.settings.manage','Manage finance settings','finance'),
  ('audit.read','View audit events','security')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description, module = EXCLUDED.module;
--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO mfc_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON companies, legal_entities, branches, users, memberships, sessions, roles, role_permissions, membership_roles, login_rate_limits TO mfc_runtime;
--> statement-breakpoint
GRANT SELECT ON permissions TO mfc_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON account_tokens TO mfc_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_events TO mfc_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON mfa_recovery_codes TO mfc_runtime;
--> statement-breakpoint
