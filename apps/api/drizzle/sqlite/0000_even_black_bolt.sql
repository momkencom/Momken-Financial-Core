CREATE TABLE `account_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`user_id` text NOT NULL,
	`purpose` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_by_user_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_tokens_token_hash_unique` ON `account_tokens` (`token_hash`);--> statement-breakpoint
CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`actor_user_id` text,
	`target_user_id` text,
	`action` text NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_company_created_idx` ON `audit_events` (`installation_id`,`company_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_target_created_idx` ON `audit_events` (`installation_id`,`target_user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `bootstrap_states` (
	`installation_id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`consumed_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `branches` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `branches_code_uq` ON `branches` (`installation_id`,`company_id`,`code`);--> statement-breakpoint
CREATE TABLE `companies` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`mfa_required` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `companies_installation_code_uq` ON `companies` (`installation_id`,`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `companies_installation_id_uq` ON `companies` (`installation_id`,`id`);--> statement-breakpoint
CREATE TABLE `installations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `legal_entities` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `legal_entities_code_uq` ON `legal_entities` (`installation_id`,`company_id`,`code`);--> statement-breakpoint
CREATE TABLE `login_rate_limits` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`ip_hash` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`window_started_at` integer NOT NULL,
	`reset_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `login_rate_install_ip_uq` ON `login_rate_limits` (`installation_id`,`ip_hash`);--> statement-breakpoint
CREATE INDEX `login_rate_reset_idx` ON `login_rate_limits` (`reset_at`);--> statement-breakpoint
CREATE TABLE `membership_roles` (
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`membership_id` text NOT NULL,
	`role_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `membership_roles_pk` ON `membership_roles` (`installation_id`,`company_id`,`membership_id`,`role_id`);--> statement-breakpoint
CREATE TABLE `memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`user_id` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `memberships_company_user_uq` ON `memberships` (`installation_id`,`company_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `mfa_recovery_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mfa_recovery_unique` ON `mfa_recovery_codes` (`installation_id`,`user_id`,`code_hash`);--> statement-breakpoint
CREATE INDEX `mfa_recovery_user_idx` ON `mfa_recovery_codes` (`installation_id`,`user_id`,`used_at`);--> statement-breakpoint
CREATE TABLE `permissions` (
	`code` text PRIMARY KEY NOT NULL,
	`description` text NOT NULL,
	`module` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `role_permissions` (
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`role_id` text NOT NULL,
	`permission_code` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `role_permissions_pk` ON `role_permissions` (`installation_id`,`company_id`,`role_id`,`permission_code`);--> statement-breakpoint
CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`is_system` integer DEFAULT false NOT NULL,
	`mfa_required` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_company_name_uq` ON `roles` (`installation_id`,`company_id`,`name`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`company_id` text NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`session_version` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_user_created_idx` ON `sessions` (`installation_id`,`company_id`,`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`installation_id` text NOT NULL,
	`username` text NOT NULL,
	`normalized_username` text NOT NULL,
	`password_hash` text,
	`is_active` integer DEFAULT true NOT NULL,
	`failed_login_count` integer DEFAULT 0 NOT NULL,
	`session_version` integer DEFAULT 0 NOT NULL,
	`mfa_enabled` integer DEFAULT false NOT NULL,
	`mfa_secret_encrypted` text,
	`mfa_pending_secret_encrypted` text,
	`mfa_pending_expires_at` integer,
	`mfa_last_totp_step` integer,
	`locked_until` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_installation_username_uq` ON `users` (`installation_id`,`normalized_username`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_installation_id_uq` ON `users` (`installation_id`,`id`);