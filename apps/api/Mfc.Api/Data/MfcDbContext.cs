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
