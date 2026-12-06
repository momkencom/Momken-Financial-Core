using Mfc.Api.Authorization;
using System.Data;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Mfc.Api.Data;

namespace Mfc.Api.Provisioning;

public sealed class MfcBootstrapService(MfcDbContext db, IPasswordHasher<UserAccount> passwordHasher)
{
    public async Task<BootstrapResult> ProvisionAsync(BootstrapRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        Validate(request);

        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        try
        {
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(7349218651042)", cancellationToken);

            if (await db.BootstrapStates.AnyAsync(cancellationToken) ||
                await db.Installations.IgnoreQueryFilters().AnyAsync(cancellationToken))
                throw new InvalidOperationException("This database is already initialized; initial bootstrap is permanently disabled.");

            var now = DateTimeOffset.UtcNow;
            var installationId = Guid.NewGuid();
            var companyId = Guid.NewGuid();
            var userId = Guid.NewGuid();
            var userName = request.InitialAdminUserName.Trim();
            var account = new UserAccount
            {
                InstallationId = installationId,
                Id = userId,
                UserName = userName,
                NormalizedUserName = userName.ToUpperInvariant(),
                Email = string.IsNullOrWhiteSpace(request.InitialAdminEmail) ? null : request.InitialAdminEmail.Trim(),
                NormalizedEmail = string.IsNullOrWhiteSpace(request.InitialAdminEmail) ? null : request.InitialAdminEmail.Trim().ToUpperInvariant(),
                CreatedAt = now,
                UpdatedAt = now
            };

            db.Installations.Add(new Installation { Id = installationId, Name = request.InstallationName.Trim(), CreatedAt = now });
            db.Companies.Add(new Company { InstallationId = installationId, Id = companyId, Name = request.InitialCompanyName.Trim() });
            db.UserAccounts.Add(account);
            db.PasswordCredentials.Add(new PasswordCredential
            {
                InstallationId = installationId,
                UserId = userId,
                PasswordHash = passwordHasher.HashPassword(account, request.InitialPassword),
                ChangedAt = now
            });
            db.CompanyMemberships.Add(new CompanyMembership
            {
                InstallationId = installationId,
                CompanyId = companyId,
                UserId = userId,
                IsActive = true,
                CreatedAt = now
            });
            var administratorRoleId = Guid.NewGuid();
            db.Roles.Add(new Role
            {
                InstallationId = installationId,
                CompanyId = companyId,
                Id = administratorRoleId,
                Name = "Administrator",
                NormalizedName = "ADMINISTRATOR",
                IsSystem = true,
                CreatedAt = now
            });
            db.MembershipRoles.Add(new MembershipRole
            {
                InstallationId = installationId,
                CompanyId = companyId,
                UserId = userId,
                RoleId = administratorRoleId,
                AssignedAt = now
            });
            db.RolePermissions.AddRange(MfcPermissionCodes.Catalog.Select(permission => new RolePermission
            {
                InstallationId = installationId,
                CompanyId = companyId,
                RoleId = administratorRoleId,
                PermissionCode = permission.Code
            }));
            db.BootstrapStates.Add(new BootstrapState
            {
                Id = 1,
                CompletedAt = now,
                InstallationId = installationId,
                SetupTokenHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(request.SetupToken)))
            });

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new BootstrapResult(installationId, companyId, userId);
        }
        catch
        {
            await transaction.RollbackAsync(cancellationToken);
            throw;
        }
    }

    private static void Validate(BootstrapRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.InstallationName) || request.InstallationName.Trim().Length > 200)
            throw new ArgumentException("Installation name must contain 1 to 200 characters.", nameof(request));
        if (string.IsNullOrWhiteSpace(request.InitialCompanyName) || request.InitialCompanyName.Trim().Length > 200)
            throw new ArgumentException("Company name must contain 1 to 200 characters.", nameof(request));
        if (string.IsNullOrWhiteSpace(request.InitialAdminUserName) || request.InitialAdminUserName.Trim().Length > 256)
            throw new ArgumentException("Administrator username must contain 1 to 256 characters.", nameof(request));
        if (request.InitialAdminEmail?.Length > 320)
            throw new ArgumentException("Administrator email cannot exceed 320 characters.", nameof(request));
        if (string.IsNullOrWhiteSpace(request.InitialPassword) || request.InitialPassword.Length < 14 || request.InitialPassword.Length > 1024)
            throw new ArgumentException("Initial administrator password must contain 14 to 1024 characters.", nameof(request));
        if (string.IsNullOrWhiteSpace(request.SetupToken) || Encoding.UTF8.GetByteCount(request.SetupToken) < 32)
            throw new ArgumentException("Setup token must contain at least 32 UTF-8 bytes.", nameof(request));
    }
}

public sealed record BootstrapRequest(
    string InstallationName,
    string InitialCompanyName,
    string InitialAdminUserName,
    string? InitialAdminEmail,
    string InitialPassword,
    string SetupToken);

public sealed record BootstrapResult(Guid InstallationId, Guid CompanyId, Guid InitialAdminUserId);
