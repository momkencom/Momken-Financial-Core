import { pgTable, uuid, varchar, boolean, integer, bigint, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
const id = (name='id') => uuid(name).defaultRandom().primaryKey();
const created = () => timestamp('created_at',{withTimezone:true,precision:6}).notNull().defaultNow();
export const installations=pgTable('installations',{id:id(),name:varchar('name',{length:160}).notNull(),createdAt:created()});
export const companies=pgTable('companies',{id:id(),installationId:uuid('installation_id').notNull(),code:varchar('code',{length:40}).notNull(),name:varchar('name',{length:200}).notNull(),isActive:boolean('is_active').notNull().default(true),mfaRequired:boolean('mfa_required').notNull().default(false),createdAt:created()},t=>[uniqueIndex('companies_installation_code_uq').on(t.installationId,t.code),uniqueIndex('companies_installation_id_uq').on(t.installationId,t.id)]);
export const legalEntities=pgTable('legal_entities',{id:id(),installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),code:varchar('code',{length:40}).notNull(),name:varchar('name',{length:200}).notNull()},t=>[uniqueIndex('legal_entities_code_uq').on(t.installationId,t.companyId,t.code)]);
export const branches=pgTable('branches',{id:id(),installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),code:varchar('code',{length:40}).notNull(),name:varchar('name',{length:200}).notNull()},t=>[uniqueIndex('branches_code_uq').on(t.installationId,t.companyId,t.code)]);
export const users=pgTable('users',{id:id(),installationId:uuid('installation_id').notNull(),username:varchar('username',{length:120}).notNull(),normalizedUsername:varchar('normalized_username',{length:120}).notNull(),passwordHash:varchar('password_hash',{length:500}),isActive:boolean('is_active').notNull().default(true),failedLoginCount:integer('failed_login_count').notNull().default(0),sessionVersion:integer('session_version').notNull().default(0),mfaEnabled:boolean('mfa_enabled').notNull().default(false),mfaSecretEncrypted:varchar('mfa_secret_encrypted',{length:512}),mfaPendingSecretEncrypted:varchar('mfa_pending_secret_encrypted',{length:512}),mfaPendingExpiresAt:timestamp('mfa_pending_expires_at',{withTimezone:true,precision:6}),mfaLastTotpStep:bigint('mfa_last_totp_step',{mode:'number'}),lockedUntil:timestamp('locked_until',{withTimezone:true,precision:6}),createdAt:created()},t=>[uniqueIndex('users_installation_username_uq').on(t.installationId,t.normalizedUsername),uniqueIndex('users_installation_id_uq').on(t.installationId,t.id)]);
export const memberships=pgTable('memberships',{id:id(),installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),userId:uuid('user_id').notNull(),isActive:boolean('is_active').notNull().default(true),branchScopeMode:varchar('branch_scope_mode',{length:16}).notNull().default('ALL'),createdAt:created()},t=>[uniqueIndex('memberships_company_user_uq').on(t.installationId,t.companyId,t.userId)]);
export const roles=pgTable('roles',{id:id(),installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),name:varchar('name',{length:120}).notNull(),isSystem:boolean('is_system').notNull().default(false),mfaRequired:boolean('mfa_required').notNull().default(false)},t=>[uniqueIndex('roles_company_name_uq').on(t.installationId,t.companyId,t.name)]);
export const permissions=pgTable('permissions',{code:varchar('code',{length:120}).primaryKey(),description:varchar('description',{length:300}).notNull(),module:varchar('module',{length:60}).notNull()});
export const rolePermissions=pgTable('role_permissions',{installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),roleId:uuid('role_id').notNull(),permissionCode:varchar('permission_code',{length:120}).notNull()},t=>[uniqueIndex('role_permissions_pk').on(t.installationId,t.companyId,t.roleId,t.permissionCode)]);
export const membershipRoles=pgTable('membership_roles',{installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),membershipId:uuid('membership_id').notNull(),roleId:uuid('role_id').notNull()},t=>[uniqueIndex('membership_roles_pk').on(t.installationId,t.companyId,t.membershipId,t.roleId)]);
export const sessions=pgTable('sessions',{id:id(),installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),userId:uuid('user_id').notNull(),tokenHash:varchar('token_hash',{length:64}).notNull().unique(),sessionVersion:integer('session_version').notNull().default(0),expiresAt:timestamp('expires_at',{withTimezone:true,precision:6}).notNull(),revokedAt:timestamp('revoked_at',{withTimezone:true,precision:6}),createdAt:created()},t=>[index('sessions_user_created_idx').on(t.installationId,t.companyId,t.userId,t.createdAt)]);
export const bootstrapStates=pgTable('bootstrap_states',{installationId:uuid('installation_id').primaryKey(),tokenHash:varchar('token_hash',{length:64}).notNull(),consumedAt:timestamp('consumed_at',{withTimezone:true,precision:6}),createdAt:created()});
export const mfaRecoveryCodes=pgTable('mfa_recovery_codes',{id:id(),installationId:uuid('installation_id').notNull(),userId:uuid('user_id').notNull(),codeHash:varchar('code_hash',{length:64}).notNull(),usedAt:timestamp('used_at',{withTimezone:true,precision:6}),createdAt:created()},t=>[uniqueIndex('mfa_recovery_unique').on(t.installationId,t.userId,t.codeHash),index('mfa_recovery_user_idx').on(t.installationId,t.userId,t.usedAt)]);
export const accountTokens=pgTable('account_tokens',{id:id(),installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),userId:uuid('user_id').notNull(),purpose:varchar('purpose',{length:32}).notNull(),tokenHash:varchar('token_hash',{length:64}).notNull().unique(),expiresAt:timestamp('expires_at',{withTimezone:true,precision:6}).notNull(),consumedAt:timestamp('consumed_at',{withTimezone:true,precision:6}),createdByUserId:uuid('created_by_user_id'),createdAt:created()});
export const auditEvents=pgTable('audit_events',{id:id(),installationId:uuid('installation_id').notNull(),companyId:uuid('company_id').notNull(),actorUserId:uuid('actor_user_id'),targetUserId:uuid('target_user_id'),action:varchar('action',{length:100}).notNull(),metadata:jsonb('metadata').notNull().default({}),prevHash:varchar('prev_hash',{length:64}),eventHash:varchar('event_hash',{length:64}),createdAt:created()},t=>[index('audit_company_created_idx').on(t.installationId,t.companyId,t.createdAt),index('audit_target_created_idx').on(t.installationId,t.targetUserId,t.createdAt)]);
export const loginRateLimits=pgTable('login_rate_limits',{id:id(),installationId:uuid('installation_id').notNull(),ipHash:varchar('ip_hash',{length:64}).notNull(),attempts:integer('attempts').notNull().default(0),windowStartedAt:timestamp('window_started_at',{withTimezone:true,precision:6}).notNull(),resetAt:timestamp('reset_at',{withTimezone:true,precision:6}).notNull(),createdAt:created(),updatedAt:timestamp('updated_at',{withTimezone:true,precision:6}).notNull().defaultNow()},t=>[uniqueIndex('login_rate_install_ip_uq').on(t.installationId,t.ipHash),index('login_rate_reset_idx').on(t.resetAt)]);

