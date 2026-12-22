CREATE TABLE `installation_licenses` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`license_id` text NOT NULL,
	`customer_name` text NOT NULL,
	`edition` text NOT NULL,
	`key_id` text NOT NULL,
	`issued_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`grace_ends_at` integer NOT NULL,
	`max_companies` integer NOT NULL,
	`max_active_users` integer NOT NULL,
	`features` text DEFAULT '[]' NOT NULL,
	`signed_payload` text NOT NULL,
	`signature` text NOT NULL,
	`installed_by_user_id` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `installation_licenses_install_license_uq` ON `installation_licenses` (`installation_id`,`license_id`);--> statement-breakpoint
CREATE INDEX `installation_licenses_install_active_idx` ON `installation_licenses` (`installation_id`,`is_active`,`created_at`);--> statement-breakpoint
CREATE TABLE `membership_branch_scopes` (
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`membership_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `membership_branch_scopes_pk` ON `membership_branch_scopes` (`installation_id`,`company_id`,`membership_id`,`branch_id`);--> statement-breakpoint
ALTER TABLE `audit_events` ADD `prev_hash` text;--> statement-breakpoint
ALTER TABLE `audit_events` ADD `event_hash` text;--> statement-breakpoint
ALTER TABLE `memberships` ADD `branch_scope_mode` text DEFAULT 'ALL' NOT NULL;