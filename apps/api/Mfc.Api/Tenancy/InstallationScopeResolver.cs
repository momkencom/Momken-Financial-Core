using System.Security.Claims;

namespace Mfc.Api.Tenancy;

public static class InstallationScopeClaims
{
    public const string InstallationId = "mfc:installation_id";
    public const string CompanyId = "mfc:company_id";
}

public sealed class InstallationScopeResolutionException(string message) : UnauthorizedAccessException(message);

public sealed class InstallationScopeResolver
{
    public InstallationScope Resolve(ClaimsPrincipal principal)
    {
        ArgumentNullException.ThrowIfNull(principal);
        if (principal.Identity?.IsAuthenticated != true)
            throw new InstallationScopeResolutionException("An authenticated identity is required to resolve an MFC data scope.");

        var installationId = ReadRequiredGuid(principal, InstallationScopeClaims.InstallationId);
        var companyId = ReadRequiredGuid(principal, InstallationScopeClaims.CompanyId);

        try
        {
            return InstallationScope.Create(installationId, companyId);
        }
        catch (ArgumentException exception)
        {
            throw new InstallationScopeResolutionException(exception.Message);
        }
    }

    private static Guid ReadRequiredGuid(ClaimsPrincipal principal, string claimType)
    {
        var claims = principal.FindAll(claimType).ToArray();
        if (claims.Length != 1 || !Guid.TryParse(claims[0].Value, out var value) || value == Guid.Empty)
            throw new InstallationScopeResolutionException($"A single valid '{claimType}' claim is required.");
        return value;
    }
}