export const financeSettings = pgTable('finance_settings', {
  id: id(),
  installationId: uuid('installation_id').notNull(),
  companyId: uuid('company_id').notNull(),
  baseCurrency: varchar('base_currency', { length: 3 }).notNull().default('SAR'),
  decimalPlaces: integer('decimal_places').notNull().default(2),
  fiscalYearStartMonth: integer('fiscal_year_start_month').notNull().default(1),
  requireJournalApproval: boolean('require_journal_approval').notNull().default(true),
  nextJournalNumber: integer('next_journal_number').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true, precision: 6 }).notNull().defaultNow(),
  createdAt: created(),
}, (t) => [uniqueIndex('finance_settings_company_uq').on(t.installationId, t.companyId)]);

export const accountingPeriods = pgTable('accounting_periods', {
  id: id(),
  installationId: uuid('installation_id').notNull(),
  companyId: uuid('company_id').notNull(),
  fiscalYear: integer('fiscal_year').notNull(),
  periodNumber: integer('period_number').notNull(),
  code: varchar('code', { length: 20 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  startDate: varchar('start_date', { length: 10 }).notNull(),
  endDate: varchar('end_date', { length: 10 }).notNull(),
  status: varchar('status', { length: 16 }).notNull().default('OPEN'),
  closedAt: timestamp('closed_at', { withTimezone: true, precision: 6 }),
  closedByUserId: uuid('closed_by_user_id'),
  createdAt: created(),
}, (t) => [
  uniqueIndex('accounting_periods_company_code_uq').on(t.installationId, t.companyId, t.code),
  uniqueIndex('accounting_periods_company_fy_num_uq').on(t.installationId, t.companyId, t.fiscalYear, t.periodNumber),
  uniqueIndex('accounting_periods_scope_id_uq').on(t.installationId, t.companyId, t.id),
]);

export const ledgerAccounts = pgTable('ledger_accounts', {
  id: id(),
  installationId: uuid('installation_id').notNull(),
  companyId: uuid('company_id').notNull(),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 200 }).notNull(),
  accountType: varchar('account_type', { length: 20 }).notNull(),
  normalBalance: varchar('normal_balance', { length: 10 }).notNull(),
  parentAccountId: uuid('parent_account_id'),
  allowPosting: boolean('allow_posting').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  description: varchar('description', { length: 400 }),
  createdAt: created(),
}, (t) => [
  uniqueIndex('ledger_accounts_company_code_uq').on(t.installationId, t.companyId, t.code),
  uniqueIndex('ledger_accounts_scope_id_uq').on(t.installationId, t.companyId, t.id),
]);

