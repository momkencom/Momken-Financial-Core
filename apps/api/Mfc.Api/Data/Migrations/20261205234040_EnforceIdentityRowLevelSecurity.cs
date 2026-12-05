using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mfc.Api.Data.Migrations;

public partial class EnforceIdentityRowLevelSecurity : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            GRANT SELECT, INSERT, UPDATE, DELETE ON user_accounts, password_credentials, company_memberships, user_sessions TO mfc_runtime;

            ALTER TABLE user_accounts ENABLE ROW LEVEL SECURITY;
            ALTER TABLE user_accounts FORCE ROW LEVEL SECURITY;
            CREATE POLICY identity_installation_scope ON user_accounts
                USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid)
                WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid);

            ALTER TABLE password_credentials ENABLE ROW LEVEL SECURITY;
            ALTER TABLE password_credentials FORCE ROW LEVEL SECURITY;
            CREATE POLICY identity_installation_scope ON password_credentials
                USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid)
                WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid);

            ALTER TABLE company_memberships ENABLE ROW LEVEL SECURITY;
            ALTER TABLE company_memberships FORCE ROW LEVEL SECURITY;
            CREATE POLICY identity_installation_scope ON company_memberships
                USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid)
                WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid);

            ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
            ALTER TABLE user_sessions FORCE ROW LEVEL SECURITY;
            CREATE POLICY identity_installation_scope ON user_sessions
                USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid)
                WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid);
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP POLICY IF EXISTS identity_installation_scope ON user_sessions;
            DROP POLICY IF EXISTS identity_installation_scope ON company_memberships;
            DROP POLICY IF EXISTS identity_installation_scope ON password_credentials;
            DROP POLICY IF EXISTS identity_installation_scope ON user_accounts;
            ALTER TABLE user_sessions NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE user_sessions DISABLE ROW LEVEL SECURITY;
            ALTER TABLE company_memberships NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE company_memberships DISABLE ROW LEVEL SECURITY;
            ALTER TABLE password_credentials NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE password_credentials DISABLE ROW LEVEL SECURITY;
            ALTER TABLE user_accounts NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE user_accounts DISABLE ROW LEVEL SECURITY;
            REVOKE ALL ON user_accounts, password_credentials, company_memberships, user_sessions FROM mfc_runtime;
            """);
    }
}
