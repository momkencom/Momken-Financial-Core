import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
const id = (name='id') => text(name).primaryKey().$defaultFn(() => crypto.randomUUID());
const created = () => integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date());
export const installations = sqliteTable('installations', { id:id(), name:text('name').notNull(), createdAt:created() });
export const companies = sqliteTable('companies', { id:id(), installationId:text('installation_id').notNull(), code:text('code').notNull(), name:text('name').notNull(), isActive:integer('is_active',{mode:'boolean'}).notNull().default(true), mfaRequired:integer('mfa_required',{mode:'boolean'}).notNull().default(false), createdAt:created() }, t=>[uniqueIndex('companies_installation_code_uq').on(t.installationId,t.code),uniqueIndex('companies_installation_id_uq').on(t.installationId,t.id)]);
export const legalEntities = sqliteTable('legal_entities',{id:id(),installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),code:text('code').notNull(),name:text('name').notNull()},t=>[uniqueIndex('legal_entities_code_uq').on(t.installationId,t.companyId,t.code)]);
export const branches = sqliteTable('branches',{id:id(),installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),code:text('code').notNull(),name:text('name').notNull()},t=>[uniqueIndex('branches_code_uq').on(t.installationId,t.companyId,t.code)]);
export const users = sqliteTable('users',{id:id(),installationId:text('installation_id').notNull(),username:text('username').notNull(),normalizedUsername:text('normalized_username').notNull(),passwordHash:text('password_hash'),isActive:integer('is_active',{mode:'boolean'}).notNull().default(true),failedLoginCount:integer('failed_login_count').notNull().default(0),sessionVersion:integer('session_version').notNull().default(0),mfaEnabled:integer('mfa_enabled',{mode:'boolean'}).notNull().default(false),mfaSecretEncrypted:text('mfa_secret_encrypted'),mfaPendingSecretEncrypted:text('mfa_pending_secret_encrypted'),mfaPendingExpiresAt:integer('mfa_pending_expires_at',{mode:'timestamp_ms'}),mfaLastTotpStep:integer('mfa_last_totp_step',{mode:'number'}),lockedUntil:integer('locked_until',{mode:'timestamp_ms'}),createdAt:created()},t=>[uniqueIndex('users_installation_username_uq').on(t.installationId,t.normalizedUsername),uniqueIndex('users_installation_id_uq').on(t.installationId,t.id)]);
export const memberships = sqliteTable('memberships',{id:id(),installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),userId:text('user_id').notNull(),isActive:integer('is_active',{mode:'boolean'}).notNull().default(true),branchScopeMode:text('branch_scope_mode').notNull().default('ALL'),createdAt:created()},t=>[uniqueIndex('memberships_company_user_uq').on(t.installationId,t.companyId,t.userId)]);
export const roles = sqliteTable('roles',{id:id(),installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),name:text('name').notNull(),isSystem:integer('is_system',{mode:'boolean'}).notNull().default(false),mfaRequired:integer('mfa_required',{mode:'boolean'}).notNull().default(false)},t=>[uniqueIndex('roles_company_name_uq').on(t.installationId,t.companyId,t.name)]);
export const permissions = sqliteTable('permissions',{code:text('code').primaryKey(),description:text('description').notNull(),module:text('module').notNull()});
export const rolePermissions = sqliteTable('role_permissions',{installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),roleId:text('role_id').notNull(),permissionCode:text('permission_code').notNull()},t=>[uniqueIndex('role_permissions_pk').on(t.installationId,t.companyId,t.roleId,t.permissionCode)]);
export const membershipRoles = sqliteTable('membership_roles',{installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),membershipId:text('membership_id').notNull(),roleId:text('role_id').notNull()},t=>[uniqueIndex('membership_roles_pk').on(t.installationId,t.companyId,t.membershipId,t.roleId)]);
export const sessions = sqliteTable('sessions',{id:id(),installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),userId:text('user_id').notNull(),tokenHash:text('token_hash').notNull().unique(),sessionVersion:integer('session_version').notNull().default(0),expiresAt:integer('expires_at',{mode:'timestamp_ms'}).notNull(),revokedAt:integer('revoked_at',{mode:'timestamp_ms'}),createdAt:created()},t=>[index('sessions_user_created_idx').on(t.installationId,t.companyId,t.userId,t.createdAt)]);
export const bootstrapStates = sqliteTable('bootstrap_states',{installationId:text('installation_id').primaryKey(),tokenHash:text('token_hash').notNull(),consumedAt:integer('consumed_at',{mode:'timestamp_ms'}),createdAt:created()});
export const mfaRecoveryCodes = sqliteTable('mfa_recovery_codes',{id:id(),installationId:text('installation_id').notNull(),userId:text('user_id').notNull(),codeHash:text('code_hash').notNull(),usedAt:integer('used_at',{mode:'timestamp_ms'}),createdAt:created()},t=>[uniqueIndex('mfa_recovery_unique').on(t.installationId,t.userId,t.codeHash),index('mfa_recovery_user_idx').on(t.installationId,t.userId,t.usedAt)]);
export const accountTokens = sqliteTable('account_tokens',{id:id(),installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),userId:text('user_id').notNull(),purpose:text('purpose').notNull(),tokenHash:text('token_hash').notNull().unique(),expiresAt:integer('expires_at',{mode:'timestamp_ms'}).notNull(),consumedAt:integer('consumed_at',{mode:'timestamp_ms'}),createdByUserId:text('created_by_user_id'),createdAt:created()});
export const auditEvents = sqliteTable('audit_events',{id:id(),installationId:text('installation_id').notNull(),companyId:text('company_id').notNull(),actorUserId:text('actor_user_id'),targetUserId:text('target_user_id'),action:text('action').notNull(),metadata:text('metadata',{mode:'json'}).notNull().default('{}'),prevHash:text('prev_hash'),eventHash:text('event_hash'),createdAt:created()},t=>[index('audit_company_created_idx').on(t.installationId,t.companyId,t.createdAt),index('audit_target_created_idx').on(t.installationId,t.targetUserId,t.createdAt)]);
export const loginRateLimits = sqliteTable('login_rate_limits',{id:id(),installationId:text('installation_id').notNull(),ipHash:text('ip_hash').notNull(),attempts:integer('attempts').notNull().default(0),windowStartedAt:integer('window_started_at',{mode:'timestamp_ms'}).notNull(),resetAt:integer('reset_at',{mode:'timestamp_ms'}).notNull(),createdAt:created()},t=>[uniqueIndex('login_rate_install_ip_uq').on(t.installationId,t.ipHash),index('login_rate_reset_idx').on(t.resetAt)]);

