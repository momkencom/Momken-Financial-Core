-- Enforce company-scoped integrity constraints and Row Level Security on accounting & finance tables.
CREATE UNIQUE INDEX IF NOT EXISTS legal_entities_scope_id_uq
  ON legal_entities(installation_id, company_id, id);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS branches_scope_id_uq
  ON branches(installation_id, company_id, id);
--> statement-breakpoint
ALTER TABLE finance_settings ADD CONSTRAINT finance_settings_company_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE finance_settings ADD CONSTRAINT finance_settings_decimal_places_check
  CHECK (decimal_places BETWEEN 0 AND 4);
--> statement-breakpoint
ALTER TABLE finance_settings ADD CONSTRAINT finance_settings_fiscal_start_month_check
  CHECK (fiscal_year_start_month BETWEEN 1 AND 12);
--> statement-breakpoint
ALTER TABLE accounting_periods ADD CONSTRAINT accounting_periods_company_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE accounting_periods ADD CONSTRAINT accounting_periods_status_check
  CHECK (status IN ('OPEN', 'CLOSED', 'LOCKED'));
--> statement-breakpoint
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_company_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_type_check
  CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'));
--> statement-breakpoint
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_normal_balance_check
  CHECK (normal_balance IN ('DEBIT', 'CREDIT'));
--> statement-breakpoint
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_company_fkey
  FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_period_fkey
  FOREIGN KEY (installation_id, company_id, period_id) REFERENCES accounting_periods(installation_id, company_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_status_check
  CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'POSTED', 'REVERSED'));
--> statement-breakpoint
ALTER TABLE journal_lines ADD CONSTRAINT journal_lines_entry_fkey
  FOREIGN KEY (installation_id, company_id, journal_entry_id) REFERENCES journal_entries(installation_id, company_id, id) ON DELETE CASCADE ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE journal_lines ADD CONSTRAINT journal_lines_account_fkey
  FOREIGN KEY (installation_id, company_id, account_id) REFERENCES ledger_accounts(installation_id, company_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
--> statement-breakpoint
ALTER TABLE journal_lines ADD CONSTRAINT journal_lines_debit_xor_credit_check
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0));
--> statement-breakpoint

ALTER TABLE finance_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE finance_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON finance_settings
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE accounting_periods FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON accounting_periods
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE ledger_accounts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ledger_accounts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON ledger_accounts
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE journal_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON journal_entries
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE journal_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON journal_lines
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
    AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON finance_settings, accounting_periods, ledger_accounts, journal_entries, journal_lines TO mfc_runtime;
