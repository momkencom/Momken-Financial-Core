using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Mfc.Api.Data;
using Mfc.Api.Provisioning;
using Mfc.Api.Tenancy;

const string migrationConnectionVariable = "MFC_MIGRATION_CONNECTION";
const string tokenFileVariable = "MFC_BOOTSTRAP_TOKEN_FILE";
var connectionString = Environment.GetEnvironmentVariable(migrationConnectionVariable);
var tokenFile = Environment.GetEnvironmentVariable(tokenFileVariable);
if (string.IsNullOrWhiteSpace(connectionString) || string.IsNullOrWhiteSpace(tokenFile))
{
    Console.Error.WriteLine($"Set {migrationConnectionVariable} to the isolated mfc_admin connection and {tokenFileVariable} to a mode-0600 one-time token file.");
    return 2;
}

try
{
    if (OperatingSystem.IsWindows())
        throw new InvalidOperationException("The bootstrap tool must run on a Unix host so it can verify restrictive token-file permissions.");
    var tokenFileInfo = new FileInfo(tokenFile);
    if (!tokenFileInfo.Exists)
        throw new InvalidOperationException("Bootstrap token file does not exist.");
    var mode = File.GetUnixFileMode(tokenFile);
    const UnixFileMode forbidden = UnixFileMode.GroupRead | UnixFileMode.GroupWrite | UnixFileMode.GroupExecute |
                                   UnixFileMode.OtherRead | UnixFileMode.OtherWrite | UnixFileMode.OtherExecute;
    if ((mode & forbidden) != 0)
        throw new InvalidOperationException("Bootstrap token file must not be accessible by group or other users (chmod 600).");

    var expectedToken = (await File.ReadAllTextAsync(tokenFile)).Trim();
    if (Encoding.UTF8.GetByteCount(expectedToken) < 32)
        throw new InvalidOperationException("Bootstrap token must contain at least 32 UTF-8 bytes.");

    await using var connection = new NpgsqlConnection(connectionString);
    await connection.OpenAsync();
    await using (var command = new NpgsqlCommand("SELECT current_user, rolsuper FROM pg_roles WHERE rolname = current_user", connection))
    await using (var reader = await command.ExecuteReaderAsync())
    {
        if (!await reader.ReadAsync() || !string.Equals(reader.GetString(0), "mfc_admin", StringComparison.Ordinal) || !reader.GetBoolean(1))
            throw new InvalidOperationException("Bootstrap requires the dedicated mfc_admin PostgreSQL superuser connection; runtime credentials are forbidden.");
    }

    Console.WriteLine("MOMKEN FINANCIAL CORE — FIRST INSTALLATION BOOTSTRAP");
    Console.Write("Enter the one-time setup token: ");
    var suppliedToken = ReadSecret();
    var expectedHash = SHA256.HashData(Encoding.UTF8.GetBytes(expectedToken));
    var suppliedHash = SHA256.HashData(Encoding.UTF8.GetBytes(suppliedToken));
    if (!CryptographicOperations.FixedTimeEquals(expectedHash, suppliedHash))
        throw new InvalidOperationException("Setup token verification failed.");

    Console.Write("Installation name: ");
    var installationName = Console.ReadLine() ?? string.Empty;
    Console.Write("Initial company name: ");
    var companyName = Console.ReadLine() ?? string.Empty;
    Console.Write("Administrator username: ");
    var adminUserName = Console.ReadLine() ?? string.Empty;
    Console.Write("Administrator email (optional): ");
    var adminEmail = Console.ReadLine();
    Console.Write("Initial administrator password (14+ characters): ");
    var password = ReadSecret();
    Console.Write("Confirm password: ");
    var passwordConfirmation = ReadSecret();
    if (!string.Equals(password, passwordConfirmation, StringComparison.Ordinal))
        throw new InvalidOperationException("Password confirmation does not match.");

    var options = new DbContextOptionsBuilder<MfcDbContext>().UseNpgsql(connectionString).Options;
    await using var db = new MfcDbContext(options, InstallationScope.Create(Guid.NewGuid(), Guid.NewGuid()));
    await using var preflight = new NpgsqlCommand(
        "SELECT to_regclass('public.installations') IS NOT NULL", connection);
    var installationTableExists = (bool)(await preflight.ExecuteScalarAsync() ?? false);
    if (installationTableExists)
    {
        await using var countCommand = new NpgsqlCommand("SELECT count(*) FROM public.installations", connection);
        if (Convert.ToInt64(await countCommand.ExecuteScalarAsync()) > 0)
            throw new InvalidOperationException("This database already contains an installation. Bootstrap and automatic migration are refused.");
    }

    await db.Database.MigrateAsync();
    var result = await new MfcBootstrapService(db, new PasswordHasher<UserAccount>()).ProvisionAsync(
        new BootstrapRequest(installationName, companyName, adminUserName, adminEmail, password, expectedToken));

    Console.WriteLine("Initial installation created successfully.");
    Console.WriteLine($"Installation ID: {result.InstallationId}");
    Console.WriteLine($"Company ID: {result.CompanyId}");
    Console.WriteLine($"Administrator user ID: {result.InitialAdminUserId}");
    Console.WriteLine("Store the administrator credentials securely. The setup token is now consumed; remove its file securely.");
    return 0;
}
catch (Exception exception)
{
    Console.Error.WriteLine($"Bootstrap failed: {exception.Message}");
    return 1;
}

static string ReadSecret()
{
    var value = new StringBuilder();
    while (true)
    {
        var key = Console.ReadKey(intercept: true);
        if (key.Key == ConsoleKey.Enter)
        {
            Console.WriteLine();
            return value.ToString();
        }
        if (key.Key == ConsoleKey.Backspace)
        {
            if (value.Length > 0) value.Length--;
            continue;
        }
        if (!char.IsControl(key.KeyChar)) value.Append(key.KeyChar);
    }
}
