namespace Mfc.Api.Tenancy;

public sealed record InstallationScope
{
    private InstallationScope(Guid installationId, Guid companyId)
    {
        InstallationId = installationId;
        CompanyId = companyId;
    }

    public Guid InstallationId { get; }
    public Guid CompanyId { get; }

    public static InstallationScope Create(Guid installationId, Guid companyId)
    {
        if (installationId == Guid.Empty)
            throw new ArgumentException("Installation identity is required.", nameof(installationId));
        if (companyId == Guid.Empty)
            throw new ArgumentException("Company identity is required.", nameof(companyId));
        return new InstallationScope(installationId, companyId);
    }

    public static void EnsureCompanyBelongsToInstallation(Guid installationId, CompanyIdentity company)
    {
        ArgumentNullException.ThrowIfNull(company);
        if (installationId == Guid.Empty || company.InstallationId != installationId)
            throw new UnauthorizedAccessException("Company is outside the active installation.");
    }

    public static void EnsureBranchBelongsToCompany(Guid companyId, BranchIdentity branch)
    {
        ArgumentNullException.ThrowIfNull(branch);
        if (companyId == Guid.Empty || branch.CompanyId != companyId)
            throw new UnauthorizedAccessException("Branch is outside the active company.");
    }
}

public sealed record CompanyIdentity(Guid Id, Guid InstallationId);
public sealed record BranchIdentity(Guid Id, Guid InstallationId, Guid CompanyId);
