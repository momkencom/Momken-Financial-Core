using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Mfc.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddInitialBootstrapState : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "bootstrap_state",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    CompletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    InstallationId = table.Column<Guid>(type: "uuid", nullable: false),
                    SetupTokenHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bootstrap_state", x => x.Id);
                    table.CheckConstraint("CK_bootstrap_state_singleton", "\"Id\" = 1");
                });

            migrationBuilder.Sql("REVOKE ALL ON TABLE bootstrap_state FROM PUBLIC;");
            migrationBuilder.Sql("DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mfc_runtime') THEN REVOKE ALL ON TABLE bootstrap_state FROM mfc_runtime; END IF; IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mfc_app') THEN REVOKE ALL ON TABLE bootstrap_state FROM mfc_app; END IF; END $$;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "bootstrap_state");
        }
    }
}
