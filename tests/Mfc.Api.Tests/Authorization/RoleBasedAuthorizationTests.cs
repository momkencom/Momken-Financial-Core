using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Mfc.Api.Authorization;
using Mfc.Api.Data;
using Mfc.Api.Provisioning;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Authorization;

[Collection("PostgresDatabase")]
public sealed class RoleBasedAuthorizationTests
{
    private readonly string _adminConnection = Environment.GetEnvironmentVariable("MFC_TEST_DB") ?? throw new InvalidOperationException("MFC_TEST_DB is required.");

    [Fact]
    public async Task Initial_bootstrap_assigns_an_administrator_role_with_all_catalog_permissions()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using var db = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        await db.Database.MigrateAsync();
        var result = await new MfcBootstrapService(db, new PasswordHasher<UserAccount>()).ProvisionAsync(new BootstrapRequest("MFC", "HQ", "owner", null, "A-Long-Initial-Password-42!", "a-bootstrap-token-long-enough-for-test-123456"));
        var role = await db.Roles.IgnoreQueryFilters().SingleAsync();
        var membershipRole = await db.MembershipRoles.IgnoreQueryFilters().SingleAsync();
        var assigned = await db.RolePermissions.IgnoreQueryFilters().Where(x => x.RoleId == role.Id).Select(x => x.PermissionCode).OrderBy(x => x).ToListAsync();
        var catalog = await db.PermissionCatalog.Select(x => x.Code).OrderBy(x => x).ToListAsync();
        Assert.Equal(result.InitialAdminUserId, membershipRole.UserId);
        Assert.Equal("ADMINISTRATOR", role.NormalizedName);
        Assert.True(role.IsSystem);
        Assert.NotEmpty(catalog);
        Assert.Equal(catalog, assigned);
    }

    [Fact]
    public async Task Runtime_rls_hides_roles_and_grants_from_other_companies_and_rejects_cross_company_writes()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var adminOptions = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using var adminDb = new MfcDbContext(adminOptions, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        await adminDb.Database.MigrateAsync();
        var bootstrap = await new MfcBootstrapService(adminDb, new PasswordHasher<UserAccount>()).ProvisionAsync(
            new BootstrapRequest("MFC", "HQ", "owner", null, "A-Long-Initial-Password-42!",
                "a-bootstrap-token-long-enough-for-test-123456"));

        var otherCompanyId = Guid.NewGuid();
        var otherRoleId = Guid.NewGuid();
        var permissionCode = MfcPermissionCodes.JournalsPost;
        adminDb.Companies.Add(new Company
        {
            InstallationId = bootstrap.InstallationId, Id = otherCompanyId, Name = "Other company"
        });
        adminDb.Roles.Add(new Role
        {
            InstallationId = bootstrap.InstallationId, CompanyId = otherCompanyId, Id = otherRoleId,
            Name = "Other company admin", NormalizedName = "OTHER COMPANY ADMIN", CreatedAt = DateTimeOffset.UtcNow
        });
        adminDb.CompanyMemberships.Add(new CompanyMembership
        {
            InstallationId = bootstrap.InstallationId, CompanyId = otherCompanyId,
            UserId = bootstrap.InitialAdminUserId, IsActive = true, CreatedAt = DateTimeOffset.UtcNow
        });
        adminDb.RolePermissions.Add(new RolePermission
        {
            InstallationId = bootstrap.InstallationId, CompanyId = otherCompanyId,
            RoleId = otherRoleId, PermissionCode = permissionCode
        });
        adminDb.MembershipRoles.Add(new MembershipRole
        {
            InstallationId = bootstrap.InstallationId, CompanyId = otherCompanyId,
            UserId = bootstrap.InitialAdminUserId, RoleId = otherRoleId, AssignedAt = DateTimeOffset.UtcNow
        });
        await adminDb.SaveChangesAsync();
        await using (var grantConnection = new Npgsql.NpgsqlConnection(database.ConnectionString))
        {
            await grantConnection.OpenAsync();
            await using var grantSchema = new Npgsql.NpgsqlCommand(
                $"GRANT USAGE ON SCHEMA \"{database.SchemaName}\" TO mfc_runtime", grantConnection);
            await grantSchema.ExecuteNonQueryAsync();
        }

        var runtimeBuilder = new Npgsql.NpgsqlConnectionStringBuilder(database.ConnectionString)
        {
            Username = "mfc_app",
            Password = Environment.GetEnvironmentVariable("MFC_RUNTIME_TEST_PASSWORD") ?? string.Empty,
            Options = "-c role=mfc_runtime"
        };
        var runtimeOptions = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(runtimeBuilder.ConnectionString).Options;
        await using var runtimeDb = new MfcDbContext(runtimeOptions,
            InstallationScope.Create(bootstrap.InstallationId, bootstrap.CompanyId));
        await using var transaction = await runtimeDb.BeginScopedTransactionAsync();

        Assert.Single(await runtimeDb.Roles.IgnoreQueryFilters().ToListAsync());
        Assert.DoesNotContain(await runtimeDb.Roles.IgnoreQueryFilters().ToListAsync(), role => role.CompanyId == otherCompanyId);
        Assert.DoesNotContain(await runtimeDb.RolePermissions.IgnoreQueryFilters().ToListAsync(), grant => grant.CompanyId == otherCompanyId);
        Assert.DoesNotContain(await runtimeDb.MembershipRoles.IgnoreQueryFilters().ToListAsync(), assignment => assignment.CompanyId == otherCompanyId);

        runtimeDb.Roles.Add(new Role
        {
            InstallationId = bootstrap.InstallationId, CompanyId = otherCompanyId, Id = Guid.NewGuid(),
            Name = "Cross-company write", NormalizedName = "CROSS-COMPANY WRITE", CreatedAt = DateTimeOffset.UtcNow
        });
        var denied = await Assert.ThrowsAsync<DbUpdateException>(() => runtimeDb.SaveChangesAsync());
        Assert.IsType<Npgsql.PostgresException>(denied.InnerException);
        Assert.Equal("42501", ((Npgsql.PostgresException)denied.InnerException!).SqlState);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Runtime_role_can_read_but_cannot_modify_the_global_permission_catalog()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var adminOptions = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using (var adminDb = new MfcDbContext(adminOptions, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid())))
            await adminDb.Database.MigrateAsync();
        await using (var grantConnection = new Npgsql.NpgsqlConnection(database.ConnectionString))
        {
            await grantConnection.OpenAsync();
            await using var grantSchema = new Npgsql.NpgsqlCommand(
                $"GRANT USAGE ON SCHEMA \"{database.SchemaName}\" TO mfc_runtime", grantConnection);
            await grantSchema.ExecuteNonQueryAsync();
        }

        var runtimeBuilder = new Npgsql.NpgsqlConnectionStringBuilder(database.ConnectionString)
        {
            Username = "mfc_app",
            Password = Environment.GetEnvironmentVariable("MFC_RUNTIME_TEST_PASSWORD") ?? string.Empty,
            Options = "-c role=mfc_runtime"
        };
        var runtimeOptions = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(runtimeBuilder.ConnectionString).Options;
        await using var runtimeDb = new MfcDbContext(runtimeOptions, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        await using var transaction = await runtimeDb.BeginScopedTransactionAsync();

        Assert.NotEmpty(await runtimeDb.PermissionCatalog.ToListAsync());
        runtimeDb.PermissionCatalog.Add(new PermissionCatalogEntry
        {
            Code = "unauthorized.permission", Name = "Unauthorized", Module = "test"
        });
        var denied = await Assert.ThrowsAsync<DbUpdateException>(() => runtimeDb.SaveChangesAsync());
        Assert.IsType<Npgsql.PostgresException>(denied.InnerException);
        Assert.Equal("42501", ((Npgsql.PostgresException)denied.InnerException!).SqlState);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Permission_handler_allows_admin_and_denies_an_active_member_without_role()
    {
        await using var database = await IsolatedDatabase.CreateAsync(_adminConnection);
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(database.ConnectionString).Options;
        await using var migrationDb = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
        await migrationDb.Database.MigrateAsync();
        var bootstrap = await new MfcBootstrapService(migrationDb, new PasswordHasher<UserAccount>()).ProvisionAsync(
            new BootstrapRequest("MFC", "HQ", "owner", null, "A-Long-Initial-Password-42!",
                "a-bootstrap-token-long-enough-for-test-123456"));

        var viewerId = Guid.NewGuid();
        await using (var seedDb = new MfcDbContext(options, InstallationScope.Create(bootstrap.InstallationId, bootstrap.CompanyId)))
        {
            await using var transaction = await seedDb.BeginScopedTransactionAsync();
            var now = DateTimeOffset.UtcNow;
            seedDb.UserAccounts.Add(new UserAccount
            {
                InstallationId = bootstrap.InstallationId, Id = viewerId, UserName = "viewer",
                NormalizedUserName = "VIEWER", CreatedAt = now, UpdatedAt = now
            });
            seedDb.CompanyMemberships.Add(new CompanyMembership
            {
                InstallationId = bootstrap.InstallationId, CompanyId = bootstrap.CompanyId,
                UserId = viewerId, IsActive = true, CreatedAt = now
            });
            await seedDb.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        var scopedServices = new ServiceCollection();
        scopedServices.AddScoped(_ => new MfcDbContext(options, InstallationScope.Create(bootstrap.InstallationId, bootstrap.CompanyId)));
        await using var scopedProvider = scopedServices.BuildServiceProvider();
        var handler = new MfcPermissionAuthorizationHandler(scopedProvider.GetRequiredService<IServiceScopeFactory>());
        var requirement = new MfcPermissionRequirement(MfcPermissionCodes.JournalsPost);
        var adminPrincipal = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(
            [new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.NameIdentifier, bootstrap.InitialAdminUserId.ToString())], "test"));
        var adminContext = new AuthorizationHandlerContext([requirement], adminPrincipal, null);
        await handler.HandleAsync(adminContext);
        Assert.True(adminContext.HasSucceeded);

        var viewerPrincipal = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(
            [new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.NameIdentifier, viewerId.ToString())], "test"));
        var viewerContext = new AuthorizationHandlerContext([requirement], viewerPrincipal, null);
        await handler.HandleAsync(viewerContext);
        Assert.False(viewerContext.HasSucceeded);
    }

    [Fact]
    public async Task Permission_policy_provider_creates_fail_closed_named_policies()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorization();
        services.AddMfcPermissionAuthorization();
        await using var provider = services.BuildServiceProvider();
        var policyProvider = provider.GetRequiredService<IAuthorizationPolicyProvider>();
        var policy = await policyProvider.GetPolicyAsync("Permission:ledger.read");
        var unknown = await policyProvider.GetPolicyAsync("Permission:unknown.permission");
        Assert.NotNull(policy);
        Assert.NotNull(unknown);
        Assert.Contains(policy.Requirements, item => item is MfcPermissionRequirement);
        Assert.Contains(policy.Requirements, item => item is DenyAnonymousAuthorizationRequirement);
        Assert.Contains(unknown.Requirements, item => item is MfcPermissionRequirement);
    }

    private sealed class IsolatedDatabase(string connectionString, string schemaName) : IAsyncDisposable
    {
        public string ConnectionString { get; } = connectionString;
        public string SchemaName { get; } = schemaName;
        public static async Task<IsolatedDatabase> CreateAsync(string adminConnectionString)
        {
            var builder = new Npgsql.NpgsqlConnectionStringBuilder(adminConnectionString);
            var schemaName = $"mfc_rbac_{Guid.NewGuid():N}";
            await using var connection = new Npgsql.NpgsqlConnection(builder.ConnectionString);
            await connection.OpenAsync();
            await using var command = new Npgsql.NpgsqlCommand($"CREATE SCHEMA \"{schemaName}\"", connection);
            await command.ExecuteNonQueryAsync();
            builder.SearchPath = schemaName;
            return new IsolatedDatabase(builder.ConnectionString, schemaName);
        }
        public async ValueTask DisposeAsync()
        {
            var builder = new Npgsql.NpgsqlConnectionStringBuilder(ConnectionString) { SearchPath = "public" };
            await using var connection = new Npgsql.NpgsqlConnection(builder.ConnectionString);
            await connection.OpenAsync();
            await using var command = new Npgsql.NpgsqlCommand($"DROP SCHEMA IF EXISTS \"{SchemaName}\" CASCADE", connection);
            await command.ExecuteNonQueryAsync();
        }
    }
}
