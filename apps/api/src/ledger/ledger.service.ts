import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { AuthenticatedSession } from '../auth/auth.service';
import {
  isIsoDateString,
  requireAnyPermission,
  throwIfUniqueConflict,
  writeCompanyAudit,
} from '../common/tenant-rbac';
import { DatabaseService } from '../database/database.service';
import { FinanceService } from '../finance/finance.service';

export const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type NormalBalance = 'DEBIT' | 'CREDIT';

export interface ActorBranchScope {
  mode: 'ALL' | 'RESTRICTED';
  allowedBranchIds: Set<string>;
}

export interface CreateAccountInput {
  code: string;
  name: string;
  accountType: AccountType;
  normalBalance?: NormalBalance;
  parentAccountId?: string | null;
  allowPosting?: boolean;
  description?: string | null;
}

export interface UpdateAccountInput {
  code?: string;
  name?: string;
  accountType?: AccountType;
  normalBalance?: NormalBalance;
  parentAccountId?: string | null;
  allowPosting?: boolean;
  isActive?: boolean;
  description?: string | null;
}

export interface JournalLineInput {
  accountId: string;
  legalEntityId?: string | null;
  branchId?: string | null;
  description?: string | null;
  debitMinor?: number;
  creditMinor?: number;
}

export interface CreateJournalInput {
  entryDate: string;
  description: string;
  reference?: string | null;
  currencyCode?: string;
  legalEntityId?: string | null;
  branchId?: string | null;
  idempotencyKey?: string | null;
  lines: JournalLineInput[];
}

export interface UpdateJournalInput {
  entryDate?: string;
  description?: string;
  reference?: string | null;
  currencyCode?: string;
  legalEntityId?: string | null;
  branchId?: string | null;
  lines?: JournalLineInput[];
}

const STARTER_ACCOUNTS: Array<{
  code: string;
  name: string;
  accountType: AccountType;
  allowPosting: boolean;
  parentCode?: string;
}> = [
  { code: '1000', name: 'Assets', accountType: 'ASSET', allowPosting: false },
  { code: '1110', name: 'Cash and Bank', accountType: 'ASSET', allowPosting: true, parentCode: '1000' },
  { code: '1200', name: 'Accounts Receivable', accountType: 'ASSET', allowPosting: true, parentCode: '1000' },
  { code: '2000', name: 'Liabilities', accountType: 'LIABILITY', allowPosting: false },
  { code: '2100', name: 'Accounts Payable', accountType: 'LIABILITY', allowPosting: true, parentCode: '2000' },
  { code: '2200', name: 'Accrued Taxes Payable', accountType: 'LIABILITY', allowPosting: true, parentCode: '2000' },
  { code: '3000', name: 'Equity', accountType: 'EQUITY', allowPosting: false },
  { code: '3100', name: 'Share Capital', accountType: 'EQUITY', allowPosting: true, parentCode: '3000' },
  { code: '3200', name: 'Retained Earnings', accountType: 'EQUITY', allowPosting: true, parentCode: '3000' },
  { code: '4000', name: 'Revenue', accountType: 'REVENUE', allowPosting: false },
  { code: '4100', name: 'Operating Revenue', accountType: 'REVENUE', allowPosting: true, parentCode: '4000' },
  { code: '5000', name: 'Expenses', accountType: 'EXPENSE', allowPosting: false },
  { code: '5100', name: 'General and Administrative Expenses', accountType: 'EXPENSE', allowPosting: true, parentCode: '5000' },
  { code: '5200', name: 'Payroll Expense', accountType: 'EXPENSE', allowPosting: true, parentCode: '5000' },
];

const MAX_MINOR_UNITS = 900_000_000_000_00; // 900 trillion minor units (safe integer)

@Injectable()
export class LedgerService {
  constructor(
    private readonly database: DatabaseService,
    private readonly finance: FinanceService,
  ) {}

  private get t(): any {
    return this.database.schema;
  }

  // ============================================================================
  // Chart of Accounts
  // ============================================================================

  async listAccounts(
    actor: AuthenticatedSession,
    filters: { accountType?: string; isActive?: boolean; search?: string } = {},
  ) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.accounts.read', 'ledger.accounts.manage', 'ledger.journals.read', 'ledger.reports.read']);
      const rows = await tx
        .select()
        .from(this.t.ledgerAccounts)
        .where(
          and(
            eq(this.t.ledgerAccounts.installationId, actor.installationId),
            eq(this.t.ledgerAccounts.companyId, actor.companyId),
          ),
        )
        .orderBy(asc(this.t.ledgerAccounts.code));

      const typeFilter = filters.accountType?.trim().toUpperCase();
      if (typeFilter && !ACCOUNT_TYPES.includes(typeFilter as AccountType)) {
        throw new BadRequestException('Invalid accountType filter.');
      }
      const searchFilter = filters.search?.trim().toLowerCase();

