using Microsoft.EntityFrameworkCore;
using Mfc.Api.Data;

namespace Mfc.Api.Authorization;

public static class MfcRbacEndpoints
{
    public static IEndpointRouteBuilder MapMfcRbacEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/rbac/permissions", async (MfcDbContext db, CancellationToken cancellationToken) =>
        {
            await using var transaction = await db.BeginScopedTransactionAsync(cancellationToken);
            var permissions = await db.PermissionCatalog
                .OrderBy(permission => permission.Module)
                .ThenBy(permission => permission.Code)
                .Select(permission => new
                {
                    permission.Code,
                    permission.Name,
                    permission.Module
                })
                .ToListAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return Results.Ok(permissions);
        }).RequireAuthorization($"Permission:{MfcPermissionCodes.PermissionsRead}");

        return endpoints;
    }
}