export const journalEntries = pgTable('journal_entries', {
  id: id(),
  installationId: uuid('installation_id').notNull(),
  companyId: uuid('company_id').notNull(),
  journalNumber: varchar('journal_number', { length: 40 }),
  legalEntityId: uuid('legal_entity_id'),
  branchId: uuid('branch_id'),
  periodId: uuid('period_id'),
  entryDate: varchar('entry_date', { length: 10 }).notNull(),
  description: varchar('description', { length: 400 }).notNull(),
  reference: varchar('reference', { length: 120 }),
  currencyCode: varchar('currency_code', { length: 3 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('DRAFT'),
  idempotencyKey: varchar('idempotency_key', { length: 120 }),
  rejectionReason: varchar('rejection_reason', { length: 400 }),
  reversalOfJournalId: uuid('reversal_of_journal_id'),
  reversedByJournalId: uuid('reversed_by_journal_id'),
  createdByUserId: uuid('created_by_user_id').notNull(),
  submittedByUserId: uuid('submitted_by_user_id'),
  submittedAt: timestamp('submitted_at', { withTimezone: true, precision: 6 }),
  approvedByUserId: uuid('approved_by_user_id'),
  approvedAt: timestamp('approved_at', { withTimezone: true, precision: 6 }),
  postedByUserId: uuid('posted_by_user_id'),
  postedAt: timestamp('posted_at', { withTimezone: true, precision: 6 }),
  reversedByUserId: uuid('reversed_by_user_id'),
  reversedAt: timestamp('reversed_at', { withTimezone: true, precision: 6 }),
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true, precision: 6 }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('journal_entries_company_number_uq').on(t.installationId, t.companyId, t.journalNumber),
  uniqueIndex('journal_entries_company_idem_uq').on(t.installationId, t.companyId, t.idempotencyKey),
  uniqueIndex('journal_entries_scope_id_uq').on(t.installationId, t.companyId, t.id),
  index('journal_entries_company_status_date_idx').on(t.installationId, t.companyId, t.status, t.entryDate),
]);

export const journalLines = pgTable('journal_lines', {
  id: id(),
  installationId: uuid('installation_id').notNull(),
  companyId: uuid('company_id').notNull(),
  journalEntryId: uuid('journal_entry_id').notNull(),
  lineNumber: integer('line_number').notNull(),
  accountId: uuid('account_id').notNull(),
  legalEntityId: uuid('legal_entity_id'),
  branchId: uuid('branch_id'),
  description: varchar('description', { length: 300 }),
  debitMinor: bigint('debit_minor', { mode: 'number' }).notNull().default(0),
  creditMinor: bigint('credit_minor', { mode: 'number' }).notNull().default(0),
  createdAt: created(),
}, (t) => [
  uniqueIndex('journal_lines_entry_line_uq').on(t.installationId, t.companyId, t.journalEntryId, t.lineNumber),
  index('journal_lines_company_account_idx').on(t.installationId, t.companyId, t.accountId),
]);

export const membershipBranchScopes = pgTable('membership_branch_scopes', {
  installationId: uuid('installation_id').notNull(),
  companyId: uuid('company_id').notNull(),
  membershipId: uuid('membership_id').notNull(),
  branchId: uuid('branch_id').notNull(),
  createdAt: created(),
}, (t) => [
  uniqueIndex('membership_branch_scopes_pk').on(t.installationId, t.companyId, t.membershipId, t.branchId),
]);

export const installationLicenses = pgTable('installation_licenses', {
  id: id(),
  installationId: uuid('installation_id').notNull(),
  licenseId: varchar('license_id', { length: 120 }).notNull(),
  customerName: varchar('customer_name', { length: 200 }).notNull(),
  edition: varchar('edition', { length: 64 }).notNull(),
  keyId: varchar('key_id', { length: 64 }).notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true, precision: 6 }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true, precision: 6 }).notNull(),
  graceEndsAt: timestamp('grace_ends_at', { withTimezone: true, precision: 6 }).notNull(),
  maxCompanies: integer('max_companies').notNull(),
  maxActiveUsers: integer('max_active_users').notNull(),
  features: jsonb('features').notNull().default([]),
  signedPayload: varchar('signed_payload', { length: 8192 }).notNull(),
  signature: varchar('signature', { length: 512 }).notNull(),
  installedByUserId: uuid('installed_by_user_id'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: created(),
}, (t) => [
  uniqueIndex('installation_licenses_install_license_uq').on(t.installationId, t.licenseId),
  index('installation_licenses_install_active_idx').on(t.installationId, t.isActive, t.createdAt),
]);


