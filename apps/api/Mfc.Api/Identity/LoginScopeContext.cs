using Mfc.Api.Tenancy;

namespace Mfc.Api.Identity;

/// <summary>Temporary, untrusted tenant scope used only to look up credentials during login.</summary>
public static class LoginScopeContext
{
    public static readonly object ItemKey = new();
}
