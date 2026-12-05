using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mfc.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class LinkIdentityAccountsToInstallation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddForeignKey(
                name: "FK_user_accounts_installations_InstallationId",
                table: "user_accounts",
                column: "InstallationId",
                principalTable: "installations",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_user_accounts_installations_InstallationId",
                table: "user_accounts");
        }
    }
}
