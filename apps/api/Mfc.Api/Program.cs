using Microsoft.Extensions.DependencyInjection;
using Mfc.Api.Data;
using Mfc.Api.Identity;
using Mfc.Api.Authorization;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails();
builder.Services.AddMfcDataAccess(builder.Configuration);
builder.Services.AddMfcAuthentication(builder.Configuration);

var app = builder.Build();
if (app.Environment.IsDevelopment())
    app.UseDeveloperExceptionPage();
else
    app.UseExceptionHandler();
app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health/live", () => Results.Ok(new HealthStatus("live")))
    .WithName("Liveness")
    .WithTags("Health")
    .ExcludeFromDescription();

app.MapGet("/health/ready", () => Results.Ok(new HealthStatus("ready")))
    .WithName("Readiness")
    .WithTags("Health")
    .ExcludeFromDescription();

app.MapMfcAuthEndpoints();
app.MapMfcRbacEndpoints();

app.MapGet("/", () => Results.Ok(new
{
    name = "Momken Financial Core API",
    status = "running"
}));

app.Run();

internal sealed record HealthStatus(string Status);

public partial class Program;
