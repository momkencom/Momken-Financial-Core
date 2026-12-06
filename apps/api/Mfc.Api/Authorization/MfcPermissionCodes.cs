namespace Mfc.Api.Authorization;

public static class MfcPermissionCodes
{
    public const string UsersRead = "users.read";
    public const string UsersManage = "users.manage";
    public const string RolesRead = "roles.read";
    public const string RolesManage = "roles.manage";
    public const string PermissionsRead = "rbac.permissions.read";
    public const string OrganizationRead = "organization.read";
    public const string OrganizationManage = "organization.manage";
    public const string LedgerAccountsRead = "ledger.accounts.read";
    public const string LedgerAccountsManage = "ledger.accounts.manage";
    public const string JournalsRead = "ledger.journals.read";
    public const string JournalsCreate = "ledger.journals.create";
    public const string JournalsApprove = "ledger.journals.approve";
    public const string JournalsPost = "ledger.journals.post";
    public const string JournalsReverse = "ledger.journals.reverse";
    public const string PeriodsManage = "ledger.periods.manage";
    public const string ReportsRead = "ledger.reports.read";
    public const string FinanceSettingsManage = "finance.settings.manage";
    public const string AuditRead = "audit.read";

    public static readonly IReadOnlyList<(string Code, string Name, string Module)> Catalog =
    [
        (UsersRead, "View users", "identity"),
        (UsersManage, "Manage users", "identity"),
        (RolesRead, "View roles", "identity"),
        (RolesManage, "Manage roles and assignments", "identity"),
        (PermissionsRead, "View permission catalog", "identity"),
        (OrganizationRead, "View organization structure", "organization"),
        (OrganizationManage, "Manage organization structure", "organization"),
        (LedgerAccountsRead, "View chart of accounts", "ledger"),
        (LedgerAccountsManage, "Manage chart of accounts", "ledger"),
        (JournalsRead, "View journal entries", "ledger"),
        (JournalsCreate, "Create journal drafts", "ledger"),
        (JournalsApprove, "Approve journal entries", "ledger"),
        (JournalsPost, "Post journal entries", "ledger"),
        (JournalsReverse, "Reverse posted journal entries", "ledger"),
        (PeriodsManage, "Manage accounting periods", "ledger"),
        (ReportsRead, "View financial reports", "reporting"),
        (FinanceSettingsManage, "Manage finance settings", "finance"),
        (AuditRead, "View audit events", "security")
    ];
}
