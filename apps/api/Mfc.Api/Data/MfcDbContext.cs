using Mfc.Api.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Data;

public sealed class MfcDbContext(DbContextOptions<MfcDbContext> options, InstallationScope scope) : DbContext(options)
{
    public Guid CurrentInstallationId => scope.InstallationId;
    public Guid CurrentCompanyId => scope.CompanyId;

    public DbSet<Installation> Installations => Set<Installation>();
    public DbSet<Company> Companies => Set<Company>();
    public DbSet<LegalEntity> LegalEntities => Set<LegalEntity>();
    public DbSet<Branch> Branches => Set<Branch>();
    public DbSet<UserAccount> UserAccounts => Set<UserAccount>();
    public DbSet<PasswordCredential> PasswordCredentials => Set<PasswordCredential>();
    public DbSet<CompanyMembership> CompanyMemberships => Set<CompanyMembership>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();
    public DbSet<BootstrapState> BootstrapStates => Set<BootstrapState>();
    public DbSet<PermissionCatalogEntry> PermissionCatalog => Set<PermissionCatalogEntry>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<MembershipRole> MembershipRoles => Set<MembershipRole>();

    public async Task<IDbContextTransaction> BeginScopedTransactionAsync(CancellationToken cancellationToken = default)
    {
        var transaction = await Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await Database.ExecuteSqlInterpolatedAsync(
                $"SELECT set_config('mfc.installation_id', {CurrentInstallationId.ToString()}, true)", cancellationToken);
            await Database.ExecuteSqlInterpolatedAsync(
                $"SELECT set_config('mfc.company_id', {CurrentCompanyId.ToString()}, true)", cancellationToken);
            return transaction;
        }
        catch
        {
            await transaction.RollbackAsync(cancellationToken);
            await transaction.DisposeAsync();
            throw;
        }
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Installation>(entity =>
        {
            entity.ToTable("installations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Name).HasMaxLength(200).IsRequired();
        });

        modelBuilder.Entity<Company>(entity =>
        {
            entity.ToTable("companies");
            entity.HasKey(x => new { x.InstallationId, x.Id });
            entity.Property(x => x.Name).HasMaxLength(200).IsRequired();
            entity.HasOne<Installation>().WithMany().HasForeignKey(x => x.InstallationId).OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId && x.Id == CurrentCompanyId);
        });

