CREATE TABLE "accounting_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"installation_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"fiscal_year" integer NOT NULL,
	"period_number" integer NOT NULL,
	"code" varchar(20) NOT NULL,
	"name" varchar(120) NOT NULL,
	"start_date" varchar(10) NOT NULL,
	"end_date" varchar(10) NOT NULL,
	"status" varchar(16) DEFAULT 'OPEN' NOT NULL,
	"closed_at" timestamp (6) with time zone,
	"closed_by_user_id" uuid,
	"created_at" timestamp (6) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"installation_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"base_currency" varchar(3) DEFAULT 'SAR' NOT NULL,
	"decimal_places" integer DEFAULT 2 NOT NULL,
	"fiscal_year_start_month" integer DEFAULT 1 NOT NULL,
	"require_journal_approval" boolean DEFAULT true NOT NULL,
	"next_journal_number" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp (6) with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp (6) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"installation_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"journal_number" varchar(40),
	"legal_entity_id" uuid,
	"branch_id" uuid,
	"period_id" uuid,
	"entry_date" varchar(10) NOT NULL,
	"description" varchar(400) NOT NULL,
	"reference" varchar(120),
	"currency_code" varchar(3) NOT NULL,
	"status" varchar(20) DEFAULT 'DRAFT' NOT NULL,
	"idempotency_key" varchar(120),
	"rejection_reason" varchar(400),
	"reversal_of_journal_id" uuid,
	"reversed_by_journal_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"submitted_by_user_id" uuid,
	"submitted_at" timestamp (6) with time zone,
	"approved_by_user_id" uuid,
	"approved_at" timestamp (6) with time zone,
	"posted_by_user_id" uuid,
	"posted_at" timestamp (6) with time zone,
	"reversed_by_user_id" uuid,
	"reversed_at" timestamp (6) with time zone,
	"created_at" timestamp (6) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"installation_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"journal_entry_id" uuid NOT NULL,
	"line_number" integer NOT NULL,
	"account_id" uuid NOT NULL,
	"legal_entity_id" uuid,
	"branch_id" uuid,
	"description" varchar(300),
	"debit_minor" bigint DEFAULT 0 NOT NULL,
	"credit_minor" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp (6) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"installation_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"code" varchar(40) NOT NULL,
	"name" varchar(200) NOT NULL,
	"account_type" varchar(20) NOT NULL,
	"normal_balance" varchar(10) NOT NULL,
	"parent_account_id" uuid,
	"allow_posting" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"description" varchar(400),
	"created_at" timestamp (6) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "accounting_periods_company_code_uq" ON "accounting_periods" USING btree ("installation_id","company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "accounting_periods_company_fy_num_uq" ON "accounting_periods" USING btree ("installation_id","company_id","fiscal_year","period_number");--> statement-breakpoint
CREATE UNIQUE INDEX "accounting_periods_scope_id_uq" ON "accounting_periods" USING btree ("installation_id","company_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_settings_company_uq" ON "finance_settings" USING btree ("installation_id","company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_entries_company_number_uq" ON "journal_entries" USING btree ("installation_id","company_id","journal_number");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_entries_company_idem_uq" ON "journal_entries" USING btree ("installation_id","company_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_entries_scope_id_uq" ON "journal_entries" USING btree ("installation_id","company_id","id");--> statement-breakpoint
CREATE INDEX "journal_entries_company_status_date_idx" ON "journal_entries" USING btree ("installation_id","company_id","status","entry_date");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_lines_entry_line_uq" ON "journal_lines" USING btree ("installation_id","company_id","journal_entry_id","line_number");--> statement-breakpoint
CREATE INDEX "journal_lines_company_account_idx" ON "journal_lines" USING btree ("installation_id","company_id","account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_accounts_company_code_uq" ON "ledger_accounts" USING btree ("installation_id","company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_accounts_scope_id_uq" ON "ledger_accounts" USING btree ("installation_id","company_id","id");