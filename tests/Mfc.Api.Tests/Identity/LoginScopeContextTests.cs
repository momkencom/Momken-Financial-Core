using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Mfc.Api.Data;
using Mfc.Api.Identity;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Identity;

public sealed class LoginScopeContextTests
{
    [Fact]
    public void Unauthenticated_login_scope_is_available_only_when_explicitly_attached_to_request()
    {
        var expected = InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid());
        var services = new ServiceCollection();
        services.AddMfcDataAccess(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["MFC_DB_CONNECTION"] = "Host=localhost;Database=mfc;Username=mfc_app;Password=unused"
        }).Build());
        using var provider = services.BuildServiceProvider();
        var accessor = provider.GetRequiredService<IHttpContextAccessor>();
        accessor.HttpContext = new DefaultHttpContext();
        accessor.HttpContext.Items[LoginScopeContext.ItemKey] = expected;

        using var scope = provider.CreateScope();
        Assert.Equal(expected, scope.ServiceProvider.GetRequiredService<InstallationScope>());
    }

    [Fact]
    public void Unauthenticated_request_without_login_scope_fails_closed()
    {
        var services = new ServiceCollection();
        services.AddMfcDataAccess(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["MFC_DB_CONNECTION"] = "Host=localhost;Database=mfc;Username=mfc_app;Password=unused"
        }).Build());
        using var provider = services.BuildServiceProvider();
        provider.GetRequiredService<IHttpContextAccessor>().HttpContext = new DefaultHttpContext();
        using var scope = provider.CreateScope();
        Assert.Throws<InstallationScopeResolutionException>(() => scope.ServiceProvider.GetRequiredService<InstallationScope>());
    }
}
