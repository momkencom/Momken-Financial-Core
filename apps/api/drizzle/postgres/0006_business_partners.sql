CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL,
  company_id uuid NOT NULL,
  code varchar(40) NOT NULL,
  name varchar(200) NOT NULL,
  email varchar(254),
  phone varchar(40),
  tax_number varchar(80),
  address varchar(500),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT customers_company_fkey FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE CASCADE,
  CONSTRAINT customers_scope_id_uq UNIQUE (installation_id, company_id, id),
  CONSTRAINT customers_company_code_uq UNIQUE (installation_id, company_id, code)
);
--> statement-breakpoint
CREATE INDEX customers_company_name_idx ON customers(installation_id, company_id, name);
--> statement-breakpoint
CREATE TABLE vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL,
  company_id uuid NOT NULL,
  code varchar(40) NOT NULL,
  name varchar(200) NOT NULL,
  email varchar(254),
  phone varchar(40),
  tax_number varchar(80),
  address varchar(500),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT vendors_company_fkey FOREIGN KEY (installation_id, company_id) REFERENCES companies(installation_id, id) ON DELETE CASCADE,
  CONSTRAINT vendors_scope_id_uq UNIQUE (installation_id, company_id, id),
  CONSTRAINT vendors_company_code_uq UNIQUE (installation_id, company_id, code)
);
--> statement-breakpoint
CREATE INDEX vendors_company_name_idx ON vendors(installation_id, company_id, name);
--> statement-breakpoint
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON customers USING (
  installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
  AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid
) WITH CHECK (
  installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
  AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid
);
--> statement-breakpoint
ALTER TABLE vendors ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE vendors FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON vendors USING (
  installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
  AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid
) WITH CHECK (
  installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid
  AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid
);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON customers, vendors TO mfc_runtime;
