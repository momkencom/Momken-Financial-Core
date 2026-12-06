using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using Mfc.Api.Data;

namespace Mfc.Api.Authorization;

public sealed record MfcPermissionRequirement(string PermissionCode) : IAuthorizationRequirement;

public sealed class MfcPermissionPolicyProvider(IOptions<AuthorizationOptions> options)
    : DefaultAuthorizationPolicyProvider(options)
{
    private const string Prefix = "Permission:";

    public override Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (!policyName.StartsWith(Prefix, StringComparison.OrdinalIgnoreCase))
            return base.GetPolicyAsync(policyName);

        var permissionCode = policyName[Prefix.Length..].Trim();
        var policy = new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .AddRequirements(new MfcPermissionRequirement(permissionCode))
            .Build();
        return Task.FromResult<AuthorizationPolicy?>(policy);
    }
}

public sealed class MfcPermissionAuthorizationHandler(IServiceScopeFactory scopeFactory)
    : AuthorizationHandler<MfcPermissionRequirement>
{
    protected override async Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        MfcPermissionRequirement requirement)
    {
        if (string.IsNullOrWhiteSpace(requirement.PermissionCode) ||
            !Guid.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            return;

        await using var serviceScope = scopeFactory.CreateAsyncScope();
        var db = serviceScope.ServiceProvider.GetRequiredService<MfcDbContext>();
        await using var transaction = await db.BeginScopedTransactionAsync();
        var hasPermission = await (
            from assignment in db.MembershipRoles
            join grant in db.RolePermissions
                on new { assignment.InstallationId, assignment.CompanyId, assignment.RoleId }
                equals new { grant.InstallationId, grant.CompanyId, grant.RoleId }
            where assignment.UserId == userId &&
                  assignment.CompanyId == db.CurrentCompanyId &&
                  grant.PermissionCode == requirement.PermissionCode &&
                  db.CompanyMemberships.Any(membership =>
                      membership.UserId == assignment.UserId &&
                      membership.CompanyId == assignment.CompanyId &&
                      membership.IsActive)
            select assignment.RoleId).AnyAsync();

        await transaction.CommitAsync();
        if (hasPermission)
            context.Succeed(requirement);
    }
}

public static class MfcPermissionAuthorizationServiceCollectionExtensions
{
    public static IServiceCollection AddMfcPermissionAuthorization(this IServiceCollection services)
    {
        services.AddSingleton<IAuthorizationPolicyProvider, MfcPermissionPolicyProvider>();
        services.AddScoped<IAuthorizationHandler, MfcPermissionAuthorizationHandler>();
        return services;
    }
}