export const financeSettings = sqliteTable('finance_settings', {
  id: id(),
  installationId: text('installation_id').notNull(),
  companyId: text('company_id').notNull(),
  baseCurrency: text('base_currency').notNull().default('SAR'),
  decimalPlaces: integer('decimal_places').notNull().default(2),
  fiscalYearStartMonth: integer('fiscal_year_start_month').notNull().default(1),
  requireJournalApproval: integer('require_journal_approval', { mode: 'boolean' }).notNull().default(true),
  nextJournalNumber: integer('next_journal_number').notNull().default(1),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
  createdAt: created(),
}, (t) => [uniqueIndex('finance_settings_company_uq').on(t.installationId, t.companyId)]);

export const accountingPeriods = sqliteTable('accounting_periods', {
  id: id(),
  installationId: text('installation_id').notNull(),
  companyId: text('company_id').notNull(),
  fiscalYear: integer('fiscal_year').notNull(),
  periodNumber: integer('period_number').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  status: text('status').notNull().default('OPEN'),
  closedAt: integer('closed_at', { mode: 'timestamp_ms' }),
  closedByUserId: text('closed_by_user_id'),
  createdAt: created(),
}, (t) => [
  uniqueIndex('accounting_periods_company_code_uq').on(t.installationId, t.companyId, t.code),
  uniqueIndex('accounting_periods_company_fy_num_uq').on(t.installationId, t.companyId, t.fiscalYear, t.periodNumber),
  uniqueIndex('accounting_periods_scope_id_uq').on(t.installationId, t.companyId, t.id),
]);

