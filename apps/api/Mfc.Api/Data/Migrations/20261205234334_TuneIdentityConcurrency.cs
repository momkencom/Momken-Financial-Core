using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mfc.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class TuneIdentityConcurrency : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_company_memberships_InstallationId_CompanyId_UserId",
                table: "company_memberships");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_company_memberships_InstallationId_CompanyId_UserId",
                table: "company_memberships",
                columns: new[] { "InstallationId", "CompanyId", "UserId" },
                unique: true);
        }
    }
}
