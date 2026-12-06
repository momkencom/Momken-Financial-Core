-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "installations" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "installations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legal_entities" (
    "id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,

    CONSTRAINT "legal_entities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "username" VARCHAR(120) NOT NULL,
    "normalized_username" VARCHAR(120) NOT NULL,
    "password_hash" VARCHAR(500) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "installation_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "code" VARCHAR(120) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "module" VARCHAR(60) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "installation_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_code" VARCHAR(120) NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("installation_id","company_id","role_id","permission_code")
);

-- CreateTable
CREATE TABLE "membership_roles" (
    "installation_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,

    CONSTRAINT "membership_roles_pkey" PRIMARY KEY ("installation_id","company_id","membership_id","role_id")
);

-- CreateTable
CREATE TABLE "bootstrap_states" (
    "installation_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bootstrap_states_pkey" PRIMARY KEY ("installation_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "companies_installation_id_id_key" ON "companies"("installation_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "companies_installation_id_code_key" ON "companies"("installation_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "legal_entities_installation_id_company_id_id_key" ON "legal_entities"("installation_id", "company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "legal_entities_installation_id_company_id_code_key" ON "legal_entities"("installation_id", "company_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "branches_installation_id_company_id_id_key" ON "branches"("installation_id", "company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "branches_installation_id_company_id_code_key" ON "branches"("installation_id", "company_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "users_installation_id_id_key" ON "users"("installation_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "users_installation_id_normalized_username_key" ON "users"("installation_id", "normalized_username");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_installation_id_company_id_user_id_key" ON "memberships"("installation_id", "company_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_installation_id_company_id_id_key" ON "memberships"("installation_id", "company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "roles_installation_id_company_id_id_key" ON "roles"("installation_id", "company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_installation_id_company_id_name_key" ON "roles"("installation_id", "company_id", "name");

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "installations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legal_entities" ADD CONSTRAINT "legal_entities_installation_id_company_id_fkey" FOREIGN KEY ("installation_id", "company_id") REFERENCES "companies"("installation_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_installation_id_company_id_fkey" FOREIGN KEY ("installation_id", "company_id") REFERENCES "companies"("installation_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "installations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_installation_id_company_id_fkey" FOREIGN KEY ("installation_id", "company_id") REFERENCES "companies"("installation_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_installation_id_user_id_fkey" FOREIGN KEY ("installation_id", "user_id") REFERENCES "users"("installation_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_installation_id_company_id_fkey" FOREIGN KEY ("installation_id", "company_id") REFERENCES "companies"("installation_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_installation_id_user_id_fkey" FOREIGN KEY ("installation_id", "user_id") REFERENCES "users"("installation_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_installation_id_company_id_fkey" FOREIGN KEY ("installation_id", "company_id") REFERENCES "companies"("installation_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_installation_id_company_id_role_id_fkey" FOREIGN KEY ("installation_id", "company_id", "role_id") REFERENCES "roles"("installation_id", "company_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_code_fkey" FOREIGN KEY ("permission_code") REFERENCES "permissions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_installation_id_company_id_membership_id_fkey" FOREIGN KEY ("installation_id", "company_id", "membership_id") REFERENCES "memberships"("installation_id", "company_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_installation_id_company_id_role_id_fkey" FOREIGN KEY ("installation_id", "company_id", "role_id") REFERENCES "roles"("installation_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bootstrap_states" ADD CONSTRAINT "bootstrap_states_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "installations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Installation and company boundaries are enforced by PostgreSQL, not only application filters.
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE companies FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON companies
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND id = nullif(current_setting('mfc.company_id', true), '')::uuid);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON users
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid);

ALTER TABLE legal_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE legal_entities FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON legal_entities
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);

ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON branches
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON memberships
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON sessions
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON roles
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);

ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON role_permissions
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);

ALTER TABLE membership_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_roles FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON membership_roles
  USING (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid)
  WITH CHECK (installation_id = nullif(current_setting('mfc.installation_id', true), '')::uuid AND company_id = nullif(current_setting('mfc.company_id', true), '')::uuid);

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
  ('audit.read','View audit events','security');

GRANT USAGE ON SCHEMA public TO mfc_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON companies, legal_entities, branches, users, memberships, sessions, roles, role_permissions, membership_roles TO mfc_runtime;
GRANT SELECT ON permissions TO mfc_runtime;
