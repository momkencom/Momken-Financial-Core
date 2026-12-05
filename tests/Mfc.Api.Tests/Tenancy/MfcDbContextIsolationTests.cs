using Microsoft.EntityFrameworkCore;
using Mfc.Api.Data;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Tenancy;

[Collection("PostgresDatabase")]
public sealed class MfcDbContextIsolationTests
{
    private static string ConnectionString => Environment.GetEnvironmentVariable("MFC_TEST_DB")
        ?? throw new InvalidOperationException("MFC_TEST_DB must point to an isolated PostgreSQL test database.");

    [Fact]
    public async Task Company_queries_return_only_the_active_installation_and_company()
    {
        var installationA = Guid.NewGuid();
        var installationB = Guid.NewGuid();
        var companyA = Guid.NewGuid();
        var companyB = Guid.NewGuid();

        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(ConnectionString).Options;
        await using (var seed = new MfcDbContext(options, InstallationScope.Create(installationA, companyA)))
        {
            await seed.Database.EnsureDeletedAsync();
            await seed.Database.MigrateAsync();
            seed.Installations.AddRange(
                new Installation { Id = installationA, Name = "Installation A" },
                new Installation { Id = installationB, Name = "Installation B" });
            seed.Companies.AddRange(
                new Company { InstallationId = installationA, Id = companyA, Name = "Company A" },
                new Company { InstallationId = installationA, Id = companyB, Name = "Company B in same installation" });
            await seed.SaveChangesAsync();
        }

        await using var scoped = new MfcDbContext(options, InstallationScope.Create(installationA, companyA));
        var visible = await scoped.Companies.ToListAsync();

        Assert.Single(visible);
        Assert.Equal(companyA, visible[0].Id);
        Assert.Single(await scoped.Companies.IgnoreQueryFilters().Where(x => x.InstallationId == installationA && x.Id == companyB).ToListAsync());
    }
}
