CREATE TABLE `accounting_periods` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`fiscal_year` integer NOT NULL,
	`period_number` integer NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`closed_at` integer,
	`closed_by_user_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `accounting_periods_company_code_uq` ON `accounting_periods` (`installation_id`,`company_id`,`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `accounting_periods_company_fy_num_uq` ON `accounting_periods` (`installation_id`,`company_id`,`fiscal_year`,`period_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `accounting_periods_scope_id_uq` ON `accounting_periods` (`installation_id`,`company_id`,`id`);--> statement-breakpoint
CREATE TABLE `finance_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`base_currency` text DEFAULT 'SAR' NOT NULL,
	`decimal_places` integer DEFAULT 2 NOT NULL,
	`fiscal_year_start_month` integer DEFAULT 1 NOT NULL,
	`require_journal_approval` integer DEFAULT true NOT NULL,
	`next_journal_number` integer DEFAULT 1 NOT NULL,
	`updated_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `finance_settings_company_uq` ON `finance_settings` (`installation_id`,`company_id`);--> statement-breakpoint
CREATE TABLE `journal_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`journal_number` text,
	`legal_entity_id` text,
	`branch_id` text,
	`period_id` text,
	`entry_date` text NOT NULL,
	`description` text NOT NULL,
	`reference` text,
	`currency_code` text NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`idempotency_key` text,
	`rejection_reason` text,
	`reversal_of_journal_id` text,
	`reversed_by_journal_id` text,
	`created_by_user_id` text NOT NULL,
	`submitted_by_user_id` text,
	`submitted_at` integer,
	`approved_by_user_id` text,
	`approved_at` integer,
	`posted_by_user_id` text,
	`posted_at` integer,
	`reversed_by_user_id` text,
	`reversed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `journal_entries_company_number_uq` ON `journal_entries` (`installation_id`,`company_id`,`journal_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `journal_entries_company_idem_uq` ON `journal_entries` (`installation_id`,`company_id`,`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `journal_entries_scope_id_uq` ON `journal_entries` (`installation_id`,`company_id`,`id`);--> statement-breakpoint
CREATE INDEX `journal_entries_company_status_date_idx` ON `journal_entries` (`installation_id`,`company_id`,`status`,`entry_date`);--> statement-breakpoint
CREATE TABLE `journal_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`journal_entry_id` text NOT NULL,
	`line_number` integer NOT NULL,
	`account_id` text NOT NULL,
	`legal_entity_id` text,
	`branch_id` text,
	`description` text,
	`debit_minor` integer DEFAULT 0 NOT NULL,
	`credit_minor` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `journal_lines_entry_line_uq` ON `journal_lines` (`installation_id`,`company_id`,`journal_entry_id`,`line_number`);--> statement-breakpoint
CREATE INDEX `journal_lines_company_account_idx` ON `journal_lines` (`installation_id`,`company_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `ledger_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`account_type` text NOT NULL,
	`normal_balance` text NOT NULL,
	`parent_account_id` text,
	`allow_posting` integer DEFAULT true NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`description` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_accounts_company_code_uq` ON `ledger_accounts` (`installation_id`,`company_id`,`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_accounts_scope_id_uq` ON `ledger_accounts` (`installation_id`,`company_id`,`id`);