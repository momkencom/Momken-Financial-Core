using Microsoft.EntityFrameworkCore;
using Mfc.Api.Data;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Identity;

public sealed class IdentityModelTests
{
    [Fact]
    public void Identity_model_stores_password_hashes_and_hashed_refresh_tokens_only()
    {
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql("Host=localhost;Database=model_only").Options;
        using var db = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));

        var account = db.Model.FindEntityType(typeof(UserAccount));
        var password = db.Model.FindEntityType(typeof(PasswordCredential));
        var membership = db.Model.FindEntityType(typeof(CompanyMembership));
        var session = db.Model.FindEntityType(typeof(UserSession));

        Assert.NotNull(account);
        Assert.NotNull(password);
        Assert.NotNull(membership);
        Assert.NotNull(session);
        Assert.Equal("user_accounts", account!.GetTableName());
        Assert.Contains(account.GetForeignKeys(), foreignKey => foreignKey.PrincipalEntityType.ClrType == typeof(Installation) && foreignKey.Properties.Select(property => property.Name).SequenceEqual(new[] { nameof(UserAccount.InstallationId) }));
        Assert.Equal("password_credentials", password!.GetTableName());
        Assert.Equal("company_memberships", membership!.GetTableName());
        Assert.Equal("user_sessions", session!.GetTableName());
        Assert.NotNull(account.FindProperty(nameof(UserAccount.NormalizedUserName)));
        Assert.True(account.FindProperty(nameof(UserAccount.ConcurrencyStamp))!.IsConcurrencyToken);
        Assert.NotNull(password.FindProperty(nameof(PasswordCredential.PasswordHash)));
        Assert.Null(password.FindProperty("Password"));
        Assert.NotNull(session.FindProperty(nameof(UserSession.SessionTokenHash)));
        Assert.Null(session.FindProperty("RefreshToken"));
        Assert.True(password.FindProperty(nameof(PasswordCredential.ConcurrencyStamp))!.IsConcurrencyToken);
    }

    [Fact]
    public void User_name_is_unique_per_installation_and_membership_is_unique_per_company()
    {
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql("Host=localhost;Database=model_only").Options;
        using var db = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));

        var account = db.Model.FindEntityType(typeof(UserAccount))!;
        var membership = db.Model.FindEntityType(typeof(CompanyMembership))!;
        Assert.Contains(account.GetIndexes(), index => index.IsUnique && index.Properties.Select(p => p.Name).SequenceEqual(new[] { nameof(UserAccount.InstallationId), nameof(UserAccount.NormalizedUserName) }));
        Assert.Equal(new[] { nameof(CompanyMembership.InstallationId), nameof(CompanyMembership.CompanyId), nameof(CompanyMembership.UserId) }, membership.FindPrimaryKey()!.Properties.Select(p => p.Name));
    }
}
