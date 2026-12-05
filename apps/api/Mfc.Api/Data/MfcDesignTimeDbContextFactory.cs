using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Data;

public sealed class MfcDesignTimeDbContextFactory : IDesignTimeDbContextFactory<MfcDbContext>
{
    public MfcDbContext CreateDbContext(string[] args)
    {
        var connectionString = Environment.GetEnvironmentVariable("MFC_DESIGN_TIME_DB")
            ?? "Host=localhost;Database=mfc_design;Username=mfc_design;Password=not-used-for-model-generation";
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(connectionString).Options;
        return new MfcDbContext(options, InstallationScope.Create(Guid.Parse("11111111-1111-1111-1111-111111111111"), Guid.Parse("22222222-2222-2222-2222-222222222222")));
    }
}
