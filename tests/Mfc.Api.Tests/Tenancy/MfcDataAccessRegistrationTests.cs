using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Mfc.Api.Data;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Tenancy;

public sealed class MfcDataAccessRegistrationTests
{
    [Fact]
    public void Registration_binds_authenticated_request_scope_and_database_context()
    {
        var installationId = Guid.NewGuid();
        var companyId = Guid.NewGuid();
        var configuration = Configuration("Host=localhost;Database=mfc;Username=mfc_app;Password=unused");
        var services = new ServiceCollection();
        services.AddMfcDataAccess(configuration);
        using var provider = services.BuildServiceProvider();
        var accessor = provider.GetRequiredService<IHttpContextAccessor>();
        accessor.HttpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(
            [
                new Claim(InstallationScopeClaims.InstallationId, installationId.ToString()),
                new Claim(InstallationScopeClaims.CompanyId, companyId.ToString())
            ], "test"))
        };

        using var scope = provider.CreateScope();
        var resolvedScope = scope.ServiceProvider.GetRequiredService<InstallationScope>();
        var db = scope.ServiceProvider.GetRequiredService<MfcDbContext>();

        Assert.Equal(installationId, resolvedScope.InstallationId);
        Assert.Equal(companyId, resolvedScope.CompanyId);
        Assert.Equal(installationId, db.CurrentInstallationId);
        Assert.Equal(companyId, db.CurrentCompanyId);
    }

    [Fact]
    public void Registration_fails_closed_without_an_http_request()
    {
        var services = new ServiceCollection();
        services.AddMfcDataAccess(Configuration("Host=localhost;Database=mfc;Username=mfc_app;Password=unused"));
        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();

        Assert.Throws<InstallationScopeResolutionException>(() => scope.ServiceProvider.GetRequiredService<InstallationScope>());
    }

    [Fact]
    public void Registration_requires_runtime_connection_string()
    {
        Assert.Throws<InvalidOperationException>(() => new ServiceCollection().AddMfcDataAccess(new ConfigurationBuilder().Build()));
    }

    private static IConfiguration Configuration(string connectionString) => new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?> { ["MFC_DB_CONNECTION"] = connectionString })
        .Build();
}