      return rows.filter((row: any) => {
        if (typeFilter && row.accountType !== typeFilter) return false;
        if (filters.isActive !== undefined && row.isActive !== filters.isActive) return false;
        if (searchFilter) {
          const hay = `${row.code} ${row.name} ${row.description ?? ''}`.toLowerCase();
          if (!hay.includes(searchFilter)) return false;
        }
        return true;
      });
    });
  }

  async createAccount(actor: AuthenticatedSession, input: CreateAccountInput) {
    const code = this.normalizeAccountCode(input.code);
    const name = this.normalizeText(input.name, 'Account name', 200);
    const accountType = this.normalizeAccountType(input.accountType);
    const normalBalance = input.normalBalance
      ? this.normalizeNormalBalance(input.normalBalance)
      : this.defaultNormalBalance(accountType);
    const description = input.description !== undefined && input.description !== null
      ? input.description.trim().slice(0, 400) || null
      : null;

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.accounts.manage']);
      if (input.parentAccountId) {
        await this.assertAccountInCompany(tx, actor, input.parentAccountId, 'Parent account');
      }
      try {
        const [account] = await tx
          .insert(this.t.ledgerAccounts)
          .values({
            installationId: actor.installationId,
            companyId: actor.companyId,
            code,
            name,
            accountType,
            normalBalance,
            parentAccountId: input.parentAccountId ?? null,
            allowPosting: input.allowPosting !== undefined ? Boolean(input.allowPosting) : true,
            isActive: true,
            description,
          })
          .returning();

        await writeCompanyAudit(tx, this.t, actor, 'ledger.account.created', {
          accountId: account.id,
          code: account.code,
          name: account.name,
          accountType: account.accountType,
          allowPosting: account.allowPosting,
        });

        return account;
      } catch (error) {
        throwIfUniqueConflict(error, `An account with code ${code} already exists in this company.`);
        throw error;
      }
    });
  }

  async updateAccount(actor: AuthenticatedSession, accountId: string, input: UpdateAccountInput) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.accounts.manage']);
      const existing = await this.assertAccountInCompany(tx, actor, accountId, 'Account');

      const [lineUsage] = await tx
        .select({ id: this.t.journalLines.id })
        .from(this.t.journalLines)
        .where(
          and(
            eq(this.t.journalLines.installationId, actor.installationId),
            eq(this.t.journalLines.companyId, actor.companyId),
            eq(this.t.journalLines.accountId, accountId),
          ),
        )
        .limit(1);

      const next: Record<string, unknown> = {};
      if (input.code !== undefined) next.code = this.normalizeAccountCode(input.code);
      if (input.name !== undefined) next.name = this.normalizeText(input.name, 'Account name', 200);
      if (input.accountType !== undefined) {
        const nextType = this.normalizeAccountType(input.accountType);
        if (lineUsage && nextType !== existing.accountType) {
          throw new ConflictException('Account type cannot be changed after journal lines reference this account.');
        }
        next.accountType = nextType;
      }
      if (input.normalBalance !== undefined) {
        const nextNorm = this.normalizeNormalBalance(input.normalBalance);
        if (lineUsage && nextNorm !== existing.normalBalance) {
          throw new ConflictException('Normal balance cannot be changed after journal lines reference this account.');
        }
        next.normalBalance = nextNorm;
      }
      if (input.parentAccountId !== undefined) {
        if (input.parentAccountId === accountId) {
          throw new BadRequestException('An account cannot be its own parent.');
        }
        if (input.parentAccountId) {
          await this.assertNoParentCycle(tx, actor, accountId, input.parentAccountId);
        }
        next.parentAccountId = input.parentAccountId ?? null;
      }
      if (input.allowPosting !== undefined) {
        if (lineUsage && input.allowPosting === false && existing.allowPosting) {
          throw new ConflictException('Posting cannot be disabled on an account already used in journal lines.');
        }
        next.allowPosting = Boolean(input.allowPosting);
      }
      if (input.isActive !== undefined) next.isActive = Boolean(input.isActive);
      if (input.description !== undefined) {
        next.description = input.description === null ? null : input.description.trim().slice(0, 400) || null;
      }

      if (!Object.keys(next).length) {
        throw new BadRequestException('Provide at least one field to update.');
      }

      try {
        const [updated] = await tx
          .update(this.t.ledgerAccounts)
          .set(next)
          .where(
            and(
              eq(this.t.ledgerAccounts.id, accountId),
              eq(this.t.ledgerAccounts.installationId, actor.installationId),
              eq(this.t.ledgerAccounts.companyId, actor.companyId),
            ),
          )
          .returning();

        await writeCompanyAudit(tx, this.t, actor, 'ledger.account.updated', {
          accountId,
          code: updated.code,
          changes: next,
        });

        return updated;
      } catch (error) {
        throwIfUniqueConflict(error, 'An account with this code already exists in this company.');
        throw error;
      }
    });
  }

  async deleteAccount(actor: AuthenticatedSession, accountId: string): Promise<{ deleted: true }> {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.accounts.manage']);
      const existing = await this.assertAccountInCompany(tx, actor, accountId, 'Account');

      const [child] = await tx
        .select({ id: this.t.ledgerAccounts.id })
        .from(this.t.ledgerAccounts)
        .where(
          and(
            eq(this.t.ledgerAccounts.installationId, actor.installationId),
            eq(this.t.ledgerAccounts.companyId, actor.companyId),
            eq(this.t.ledgerAccounts.parentAccountId, accountId),
          ),
        )
        .limit(1);
      if (child) {
        throw new ConflictException('Delete or reparent child accounts before deleting this account.');
      }

      const [lineUsage] = await tx
        .select({ id: this.t.journalLines.id })
        .from(this.t.journalLines)
        .where(
          and(
            eq(this.t.journalLines.installationId, actor.installationId),
            eq(this.t.journalLines.companyId, actor.companyId),
            eq(this.t.journalLines.accountId, accountId),
          ),
        )
        .limit(1);
      if (lineUsage) {
        throw new ConflictException('Accounts referenced by journal lines cannot be deleted; deactivate the account instead.');
      }

      await tx
        .delete(this.t.ledgerAccounts)
        .where(
          and(
            eq(this.t.ledgerAccounts.id, accountId),
            eq(this.t.ledgerAccounts.installationId, actor.installationId),
            eq(this.t.ledgerAccounts.companyId, actor.companyId),
          ),
        );

      await writeCompanyAudit(tx, this.t, actor, 'ledger.account.deleted', {
        accountId,
        code: existing.code,
        name: existing.name,
      });

      return { deleted: true };
    });
  }

  async seedStarterAccounts(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.accounts.manage']);
      const existing = await tx
        .select()
        .from(this.t.ledgerAccounts)
        .where(
          and(
            eq(this.t.ledgerAccounts.installationId, actor.installationId),
            eq(this.t.ledgerAccounts.companyId, actor.companyId),
          ),
        );

      const codeToId = new Map<string, string>(existing.map((a: any) => [a.code, a.id]));
      const inserted: any[] = [];

      for (const item of STARTER_ACCOUNTS) {
        if (codeToId.has(item.code)) continue;
        const parentAccountId = item.parentCode ? (codeToId.get(item.parentCode) ?? null) : null;
        const [created] = await tx
          .insert(this.t.ledgerAccounts)
          .values({
            installationId: actor.installationId,
            companyId: actor.companyId,
            code: item.code,
            name: item.name,
            accountType: item.accountType,
            normalBalance: this.defaultNormalBalance(item.accountType),
            parentAccountId,
            allowPosting: item.allowPosting,
            isActive: true,
          })
          .returning();
        codeToId.set(created.code, created.id);
        inserted.push(created);
      }

      if (inserted.length) {
        await writeCompanyAudit(tx, this.t, actor, 'ledger.accounts.starter_seeded', {
          createdCount: inserted.length,
        });
      }

      return { createdCount: inserted.length, accounts: inserted };
    });
  }

  // ============================================================================
  // Double-Entry Journal Workflows
  // ============================================================================

  async listJournals(
    actor: AuthenticatedSession,
    filters: {
      status?: string;
      fromDate?: string;
      toDate?: string;
      branchId?: string;
      legalEntityId?: string;
      search?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) {
    const limit = Math.min(Math.max(Number(filters.limit ?? 50) || 50, 1), 200);
    const offset = Math.max(Number(filters.offset ?? 0) || 0, 0);
    if (filters.fromDate && !isIsoDateString(filters.fromDate)) {
      throw new BadRequestException('fromDate must be YYYY-MM-DD.');
    }
    if (filters.toDate && !isIsoDateString(filters.toDate)) {
      throw new BadRequestException('toDate must be YYYY-MM-DD.');
    }
    const statusFilter = filters.status?.trim().toUpperCase();
    if (statusFilter && !['DRAFT', 'SUBMITTED', 'APPROVED', 'POSTED', 'REVERSED'].includes(statusFilter)) {
      throw new BadRequestException('Invalid journal status filter.');
    }

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.read', 'ledger.reports.read']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      if (scope.mode === 'RESTRICTED' && filters.branchId && !scope.allowedBranchIds.has(filters.branchId)) {
        throw new ForbiddenException('You are not authorized to view journals for this branch.');
      }

      const rows = await tx
        .select()
        .from(this.t.journalEntries)
        .where(
          and(
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
          ),
        )
        .orderBy(desc(this.t.journalEntries.entryDate), desc(this.t.journalEntries.createdAt))
        .limit(1000);

      let lineBranchMap: Map<string, Array<string | null>> | null = null;
      if (scope.mode === 'RESTRICTED' && rows.length) {
        const lineBranchRows = await tx
          .select({
            journalEntryId: this.t.journalLines.journalEntryId,
            branchId: this.t.journalLines.branchId,
          })
          .from(this.t.journalLines)
          .where(
            and(
              eq(this.t.journalLines.installationId, actor.installationId),
              eq(this.t.journalLines.companyId, actor.companyId),
              inArray(this.t.journalLines.journalEntryId, rows.map((r: any) => r.id)),
            ),
          );
        lineBranchMap = new Map();
        for (const lr of lineBranchRows) {
          const list = lineBranchMap.get(lr.journalEntryId) ?? [];
          list.push(lr.branchId ?? null);
          lineBranchMap.set(lr.journalEntryId, list);
        }
      }

      const search = filters.search?.trim().toLowerCase();
      const filtered = rows.filter((r: any) => {
        if (scope.mode === 'RESTRICTED') {
          const lineBranches = lineBranchMap?.get(r.id) ?? [];
          if (!lineBranches.length) {
            if (!r.branchId || !scope.allowedBranchIds.has(r.branchId)) return false;
          } else {
            const allAllowed = lineBranches.every((lb) => {
              const eff = lb ?? r.branchId ?? null;
              return Boolean(eff && scope.allowedBranchIds.has(eff));
            });
            if (!allAllowed) return false;
          }
        }
        if (statusFilter && r.status !== statusFilter) return false;
        if (filters.fromDate && r.entryDate < filters.fromDate) return false;
        if (filters.toDate && r.entryDate > filters.toDate) return false;
        if (filters.branchId && r.branchId !== filters.branchId) return false;
        if (filters.legalEntityId && r.legalEntityId !== filters.legalEntityId) return false;
        if (search) {
          const hay = `${r.journalNumber ?? ''} ${r.description} ${r.reference ?? ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      const page = filtered.slice(offset, offset + limit);
      const enriched = await this.attachLineTotals(tx, actor, page);
      return { items: enriched, total: filtered.length, limit, offset };
    });
  }

  async getJournal(actor: AuthenticatedSession, journalId: string) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.read', 'ledger.reports.read']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      const full = await this.loadFullJournal(tx, actor, journalId);
      this.assertLoadedJournalBranchAccess(scope, full);
      return full;
    });
  }

  async getJournalAuditEvents(actor: AuthenticatedSession, journalId: string) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.read', 'ledger.reports.read']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      const full = await this.loadFullJournal(tx, actor, journalId);
      this.assertLoadedJournalBranchAccess(scope, full);

      const events = await tx
        .select({
          id: this.t.auditEvents.id,
          action: this.t.auditEvents.action,
          actorUserId: this.t.auditEvents.actorUserId,
          metadata: this.t.auditEvents.metadata,
          eventHash: this.t.auditEvents.eventHash,
          createdAt: this.t.auditEvents.createdAt,
        })
        .from(this.t.auditEvents)
        .where(
          and(
            eq(this.t.auditEvents.installationId, actor.installationId),
            eq(this.t.auditEvents.companyId, actor.companyId),
          ),
        )
        .orderBy(asc(this.t.auditEvents.createdAt));

      const related = events.filter((ev: any) => {
        if (!ev.action?.startsWith('ledger.journal.')) return false;
        const meta = typeof ev.metadata === 'string' ? (() => { try { return JSON.parse(ev.metadata); } catch { return {}; } })() : (ev.metadata ?? {});
        return (
          meta.journalId === journalId ||
          meta.originalJournalId === journalId ||
          meta.reversalJournalId === journalId
        );
      });

      const actorIds = Array.from(new Set(related.map((e: any) => e.actorUserId).filter(Boolean))) as string[];
      let userMap = new Map<string, string>();
      if (actorIds.length > 0) {
        const users = await tx
          .select({ id: this.t.users.id, username: this.t.users.username })
          .from(this.t.users)
          .where(
            and(
              eq(this.t.users.installationId, actor.installationId),
              inArray(this.t.users.id, actorIds),
            ),
          );
        userMap = new Map<string, string>(users.map((u: any) => [u.id, u.username]));
      }

      return related.map((ev: any) => {
        const meta = typeof ev.metadata === 'string' ? (() => { try { return JSON.parse(ev.metadata); } catch { return {}; } })() : (ev.metadata ?? {});
        return {
          id: ev.id,
          action: ev.action,
          actorUserId: ev.actorUserId,
          actorUsername: ev.actorUserId ? (userMap.get(ev.actorUserId) ?? null) : null,
          metadata: meta,
          eventHash: ev.eventHash ?? null,
          createdAt: ev.createdAt instanceof Date ? ev.createdAt.toISOString() : String(ev.createdAt),
        };
      });
    });
  }

  async bulkJournalAction(
    actor: AuthenticatedSession,
    action: 'submit' | 'approve' | 'post',
    journalIds: string[],
  ) {
    const uniqueIds = Array.from(new Set(journalIds)).slice(0, 50);
    const succeeded: Array<{ id: string; status: string; journalNumber: string | null }> = [];
    const failed: Array<{ id: string; error: string }> = [];

    for (const id of uniqueIds) {
      try {
        const updated =
          action === 'submit'
            ? await this.submitJournal(actor, id)
            : action === 'approve'
              ? await this.approveJournal(actor, id)
              : await this.postJournal(actor, id);
        succeeded.push({
          id: updated.id,
          status: updated.status,
          journalNumber: updated.journalNumber ?? null,
        });
      } catch (err: any) {
        const rawMessage = err?.response?.message ?? err?.message ?? 'Action failed.';
        failed.push({
          id,
          error: Array.isArray(rawMessage) ? rawMessage.join('; ') : String(rawMessage),
        });
      }
    }

    return { action, succeeded, failed };
  }

  async createJournal(actor: AuthenticatedSession, input: CreateJournalInput) {
    if (!isIsoDateString(input.entryDate)) {
      throw new BadRequestException('entryDate must be a valid YYYY-MM-DD date.');
    }
    const description = this.normalizeText(input.description, 'Journal description', 400);
    const reference = input.reference !== undefined && input.reference !== null
      ? input.reference.trim().slice(0, 120) || null
      : null;
    const idempotencyKey = input.idempotencyKey !== undefined && input.idempotencyKey !== null
      ? input.idempotencyKey.trim().slice(0, 120) || null
      : null;

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.create']);
      const scope = await this.resolveActorBranchScope(tx, actor);

      if (idempotencyKey) {
        const [existingByKey] = await tx
          .select({ id: this.t.journalEntries.id })
          .from(this.t.journalEntries)
          .where(
            and(
              eq(this.t.journalEntries.installationId, actor.installationId),
              eq(this.t.journalEntries.companyId, actor.companyId),
              eq(this.t.journalEntries.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);
        if (existingByKey) {
          const existingFull = await this.loadFullJournal(tx, actor, existingByKey.id);
          this.assertLoadedJournalBranchAccess(scope, existingFull);
          return existingFull;
        }
      }

      const settings = await this.finance.ensureSettingsRow(tx, actor);
      const currencyCode = this.normalizeCurrencyCode(input.currencyCode ?? settings.baseCurrency);

      await this.assertOrgReferences(tx, actor, input.legalEntityId ?? null, input.branchId ?? null);
      const validatedLines = await this.validateAndNormalizeLines(tx, actor, input.lines);
      if (scope.mode === 'RESTRICTED') {
        if (input.branchId) {
          this.assertBranchAllowed(scope, input.branchId, 'You are not authorized to create journals for this branch.');
        }
        for (const line of validatedLines.lines) {
          const effectiveBranch = line.branchId ?? input.branchId ?? null;
          this.assertBranchAllowed(
            scope,
            effectiveBranch,
            'Branch-restricted users must assign every journal line (or header) to an authorized branch.',
          );
        }
      }
      const period = await this.findPeriodForDate(tx, actor, input.entryDate);

      try {
        const [entry] = await tx
          .insert(this.t.journalEntries)
          .values({
            installationId: actor.installationId,
            companyId: actor.companyId,
            legalEntityId: input.legalEntityId ?? null,
            branchId: input.branchId ?? null,
            periodId: period?.id ?? null,
            entryDate: input.entryDate,
            description,
            reference,
            currencyCode,
            status: 'DRAFT',
            idempotencyKey,
            createdByUserId: actor.userId,
          })
          .returning();

        await tx.insert(this.t.journalLines).values(
          validatedLines.lines.map((line, index) => ({
            installationId: actor.installationId,
            companyId: actor.companyId,
            journalEntryId: entry.id,
            lineNumber: index + 1,
            accountId: line.accountId,
            legalEntityId: line.legalEntityId,
            branchId: line.branchId,
            description: line.description,
            debitMinor: line.debitMinor,
            creditMinor: line.creditMinor,
          })),
        );

        await writeCompanyAudit(tx, this.t, actor, 'ledger.journal.created', {
          journalId: entry.id,
          entryDate: entry.entryDate,
          currencyCode: entry.currencyCode,
          totalMinor: validatedLines.totalDebitMinor,
          lineCount: validatedLines.lines.length,
        });

        return this.loadFullJournal(tx, actor, entry.id);
      } catch (error) {
        throwIfUniqueConflict(error, 'Duplicate journal idempotency key in this company.');
        throw error;
      }
    });
  }

  async updateJournal(actor: AuthenticatedSession, journalId: string, input: UpdateJournalInput) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.create']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      const existing = await this.assertJournalInCompany(tx, actor, journalId);
      await this.assertJournalBranchAccess(tx, actor, scope, existing);
      if (existing.status !== 'DRAFT') {
        throw new ConflictException(`Only DRAFT journals can be edited (current status: ${existing.status}).`);
      }

      const next: Record<string, unknown> = { updatedAt: new Date(), rejectionReason: null };
      const nextDate = input.entryDate !== undefined ? input.entryDate : existing.entryDate;
      if (input.entryDate !== undefined) {
        if (!isIsoDateString(input.entryDate)) throw new BadRequestException('entryDate must be a valid YYYY-MM-DD date.');
        next.entryDate = input.entryDate;
      }
      if (input.description !== undefined) next.description = this.normalizeText(input.description, 'Journal description', 400);
      if (input.reference !== undefined) next.reference = input.reference === null ? null : input.reference.trim().slice(0, 120) || null;
      if (input.currencyCode !== undefined) next.currencyCode = this.normalizeCurrencyCode(input.currencyCode);
      if (input.legalEntityId !== undefined) next.legalEntityId = input.legalEntityId ?? null;
      if (input.branchId !== undefined) next.branchId = input.branchId ?? null;

      const nextBranchId = (next.branchId !== undefined ? next.branchId : existing.branchId) as string | null;
      await this.assertOrgReferences(
        tx,
        actor,
        (next.legalEntityId !== undefined ? next.legalEntityId : existing.legalEntityId) as string | null,
        nextBranchId,
      );

      if (scope.mode === 'RESTRICTED' && nextBranchId) {
        this.assertBranchAllowed(scope, nextBranchId, 'You are not authorized to assign journals to this branch.');
      }

      const period = await this.findPeriodForDate(tx, actor, nextDate);
      next.periodId = period?.id ?? null;

      if (input.lines !== undefined) {
        const validated = await this.validateAndNormalizeLines(tx, actor, input.lines);
        if (scope.mode === 'RESTRICTED') {
          for (const line of validated.lines) {
            const effectiveBranch = line.branchId ?? nextBranchId ?? null;
            this.assertBranchAllowed(
              scope,
              effectiveBranch,
              'Branch-restricted users must assign every journal line (or header) to an authorized branch.',
            );
          }
        }
        await tx
          .delete(this.t.journalLines)
          .where(
            and(
              eq(this.t.journalLines.installationId, actor.installationId),
              eq(this.t.journalLines.companyId, actor.companyId),
              eq(this.t.journalLines.journalEntryId, journalId),
            ),
          );
        await tx.insert(this.t.journalLines).values(
          validated.lines.map((line, index) => ({
            installationId: actor.installationId,
            companyId: actor.companyId,
            journalEntryId: journalId,
            lineNumber: index + 1,
            accountId: line.accountId,
            legalEntityId: line.legalEntityId,
            branchId: line.branchId,
            description: line.description,
            debitMinor: line.debitMinor,
            creditMinor: line.creditMinor,
          })),
        );
      } else if (scope.mode === 'RESTRICTED') {
        const existingLines = await tx
          .select({ branchId: this.t.journalLines.branchId })
          .from(this.t.journalLines)
          .where(
            and(
              eq(this.t.journalLines.installationId, actor.installationId),
              eq(this.t.journalLines.companyId, actor.companyId),
              eq(this.t.journalLines.journalEntryId, journalId),
            ),
          );
        for (const line of existingLines) {
          this.assertBranchAllowed(
            scope,
            line.branchId ?? nextBranchId ?? null,
            'Branch-restricted users must retain authorized branches on all journal lines.',
          );
        }
      }

      await tx
        .update(this.t.journalEntries)
        .set(next)
        .where(
          and(
            eq(this.t.journalEntries.id, journalId),
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
          ),
        );

      await writeCompanyAudit(tx, this.t, actor, 'ledger.journal.updated', { journalId });
      return this.loadFullJournal(tx, actor, journalId);
    });
  }

  async deleteJournal(actor: AuthenticatedSession, journalId: string): Promise<{ deleted: true }> {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.create']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      const existing = await this.assertJournalInCompany(tx, actor, journalId);
      await this.assertJournalBranchAccess(tx, actor, scope, existing);
      if (existing.status !== 'DRAFT') {
        throw new ConflictException(`Only DRAFT journals can be deleted (current status: ${existing.status}).`);
      }

      await tx
        .delete(this.t.journalLines)
        .where(
          and(
            eq(this.t.journalLines.installationId, actor.installationId),
            eq(this.t.journalLines.companyId, actor.companyId),
            eq(this.t.journalLines.journalEntryId, journalId),
          ),
        );
      await tx
        .delete(this.t.journalEntries)
        .where(
          and(
            eq(this.t.journalEntries.id, journalId),
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
          ),
        );

      await writeCompanyAudit(tx, this.t, actor, 'ledger.journal.deleted', { journalId });
      return { deleted: true };
    });
  }

  async submitJournal(actor: AuthenticatedSession, journalId: string) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.create']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      const entry = await this.assertJournalInCompany(tx, actor, journalId);
      await this.assertJournalBranchAccess(tx, actor, scope, entry);
      if (entry.status !== 'DRAFT') {
        throw new ConflictException(`Only DRAFT journals can be submitted (current status: ${entry.status}).`);
      }
      await this.assertEntryReadyForWorkflow(tx, actor, entry);

      const now = new Date();
      await tx
        .update(this.t.journalEntries)
        .set({
          status: 'SUBMITTED',
          submittedByUserId: actor.userId,
          submittedAt: now,
          rejectionReason: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(this.t.journalEntries.id, journalId),
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
          ),
        );

      await writeCompanyAudit(tx, this.t, actor, 'ledger.journal.submitted', { journalId });
      return this.loadFullJournal(tx, actor, journalId);
    });
  }

  async approveJournal(actor: AuthenticatedSession, journalId: string) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.approve']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      const entry = await this.assertJournalInCompany(tx, actor, journalId);
      await this.assertJournalBranchAccess(tx, actor, scope, entry);
      if (entry.status !== 'SUBMITTED') {
        throw new ConflictException(`Only SUBMITTED journals can be approved (current status: ${entry.status}).`);
      }
      if (entry.createdByUserId === actor.userId || entry.submittedByUserId === actor.userId) {
        throw new ForbiddenException(
          'Segregation of duties violation: the creator or submitter cannot approve their own journal entry.',
        );
      }

      const now = new Date();
      await tx
        .update(this.t.journalEntries)
        .set({
          status: 'APPROVED',
          approvedByUserId: actor.userId,
          approvedAt: now,
          rejectionReason: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(this.t.journalEntries.id, journalId),
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
          ),
        );

      await writeCompanyAudit(tx, this.t, actor, 'ledger.journal.approved', {
        journalId,
        createdByUserId: entry.createdByUserId,
      });
      return this.loadFullJournal(tx, actor, journalId);
    });
  }

  async rejectJournal(actor: AuthenticatedSession, journalId: string, reason: string) {
    const normalizedReason = this.normalizeText(reason, 'Rejection reason', 400);
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.approve']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      const entry = await this.assertJournalInCompany(tx, actor, journalId);
      await this.assertJournalBranchAccess(tx, actor, scope, entry);
      if (entry.status !== 'SUBMITTED' && entry.status !== 'APPROVED') {
        throw new ConflictException(`Only SUBMITTED or APPROVED journals can be rejected (current status: ${entry.status}).`);
      }

      const now = new Date();
      await tx
        .update(this.t.journalEntries)
        .set({
          status: 'DRAFT',
          rejectionReason: normalizedReason,
          approvedByUserId: null,
          approvedAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(this.t.journalEntries.id, journalId),
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
          ),
        );

      await writeCompanyAudit(tx, this.t, actor, 'ledger.journal.rejected', {
        journalId,
        reason: normalizedReason,
      });
      return this.loadFullJournal(tx, actor, journalId);
    });
  }

  async postJournal(actor: AuthenticatedSession, journalId: string) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.post']);
      await this.lockCompanyLedger(tx, actor.companyId);
      const scope = await this.resolveActorBranchScope(tx, actor);

      const settings = await this.finance.ensureSettingsRow(tx, actor);
      const entry = await this.assertJournalInCompany(tx, actor, journalId);
      await this.assertJournalBranchAccess(tx, actor, scope, entry);

      if (entry.status === 'POSTED' || entry.status === 'REVERSED') {
        throw new ConflictException(`Journal has already been ${entry.status.toLowerCase()}.`);
      }
      if (settings.requireJournalApproval && entry.status !== 'APPROVED') {
        throw new ConflictException('Company finance settings require journal approval before posting.');
      }

      await this.assertEntryReadyForWorkflow(tx, actor, entry);
      const period = await this.requireOpenPeriodForDate(tx, actor, entry.entryDate);
      const journalNumber = await this.allocateJournalNumber(tx, actor, period.fiscalYear);

      const now = new Date();
      await tx
        .update(this.t.journalEntries)
        .set({
          status: 'POSTED',
          journalNumber,
          periodId: period.id,
          postedByUserId: actor.userId,
          postedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(this.t.journalEntries.id, journalId),
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
          ),
        );

      await writeCompanyAudit(tx, this.t, actor, 'ledger.journal.posted', {
        journalId,
        journalNumber,
        periodCode: period.code,
        entryDate: entry.entryDate,
      });

      return this.loadFullJournal(tx, actor, journalId);
    });
  }

  async reverseJournal(
    actor: AuthenticatedSession,
    journalId: string,
    input: { entryDate?: string; reason?: string } = {},
  ) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.journals.reverse']);
      await this.lockCompanyLedger(tx, actor.companyId);
      const scope = await this.resolveActorBranchScope(tx, actor);

      const original = await this.loadFullJournal(tx, actor, journalId);
      this.assertLoadedJournalBranchAccess(scope, original);
      if (original.status !== 'POSTED') {
        throw new ConflictException(`Only POSTED journals can be reversed (current status: ${original.status}).`);
      }
      if (original.reversedByJournalId) {
        throw new ConflictException('This journal entry has already been reversed.');
      }

      const reversalDate = input.entryDate ?? original.entryDate;
      if (!isIsoDateString(reversalDate)) {
        throw new BadRequestException('Reversal entryDate must be a valid YYYY-MM-DD date.');
      }
      if (reversalDate < original.entryDate) {
        throw new BadRequestException('Reversal entryDate cannot precede the original journal entryDate.');
      }

      const openPeriod = await this.requireOpenPeriodForDate(tx, actor, reversalDate);
      const reversalNumber = await this.allocateJournalNumber(tx, actor, openPeriod.fiscalYear);
      const reasonSuffix = input.reason?.trim() ? ` (${input.reason.trim().slice(0, 120)})` : '';
      const now = new Date();

      const [reversalEntry] = await tx
        .insert(this.t.journalEntries)
        .values({
          installationId: actor.installationId,
          companyId: actor.companyId,
          journalNumber: reversalNumber,
          legalEntityId: original.legalEntityId,
          branchId: original.branchId,
          periodId: openPeriod.id,
          entryDate: reversalDate,
          description: `Reversal of ${original.journalNumber}: ${original.description}${reasonSuffix}`.slice(0, 400),
          reference: original.journalNumber,
          currencyCode: original.currencyCode,
          status: 'POSTED',
          reversalOfJournalId: original.id,
          createdByUserId: actor.userId,
          approvedByUserId: actor.userId,
          approvedAt: now,
          postedByUserId: actor.userId,
          postedAt: now,
        })
        .returning();

      await tx.insert(this.t.journalLines).values(
        original.lines.map((line: any, idx: number) => ({
          installationId: actor.installationId,
          companyId: actor.companyId,
          journalEntryId: reversalEntry.id,
          lineNumber: idx + 1,
          accountId: line.accountId,
          legalEntityId: line.legalEntityId,
          branchId: line.branchId,
          description: line.description,
          debitMinor: line.creditMinor,
          creditMinor: line.debitMinor,
        })),
      );

      await tx
        .update(this.t.journalEntries)
        .set({
          status: 'REVERSED',
          reversedByJournalId: reversalEntry.id,
          reversedByUserId: actor.userId,
          reversedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(this.t.journalEntries.id, original.id),
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
          ),
        );

      await writeCompanyAudit(tx, this.t, actor, 'ledger.journal.reversed', {
        originalJournalId: original.id,
        originalJournalNumber: original.journalNumber,
        reversalJournalId: reversalEntry.id,
        reversalJournalNumber: reversalNumber,
        reversalDate,
      });

      return {
        original: await this.loadFullJournal(tx, actor, original.id),
        reversal: await this.loadFullJournal(tx, actor, reversalEntry.id),
      };
    });
  }

  // ============================================================================
  // Financial Reports (Trial Balance, Account Statement, P&L, Balance Sheet)
  // ============================================================================

  async getTrialBalance(
    actor: AuthenticatedSession,
    filters: { fromDate?: string; toDate?: string; periodId?: string; branchId?: string; legalEntityId?: string } = {},
  ) {
    if (filters.fromDate && !isIsoDateString(filters.fromDate)) {
      throw new BadRequestException('fromDate must be YYYY-MM-DD.');
    }
    if (filters.toDate && !isIsoDateString(filters.toDate)) {
      throw new BadRequestException('toDate must be YYYY-MM-DD.');
    }

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.reports.read']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      if (scope.mode === 'RESTRICTED' && filters.branchId && !scope.allowedBranchIds.has(filters.branchId)) {
        throw new ForbiddenException('You are not authorized to view reports for this branch.');
      }
      const settings = await this.finance.ensureSettingsRow(tx, actor);

      let periodRange: { startDate: string; endDate: string; code: string } | null = null;
      if (filters.periodId) {
        const [p] = await tx
          .select()
          .from(this.t.accountingPeriods)
          .where(
            and(
              eq(this.t.accountingPeriods.id, filters.periodId),
              eq(this.t.accountingPeriods.installationId, actor.installationId),
              eq(this.t.accountingPeriods.companyId, actor.companyId),
            ),
          )
          .limit(1);
        if (!p) throw new NotFoundException('Accounting period not found.');
        periodRange = { startDate: p.startDate, endDate: p.endDate, code: p.code };
      }

      const accounts = await tx
        .select()
        .from(this.t.ledgerAccounts)
        .where(
          and(
            eq(this.t.ledgerAccounts.installationId, actor.installationId),
            eq(this.t.ledgerAccounts.companyId, actor.companyId),
          ),
        )
        .orderBy(asc(this.t.ledgerAccounts.code));

      const postedRows = await tx
        .select({
          accountId: this.t.journalLines.accountId,
          debitMinor: this.t.journalLines.debitMinor,
          creditMinor: this.t.journalLines.creditMinor,
          entryDate: this.t.journalEntries.entryDate,
          entryPeriodId: this.t.journalEntries.periodId,
          lineBranchId: this.t.journalLines.branchId,
          entryBranchId: this.t.journalEntries.branchId,
          lineLegalEntityId: this.t.journalLines.legalEntityId,
          entryLegalEntityId: this.t.journalEntries.legalEntityId,
        })
        .from(this.t.journalLines)
        .innerJoin(
          this.t.journalEntries,
          and(
            eq(this.t.journalEntries.id, this.t.journalLines.journalEntryId),
            eq(this.t.journalEntries.installationId, this.t.journalLines.installationId),
            eq(this.t.journalEntries.companyId, this.t.journalLines.companyId),
          ),
        )
        .where(
          and(
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
            inArray(this.t.journalEntries.status, ['POSTED', 'REVERSED']),
          ),
        );

      const totalsByAccount = new Map<string, { debitMinor: number; creditMinor: number }>();
      for (const row of postedRows) {
        if (periodRange && (row.entryDate < periodRange.startDate || row.entryDate > periodRange.endDate)) continue;
        if (filters.fromDate && row.entryDate < filters.fromDate) continue;
        if (filters.toDate && row.entryDate > filters.toDate) continue;
        const effectiveBranch = row.lineBranchId ?? row.entryBranchId;
        const effectiveEntity = row.lineLegalEntityId ?? row.entryLegalEntityId;
        if (scope.mode === 'RESTRICTED' && (!effectiveBranch || !scope.allowedBranchIds.has(effectiveBranch))) continue;
        if (filters.branchId && effectiveBranch !== filters.branchId) continue;
        if (filters.legalEntityId && effectiveEntity !== filters.legalEntityId) continue;

        const curr = totalsByAccount.get(row.accountId) ?? { debitMinor: 0, creditMinor: 0 };
        curr.debitMinor += Number(row.debitMinor);
        curr.creditMinor += Number(row.creditMinor);
        totalsByAccount.set(row.accountId, curr);
      }

      let grandDebitMinor = 0;
      let grandCreditMinor = 0;
      const lines = accounts
        .map((acc: any) => {
          const agg = totalsByAccount.get(acc.id) ?? { debitMinor: 0, creditMinor: 0 };
          grandDebitMinor += agg.debitMinor;
          grandCreditMinor += agg.creditMinor;
          const netDebitMinor = Math.max(agg.debitMinor - agg.creditMinor, 0);
          const netCreditMinor = Math.max(agg.creditMinor - agg.debitMinor, 0);
          const signedBalanceMinor =
            acc.normalBalance === 'DEBIT'
              ? agg.debitMinor - agg.creditMinor
              : agg.creditMinor - agg.debitMinor;
          return {
            accountId: acc.id,
            code: acc.code,
            name: acc.name,
            accountType: acc.accountType,
            normalBalance: acc.normalBalance,
            debitMinor: agg.debitMinor,
            creditMinor: agg.creditMinor,
            netDebitMinor,
            netCreditMinor,
            signedBalanceMinor,
          };
        })
        .filter((item: any) => item.debitMinor !== 0 || item.creditMinor !== 0);

      return {
        currencyCode: settings.baseCurrency,
        decimalPlaces: settings.decimalPlaces,
        filters: {
          fromDate: filters.fromDate ?? periodRange?.startDate ?? null,
          toDate: filters.toDate ?? periodRange?.endDate ?? null,
          periodCode: periodRange?.code ?? null,
        },
        totalDebitMinor: grandDebitMinor,
        totalCreditMinor: grandCreditMinor,
        balanced: grandDebitMinor === grandCreditMinor,
        accounts: lines,
      };
    });
  }

  async getAccountLedger(
    actor: AuthenticatedSession,
    accountId: string,
    filters: { fromDate?: string; toDate?: string; periodId?: string; branchId?: string; legalEntityId?: string } = {},
  ) {
    if (filters.fromDate && !isIsoDateString(filters.fromDate)) {
      throw new BadRequestException('fromDate must be YYYY-MM-DD.');
    }
    if (filters.toDate && !isIsoDateString(filters.toDate)) {
      throw new BadRequestException('toDate must be YYYY-MM-DD.');
    }

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.reports.read']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      if (scope.mode === 'RESTRICTED' && filters.branchId && !scope.allowedBranchIds.has(filters.branchId)) {
        throw new ForbiddenException('You are not authorized to view account statements for this branch.');
      }
      const settings = await this.finance.ensureSettingsRow(tx, actor);
      const account = await this.assertAccountInCompany(tx, actor, accountId, 'Account');

      let periodRange: { startDate: string; endDate: string; code: string } | null = null;
      if (filters.periodId) {
        const [p] = await tx
          .select()
          .from(this.t.accountingPeriods)
          .where(
            and(
              eq(this.t.accountingPeriods.id, filters.periodId),
              eq(this.t.accountingPeriods.installationId, actor.installationId),
              eq(this.t.accountingPeriods.companyId, actor.companyId),
            ),
          )
          .limit(1);
        if (!p) throw new NotFoundException('Accounting period not found.');
        periodRange = { startDate: p.startDate, endDate: p.endDate, code: p.code };
      }

      const effectiveFrom = filters.fromDate ?? periodRange?.startDate ?? null;
      const effectiveTo = filters.toDate ?? periodRange?.endDate ?? null;

      const rows = await tx
        .select({
          lineId: this.t.journalLines.id,
          journalEntryId: this.t.journalEntries.id,
          journalNumber: this.t.journalEntries.journalNumber,
          entryDate: this.t.journalEntries.entryDate,
          entryDescription: this.t.journalEntries.description,
          lineDescription: this.t.journalLines.description,
          reference: this.t.journalEntries.reference,
          status: this.t.journalEntries.status,
          debitMinor: this.t.journalLines.debitMinor,
          creditMinor: this.t.journalLines.creditMinor,
          lineNumber: this.t.journalLines.lineNumber,
          lineBranchId: this.t.journalLines.branchId,
          entryBranchId: this.t.journalEntries.branchId,
          lineLegalEntityId: this.t.journalLines.legalEntityId,
          entryLegalEntityId: this.t.journalEntries.legalEntityId,
        })
        .from(this.t.journalLines)
        .innerJoin(
          this.t.journalEntries,
          and(
            eq(this.t.journalEntries.id, this.t.journalLines.journalEntryId),
            eq(this.t.journalEntries.installationId, this.t.journalLines.installationId),
            eq(this.t.journalEntries.companyId, this.t.journalLines.companyId),
          ),
        )
        .where(
          and(
            eq(this.t.journalLines.installationId, actor.installationId),
            eq(this.t.journalLines.companyId, actor.companyId),
            eq(this.t.journalLines.accountId, accountId),
            inArray(this.t.journalEntries.status, ['POSTED', 'REVERSED']),
          ),
        )
        .orderBy(asc(this.t.journalEntries.entryDate), asc(this.t.journalEntries.journalNumber), asc(this.t.journalLines.lineNumber));

      let openingBalanceMinor = 0;
      let runningBalanceMinor = 0;
      const movements: any[] = [];

      for (const row of rows) {
        const effectiveBranch = row.lineBranchId ?? row.entryBranchId;
        const effectiveEntity = row.lineLegalEntityId ?? row.entryLegalEntityId;
        if (scope.mode === 'RESTRICTED' && (!effectiveBranch || !scope.allowedBranchIds.has(effectiveBranch))) continue;
        if (filters.branchId && effectiveBranch !== filters.branchId) continue;
        if (filters.legalEntityId && effectiveEntity !== filters.legalEntityId) continue;

        const delta =
          account.normalBalance === 'DEBIT'
            ? Number(row.debitMinor) - Number(row.creditMinor)
            : Number(row.creditMinor) - Number(row.debitMinor);

        if (effectiveFrom && row.entryDate < effectiveFrom) {
          openingBalanceMinor += delta;
          runningBalanceMinor += delta;
          continue;
        }
        if (effectiveTo && row.entryDate > effectiveTo) continue;

        runningBalanceMinor += delta;
        movements.push({
          ...row,
          runningBalanceMinor,
        });
      }

      return {
        currencyCode: settings.baseCurrency,
        decimalPlaces: settings.decimalPlaces,
        filters: {
          fromDate: effectiveFrom,
          toDate: effectiveTo,
          periodCode: periodRange?.code ?? null,
        },
        account,
        openingBalanceMinor,
        closingBalanceMinor: runningBalanceMinor,
        movements,
      };
    });
  }

  async getMonthlyTrends(
    actor: AuthenticatedSession,
    filters: { year?: number; branchId?: string; legalEntityId?: string } = {},
  ) {
    const year =
      Number.isInteger(filters.year) && (filters.year as number) >= 2000 && (filters.year as number) <= 2100
        ? (filters.year as number)
        : new Date().getFullYear();

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.reports.read']);
      const scope = await this.resolveActorBranchScope(tx, actor);
      if (scope.mode === 'RESTRICTED' && filters.branchId && !scope.allowedBranchIds.has(filters.branchId)) {
        throw new ForbiddenException('You are not authorized to view trends for this branch.');
      }
      const settings = await this.finance.ensureSettingsRow(tx, actor);

      const rows = await tx
        .select({
          accountType: this.t.ledgerAccounts.accountType,
          normalBalance: this.t.ledgerAccounts.normalBalance,
          debitMinor: this.t.journalLines.debitMinor,
          creditMinor: this.t.journalLines.creditMinor,
          entryDate: this.t.journalEntries.entryDate,
          lineBranchId: this.t.journalLines.branchId,
          entryBranchId: this.t.journalEntries.branchId,
          lineLegalEntityId: this.t.journalLines.legalEntityId,
          entryLegalEntityId: this.t.journalEntries.legalEntityId,
        })
        .from(this.t.journalLines)
        .innerJoin(
          this.t.journalEntries,
          and(
            eq(this.t.journalEntries.id, this.t.journalLines.journalEntryId),
            eq(this.t.journalEntries.installationId, this.t.journalLines.installationId),
            eq(this.t.journalEntries.companyId, this.t.journalLines.companyId),
          ),
        )
        .innerJoin(
          this.t.ledgerAccounts,
          and(
            eq(this.t.ledgerAccounts.id, this.t.journalLines.accountId),
            eq(this.t.ledgerAccounts.installationId, this.t.journalLines.installationId),
            eq(this.t.ledgerAccounts.companyId, this.t.journalLines.companyId),
          ),
        )
        .where(
          and(
            eq(this.t.journalEntries.installationId, actor.installationId),
            eq(this.t.journalEntries.companyId, actor.companyId),
            inArray(this.t.journalEntries.status, ['POSTED', 'REVERSED']),
            inArray(this.t.ledgerAccounts.accountType, ['REVENUE', 'EXPENSE']),
          ),
        );

      const yearPrefix = `${year}-`;
      const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const buckets = labels.map((label, idx) => ({
        month: `${year}-${String(idx + 1).padStart(2, '0')}`,
        label,
        revenueMinor: 0,
        expenseMinor: 0,
        netIncomeMinor: 0,
      }));

      for (const row of rows) {
        if (!row.entryDate?.startsWith(yearPrefix)) continue;
        const effectiveBranch = row.lineBranchId ?? row.entryBranchId;
        const effectiveEntity = row.lineLegalEntityId ?? row.entryLegalEntityId;
        if (scope.mode === 'RESTRICTED' && (!effectiveBranch || !scope.allowedBranchIds.has(effectiveBranch))) continue;
        if (filters.branchId && effectiveBranch !== filters.branchId) continue;
        if (filters.legalEntityId && effectiveEntity !== filters.legalEntityId) continue;

        const monthNum = Number(row.entryDate.slice(5, 7));
        if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) continue;
        const bucket = buckets[monthNum - 1];
        const signed =
          row.normalBalance === 'DEBIT'
            ? Number(row.debitMinor) - Number(row.creditMinor)
            : Number(row.creditMinor) - Number(row.debitMinor);

        if (row.accountType === 'REVENUE') bucket.revenueMinor += signed;
        if (row.accountType === 'EXPENSE') bucket.expenseMinor += signed;
        bucket.netIncomeMinor = bucket.revenueMinor - bucket.expenseMinor;
      }

      return {
        year,
        currencyCode: settings.baseCurrency,
        decimalPlaces: settings.decimalPlaces,
        months: buckets,
      };
    });
  }

  async getFinancialStatements(
    actor: AuthenticatedSession,
    filters: { fromDate?: string; toDate?: string; branchId?: string; legalEntityId?: string; periodId?: string } = {},
  ) {
    const tb = await this.getTrialBalance(actor, filters);
    const revenueAccounts = tb.accounts.filter((a: any) => a.accountType === 'REVENUE');
    const expenseAccounts = tb.accounts.filter((a: any) => a.accountType === 'EXPENSE');
    const assetAccounts = tb.accounts.filter((a: any) => a.accountType === 'ASSET');
    const liabilityAccounts = tb.accounts.filter((a: any) => a.accountType === 'LIABILITY');
    const equityAccounts = tb.accounts.filter((a: any) => a.accountType === 'EQUITY');

    const totalRevenueMinor = revenueAccounts.reduce((s: number, a: any) => s + a.signedBalanceMinor, 0);
    const totalExpenseMinor = expenseAccounts.reduce((s: number, a: any) => s + a.signedBalanceMinor, 0);
    const netIncomeMinor = totalRevenueMinor - totalExpenseMinor;

    const totalAssetsMinor = assetAccounts.reduce((s: number, a: any) => s + a.signedBalanceMinor, 0);
    const totalLiabilitiesMinor = liabilityAccounts.reduce((s: number, a: any) => s + a.signedBalanceMinor, 0);
    const totalEquityMinor = equityAccounts.reduce((s: number, a: any) => s + a.signedBalanceMinor, 0);

    return {
      currencyCode: tb.currencyCode,
      decimalPlaces: tb.decimalPlaces,
      filters: tb.filters,
      incomeStatement: {
        totalRevenueMinor,
        totalExpenseMinor,
        netIncomeMinor,
        revenue: revenueAccounts,
        expenses: expenseAccounts,
      },
      balanceSheet: {
        totalAssetsMinor,
        totalLiabilitiesMinor,
        totalEquityMinor,
        currentPeriodNetIncomeMinor: netIncomeMinor,
        totalLiabilitiesAndEquityMinor: totalLiabilitiesMinor + totalEquityMinor + netIncomeMinor,
        balanced: totalAssetsMinor === totalLiabilitiesMinor + totalEquityMinor + netIncomeMinor,
        assets: assetAccounts,
        liabilities: liabilityAccounts,
        equity: equityAccounts,
      },
    };
  }

  // ============================================================================
  // Internal Validators & Helpers
  // ============================================================================

  private async resolveActorBranchScope(tx: any, actor: AuthenticatedSession): Promise<ActorBranchScope> {
    const [membership] = await tx
      .select({
        id: this.t.memberships.id,
        branchScopeMode: this.t.memberships.branchScopeMode,
      })
      .from(this.t.memberships)
      .where(
        and(
          eq(this.t.memberships.installationId, actor.installationId),
          eq(this.t.memberships.companyId, actor.companyId),
          eq(this.t.memberships.userId, actor.userId),
        ),
      )
      .limit(1);

    if (!membership || membership.branchScopeMode !== 'RESTRICTED') {
      return { mode: 'ALL', allowedBranchIds: new Set() };
    }

    const scopeRows = await tx
      .select({ branchId: this.t.membershipBranchScopes.branchId })
      .from(this.t.membershipBranchScopes)
      .where(
        and(
          eq(this.t.membershipBranchScopes.installationId, actor.installationId),
          eq(this.t.membershipBranchScopes.companyId, actor.companyId),
          eq(this.t.membershipBranchScopes.membershipId, membership.id),
        ),
      );

    return {
      mode: 'RESTRICTED',
      allowedBranchIds: new Set<string>(scopeRows.map((row: any) => row.branchId)),
    };
  }

  private assertBranchAllowed(scope: ActorBranchScope, branchId: string | null, message: string): void {
    if (scope.mode === 'ALL') return;
    if (!branchId || !scope.allowedBranchIds.has(branchId)) {
      throw new ForbiddenException(message);
    }
  }

  private assertLoadedJournalBranchAccess(scope: ActorBranchScope, fullJournal: any): void {
    if (scope.mode === 'ALL') return;
    const lines: any[] = Array.isArray(fullJournal.lines) ? fullJournal.lines : [];
    if (!lines.length) {
      this.assertBranchAllowed(
        scope,
        fullJournal.branchId ?? null,
        'You are not authorized to access journals for this branch.',
      );
      return;
    }
    for (const line of lines) {
      const effectiveBranch = line.branchId ?? fullJournal.branchId ?? null;
      this.assertBranchAllowed(
        scope,
        effectiveBranch,
        'You are not authorized to access journals for this branch.',
      );
    }
  }

  private async assertJournalBranchAccess(
    tx: any,
    actor: AuthenticatedSession,
    scope: ActorBranchScope,
    entry: any,
  ): Promise<void> {
    if (scope.mode === 'ALL') return;
    const lines = await tx
      .select({ branchId: this.t.journalLines.branchId })
      .from(this.t.journalLines)
      .where(
        and(
          eq(this.t.journalLines.installationId, actor.installationId),
          eq(this.t.journalLines.companyId, actor.companyId),
          eq(this.t.journalLines.journalEntryId, entry.id),
        ),
      );
    this.assertLoadedJournalBranchAccess(scope, { ...entry, lines });
  }

  private async validateAndNormalizeLines(tx: any, actor: AuthenticatedSession, rawLines: JournalLineInput[]) {
    if (!Array.isArray(rawLines) || rawLines.length < 2 || rawLines.length > 200) {
      throw new BadRequestException('A journal entry must contain between 2 and 200 lines.');
    }

    const accountIds = Array.from(new Set(rawLines.map((l) => l.accountId).filter(Boolean)));
    if (!accountIds.length) {
      throw new BadRequestException('Every journal line must specify an accountId.');
    }

    const accountRows = await tx
      .select()
      .from(this.t.ledgerAccounts)
      .where(
        and(
          eq(this.t.ledgerAccounts.installationId, actor.installationId),
          eq(this.t.ledgerAccounts.companyId, actor.companyId),
          inArray(this.t.ledgerAccounts.id, accountIds),
        ),
      );
    const accountMap = new Map<string, any>(accountRows.map((a: any) => [a.id, a]));

    let totalDebitMinor = 0;
    let totalCreditMinor = 0;
    const normalizedLines: Array<{
      accountId: string;
      legalEntityId: string | null;
      branchId: string | null;
      description: string | null;
      debitMinor: number;
      creditMinor: number;
    }> = [];

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      const account = accountMap.get(line.accountId);
      if (!account) {
        throw new BadRequestException(`Line ${i + 1}: account does not belong to the active company.`);
      }
      if (!account.isActive) {
        throw new ConflictException(`Line ${i + 1}: account ${account.code} is inactive.`);
      }
      if (!account.allowPosting) {
        throw new ConflictException(`Line ${i + 1}: header account ${account.code} does not allow direct posting.`);
      }

      const debitMinor = Number(line.debitMinor ?? 0);
      const creditMinor = Number(line.creditMinor ?? 0);
      if (
        !Number.isSafeInteger(debitMinor) ||
        !Number.isSafeInteger(creditMinor) ||
        debitMinor < 0 ||
        creditMinor < 0 ||
        debitMinor > MAX_MINOR_UNITS ||
        creditMinor > MAX_MINOR_UNITS
      ) {
        throw new BadRequestException(`Line ${i + 1}: debitMinor and creditMinor must be safe non-negative integers.`);
      }
      if ((debitMinor > 0 && creditMinor > 0) || (debitMinor === 0 && creditMinor === 0)) {
        throw new BadRequestException(`Line ${i + 1}: specify either a positive debitMinor or a positive creditMinor, not both.`);
      }

      await this.assertOrgReferences(tx, actor, line.legalEntityId ?? null, line.branchId ?? null);

      totalDebitMinor += debitMinor;
      totalCreditMinor += creditMinor;
      normalizedLines.push({
        accountId: account.id,
        legalEntityId: line.legalEntityId ?? null,
        branchId: line.branchId ?? null,
        description:
          line.description !== undefined && line.description !== null
            ? line.description.trim().slice(0, 300) || null
            : null,
        debitMinor,
        creditMinor,
      });
    }

    if (totalDebitMinor === 0 || totalDebitMinor !== totalCreditMinor) {
      throw new BadRequestException(
        `Journal entry does not balance: debits (${totalDebitMinor}) must equal credits (${totalCreditMinor}) and be greater than zero.`,
      );
    }

    return { lines: normalizedLines, totalDebitMinor, totalCreditMinor };
  }

  private async assertEntryReadyForWorkflow(tx: any, actor: AuthenticatedSession, entry: any) {
    const lines = await tx
      .select()
      .from(this.t.journalLines)
      .where(
        and(
          eq(this.t.journalLines.installationId, actor.installationId),
          eq(this.t.journalLines.companyId, actor.companyId),
          eq(this.t.journalLines.journalEntryId, entry.id),
        ),
      )
      .orderBy(asc(this.t.journalLines.lineNumber));

    await this.validateAndNormalizeLines(tx, actor, lines);
  }

  private async assertAccountInCompany(tx: any, actor: AuthenticatedSession, accountId: string, label: string) {
    const [account] = await tx
      .select()
      .from(this.t.ledgerAccounts)
      .where(
        and(
          eq(this.t.ledgerAccounts.id, accountId),
          eq(this.t.ledgerAccounts.installationId, actor.installationId),
          eq(this.t.ledgerAccounts.companyId, actor.companyId),
        ),
      )
      .limit(1);
    if (!account) throw new NotFoundException(`${label} not found.`);
    return account;
  }

  private async assertNoParentCycle(tx: any, actor: AuthenticatedSession, accountId: string, parentId: string) {
    let cursor: string | null = parentId;
    const seen = new Set<string>([accountId]);
    for (let depth = 0; depth < 25 && cursor; depth++) {
      if (seen.has(cursor)) {
        throw new BadRequestException('Parent account assignment would create a circular hierarchy.');
      }
      seen.add(cursor);
      const parent = await this.assertAccountInCompany(tx, actor, cursor, 'Parent account');
      cursor = parent.parentAccountId ?? null;
    }
  }

  private async assertOrgReferences(
    tx: any,
    actor: AuthenticatedSession,
    legalEntityId: string | null,
    branchId: string | null,
  ) {
    if (legalEntityId) {
      const [le] = await tx
        .select({ id: this.t.legalEntities.id })
        .from(this.t.legalEntities)
        .where(
          and(
            eq(this.t.legalEntities.id, legalEntityId),
            eq(this.t.legalEntities.installationId, actor.installationId),
            eq(this.t.legalEntities.companyId, actor.companyId),
          ),
        )
        .limit(1);
      if (!le) throw new BadRequestException('Referenced legalEntityId does not belong to the active company.');
    }
    if (branchId) {
      const [br] = await tx
        .select({ id: this.t.branches.id })
        .from(this.t.branches)
        .where(
          and(
            eq(this.t.branches.id, branchId),
            eq(this.t.branches.installationId, actor.installationId),
            eq(this.t.branches.companyId, actor.companyId),
          ),
        )
        .limit(1);
      if (!br) throw new BadRequestException('Referenced branchId does not belong to the active company.');
    }
  }

  private async assertJournalInCompany(tx: any, actor: AuthenticatedSession, journalId: string) {
    const [entry] = await tx
      .select()
      .from(this.t.journalEntries)
      .where(
        and(
          eq(this.t.journalEntries.id, journalId),
          eq(this.t.journalEntries.installationId, actor.installationId),
          eq(this.t.journalEntries.companyId, actor.companyId),
        ),
      )
      .limit(1);
    if (!entry) throw new NotFoundException('Journal entry not found.');
    return entry;
  }

  private async loadFullJournal(tx: any, actor: AuthenticatedSession, journalId: string) {
    const entry = await this.assertJournalInCompany(tx, actor, journalId);
    const lineRows = await tx
      .select({
        line: this.t.journalLines,
        accountCode: this.t.ledgerAccounts.code,
        accountName: this.t.ledgerAccounts.name,
        accountType: this.t.ledgerAccounts.accountType,
      })
      .from(this.t.journalLines)
      .innerJoin(
        this.t.ledgerAccounts,
        and(
          eq(this.t.ledgerAccounts.id, this.t.journalLines.accountId),
          eq(this.t.ledgerAccounts.installationId, this.t.journalLines.installationId),
          eq(this.t.ledgerAccounts.companyId, this.t.journalLines.companyId),
        ),
      )
      .where(
        and(
          eq(this.t.journalLines.installationId, actor.installationId),
          eq(this.t.journalLines.companyId, actor.companyId),
          eq(this.t.journalLines.journalEntryId, journalId),
        ),
      )
      .orderBy(asc(this.t.journalLines.lineNumber));

    const lines = lineRows.map((row: any) => ({
      ...row.line,
      accountCode: row.accountCode,
      accountName: row.accountName,
      accountType: row.accountType,
    }));
    const totalDebitMinor = lines.reduce((sum: number, l: any) => sum + Number(l.debitMinor), 0);
    const totalCreditMinor = lines.reduce((sum: number, l: any) => sum + Number(l.creditMinor), 0);

    return {
      ...entry,
      totalDebitMinor,
      totalCreditMinor,
      lines,
    };
  }

  private async attachLineTotals(tx: any, actor: AuthenticatedSession, entries: any[]) {
    if (!entries.length) return [];
    const ids = entries.map((e) => e.id);
    const lineRows = await tx
      .select({
        journalEntryId: this.t.journalLines.journalEntryId,
        debitMinor: this.t.journalLines.debitMinor,
        creditMinor: this.t.journalLines.creditMinor,
      })
      .from(this.t.journalLines)
      .where(
        and(
          eq(this.t.journalLines.installationId, actor.installationId),
          eq(this.t.journalLines.companyId, actor.companyId),
          inArray(this.t.journalLines.journalEntryId, ids),
        ),
      );

    const aggMap = new Map<string, { totalDebitMinor: number; totalCreditMinor: number; lineCount: number }>();
    for (const row of lineRows) {
      const curr = aggMap.get(row.journalEntryId) ?? { totalDebitMinor: 0, totalCreditMinor: 0, lineCount: 0 };
      curr.totalDebitMinor += Number(row.debitMinor);
      curr.totalCreditMinor += Number(row.creditMinor);
      curr.lineCount += 1;
      aggMap.set(row.journalEntryId, curr);
    }

    return entries.map((entry) => {
      const agg = aggMap.get(entry.id) ?? { totalDebitMinor: 0, totalCreditMinor: 0, lineCount: 0 };
      return { ...entry, ...agg };
    });
  }

  private async findPeriodForDate(tx: any, actor: AuthenticatedSession, date: string) {
    const periods = await tx
      .select()
      .from(this.t.accountingPeriods)
      .where(
        and(
          eq(this.t.accountingPeriods.installationId, actor.installationId),
          eq(this.t.accountingPeriods.companyId, actor.companyId),
        ),
      );
    return periods.find((p: any) => p.startDate <= date && date <= p.endDate) ?? null;
  }

  private async requireOpenPeriodForDate(tx: any, actor: AuthenticatedSession, date: string) {
    const period = await this.findPeriodForDate(tx, actor, date);
    if (!period) {
      throw new ConflictException(`No accounting period covers entry date ${date}. Create or generate periods first.`);
    }
    if (period.status !== 'OPEN') {
      throw new ConflictException(
        `Accounting period ${period.code} (${period.startDate}..${period.endDate}) is ${period.status}; posting requires an OPEN period.`,
      );
    }
    return period;
  }

  private async allocateJournalNumber(tx: any, actor: AuthenticatedSession, fiscalYear: number): Promise<string> {
    const settings = await this.finance.ensureSettingsRow(tx, actor);
    const [updated] = await tx
      .update(this.t.financeSettings)
      .set({
        nextJournalNumber: sql`${this.t.financeSettings.nextJournalNumber} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(this.t.financeSettings.id, settings.id),
          eq(this.t.financeSettings.installationId, actor.installationId),
          eq(this.t.financeSettings.companyId, actor.companyId),
        ),
      )
      .returning({ nextJournalNumber: this.t.financeSettings.nextJournalNumber });

    const assignedSeq = Number(updated.nextJournalNumber) - 1;
    return `JE-${fiscalYear}-${String(assignedSeq).padStart(6, '0')}`;
  }

  private async lockCompanyLedger(tx: any, companyId: string) {
    if (this.database.dialect === 'postgresql') {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`ledger:${companyId}`}))`);
    }
  }

  private normalizeAccountCode(code: string): string {
    const trimmed = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(trimmed)) {
      throw new BadRequestException('Account code must be 1–40 characters (letters, numbers, dot, underscore, hyphen).');
    }
    return trimmed;
  }

  private normalizeAccountType(value: string): AccountType {
    const upper = typeof value === 'string' ? value.trim().toUpperCase() : '';
    if (!ACCOUNT_TYPES.includes(upper as AccountType)) {
      throw new BadRequestException(`accountType must be one of: ${ACCOUNT_TYPES.join(', ')}.`);
    }
    return upper as AccountType;
  }

  private normalizeNormalBalance(value: string): NormalBalance {
    const upper = typeof value === 'string' ? value.trim().toUpperCase() : '';
    if (upper !== 'DEBIT' && upper !== 'CREDIT') {
      throw new BadRequestException('normalBalance must be DEBIT or CREDIT.');
    }
    return upper as NormalBalance;
  }

  private defaultNormalBalance(accountType: AccountType): NormalBalance {
    return accountType === 'ASSET' || accountType === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
  }

  private normalizeCurrencyCode(value: string): string {
    const upper = typeof value === 'string' ? value.trim().toUpperCase() : '';
    if (!/^[A-Z]{3}$/.test(upper)) {
      throw new BadRequestException('currencyCode must be a 3-letter uppercase ISO currency code.');
    }
    return upper;
  }

  private normalizeText(value: string, label: string, max: number): string {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (!trimmed || trimmed.length > max) {
      throw new BadRequestException(`${label} must contain 1–${max} characters.`);
    }
    return trimmed;
  }
}
