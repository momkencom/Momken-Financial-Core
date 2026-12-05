using Microsoft.Extensions.DependencyInjection;
using Mfc.Api.Data;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails();
builder.Services.AddMfcDataAccess(builder.Configuration);

var app = builder.Build();
app.UseExceptionHandler();

app.MapGet("/health/live", () => Results.Ok(new HealthStatus("live")))
    .WithName("Liveness")
    .WithTags("Health")
    .ExcludeFromDescription();

app.MapGet("/health/ready", () => Results.Ok(new HealthStatus("ready")))
    .WithName("Readiness")
    .WithTags("Health")
    .ExcludeFromDescription();

app.MapGet("/", () => Results.Ok(new
{
    name = "Momken Financial Core API",
    status = "running"
}));

app.Run();

internal sealed record HealthStatus(string Status);

public partial class Program;
