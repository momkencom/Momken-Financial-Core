using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Mfc.Api.Data;
using Mfc.Api.Tenancy;
using Npgsql;

namespace Mfc.Api.Tests.Tenancy;

[Collection("PostgresDatabase")]
public sealed class PostgresRowLevelSecurityTests
{
    private static string ConnectionString => Environment.GetEnvironmentVariable("MFC_TEST_DB")
        ?? throw new InvalidOperationException("MFC_TEST_DB must point to a disposable PostgreSQL database.");

    [Fact]
    public async Task Runtime_login_activates_non_bypass_rls_role_on_connect()
    {
        var builder = new NpgsqlConnectionStringBuilder(ConnectionString)
        {
            Username = "mfc_app",
            Password = Environment.GetEnvironmentVariable("MFC_RUNTIME_TEST_PASSWORD") ?? "runtime-test-only",
            Options = "-c role=mfc_runtime",
            Pooling = true
        };
        await using var connection = new NpgsqlConnection(builder.ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("SELECT current_user, session_user", connection);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.True(await reader.ReadAsync());
        Assert.Equal("mfc_runtime", reader.GetString(0));
        Assert.Equal("mfc_app", reader.GetString(1));
    }

    [Fact]
    public async Task Runtime_role_cannot_read_other_company_even_when_query_filters_are_ignored()
    {
        var installation = Guid.NewGuid();
        var companyA = Guid.NewGuid();
        var companyB = Guid.NewGuid();
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(ConnectionString).Options;

        await using (var seed = new MfcDbContext(options, InstallationScope.Create(installation, companyA)))
        {
            await seed.Database.EnsureDeletedAsync();
            await seed.Database.MigrateAsync();
            seed.Installations.Add(new Installation { Id = installation, Name = "RLS test" });
            seed.Companies.AddRange(
                new Company { InstallationId = installation, Id = companyA, Name = "A" },
                new Company { InstallationId = installation, Id = companyB, Name = "B" });
            seed.LegalEntities.AddRange(
                new LegalEntity { InstallationId = installation, CompanyId = companyA, Id = Guid.NewGuid(), Name = "A entity" },
                new LegalEntity { InstallationId = installation, CompanyId = companyB, Id = Guid.NewGuid(), Name = "B entity" });
            seed.Branches.AddRange(
                new Branch { InstallationId = installation, CompanyId = companyA, Id = Guid.NewGuid(), Name = "A branch" },
                new Branch { InstallationId = installation, CompanyId = companyB, Id = Guid.NewGuid(), Name = "B branch" });
            await seed.SaveChangesAsync();
        }

        await using var connection = new NpgsqlConnection(ConnectionString);
        await connection.OpenAsync();
        await using (var policies = new NpgsqlCommand("SELECT count(*) FROM pg_class WHERE relname IN ('installations','companies','legal_entities','branches') AND relrowsecurity AND relforcerowsecurity", connection))
        {
            Assert.Equal(4L, (long)(await policies.ExecuteScalarAsync())!);
        }
        await using (var roleFacts = new NpgsqlCommand("SELECT rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname = 'mfc_runtime'", connection))
        await using (var facts = await roleFacts.ExecuteReaderAsync())
        {
            Assert.True(await facts.ReadAsync());
            Assert.False(facts.GetBoolean(0));
            Assert.False(facts.GetBoolean(1));
            Assert.False(facts.GetBoolean(2));
        }
        await using (var setRole = new NpgsqlCommand("SET ROLE mfc_runtime", connection))
            await setRole.ExecuteNonQueryAsync();

        await using var db = new MfcDbContext(options, InstallationScope.Create(installation, companyA));
        db.Database.SetDbConnection(connection);
        await using var tx = await db.BeginScopedTransactionAsync();

        Assert.Equal("RLS test", Assert.Single(await db.Installations.IgnoreQueryFilters().ToListAsync()).Name);
        var visible = await db.Companies.IgnoreQueryFilters().ToListAsync();
        Assert.Single(visible);
        Assert.Equal(companyA, visible[0].Id);
        Assert.Equal("A entity", Assert.Single(await db.LegalEntities.IgnoreQueryFilters().ToListAsync()).Name);
        Assert.Equal("A branch", Assert.Single(await db.Branches.IgnoreQueryFilters().ToListAsync()).Name);
        db.Companies.Add(new Company { InstallationId = installation, Id = Guid.NewGuid(), Name = "forbidden" });
        var denied = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        Assert.IsType<PostgresException>(denied.InnerException);
        Assert.Equal("42501", ((PostgresException)denied.InnerException!).SqlState);
        await tx.RollbackAsync();
    }

    [Fact]
    public async Task Missing_transaction_context_fails_closed_and_pooled_connections_do_not_retain_scope()
    {
        var installation = Guid.NewGuid();
        var companyA = Guid.NewGuid();
        var companyB = Guid.NewGuid();
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(ConnectionString + ";Pooling=true;Maximum Pool Size=2").Options;

        await using (var seed = new MfcDbContext(options, InstallationScope.Create(installation, companyA)))
        {
            await seed.Database.EnsureDeletedAsync();
            await seed.Database.MigrateAsync();
            seed.Installations.Add(new Installation { Id = installation, Name = "Pool test" });
            seed.Companies.AddRange(
                new Company { InstallationId = installation, Id = companyA, Name = "A" },
                new Company { InstallationId = installation, Id = companyB, Name = "B" });
            await seed.SaveChangesAsync();
        }

        await using (var noScope = new MfcDbContext(options, InstallationScope.Create(installation, companyA)))
        {
            await noScope.Database.OpenConnectionAsync();
            await using var role = noScope.Database.GetDbConnection().CreateCommand();
            role.CommandText = "SET ROLE mfc_runtime";
            await role.ExecuteNonQueryAsync();
            Assert.Empty(await noScope.Installations.IgnoreQueryFilters().ToListAsync());
            Assert.Empty(await noScope.Companies.IgnoreQueryFilters().ToListAsync());
        }

        await using var scopedA = new MfcDbContext(options, InstallationScope.Create(installation, companyA));
        await SetRuntimeRoleAsync(scopedA);
        await using (var tx = await scopedA.BeginScopedTransactionAsync())
        {
            Assert.Equal(companyA, Assert.Single(await scopedA.Companies.IgnoreQueryFilters().ToListAsync()).Id);
            await tx.CommitAsync();
        }

        await using var scopedB = new MfcDbContext(options, InstallationScope.Create(installation, companyB));
        await SetRuntimeRoleAsync(scopedB);
        await using (var tx = await scopedB.BeginScopedTransactionAsync())
        {
            Assert.Equal(companyB, Assert.Single(await scopedB.Companies.IgnoreQueryFilters().ToListAsync()).Id);
            await tx.CommitAsync();
        }
    }

    [Fact]
    public async Task Identity_records_are_installation_scoped_and_memberships_support_company_selection()
    {
        var installationA = Guid.NewGuid();
        var installationB = Guid.NewGuid();
        var companyA = Guid.NewGuid();
        var companyB = Guid.NewGuid();
        var userA = Guid.NewGuid();
        var userB = Guid.NewGuid();
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(ConnectionString).Options;

        await using (var seed = new MfcDbContext(options, InstallationScope.Create(installationA, companyA)))
        {
            await seed.Database.EnsureDeletedAsync();
            await seed.Database.MigrateAsync();
            seed.Installations.AddRange(
                new Installation { Id = installationA, Name = "Identity installation A" },
                new Installation { Id = installationB, Name = "Identity installation B" });
            seed.Companies.AddRange(
                new Company { InstallationId = installationA, Id = companyA, Name = "A" },
                new Company { InstallationId = installationA, Id = companyB, Name = "B" });
            seed.UserAccounts.AddRange(
                new UserAccount { InstallationId = installationA, Id = userA, UserName = "admin", NormalizedUserName = "ADMIN", CreatedAt = DateTimeOffset.UtcNow, UpdatedAt = DateTimeOffset.UtcNow },
                new UserAccount { InstallationId = installationB, Id = userB, UserName = "admin", NormalizedUserName = "ADMIN", CreatedAt = DateTimeOffset.UtcNow, UpdatedAt = DateTimeOffset.UtcNow });
            seed.PasswordCredentials.Add(new PasswordCredential { InstallationId = installationA, UserId = userA, PasswordHash = "test-hash-not-a-password", ChangedAt = DateTimeOffset.UtcNow });
            seed.CompanyMemberships.AddRange(
                new CompanyMembership { InstallationId = installationA, CompanyId = companyA, UserId = userA, IsActive = true, CreatedAt = DateTimeOffset.UtcNow },
                new CompanyMembership { InstallationId = installationA, CompanyId = companyB, UserId = userA, IsActive = true, CreatedAt = DateTimeOffset.UtcNow });
            seed.UserSessions.Add(new UserSession { InstallationId = installationA, Id = Guid.NewGuid(), UserId = userA, SessionTokenHash = new string('a', 64), CreatedAt = DateTimeOffset.UtcNow, ExpiresAt = DateTimeOffset.UtcNow.AddDays(1) });
            await seed.SaveChangesAsync();
        }

        await using var connection = new NpgsqlConnection(ConnectionString);
        await connection.OpenAsync();
        await using (var policies = new NpgsqlCommand("SELECT count(*) FROM pg_class WHERE relname IN ('user_accounts','password_credentials','company_memberships','user_sessions') AND relrowsecurity AND relforcerowsecurity", connection))
            Assert.Equal(4L, (long)(await policies.ExecuteScalarAsync())!);
        await using (var role = new NpgsqlCommand("SET ROLE mfc_runtime", connection)) await role.ExecuteNonQueryAsync();
        await using var db = new MfcDbContext(options, InstallationScope.Create(installationA, companyA));
        db.Database.SetDbConnection(connection);
        await using var tx = await db.BeginScopedTransactionAsync();

        Assert.Equal("admin", Assert.Single(await db.UserAccounts.IgnoreQueryFilters().ToListAsync()).UserName);
        Assert.Equal("test-hash-not-a-password", Assert.Single(await db.PasswordCredentials.IgnoreQueryFilters().ToListAsync()).PasswordHash);
        Assert.Equal(2, await db.CompanyMemberships.IgnoreQueryFilters().CountAsync());
        Assert.Single(await db.UserSessions.IgnoreQueryFilters().ToListAsync());

        var forbidden = new UserAccount { InstallationId = installationB, Id = Guid.NewGuid(), UserName = "intruder", NormalizedUserName = "INTRUDER", CreatedAt = DateTimeOffset.UtcNow, UpdatedAt = DateTimeOffset.UtcNow };
        db.UserAccounts.Add(forbidden);
        var denied = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        Assert.IsType<PostgresException>(denied.InnerException);
        Assert.Equal("42501", ((PostgresException)denied.InnerException!).SqlState);
        await tx.RollbackAsync();
    }

    private static async Task SetRuntimeRoleAsync(MfcDbContext db)
    {
        await db.Database.OpenConnectionAsync();
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.CommandText = "SET ROLE mfc_runtime";
        await command.ExecuteNonQueryAsync();
    }
}