export const customers = pgTable('customers', {
  id: id(),
  installationId: uuid('installation_id').notNull(),
  companyId: uuid('company_id').notNull(),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 200 }).notNull(),
  email: varchar('email', { length: 254 }),
  phone: varchar('phone', { length: 40 }),
  taxNumber: varchar('tax_number', { length: 80 }),
  address: varchar('address', { length: 500 }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: created(),
}, (t) => [
  uniqueIndex('customers_company_code_uq').on(t.installationId, t.companyId, t.code),
  uniqueIndex('customers_scope_id_uq').on(t.installationId, t.companyId, t.id),
  index('customers_company_name_idx').on(t.installationId, t.companyId, t.name),
]);

export const vendors = pgTable('vendors', {
  id: id(),
  installationId: uuid('installation_id').notNull(),
  companyId: uuid('company_id').notNull(),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 200 }).notNull(),
  email: varchar('email', { length: 254 }),
  phone: varchar('phone', { length: 40 }),
  taxNumber: varchar('tax_number', { length: 80 }),
  address: varchar('address', { length: 500 }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: created(),
}, (t) => [
  uniqueIndex('vendors_company_code_uq').on(t.installationId, t.companyId, t.code),
  uniqueIndex('vendors_scope_id_uq').on(t.installationId, t.companyId, t.id),
  index('vendors_company_name_idx').on(t.installationId, t.companyId, t.name),
]);
