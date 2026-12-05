using System.Security.Claims;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Tenancy;

public sealed class InstallationScopeResolverTests
{
    private readonly InstallationScopeResolver _resolver = new();

    [Fact]
    public void Resolve_returns_scope_for_authenticated_principal_with_exactly_one_of_each_claim()
    {
        var installationId = Guid.NewGuid();
        var companyId = Guid.NewGuid();
        var principal = AuthenticatedPrincipal(
            new Claim(InstallationScopeClaims.InstallationId, installationId.ToString()),
            new Claim(InstallationScopeClaims.CompanyId, companyId.ToString()));

        var scope = _resolver.Resolve(principal);

        Assert.Equal(installationId, scope.InstallationId);
        Assert.Equal(companyId, scope.CompanyId);
    }

    [Fact]
    public void Resolve_rejects_unauthenticated_principal()
    {
        var principal = new ClaimsPrincipal(new ClaimsIdentity());
        Assert.Throws<InstallationScopeResolutionException>(() => _resolver.Resolve(principal));
    }

    [Fact]
    public void Resolve_rejects_missing_scope_claims()
    {
        var principal = AuthenticatedPrincipal(new Claim(ClaimTypes.NameIdentifier, "user-1"));
        Assert.Throws<InstallationScopeResolutionException>(() => _resolver.Resolve(principal));
    }

    [Fact]
    public void Resolve_rejects_duplicate_scope_claims()
    {
        var principal = AuthenticatedPrincipal(
            new Claim(InstallationScopeClaims.InstallationId, Guid.NewGuid().ToString()),
            new Claim(InstallationScopeClaims.InstallationId, Guid.NewGuid().ToString()),
            new Claim(InstallationScopeClaims.CompanyId, Guid.NewGuid().ToString()));
        Assert.Throws<InstallationScopeResolutionException>(() => _resolver.Resolve(principal));
    }

    [Theory]
    [InlineData("not-a-guid")]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public void Resolve_rejects_invalid_or_empty_installation_id(string value)
    {
        var principal = AuthenticatedPrincipal(
            new Claim(InstallationScopeClaims.InstallationId, value),
            new Claim(InstallationScopeClaims.CompanyId, Guid.NewGuid().ToString()));
        Assert.Throws<InstallationScopeResolutionException>(() => _resolver.Resolve(principal));
    }

    private static ClaimsPrincipal AuthenticatedPrincipal(params Claim[] claims) =>
        new(new ClaimsIdentity(claims, authenticationType: "MFC-Test"));
}