        modelBuilder.Entity<LegalEntity>(entity =>
        {
            entity.ToTable("legal_entities");
            entity.HasKey(x => new { x.InstallationId, x.CompanyId, x.Id });
            entity.Property(x => x.Name).HasMaxLength(200).IsRequired();
            entity.HasOne<Company>().WithMany().HasForeignKey(x => new { x.InstallationId, x.CompanyId }).OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId && x.CompanyId == CurrentCompanyId);
        });

        modelBuilder.Entity<Branch>(entity =>
        {
            entity.ToTable("branches");
            entity.HasKey(x => new { x.InstallationId, x.CompanyId, x.Id });
            entity.Property(x => x.Name).HasMaxLength(200).IsRequired();
            entity.HasOne<Company>().WithMany().HasForeignKey(x => new { x.InstallationId, x.CompanyId }).OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId && x.CompanyId == CurrentCompanyId);
        });

        modelBuilder.Entity<UserAccount>(entity =>
        {
            entity.ToTable("user_accounts");
            entity.HasKey(x => new { x.InstallationId, x.Id });
            entity.Property(x => x.UserName).HasMaxLength(256).IsRequired();
            entity.Property(x => x.NormalizedUserName).HasMaxLength(256).IsRequired();
            entity.Property(x => x.Email).HasMaxLength(320);
            entity.Property(x => x.NormalizedEmail).HasMaxLength(320);
            entity.Property(x => x.ConcurrencyStamp).HasMaxLength(64).IsRequired().IsConcurrencyToken();
            entity.HasIndex(x => new { x.InstallationId, x.NormalizedUserName }).IsUnique();
            entity.HasIndex(x => new { x.InstallationId, x.NormalizedEmail }).IsUnique();
            entity.HasOne<Installation>().WithMany().HasForeignKey(x => x.InstallationId).OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId);
        });

        modelBuilder.Entity<PasswordCredential>(entity =>
        {
            entity.ToTable("password_credentials");
            entity.HasKey(x => new { x.InstallationId, x.UserId });
            entity.Property(x => x.PasswordHash).HasMaxLength(1024).IsRequired();
            entity.Property(x => x.ConcurrencyStamp).HasMaxLength(64).IsRequired().IsConcurrencyToken();
            entity.HasOne<UserAccount>().WithOne().HasForeignKey<PasswordCredential>(x => new { x.InstallationId, x.UserId }).OnDelete(DeleteBehavior.Cascade);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId);
        });

        modelBuilder.Entity<CompanyMembership>(entity =>
        {
            entity.ToTable("company_memberships");
            entity.HasKey(x => new { x.InstallationId, x.CompanyId, x.UserId });
            entity.HasOne<UserAccount>().WithMany().HasForeignKey(x => new { x.InstallationId, x.UserId }).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<Company>().WithMany().HasForeignKey(x => new { x.InstallationId, x.CompanyId }).OnDelete(DeleteBehavior.Cascade);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId);
        });

        modelBuilder.Entity<BootstrapState>(entity =>
        {
            entity.ToTable("bootstrap_state");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.SetupTokenHash).HasMaxLength(64).IsRequired();
            entity.ToTable("bootstrap_state", table => table.HasCheckConstraint("CK_bootstrap_state_singleton", "\"Id\" = 1"));
        });

        modelBuilder.Entity<PermissionCatalogEntry>(entity =>
        {
            entity.ToTable("permission_catalog");
            entity.HasKey(x => x.Code);
            entity.Property(x => x.Code).HasMaxLength(128);
            entity.Property(x => x.Name).HasMaxLength(200).IsRequired();
            entity.Property(x => x.Module).HasMaxLength(64).IsRequired();
            entity.HasData(MfcPermissionCodes.Catalog.Select(permission => new PermissionCatalogEntry
            {
                Code = permission.Code,
                Name = permission.Name,
                Module = permission.Module
            }));
        });

        modelBuilder.Entity<Role>(entity =>
        {
            entity.ToTable("roles");
            entity.HasKey(x => new { x.InstallationId, x.CompanyId, x.Id });
            entity.Property(x => x.Name).HasMaxLength(120).IsRequired();
            entity.Property(x => x.NormalizedName).HasMaxLength(120).IsRequired();
            entity.HasIndex(x => new { x.InstallationId, x.CompanyId, x.NormalizedName }).IsUnique();
            entity.HasOne<Company>().WithMany()
                .HasForeignKey(x => new { x.InstallationId, x.CompanyId }).OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId && x.CompanyId == CurrentCompanyId);
        });

        modelBuilder.Entity<RolePermission>(entity =>
        {
            entity.ToTable("role_permissions");
            entity.HasKey(x => new { x.InstallationId, x.CompanyId, x.RoleId, x.PermissionCode });
            entity.Property(x => x.PermissionCode).HasMaxLength(128);
            entity.HasOne<Role>().WithMany()
                .HasForeignKey(x => new { x.InstallationId, x.CompanyId, x.RoleId }).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<PermissionCatalogEntry>().WithMany()
                .HasForeignKey(x => x.PermissionCode).OnDelete(DeleteBehavior.Restrict);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId && x.CompanyId == CurrentCompanyId);
        });

        modelBuilder.Entity<MembershipRole>(entity =>
        {
            entity.ToTable("membership_roles");
            entity.HasKey(x => new { x.InstallationId, x.CompanyId, x.UserId, x.RoleId });
            entity.HasOne<Role>().WithMany()
                .HasForeignKey(x => new { x.InstallationId, x.CompanyId, x.RoleId }).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<CompanyMembership>().WithMany()
                .HasForeignKey(x => new { x.InstallationId, x.CompanyId, x.UserId }).OnDelete(DeleteBehavior.Cascade);
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId && x.CompanyId == CurrentCompanyId);
        });

        modelBuilder.Entity<UserSession>(entity =>
        {
            entity.ToTable("user_sessions");
            entity.HasKey(x => new { x.InstallationId, x.Id });
            entity.Property(x => x.SessionTokenHash).HasMaxLength(128).IsRequired();
            entity.Property(x => x.DeviceName).HasMaxLength(200);
            entity.HasOne<UserAccount>().WithMany().HasForeignKey(x => new { x.InstallationId, x.UserId }).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(x => new { x.InstallationId, x.SessionTokenHash }).IsUnique();
            entity.HasIndex(x => new { x.InstallationId, x.UserId, x.ExpiresAt });
            entity.HasQueryFilter(x => x.InstallationId == CurrentInstallationId);
        });
    }
}

public sealed class Installation
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Company
{
    public Guid InstallationId { get; set; }
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
}

public sealed class LegalEntity
{
    public Guid InstallationId { get; set; }
    public Guid CompanyId { get; set; }
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
}

public sealed class Branch
{
    public Guid InstallationId { get; set; }
    public Guid CompanyId { get; set; }
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
}