export const ledgerAccounts = sqliteTable('ledger_accounts', {
  id: id(),
  installationId: text('installation_id').notNull(),
  companyId: text('company_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  accountType: text('account_type').notNull(),
  normalBalance: text('normal_balance').notNull(),
  parentAccountId: text('parent_account_id'),
  allowPosting: integer('allow_posting', { mode: 'boolean' }).notNull().default(true),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  description: text('description'),
  createdAt: created(),
}, (t) => [
  uniqueIndex('ledger_accounts_company_code_uq').on(t.installationId, t.companyId, t.code),
  uniqueIndex('ledger_accounts_scope_id_uq').on(t.installationId, t.companyId, t.id),
]);

export const journalEntries = sqliteTable('journal_entries', {
  id: id(),
  installationId: text('installation_id').notNull(),
  companyId: text('company_id').notNull(),
  journalNumber: text('journal_number'),
  legalEntityId: text('legal_entity_id'),
  branchId: text('branch_id'),
  periodId: text('period_id'),
  entryDate: text('entry_date').notNull(),
  description: text('description').notNull(),
  reference: text('reference'),
  currencyCode: text('currency_code').notNull(),
  status: text('status').notNull().default('DRAFT'),
  idempotencyKey: text('idempotency_key'),
  rejectionReason: text('rejection_reason'),
  reversalOfJournalId: text('reversal_of_journal_id'),
  reversedByJournalId: text('reversed_by_journal_id'),
  createdByUserId: text('created_by_user_id').notNull(),
  submittedByUserId: text('submitted_by_user_id'),
  submittedAt: integer('submitted_at', { mode: 'timestamp_ms' }),
  approvedByUserId: text('approved_by_user_id'),
  approvedAt: integer('approved_at', { mode: 'timestamp_ms' }),
  postedByUserId: text('posted_by_user_id'),
  postedAt: integer('posted_at', { mode: 'timestamp_ms' }),
  reversedByUserId: text('reversed_by_user_id'),
  reversedAt: integer('reversed_at', { mode: 'timestamp_ms' }),
  createdAt: created(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex('journal_entries_company_number_uq').on(t.installationId, t.companyId, t.journalNumber),
  uniqueIndex('journal_entries_company_idem_uq').on(t.installationId, t.companyId, t.idempotencyKey),
  uniqueIndex('journal_entries_scope_id_uq').on(t.installationId, t.companyId, t.id),
  index('journal_entries_company_status_date_idx').on(t.installationId, t.companyId, t.status, t.entryDate),
]);

export const journalLines = sqliteTable('journal_lines', {
  id: id(),
  installationId: text('installation_id').notNull(),
  companyId: text('company_id').notNull(),
  journalEntryId: text('journal_entry_id').notNull(),
  lineNumber: integer('line_number').notNull(),
  accountId: text('account_id').notNull(),
  legalEntityId: text('legal_entity_id'),
  branchId: text('branch_id'),
  description: text('description'),
  debitMinor: integer('debit_minor').notNull().default(0),
  creditMinor: integer('credit_minor').notNull().default(0),
  createdAt: created(),
}, (t) => [
  uniqueIndex('journal_lines_entry_line_uq').on(t.installationId, t.companyId, t.journalEntryId, t.lineNumber),
  index('journal_lines_company_account_idx').on(t.installationId, t.companyId, t.accountId),
]);

export const membershipBranchScopes = sqliteTable('membership_branch_scopes', {
  installationId: text('installation_id').notNull(),
  companyId: text('company_id').notNull(),
  membershipId: text('membership_id').notNull(),
  branchId: text('branch_id').notNull(),
  createdAt: created(),
}, (t) => [
  uniqueIndex('membership_branch_scopes_pk').on(t.installationId, t.companyId, t.membershipId, t.branchId),
]);

export const installationLicenses = sqliteTable('installation_licenses', {
  id: id(),
  installationId: text('installation_id').notNull(),
  licenseId: text('license_id').notNull(),
  customerName: text('customer_name').notNull(),
  edition: text('edition').notNull(),
  keyId: text('key_id').notNull(),
  issuedAt: integer('issued_at', { mode: 'timestamp_ms' }).notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  graceEndsAt: integer('grace_ends_at', { mode: 'timestamp_ms' }).notNull(),
  maxCompanies: integer('max_companies').notNull(),
  maxActiveUsers: integer('max_active_users').notNull(),
  features: text('features', { mode: 'json' }).notNull().default('[]'),
  signedPayload: text('signed_payload').notNull(),
  signature: text('signature').notNull(),
  installedByUserId: text('installed_by_user_id'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: created(),
}, (t) => [
  uniqueIndex('installation_licenses_install_license_uq').on(t.installationId, t.licenseId),
  index('installation_licenses_install_active_idx').on(t.installationId, t.isActive, t.createdAt),
]);


export const customers = sqliteTable('customers', {
  id: id(),
  installationId: text('installation_id').notNull(),
  companyId: text('company_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  taxNumber: text('tax_number'),
  address: text('address'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: created(),
}, (t) => [
  uniqueIndex('customers_company_code_uq').on(t.installationId, t.companyId, t.code),
  uniqueIndex('customers_scope_id_uq').on(t.installationId, t.companyId, t.id),
  index('customers_company_name_idx').on(t.installationId, t.companyId, t.name),
]);

export const vendors = sqliteTable('vendors', {
  id: id(),
  installationId: text('installation_id').notNull(),
  companyId: text('company_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  taxNumber: text('tax_number'),
  address: text('address'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: created(),
}, (t) => [
  uniqueIndex('vendors_company_code_uq').on(t.installationId, t.companyId, t.code),
  uniqueIndex('vendors_scope_id_uq').on(t.installationId, t.companyId, t.id),
  index('vendors_company_name_idx').on(t.installationId, t.companyId, t.name),
]);
