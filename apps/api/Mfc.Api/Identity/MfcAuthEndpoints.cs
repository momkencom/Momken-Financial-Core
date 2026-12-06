using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mfc.Api.Data;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Identity;

public static class MfcAuthEndpoints
{
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(12);
    private const int MaximumFailedAttempts = 5;
    private static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(15);
    private static readonly UserAccount DummyAccount = new() { UserName = "invalid-account" };
    private static readonly string DummyPasswordHash = new PasswordHasher<UserAccount>().HashPassword(
        DummyAccount, Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)));

    public static IEndpointRouteBuilder MapMfcAuthEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/auth/csrf", (HttpContext context, IAntiforgery antiforgery) =>
        {
            var tokens = antiforgery.GetAndStoreTokens(context);
            return Results.Ok(new { requestToken = tokens.RequestToken });
        }).AllowAnonymous();
        endpoints.MapPost("/auth/login", LoginAsync).AllowAnonymous().RequireRateLimiting("mfc-login");
        endpoints.MapGet("/auth/me", (ClaimsPrincipal user) => Results.Ok(new
        {
            userId = user.FindFirstValue(ClaimTypes.NameIdentifier),
            userName = user.Identity?.Name,
            installationId = user.FindFirstValue(InstallationScopeClaims.InstallationId),
            companyId = user.FindFirstValue(InstallationScopeClaims.CompanyId)
        })).RequireAuthorization();
        endpoints.MapPost("/auth/logout", LogoutAsync).RequireAuthorization();
        return endpoints;
    }

    private static async Task<IResult> LoginAsync(
        LoginRequest request,
        HttpContext httpContext,
        IServiceScopeFactory scopeFactory,
        IPasswordHasher<UserAccount> passwordHasher,
        IAntiforgery antiforgery,
        [FromServices] ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
    {
        try
        {
            await antiforgery.ValidateRequestAsync(httpContext);
        }
        catch (AntiforgeryValidationException)
        {
            return Results.BadRequest(new { error = "A valid CSRF token is required." });
        }

        if (request.InstallationId == Guid.Empty || request.CompanyId == Guid.Empty ||
            string.IsNullOrWhiteSpace(request.UserName) || request.UserName.Length > 256 ||
            string.IsNullOrEmpty(request.Password) || request.Password.Length > 1024)
            return Results.BadRequest(new { error = "Invalid login request." });

        InstallationScope loginScope;
        try
        {
            loginScope = InstallationScope.Create(request.InstallationId, request.CompanyId);
        }
        catch (ArgumentException)
        {
            return Results.Unauthorized();
        }

        // This scope is only a database row filter. Credentials and active company membership
        // are verified below before any authenticated claims are issued.
        httpContext.Items[LoginScopeContext.ItemKey] = loginScope;
        Guid userId;
        Guid sessionId;
        string sessionToken;
        string userName;
        try
        {
        await using (var scope = scopeFactory.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MfcDbContext>();
            await using var transaction = await db.BeginScopedTransactionAsync(cancellationToken);
            var normalizedUserName = request.UserName.Trim().ToUpperInvariant();
            var account = await db.UserAccounts.SingleOrDefaultAsync(
                item => item.NormalizedUserName == normalizedUserName,
                cancellationToken);
            var credential = account is null
                ? null
                : await db.PasswordCredentials.SingleOrDefaultAsync(item => item.UserId == account.Id, cancellationToken);
            var verification = passwordHasher.VerifyHashedPassword(
                account ?? DummyAccount, credential?.PasswordHash ?? DummyPasswordHash, request.Password);
            var isLocked = account?.LockoutEnd > DateTimeOffset.UtcNow;
            if (account is null || credential is null || account.IsDisabled || isLocked || verification == PasswordVerificationResult.Failed)
            {
                if (account is not null && credential is not null && !account.IsDisabled && !isLocked && verification == PasswordVerificationResult.Failed)
                {
                    account.FailedAccessCount++;
                    if (account.FailedAccessCount >= MaximumFailedAttempts)
                    {
                        account.LockoutEnd = DateTimeOffset.UtcNow.Add(LockoutDuration);
                        account.FailedAccessCount = 0;
                    }
                    account.UpdatedAt = DateTimeOffset.UtcNow;
                    account.ConcurrencyStamp = Guid.NewGuid().ToString("N");
                    await db.SaveChangesAsync(cancellationToken);
                }
                await transaction.CommitAsync(cancellationToken);
                return Results.Unauthorized();
            }

            var membership = await db.CompanyMemberships.SingleOrDefaultAsync(
                item => item.UserId == account.Id && item.CompanyId == request.CompanyId && item.IsActive,
                cancellationToken);
            if (membership is null)
            {
                await transaction.CommitAsync(cancellationToken);
                return Results.Unauthorized();
            }

            if (verification == PasswordVerificationResult.SuccessRehashNeeded)
            {
                credential.PasswordHash = passwordHasher.HashPassword(account, request.Password);
                credential.ChangedAt = DateTimeOffset.UtcNow;
            }
            account.FailedAccessCount = 0;
            account.LockoutEnd = null;
            account.UpdatedAt = DateTimeOffset.UtcNow;
            account.ConcurrencyStamp = Guid.NewGuid().ToString("N");

            userId = account.Id;
            userName = account.UserName;
            sessionId = Guid.NewGuid();
            sessionToken = MfcTokenHasher.CreateToken();
            var now = DateTimeOffset.UtcNow;
            db.UserSessions.Add(new UserSession
            {
                InstallationId = request.InstallationId,
                Id = sessionId,
                UserId = userId,
                SessionTokenHash = MfcTokenHasher.Hash(sessionToken),
                CreatedAt = now,
                ExpiresAt = now.Add(SessionLifetime),
                LastSeenAt = now,
                DeviceName = NormalizeDeviceName(httpContext.Request.Headers.UserAgent.ToString())
            });
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        }
        catch (DbUpdateConcurrencyException)
        {
            return Results.Unauthorized();
        }
        catch (Exception exception)
        {
            loggerFactory.CreateLogger("MfcAuthEndpoints").LogError(exception, "Authentication login failed unexpectedly.");
            return Results.StatusCode(StatusCodes.Status500InternalServerError);
        }

        httpContext.Items.Remove(LoginScopeContext.ItemKey);
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, userName),
            new Claim(InstallationScopeClaims.InstallationId, request.InstallationId.ToString()),
            new Claim(InstallationScopeClaims.CompanyId, request.CompanyId.ToString()),
            new Claim(MfcAuthClaims.SessionId, sessionId.ToString()),
            new Claim(MfcAuthClaims.SessionToken, sessionToken)
        };
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme));
        await httpContext.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, principal, new AuthenticationProperties
        {
            IsPersistent = true,
            AllowRefresh = true,
            ExpiresUtc = DateTimeOffset.UtcNow.Add(SessionLifetime)
        });
        return Results.Ok(new { userId, userName, installationId = request.InstallationId, companyId = request.CompanyId, expiresInSeconds = (int)SessionLifetime.TotalSeconds });
    }

    private static async Task<IResult> LogoutAsync(HttpContext httpContext, MfcDbContext db, ClaimsPrincipal principal, IAntiforgery antiforgery, CancellationToken cancellationToken)
    {
        try
        {
            await antiforgery.ValidateRequestAsync(httpContext);
        }
        catch (AntiforgeryValidationException)
        {
            return Results.BadRequest(new { error = "A valid CSRF token is required." });
        }

        if (Guid.TryParse(principal.FindFirstValue(MfcAuthClaims.SessionId), out var sessionId))
        {
            await using var transaction = await db.BeginScopedTransactionAsync(cancellationToken);
            var session = await db.UserSessions.SingleOrDefaultAsync(item => item.Id == sessionId, cancellationToken);
            if (session is not null && session.RevokedAt is null)
            {
                session.RevokedAt = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync(cancellationToken);
            }
            await transaction.CommitAsync(cancellationToken);
        }
        await httpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return Results.NoContent();
    }

    private static string? NormalizeDeviceName(string userAgent) => string.IsNullOrWhiteSpace(userAgent) ? null : userAgent[..Math.Min(userAgent.Length, 200)];

    public sealed record LoginRequest(Guid InstallationId, Guid CompanyId, string UserName, string Password);
}
