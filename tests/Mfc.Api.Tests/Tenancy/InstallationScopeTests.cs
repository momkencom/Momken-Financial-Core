using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Tenancy;

public sealed class InstallationScopeTests
{
    [Fact]
    public void Create_rejects_empty_installation_id()
    {
        Assert.Throws<ArgumentException>(() => InstallationScope.Create(Guid.Empty, Guid.NewGuid()));
    }

    [Fact]
    public void Create_rejects_empty_company_id()
    {
        Assert.Throws<ArgumentException>(() => InstallationScope.Create(Guid.NewGuid(), Guid.Empty));
    }

    [Fact]
    public void Scope_requires_installation_and_company_identity()
    {
        var installationId = Guid.NewGuid();
        var companyId = Guid.NewGuid();
        var scope = InstallationScope.Create(installationId, companyId);

        Assert.Equal(installationId, scope.InstallationId);
        Assert.Equal(companyId, scope.CompanyId);
    }

    [Fact]
    public void Scope_rejects_company_from_another_installation()
    {
        var installationId = Guid.NewGuid();
        var otherInstallationId = Guid.NewGuid();
        var company = new CompanyIdentity(Guid.NewGuid(), otherInstallationId);

        Assert.Throws<UnauthorizedAccessException>(() => InstallationScope.EnsureCompanyBelongsToInstallation(installationId, company));
    }

    [Fact]
    public void Scope_rejects_branch_from_another_company()
    {
        var companyId = Guid.NewGuid();
        var branch = new BranchIdentity(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());

        Assert.Throws<UnauthorizedAccessException>(() => InstallationScope.EnsureBranchBelongsToCompany(companyId, branch));
    }
}
