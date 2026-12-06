using System.Security.Cryptography;
using System.Text;

namespace Mfc.Api.Identity;

public static class MfcAuthClaims
{
    public const string SessionId = "mfc:session_id";
    public const string SessionToken = "mfc:session_token";
}

public static class MfcTokenHasher
{
    public static string Hash(string token)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(token);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    }

    public static string CreateToken() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        .TrimEnd('=')
        .Replace('+', '-')
        .Replace('/', '_');
}
