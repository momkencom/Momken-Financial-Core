using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Mfc.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddRoleBasedAccessControl : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "permission_catalog",
                columns: table => new
                {
                    Code = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Module = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permission_catalog", x => x.Code);
                });

            migrationBuilder.CreateTable(
                name: "roles",
                columns: table => new
                {
                    InstallationId = table.Column<Guid>(type: "uuid", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uuid", nullable: false),
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    NormalizedName = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    IsSystem = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_roles", x => new { x.InstallationId, x.CompanyId, x.Id });
                    table.ForeignKey(
                        name: "FK_roles_companies_InstallationId_CompanyId",
                        columns: x => new { x.InstallationId, x.CompanyId },
                        principalTable: "companies",
                        principalColumns: new[] { "InstallationId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "membership_roles",
                columns: table => new
                {
                    InstallationId = table.Column<Guid>(type: "uuid", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    RoleId = table.Column<Guid>(type: "uuid", nullable: false),
                    AssignedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    AssignedByUserId = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_membership_roles", x => new { x.InstallationId, x.CompanyId, x.UserId, x.RoleId });
                    table.ForeignKey(
                        name: "FK_membership_roles_company_memberships_InstallationId_Company~",
                        columns: x => new { x.InstallationId, x.CompanyId, x.UserId },
                        principalTable: "company_memberships",
                        principalColumns: new[] { "InstallationId", "CompanyId", "UserId" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_membership_roles_roles_InstallationId_CompanyId_RoleId",
                        columns: x => new { x.InstallationId, x.CompanyId, x.RoleId },
                        principalTable: "roles",
                        principalColumns: new[] { "InstallationId", "CompanyId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "role_permissions",
                columns: table => new
                {
                    InstallationId = table.Column<Guid>(type: "uuid", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uuid", nullable: false),
                    RoleId = table.Column<Guid>(type: "uuid", nullable: false),
                    PermissionCode = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_role_permissions", x => new { x.InstallationId, x.CompanyId, x.RoleId, x.PermissionCode });
                    table.ForeignKey(
                        name: "FK_role_permissions_permission_catalog_PermissionCode",
                        column: x => x.PermissionCode,
                        principalTable: "permission_catalog",
                        principalColumn: "Code",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_role_permissions_roles_InstallationId_CompanyId_RoleId",
                        columns: x => new { x.InstallationId, x.CompanyId, x.RoleId },
                        principalTable: "roles",
                        principalColumns: new[] { "InstallationId", "CompanyId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.InsertData(
                table: "permission_catalog",
                columns: new[] { "Code", "Module", "Name" },
                values: new object[,]
                {
                    { "audit.read", "security", "View audit events" },
                    { "finance.settings.manage", "finance", "Manage finance settings" },
                    { "ledger.accounts.manage", "ledger", "Manage chart of accounts" },
                    { "ledger.accounts.read", "ledger", "View chart of accounts" },
                    { "ledger.journals.approve", "ledger", "Approve journal entries" },
                    { "ledger.journals.create", "ledger", "Create journal drafts" },
                    { "ledger.journals.post", "ledger", "Post journal entries" },
                    { "ledger.journals.read", "ledger", "View journal entries" },
                    { "ledger.journals.reverse", "ledger", "Reverse posted journal entries" },
                    { "ledger.periods.manage", "ledger", "Manage accounting periods" },
                    { "ledger.reports.read", "reporting", "View financial reports" },
                    { "organization.manage", "organization", "Manage organization structure" },
                    { "organization.read", "organization", "View organization structure" },
                    { "rbac.permissions.read", "identity", "View permission catalog" },
                    { "roles.manage", "identity", "Manage roles and assignments" },
                    { "roles.read", "identity", "View roles" },
                    { "users.manage", "identity", "Manage users" },
                    { "users.read", "identity", "View users" }
                });

            migrationBuilder.CreateIndex(
                name: "IX_membership_roles_InstallationId_CompanyId_RoleId",
                table: "membership_roles",
                columns: new[] { "InstallationId", "CompanyId", "RoleId" });

            migrationBuilder.CreateIndex(
                name: "IX_role_permissions_PermissionCode",
                table: "role_permissions",
                column: "PermissionCode");

            migrationBuilder.CreateIndex(
                name: "IX_roles_InstallationId_CompanyId_NormalizedName",
                table: "roles",
                columns: new[] { "InstallationId", "CompanyId", "NormalizedName" },
                unique: true);

            migrationBuilder.Sql("""
                REVOKE ALL ON permission_catalog FROM PUBLIC;
                GRANT SELECT ON permission_catalog TO mfc_runtime;
                REVOKE INSERT, UPDATE, DELETE ON permission_catalog FROM mfc_runtime;

                GRANT SELECT, INSERT, UPDATE, DELETE ON roles, role_permissions, membership_roles TO mfc_runtime;

                ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
                ALTER TABLE roles FORCE ROW LEVEL SECURITY;
                CREATE POLICY company_scope ON roles
                    USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                       AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid)
                    WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                       AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid);

                ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
                ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
                CREATE POLICY company_scope ON role_permissions
                    USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                       AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid)
                    WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                       AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid);

                ALTER TABLE membership_roles ENABLE ROW LEVEL SECURITY;
                ALTER TABLE membership_roles FORCE ROW LEVEL SECURITY;
                CREATE POLICY company_scope ON membership_roles
                    USING ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                       AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid)
                    WITH CHECK ("InstallationId" = NULLIF(current_setting('mfc.installation_id', true), '')::uuid
                       AND "CompanyId" = NULLIF(current_setting('mfc.company_id', true), '')::uuid);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP POLICY IF EXISTS company_scope ON membership_roles;
                DROP POLICY IF EXISTS company_scope ON role_permissions;
                DROP POLICY IF EXISTS company_scope ON roles;
                ALTER TABLE membership_roles NO FORCE ROW LEVEL SECURITY;
                ALTER TABLE membership_roles DISABLE ROW LEVEL SECURITY;
                ALTER TABLE role_permissions NO FORCE ROW LEVEL SECURITY;
                ALTER TABLE role_permissions DISABLE ROW LEVEL SECURITY;
                ALTER TABLE roles NO FORCE ROW LEVEL SECURITY;
                ALTER TABLE roles DISABLE ROW LEVEL SECURITY;
                REVOKE ALL ON roles, role_permissions, membership_roles, permission_catalog FROM mfc_runtime;
                """);
            migrationBuilder.DropTable(
                name: "membership_roles");

            migrationBuilder.DropTable(
                name: "role_permissions");

            migrationBuilder.DropTable(
                name: "permission_catalog");

            migrationBuilder.DropTable(
                name: "roles");
        }
    }
}
