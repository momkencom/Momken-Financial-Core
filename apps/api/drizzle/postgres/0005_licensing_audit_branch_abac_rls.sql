-- Enforce installation/company integrity constraints and RLS on licensing & branch ABAC scopes.
ALTER TABLE memberships ADD CONSTRAINT memberships_branch_scope_mode_check
  CHECK (branch_scope_mode IN ('ALL', 'RESTRICTED'));
--> statement-breakpoint
ALTER TABLE membership_branch_scopes ADD CONSTRAINT membership_branch_scopes_membership_fkey
  FOREIGN KEY (installation_id, company_id, membership_id) REFERENCES memberships(installation_id, company_id, id) ON DELETE CASCADE ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE membership_branch_scopes ADD CONSTRAINT membership_branch_scopes_branch_fkey
  FOREIGN KEY (installation_id, company_id, branch_id) REFERENCES branches(installation_id, company_id, id) ON DELETE CASCADE ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE installation_licenses ADD CONSTRAINT installation_licenses_installation_fkey
  FOREIGN KEY (installation_id) REFERENCES installations(id) ON DELETE CASCADE ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE installation_licenses ADD CONSTRAINT installation_licenses_caps_check
  CHECK (max_companies >= 1 AND max_active_users >= 1);
--> statement-breakpoint

ALTER TABLE membership_branch_scopes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE membership_branch_scopes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON membership_branch_scopes
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE installation_licenses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE installation_licenses FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON installation_licenses
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid);
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON membership_branch_scopes, installation_licenses TO mfc_runtime;
