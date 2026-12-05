using Mfc.Api.Data;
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
            var principal = sp.GetRequiredService<IHttpContextAccessor>().HttpContext?.User;
            if (principal is null)
                throw new InstallationScopeResolutionException("An HTTP request identity is required to create a scoped database context.");
            return sp.GetRequiredService<InstallationScopeResolver>().Resolve(principal);
        });
        services.AddDbContext<MfcDbContext>((_, options) => options.UseNpgsql(connectionString));
        return services;
    }
}
