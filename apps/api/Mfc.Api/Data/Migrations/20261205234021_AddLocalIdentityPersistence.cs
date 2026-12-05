using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mfc.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLocalIdentityPersistence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "user_accounts",
                columns: table => new
                {
                    InstallationId = table.Column<Guid>(type: "uuid", nullable: false),
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                    NormalizedUserName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                    Email = table.Column<string>(type: "character varying(320)", maxLength: 320, nullable: true),
                    NormalizedEmail = table.Column<string>(type: "character varying(320)", maxLength: 320, nullable: true),
                    EmailConfirmed = table.Column<bool>(type: "boolean", nullable: false),
                    IsDisabled = table.Column<bool>(type: "boolean", nullable: false),
                    FailedAccessCount = table.Column<int>(type: "integer", nullable: false),
                    LockoutEnd = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_accounts", x => new { x.InstallationId, x.Id });
                });

            migrationBuilder.CreateTable(
                name: "company_memberships",
                columns: table => new
                {
                    InstallationId = table.Column<Guid>(type: "uuid", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_company_memberships", x => new { x.InstallationId, x.CompanyId, x.UserId });
                    table.ForeignKey(
                        name: "FK_company_memberships_companies_InstallationId_CompanyId",
                        columns: x => new { x.InstallationId, x.CompanyId },
                        principalTable: "companies",
                        principalColumns: new[] { "InstallationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_company_memberships_user_accounts_InstallationId_UserId",
                        columns: x => new { x.InstallationId, x.UserId },
                        principalTable: "user_accounts",
                        principalColumns: new[] { "InstallationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "password_credentials",
                columns: table => new
                {
                    InstallationId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    PasswordHash = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: false),
                    ChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ConcurrencyStamp = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_password_credentials", x => new { x.InstallationId, x.UserId });
                    table.ForeignKey(
                        name: "FK_password_credentials_user_accounts_InstallationId_UserId",
                        columns: x => new { x.InstallationId, x.UserId },
                        principalTable: "user_accounts",
                        principalColumns: new[] { "InstallationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "user_sessions",
                columns: table => new
                {
                    InstallationId = table.Column<Guid>(type: "uuid", nullable: false),
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    RefreshTokenHash = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RevokedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LastSeenAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    DeviceName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_sessions", x => new { x.InstallationId, x.Id });
                    table.ForeignKey(
                        name: "FK_user_sessions_user_accounts_InstallationId_UserId",
                        columns: x => new { x.InstallationId, x.UserId },
                        principalTable: "user_accounts",
                        principalColumns: new[] { "InstallationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_company_memberships_InstallationId_CompanyId_UserId",
                table: "company_memberships",
                columns: new[] { "InstallationId", "CompanyId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_company_memberships_InstallationId_UserId",
                table: "company_memberships",
                columns: new[] { "InstallationId", "UserId" });

            migrationBuilder.CreateIndex(
                name: "IX_user_accounts_InstallationId_NormalizedEmail",
                table: "user_accounts",
                columns: new[] { "InstallationId", "NormalizedEmail" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_user_accounts_InstallationId_NormalizedUserName",
                table: "user_accounts",
                columns: new[] { "InstallationId", "NormalizedUserName" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_user_sessions_InstallationId_RefreshTokenHash",
                table: "user_sessions",
                columns: new[] { "InstallationId", "RefreshTokenHash" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_user_sessions_InstallationId_UserId_ExpiresAt",
                table: "user_sessions",
                columns: new[] { "InstallationId", "UserId", "ExpiresAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "company_memberships");

            migrationBuilder.DropTable(
                name: "password_credentials");

            migrationBuilder.DropTable(
                name: "user_sessions");

            migrationBuilder.DropTable(
                name: "user_accounts");
        }
    }
}
