using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Mfc.Api.Tests;

public sealed class HealthEndpointTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;

    static HealthEndpointTests()
    {
        Environment.SetEnvironmentVariable("MFC_DB_CONNECTION", "Host=localhost;Database=mfc;Username=mfc_app;Password=unused");
    }

    public HealthEndpointTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Live_endpoint_returns_ok_and_live_status()
    {
        var response = await _client.GetAsync("/health/live");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var payload = await response.Content.ReadFromJsonAsync<HealthResponse>();
        Assert.NotNull(payload);
        Assert.Equal("live", payload.Status);
    }

    [Fact]
    public async Task Ready_endpoint_returns_ok_and_ready_status()
    {
        var response = await _client.GetAsync("/health/ready");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var payload = await response.Content.ReadFromJsonAsync<HealthResponse>();
        Assert.NotNull(payload);
        Assert.Equal("ready", payload.Status);
    }

    private sealed record HealthResponse(string Status);
}
