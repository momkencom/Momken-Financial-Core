using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Mfc.Api.Data;
using Mfc.Api.Provisioning;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Provisioning;

[Collection("PostgresDatabase")]
public sealed class InitialBootstrapTests
{
    private readonly string _adminConnection = Environment.GetEnvironmentVariable("MFC_TEST_DB")
        ?? throw new InvalidOperationException("MFC_TEST_DB must point to a disposable PostgreSQL database.");

    [Fact]
    public async Task Bootstrap_creates_installation_company_and_active_initial_administrator_once()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using var db = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        await db.Database.MigrateAsync();
        var service = new MfcBootstrapService(db, new PasswordHasher<UserAccount>());
        var request = new BootstrapRequest(
            "Momken Finance", "Head Office", "owner", "owner@example.invalid",
            "A-Long-Initial-Password-42!", "a-setup-token-with-at-least-32-characters");

        var result = await service.ProvisionAsync(request);

        var installation = await db.Installations.IgnoreQueryFilters().SingleAsync();
        var company = await db.Companies.IgnoreQueryFilters().SingleAsync();
        var account = await db.UserAccounts.IgnoreQueryFilters().SingleAsync();
        var credential = await db.PasswordCredentials.IgnoreQueryFilters().SingleAsync();
        var membership = await db.CompanyMemberships.IgnoreQueryFilters().SingleAsync();
        var state = await db.BootstrapStates.SingleAsync();

        Assert.Equal(result.InstallationId, installation.Id);
        Assert.Equal(result.CompanyId, company.Id);
        Assert.Equal(installation.Id, company.InstallationId);
        Assert.Equal("OWNER", account.NormalizedUserName);
        Assert.Equal("owner@example.invalid", account.Email);
        Assert.False(account.IsDisabled);
        Assert.NotEqual(request.InitialPassword, credential.PasswordHash);
        Assert.Equal(account.Id, membership.UserId);
        Assert.Equal(company.Id, membership.CompanyId);
        Assert.True(membership.IsActive);
        Assert.Equal(1, state.Id);
        Assert.Equal(installation.Id, state.InstallationId);
        Assert.Equal(Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(request.SetupToken))), state.SetupTokenHash);
    }

    [Fact]
    public async Task Bootstrap_cannot_be_replayed_even_with_a_different_setup_token()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using var db = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        await db.Database.MigrateAsync();
        var service = new MfcBootstrapService(db, new PasswordHasher<UserAccount>());
        var first = new BootstrapRequest("First", "HQ", "owner", null,
            "A-Long-Initial-Password-42!", "first-setup-token-with-at-least-32-chars");
        await service.ProvisionAsync(first);

        var replay = first with { SetupToken = "second-setup-token-with-at-least-32-chars" };
        await Assert.ThrowsAsync<InvalidOperationException>(() => service.ProvisionAsync(replay));
        Assert.Single(await db.Installations.IgnoreQueryFilters().ToListAsync());
        Assert.Single(await db.UserAccounts.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Concurrent_bootstrap_attempts_create_exactly_one_initial_installation()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using (var migrationContext = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid())))
            await migrationContext.Database.MigrateAsync();

        var request = new BootstrapRequest("First", "HQ", "owner", null,
            "A-Long-Initial-Password-42!", "concurrent-setup-token-with-at-least-32-bytes");
        await using var firstContext = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        await using var secondContext = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        var first = new MfcBootstrapService(firstContext, new PasswordHasher<UserAccount>());
        var second = new MfcBootstrapService(secondContext, new PasswordHasher<UserAccount>());

        var outcomes = await Task.WhenAll(
            CaptureAsync(() => first.ProvisionAsync(request)),
            CaptureAsync(() => second.ProvisionAsync(request with { InitialAdminUserName = "owner2" })));

        Assert.Single(outcomes, result => result is null);
        Assert.Single(outcomes, result => result is InvalidOperationException);
        Assert.Single(await firstContext.Installations.IgnoreQueryFilters().ToListAsync());
        Assert.Single(await firstContext.UserAccounts.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Runtime_role_cannot_read_or_mutate_bootstrap_state()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using (var db = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid())))
            await db.Database.MigrateAsync();

        await using var connection = new Npgsql.NpgsqlConnection(database.ConnectionString);
        await connection.OpenAsync();
        await using (var setRole = new Npgsql.NpgsqlCommand("SET ROLE mfc_runtime", connection))
            await setRole.ExecuteNonQueryAsync();
        await using var read = new Npgsql.NpgsqlCommand($"SELECT count(*) FROM \"{database.SchemaName}\".bootstrap_state", connection);
        var exception = await Assert.ThrowsAsync<Npgsql.PostgresException>(() => read.ExecuteScalarAsync());
        Assert.Equal("42501", exception.SqlState);
    }

    private static async Task<Exception?> CaptureAsync(Func<Task<BootstrapResult>> action)
    {
        try { await action(); return null; }
        catch (Exception exception) { return exception; }
    }

    [Fact]
    public async Task Bootstrap_refuses_a_database_that_already_contains_an_installation()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using var db = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        await db.Database.MigrateAsync();
        db.Installations.Add(new Installation { Id = Guid.NewGuid(), Name = "Existing", CreatedAt = DateTimeOffset.UtcNow });
        await db.SaveChangesAsync();
        var service = new MfcBootstrapService(db, new PasswordHasher<UserAccount>());

        await Assert.ThrowsAsync<InvalidOperationException>(() => service.ProvisionAsync(new BootstrapRequest(
            "New", "HQ", "owner", null, "A-Long-Initial-Password-42!", "setup-token-with-at-least-32-characters-long")));
    }

    private sealed class IsolatedDatabase(string connectionString, string schemaName) : IAsyncDisposable
    {
        public string ConnectionString { get; } = connectionString;
        public string SchemaName { get; } = schemaName;

        public static async Task<IsolatedDatabase> CreateAsync(string adminConnectionString)
        {
            var builder = new Npgsql.NpgsqlConnectionStringBuilder(adminConnectionString);
            var schemaName = $"mfc_bootstrap_{Guid.NewGuid():N}";
            await using var connection = new Npgsql.NpgsqlConnection(builder.ConnectionString);
            await connection.OpenAsync();
            await using var command = new Npgsql.NpgsqlCommand($"CREATE SCHEMA \"{schemaName}\"", connection);
            await command.ExecuteNonQueryAsync();
            builder.SearchPath = schemaName;
            return new IsolatedDatabase(builder.ConnectionString, schemaName);
        }

        public async ValueTask DisposeAsync()
        {
            var builder = new Npgsql.NpgsqlConnectionStringBuilder(ConnectionString);
            builder.SearchPath = "public";
            await using var connection = new Npgsql.NpgsqlConnection(builder.ConnectionString);
            await connection.OpenAsync();
            await using var command = new Npgsql.NpgsqlCommand($"DROP SCHEMA IF EXISTS \"{SchemaName}\" CASCADE", connection);
            await command.ExecuteNonQueryAsync();
        }
    }

}
