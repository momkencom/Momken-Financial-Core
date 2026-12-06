using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mfc.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class RenameSessionTokenHash : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "RefreshTokenHash",
                table: "user_sessions",
                newName: "SessionTokenHash");

            migrationBuilder.RenameIndex(
                name: "IX_user_sessions_InstallationId_RefreshTokenHash",
                table: "user_sessions",
                newName: "IX_user_sessions_InstallationId_SessionTokenHash");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "SessionTokenHash",
                table: "user_sessions",
                newName: "RefreshTokenHash");

            migrationBuilder.RenameIndex(
                name: "IX_user_sessions_InstallationId_SessionTokenHash",
                table: "user_sessions",
                newName: "IX_user_sessions_InstallationId_RefreshTokenHash");
        }
    }
}
