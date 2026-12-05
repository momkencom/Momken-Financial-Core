using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mfc.Api.Data.Migrations;

public partial class EnforceCompanyRowLevelSecurity : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mfc_runtime') THEN
                    CREATE ROLE mfc_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
                END IF;
            END $$;
            ALTER ROLE mfc_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
            GRANT USAGE ON SCHEMA public TO mfc_runtime;
            GRANT SELECT, INSERT, UPDATE, DELETE ON installations, companies, legal_entities, branches TO mfc_runtime;

            ALTER TABLE installations ENABLE ROW LEVEL SECURITY;
            ALTER TABLE installations FORCE ROW LEVEL SECURITY;
            CREATE POLICY installation_scope ON installations
                USING ("Id" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid)
                WITH CHECK ("Id" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid);

            ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
            ALTER TABLE companies FORCE ROW LEVEL SECURITY;
            CREATE POLICY company_scope ON companies
                USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                   AND "Id" = NULLIF(current_setting('mfc.company_id', true), '')::uuid)
                WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                   AND "Id" = NULLIF(current_setting('mfc.company_id', true), '')::uuid);

            ALTER TABLE legal_entities ENABLE ROW LEVEL SECURITY;
            ALTER TABLE legal_entities FORCE ROW LEVEL SECURITY;
            CREATE POLICY company_scope ON legal_entities
                USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                   AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid)
                WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                   AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid);

            ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
            ALTER TABLE branches FORCE ROW LEVEL SECURITY;
            CREATE POLICY company_scope ON branches
                USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                   AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid)
                WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                   AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid);
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP POLICY IF EXISTS company_scope ON branches;
            DROP POLICY IF EXISTS company_scope ON legal_entities;
            DROP POLICY IF EXISTS company_scope ON companies;
            DROP POLICY IF EXISTS installation_scope ON installations;
            ALTER TABLE branches NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE branches DISABLE ROW LEVEL SECURITY;
            ALTER TABLE legal_entities NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE legal_entities DISABLE ROW LEVEL SECURITY;
            ALTER TABLE companies NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE companies DISABLE ROW LEVEL SECURITY;
            ALTER TABLE installations NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE installations DISABLE ROW LEVEL SECURITY;
            REVOKE ALL ON installations, companies, legal_entities, branches FROM mfc_runtime;
            REVOKE USAGE ON SCHEMA public FROM mfc_runtime;
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mfc_app') THEN
                    REVOKE mfc_runtime FROM mfc_app;
                END IF;
            END $$;
            DROP ROLE IF EXISTS mfc_runtime;
            """);
    }
}
