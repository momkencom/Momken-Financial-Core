CREATE TABLE "installation_licenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"installation_id" uuid NOT NULL,
	"license_id" varchar(120) NOT NULL,
	"customer_name" varchar(200) NOT NULL,
	"edition" varchar(64) NOT NULL,
	"key_id" varchar(64) NOT NULL,
	"issued_at" timestamp (6) with time zone NOT NULL,
	"expires_at" timestamp (6) with time zone NOT NULL,
	"grace_ends_at" timestamp (6) with time zone NOT NULL,
	"max_companies" integer NOT NULL,
	"max_active_users" integer NOT NULL,
	"features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"signed_payload" varchar(8192) NOT NULL,
	"signature" varchar(512) NOT NULL,
	"installed_by_user_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp (6) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membership_branch_scopes" (
	"installation_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"created_at" timestamp (6) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "prev_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "event_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "branch_scope_mode" varchar(16) DEFAULT 'ALL' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "installation_licenses_install_license_uq" ON "installation_licenses" USING btree ("installation_id","license_id");--> statement-breakpoint
CREATE INDEX "installation_licenses_install_active_idx" ON "installation_licenses" USING btree ("installation_id","is_active","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "membership_branch_scopes_pk" ON "membership_branch_scopes" USING btree ("installation_id","company_id","membership_id","branch_id");