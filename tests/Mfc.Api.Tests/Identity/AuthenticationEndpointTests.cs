using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.DependencyInjection;
using Mfc.Api.Data;
using Mfc.Api.Tenancy;

namespace Mfc.Api.Tests.Identity;

[Collection("PostgresDatabase")]
public sealed class AuthenticationEndpointTests
{
    private readonly string _adminConnection = Environment.GetEnvironmentVariable("MFC_TEST_DB")
        ?? throw new InvalidOperationException("MFC_TEST_DB must point to a disposable PostgreSQL database.");
    private readonly string _runtimeConnection;

    public AuthenticationEndpointTests()
    {
        var builder = new Npgsql.NpgsqlConnectionStringBuilder(_adminConnection)
        {
            Username = "mfc_app",
            Password = Environment.GetEnvironmentVariable("MFC_RUNTIME_TEST_PASSWORD") ?? "runtime-test-only",
            Options = "-c role=mfc_runtime"
        };
        _runtimeConnection = builder.ConnectionString;
        Environment.SetEnvironmentVariable("MFC_DB_CONNECTION", _runtimeConnection);
    }

    [Fact]
    public async Task Login_creates_hashed_session_cookie_and_logout_revokes_it()
    {
        var fixture = await SeedUserAsync(isMember: true);
        using var factory = CreateFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true });
        await SetCsrfAsync(client);

        var login = await client.PostAsJsonAsync("/auth/login", new
        {
            installationId = fixture.InstallationId,
            companyId = fixture.CompanyId,
            userName = "finance.admin",
            password = "Correct-Horse-42!"
        });

        Assert.True(login.StatusCode == HttpStatusCode.OK, await login.Content.ReadAsStringAsync());
        Assert.Contains(login.Headers, header => header.Key.Equals("Set-Cookie", StringComparison.OrdinalIgnoreCase));
        var me = await client.GetAsync("/auth/me");
        Assert.True(me.StatusCode == HttpStatusCode.OK, await me.Content.ReadAsStringAsync());
        var session = await me.Content.ReadFromJsonAsync<SessionResponse>();
        Assert.NotNull(session);
        Assert.Equal(fixture.UserId.ToString(), session.UserId);
        Assert.Equal("finance.admin", session.UserName);
        Assert.Equal(fixture.CompanyId.ToString(), session.CompanyId);
        await using (var verifySession = new MfcDbContext(new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(_adminConnection).Options,
            InstallationScope.Create(fixture.InstallationId, fixture.CompanyId)))
        {
            var storedSession = await verifySession.UserSessions.IgnoreQueryFilters().SingleAsync(item => item.InstallationId == fixture.InstallationId);
            Assert.Equal(64, storedSession.SessionTokenHash.Length);
        }

        await SetCsrfAsync(client);
        var logout = await client.PostAsync("/auth/logout", null);
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Invalid_password_is_rejected_and_does_not_create_a_session()
    {
        var fixture = await SeedUserAsync(isMember: true);
        using var factory = CreateFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true });
        await SetCsrfAsync(client);
        var response = await client.PostAsJsonAsync("/auth/login", new
        {
            installationId = fixture.InstallationId,
            companyId = fixture.CompanyId,
            userName = "finance.admin",
            password = "wrong-password"
        });
        Assert.True(response.StatusCode == HttpStatusCode.Unauthorized, await response.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/auth/me")).StatusCode);

        await using var verify = new MfcDbContext(new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(_adminConnection).Options,
            InstallationScope.Create(fixture.InstallationId, fixture.CompanyId));
        Assert.Empty(await verify.UserSessions.IgnoreQueryFilters().Where(item => item.InstallationId == fixture.InstallationId).ToListAsync());
        Assert.Equal(1, (await verify.UserAccounts.IgnoreQueryFilters().SingleAsync(item => item.InstallationId == fixture.InstallationId)).FailedAccessCount);
    }

    [Fact]
    public async Task Login_requires_active_membership_in_the_requested_company()
    {
        var fixture = await SeedUserAsync(isMember: false);
        using var factory = CreateFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true });
        await SetCsrfAsync(client);
        var response = await client.PostAsJsonAsync("/auth/login", new
        {
            installationId = fixture.InstallationId,
            companyId = fixture.CompanyId,
            userName = "finance.admin",
            password = "Correct-Horse-42!"
        });
        Assert.True(response.StatusCode == HttpStatusCode.Unauthorized, await response.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Five_failed_password_attempts_lock_the_account()
    {
        var fixture = await SeedUserAsync(isMember: true);
        using (var firstFactory = CreateFactory())
        using (var firstClient = firstFactory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true }))
        {
            await SetCsrfAsync(firstClient);
            for (var attempt = 0; attempt < 5; attempt++)
            {
                var failed = await firstClient.PostAsJsonAsync("/auth/login", new
                {
                    installationId = fixture.InstallationId,
                    companyId = fixture.CompanyId,
                    userName = "finance.admin",
                    password = "incorrect-password"
                });
                Assert.Equal(HttpStatusCode.Unauthorized, failed.StatusCode);
            }
            var rateLimited = await firstClient.PostAsJsonAsync("/auth/login", new
            {
                installationId = fixture.InstallationId,
                companyId = fixture.CompanyId,
                userName = "finance.admin",
                password = "incorrect-password"
            });
            Assert.Equal((HttpStatusCode)429, rateLimited.StatusCode);
        }

        using var secondFactory = CreateFactory();
        using var secondClient = secondFactory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true });
        await SetCsrfAsync(secondClient);
        var locked = await secondClient.PostAsJsonAsync("/auth/login", new
        {
            installationId = fixture.InstallationId,
            companyId = fixture.CompanyId,
            userName = "finance.admin",
            password = "Correct-Horse-42!"
        });
        Assert.Equal(HttpStatusCode.Unauthorized, locked.StatusCode);

        await using var verify = new MfcDbContext(new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(_adminConnection).Options,
            InstallationScope.Create(fixture.InstallationId, fixture.CompanyId));
        Assert.True((await verify.UserAccounts.IgnoreQueryFilters().SingleAsync(item => item.InstallationId == fixture.InstallationId)).LockoutEnd > DateTimeOffset.UtcNow);
    }

    [Fact]
    public async Task Revoking_company_membership_invalidates_an_existing_cookie_session()
    {
        var fixture = await SeedUserAsync(isMember: true);
        using var factory = CreateFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true });
        await SetCsrfAsync(client);
        var login = await client.PostAsJsonAsync("/auth/login", new
        {
            installationId = fixture.InstallationId,
            companyId = fixture.CompanyId,
            userName = "finance.admin",
            password = "Correct-Horse-42!"
        });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);

        await using (var admin = new MfcDbContext(new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(_adminConnection).Options,
            InstallationScope.Create(fixture.InstallationId, fixture.CompanyId)))
        {
            var membership = await admin.CompanyMemberships.IgnoreQueryFilters().SingleAsync(item => item.InstallationId == fixture.InstallationId);
            membership.IsActive = false;
            await admin.SaveChangesAsync();
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Login_rejects_requests_without_a_csrf_token()
    {
        var fixture = await SeedUserAsync(isMember: true);
        using var factory = CreateFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true });
        var response = await client.PostAsJsonAsync("/auth/login", new
        {
            installationId = fixture.InstallationId,
            companyId = fixture.CompanyId,
            userName = "finance.admin",
            password = "Correct-Horse-42!"
        });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    private static async Task SetCsrfAsync(HttpClient client)
    {
        var response = await client.GetAsync("/auth/csrf");
        response.EnsureSuccessStatusCode();
        var payload = await response.Content.ReadFromJsonAsync<CsrfResponse>();
        Assert.NotNull(payload?.RequestToken);
        client.DefaultRequestHeaders.Remove("X-MFC-CSRF");
        client.DefaultRequestHeaders.Add("X-MFC-CSRF", payload.RequestToken);
    }

    private WebApplicationFactory<Program> CreateFactory() => new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["MFC_DB_CONNECTION"] = _runtimeConnection
        }));
        builder.ConfigureLogging(logging => logging.AddConsole().SetMinimumLevel(LogLevel.Debug));
    });

    private async Task<SeededUser> SeedUserAsync(bool isMember)
    {
        var installationId = Guid.NewGuid();
        var companyId = Guid.NewGuid();
        var userId = Guid.NewGuid();
        var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(_adminConnection).Options;
        await using var db = new MfcDbContext(options, InstallationScope.Create(installationId, companyId));
        await db.Database.MigrateAsync();
        db.Installations.Add(new Installation { Id = installationId, Name = "Authentication test" });
        db.Companies.Add(new Company { InstallationId = installationId, Id = companyId, Name = "Finance" });
        var account = new UserAccount
        {
            InstallationId = installationId,
            Id = userId,
            UserName = "finance.admin",
            NormalizedUserName = "FINANCE.ADMIN",
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };
        db.UserAccounts.Add(account);
        var hasher = new PasswordHasher<UserAccount>();
        db.PasswordCredentials.Add(new PasswordCredential
        {
            InstallationId = installationId,
            UserId = userId,
            PasswordHash = hasher.HashPassword(account, "Correct-Horse-42!"),
            ChangedAt = DateTimeOffset.UtcNow
        });
        if (isMember)
            db.CompanyMemberships.Add(new CompanyMembership { InstallationId = installationId, CompanyId = companyId, UserId = userId, IsActive = true, CreatedAt = DateTimeOffset.UtcNow });
        await db.SaveChangesAsync();
        return new SeededUser(installationId, companyId, userId);
    }

    private sealed record SeededUser(Guid InstallationId, Guid CompanyId, Guid UserId);
    private sealed record SessionResponse(string UserId, string UserName, string InstallationId, string CompanyId);
    private sealed record CsrfResponse(string RequestToken);
}
