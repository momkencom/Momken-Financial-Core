using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mfc.Api.Data;

namespace Mfc.Api.Identity;

public sealed class MfcCookieEvents : CookieAuthenticationEvents
{
    public override Task RedirectToLogin(RedirectContext<CookieAuthenticationOptions> context)
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Task.CompletedTask;
    }

    public override Task RedirectToAccessDenied(RedirectContext<CookieAuthenticationOptions> context)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return Task.CompletedTask;
    }

    public override async Task ValidatePrincipal(CookieValidatePrincipalContext context)
    {
        var principal = context.Principal;
        if (!Guid.TryParse(principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) ||
            !Guid.TryParse(principal?.FindFirstValue(MfcAuthClaims.SessionId), out var sessionId) ||
            !Guid.TryParse(principal?.FindFirstValue("mfc:installation_id"), out var installationId) ||
            !Guid.TryParse(principal?.FindFirstValue("mfc:company_id"), out var companyId) ||
            userId == Guid.Empty || sessionId == Guid.Empty || installationId == Guid.Empty || companyId == Guid.Empty ||
            string.IsNullOrWhiteSpace(principal?.FindFirstValue(MfcAuthClaims.SessionToken)))
        {
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync();
            return;
        }

        context.HttpContext.Items[LoginScopeContext.ItemKey] = Mfc.Api.Tenancy.InstallationScope.Create(installationId, companyId);
        var db = context.HttpContext.RequestServices.GetRequiredService<MfcDbContext>();
        var tokenHash = MfcTokenHasher.Hash(principal!.FindFirstValue(MfcAuthClaims.SessionToken)!);
        await using var transaction = await db.BeginScopedTransactionAsync(context.HttpContext.RequestAborted);
        var now = DateTimeOffset.UtcNow;
        var session = await db.UserSessions.SingleOrDefaultAsync(
            item => item.Id == sessionId && item.UserId == userId && item.SessionTokenHash == tokenHash && item.RevokedAt == null && item.ExpiresAt > now,
            context.HttpContext.RequestAborted);
        var user = await db.UserAccounts.SingleOrDefaultAsync(item => item.Id == userId && !item.IsDisabled, context.HttpContext.RequestAborted);
        var membership = await db.CompanyMemberships.SingleOrDefaultAsync(
            item => item.UserId == userId && item.CompanyId == db.CurrentCompanyId && item.IsActive,
            context.HttpContext.RequestAborted);
        if (session is null || user is null || membership is null)
        {
            context.RejectPrincipal();
            await transaction.CommitAsync(context.HttpContext.RequestAborted);
            await context.HttpContext.SignOutAsync();
            return;
        }

        await transaction.CommitAsync(context.HttpContext.RequestAborted);
    }
}
