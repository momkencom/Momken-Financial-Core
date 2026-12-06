using Mfc.Api.Data;
using Mfc.Api.Identity;
using Microsoft.EntityFrameworkCore;
using Mfc.Api.Tenancy;

namespace Microsoft.Extensions.DependencyInjection;

public static class MfcDataAccessServiceCollectionExtensions
{
    public static IServiceCollection AddMfcDataAccess(this IServiceCollection services, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(configuration);

        var connectionString = configuration["MFC_DB_CONNECTION"];
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException("MFC_DB_CONNECTION must contain the restricted PostgreSQL runtime connection string.");

        services.AddHttpContextAccessor();
        services.AddSingleton<InstallationScopeResolver>();
        services.AddScoped(sp =>
        {
            var httpContext = sp.GetRequiredService<IHttpContextAccessor>().HttpContext;
            var principal = httpContext?.User;
            if (principal?.Identity?.IsAuthenticated == true)
                return sp.GetRequiredService<InstallationScopeResolver>().Resolve(principal);
            if (httpContext?.Items.TryGetValue(LoginScopeContext.ItemKey, out var loginScope) == true && loginScope is InstallationScope scope)
                return scope;
            throw new InstallationScopeResolutionException("An authenticated identity or an explicit login lookup scope is required to create a scoped database context.");
        });
        services.AddDbContext<MfcDbContext>((_, options) => options.UseNpgsql(connectionString));
        return services;
    }
}
