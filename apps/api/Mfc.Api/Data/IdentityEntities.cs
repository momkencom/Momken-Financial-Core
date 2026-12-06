namespace Mfc.Api.Data;

public sealed class UserAccount
{
    public Guid InstallationId { get; set; }
    public Guid Id { get; set; }
    public string UserName { get; set; } = string.Empty;
    public string NormalizedUserName { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string? NormalizedEmail { get; set; }
    public bool EmailConfirmed { get; set; }
    public bool IsDisabled { get; set; }
    public int FailedAccessCount { get; set; }
    public DateTimeOffset? LockoutEnd { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public string ConcurrencyStamp { get; set; } = Guid.NewGuid().ToString("N");
}

public sealed class PasswordCredential
{
    public Guid InstallationId { get; set; }
    public Guid UserId { get; set; }
    public string PasswordHash { get; set; } = string.Empty;
    public DateTimeOffset ChangedAt { get; set; }
    public string ConcurrencyStamp { get; set; } = Guid.NewGuid().ToString("N");
}

public sealed class CompanyMembership
{
    public Guid InstallationId { get; set; }
    public Guid CompanyId { get; set; }
    public Guid UserId { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class UserSession
{
    public Guid InstallationId { get; set; }
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string SessionTokenHash { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public DateTimeOffset? LastSeenAt { get; set; }
    public string? DeviceName { get; set; }
}

public sealed class BootstrapState
{
    public int Id { get; set; }
    public DateTimeOffset CompletedAt { get; set; }
    public Guid InstallationId { get; set; }
    public string SetupTokenHash { get; set; } = string.Empty;
}
