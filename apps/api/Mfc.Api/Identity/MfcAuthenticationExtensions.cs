using Mfc.Api.Authorization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Mfc.Api.Data;

namespace Mfc.Api.Identity;

public static class MfcAuthenticationExtensions
{
    public static IServiceCollection AddMfcAuthentication(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<IPasswordHasher<UserAccount>, PasswordHasher<UserAccount>>();
        services.AddScoped<MfcCookieEvents>();

        var keyPath = configuration["MFC_DATA_PROTECTION_KEYS_PATH"];
        var dataProtection = services.AddDataProtection().SetApplicationName("MomkenFinancialCore");
        if (!string.IsNullOrWhiteSpace(keyPath))
            dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keyPath));

        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
            .AddCookie(options =>
            {
                options.Cookie.Name = "__Host-MFC.Auth";
                options.Cookie.HttpOnly = true;
                options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
                options.Cookie.SameSite = SameSiteMode.Strict;
                options.Cookie.Path = "/";
                options.Cookie.IsEssential = true;
                options.SlidingExpiration = true;
                options.ExpireTimeSpan = TimeSpan.FromHours(12);
                options.EventsType = typeof(MfcCookieEvents);
                options.LoginPath = "/auth/login";
                options.AccessDeniedPath = "/auth/forbidden";
                options.ReturnUrlParameter = "returnUrl";
            });
        services.AddAuthorization();
        services.AddMfcPermissionAuthorization();
        services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-MFC-CSRF";
            options.Cookie.Name = "__Host-MFC.Csrf";
            options.Cookie.HttpOnly = true;
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.Path = "/";
        });

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy("mfc-login", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 5,
                    Window = TimeSpan.FromMinutes(5),
                    QueueLimit = 0,
                    AutoReplenishment = true
                }));
        });
        return services;
    }
}
