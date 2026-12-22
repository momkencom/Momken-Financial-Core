CREATE TABLE `customers` (
  `id` text PRIMARY KEY NOT NULL,
  `installation_id` text NOT NULL,
  `company_id` text NOT NULL,
  `code` text NOT NULL,
  `name` text NOT NULL,
  `email` text,
  `phone` text,
  `tax_number` text,
  `address` text,
  `is_active` integer DEFAULT true NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_company_code_uq` ON `customers` (`installation_id`, `company_id`, `code`);
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_scope_id_uq` ON `customers` (`installation_id`, `company_id`, `id`);
--> statement-breakpoint
CREATE INDEX `customers_company_name_idx` ON `customers` (`installation_id`, `company_id`, `name`);
--> statement-breakpoint
CREATE TABLE `vendors` (
  `id` text PRIMARY KEY NOT NULL,
  `installation_id` text NOT NULL,
  `company_id` text NOT NULL,
  `code` text NOT NULL,
  `name` text NOT NULL,
  `email` text,
  `phone` text,
  `tax_number` text,
  `address` text,
  `is_active` integer DEFAULT true NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vendors_company_code_uq` ON `vendors` (`installation_id`, `company_id`, `code`);
--> statement-breakpoint
CREATE UNIQUE INDEX `vendors_scope_id_uq` ON `vendors` (`installation_id`, `company_id`, `id`);
--> statement-breakpoint
CREATE INDEX `vendors_company_name_idx` ON `vendors` (`installation_id`, `company_id`, `name`);
