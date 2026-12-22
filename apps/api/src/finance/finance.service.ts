import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { AuthenticatedSession } from '../auth/auth.service';
import {
  isIsoDateString,
  requireAnyPermission,
  throwIfUniqueConflict,
  writeCompanyAudit,
} from '../common/tenant-rbac';
import { DatabaseService } from '../database/database.service';

export type AccountingPeriodStatus = 'OPEN' | 'CLOSED' | 'LOCKED';

export interface UpdateFinanceSettingsInput {
  baseCurrency?: string;
  decimalPlaces?: number;
  fiscalYearStartMonth?: number;
  requireJournalApproval?: boolean;
}

export interface CreatePeriodInput {
  fiscalYear: number;
  periodNumber: number;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
}

@Injectable()
export class FinanceService {
  constructor(private readonly database: DatabaseService) {}
  private get t(): any {
    return this.database.schema;
  }

  async getSettings(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, [
        'finance.settings.manage',
        'ledger.accounts.read',
        'ledger.journals.read',
        'ledger.periods.manage',
        'ledger.reports.read',
      ]);
      return this.ensureSettingsRow(tx, actor);
    });
  }

  async updateSettings(actor: AuthenticatedSession, input: UpdateFinanceSettingsInput) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['finance.settings.manage']);
      const current = await this.ensureSettingsRow(tx, actor);
      const next: Record<string, unknown> = { updatedAt: new Date() };

      if (input.baseCurrency !== undefined) {
        const currency = typeof input.baseCurrency === 'string' ? input.baseCurrency.trim().toUpperCase() : '';
        if (!/^[A-Z]{3}$/.test(currency)) {
          throw new BadRequestException('baseCurrency must be a 3-letter uppercase ISO currency code (e.g. SAR, USD).');
        }
        next.baseCurrency = currency;
      }
      if (input.decimalPlaces !== undefined) {
        if (!Number.isInteger(input.decimalPlaces) || input.decimalPlaces < 0 || input.decimalPlaces > 4) {
          throw new BadRequestException('decimalPlaces must be an integer between 0 and 4.');
        }
        next.decimalPlaces = input.decimalPlaces;
      }
      if (input.fiscalYearStartMonth !== undefined) {
        if (!Number.isInteger(input.fiscalYearStartMonth) || input.fiscalYearStartMonth < 1 || input.fiscalYearStartMonth > 12) {
          throw new BadRequestException('fiscalYearStartMonth must be an integer between 1 and 12.');
        }
        next.fiscalYearStartMonth = input.fiscalYearStartMonth;
      }
      if (input.requireJournalApproval !== undefined) {
        next.requireJournalApproval = Boolean(input.requireJournalApproval);
      }

      if (Object.keys(next).length === 1) {
        throw new BadRequestException('Provide at least one finance setting field to update.');
      }

      const [updated] = await tx
        .update(this.t.financeSettings)
        .set(next)
        .where(
          and(
            eq(this.t.financeSettings.id, current.id),
            eq(this.t.financeSettings.installationId, actor.installationId),
            eq(this.t.financeSettings.companyId, actor.companyId),
          ),
        )
        .returning();

      await writeCompanyAudit(tx, this.t, actor, 'finance.settings.updated', {
        baseCurrency: updated.baseCurrency,
        decimalPlaces: updated.decimalPlaces,
        fiscalYearStartMonth: updated.fiscalYearStartMonth,
        requireJournalApproval: updated.requireJournalApproval,
      });

      return updated;
    });
  }

  async listPeriods(actor: AuthenticatedSession, filters: { fiscalYear?: number; status?: string } = {}) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, [
        'ledger.periods.manage',
        'ledger.journals.read',
        'ledger.accounts.read',
        'ledger.reports.read',
      ]);

      const conditions: any[] = [
        eq(this.t.accountingPeriods.installationId, actor.installationId),
        eq(this.t.accountingPeriods.companyId, actor.companyId),
      ];
      if (filters.fiscalYear !== undefined) {
        if (!Number.isInteger(filters.fiscalYear) || filters.fiscalYear < 1900 || filters.fiscalYear > 2200) {
          throw new BadRequestException('Invalid fiscalYear filter.');
        }
        conditions.push(eq(this.t.accountingPeriods.fiscalYear, filters.fiscalYear));
      }
      if (filters.status !== undefined) {
        const normalized = filters.status.trim().toUpperCase();
        if (!['OPEN', 'CLOSED', 'LOCKED'].includes(normalized)) {
          throw new BadRequestException('Period status filter must be OPEN, CLOSED, or LOCKED.');
        }
        conditions.push(eq(this.t.accountingPeriods.status, normalized));
      }

      return tx
        .select()
        .from(this.t.accountingPeriods)
        .where(and(...conditions))
        .orderBy(asc(this.t.accountingPeriods.startDate), asc(this.t.accountingPeriods.periodNumber));
    });
  }

  async createPeriod(actor: AuthenticatedSession, input: CreatePeriodInput) {
    if (!Number.isInteger(input.fiscalYear) || input.fiscalYear < 1900 || input.fiscalYear > 2200) {
      throw new BadRequestException('fiscalYear must be between 1900 and 2200.');
    }
    if (!Number.isInteger(input.periodNumber) || input.periodNumber < 1 || input.periodNumber > 13) {
      throw new BadRequestException('periodNumber must be between 1 and 13.');
    }
    const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!/^[A-Z0-9][A-Z0-9._-]{0,19}$/.test(code)) {
      throw new BadRequestException('Period code must be 1–20 alphanumeric characters (dot, underscore, hyphen allowed).');
    }
    if (!name || name.length > 120) {
      throw new BadRequestException('Period name must contain 1–120 characters.');
    }
    if (!isIsoDateString(input.startDate) || !isIsoDateString(input.endDate) || input.startDate > input.endDate) {
      throw new BadRequestException('startDate and endDate must be valid YYYY-MM-DD dates with startDate <= endDate.');
    }

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.periods.manage']);
      const existing = await tx
        .select({
          id: this.t.accountingPeriods.id,
          code: this.t.accountingPeriods.code,
          startDate: this.t.accountingPeriods.startDate,
          endDate: this.t.accountingPeriods.endDate,
        })
        .from(this.t.accountingPeriods)
        .where(
          and(
            eq(this.t.accountingPeriods.installationId, actor.installationId),
            eq(this.t.accountingPeriods.companyId, actor.companyId),
          ),
        );

      const overlapping = existing.find(
        (p: any) => !(input.endDate < p.startDate || input.startDate > p.endDate),
      );
      if (overlapping) {
        throw new ConflictException(`Period dates overlap with existing accounting period ${overlapping.code}.`);
      }

      try {
        const [period] = await tx
          .insert(this.t.accountingPeriods)
          .values({
            installationId: actor.installationId,
            companyId: actor.companyId,
            fiscalYear: input.fiscalYear,
            periodNumber: input.periodNumber,
            code,
            name,
            startDate: input.startDate,
            endDate: input.endDate,
            status: 'OPEN',
          })
          .returning();

        await writeCompanyAudit(tx, this.t, actor, 'ledger.period.created', {
          periodId: period.id,
          code: period.code,
          fiscalYear: period.fiscalYear,
          periodNumber: period.periodNumber,
          startDate: period.startDate,
          endDate: period.endDate,
        });

        return period;
      } catch (error) {
        throwIfUniqueConflict(error, 'An accounting period with this code or fiscal year/number already exists.');
        throw error;
      }
    });
  }

  async generateFiscalYearPeriods(actor: AuthenticatedSession, fiscalYear: number) {
    if (!Number.isInteger(fiscalYear) || fiscalYear < 1900 || fiscalYear > 2200) {
      throw new BadRequestException('fiscalYear must be between 1900 and 2200.');
    }

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.periods.manage']);
      const settings = await this.ensureSettingsRow(tx, actor);
      const startMonth = Number(settings.fiscalYearStartMonth || 1);

      const existing = await tx
        .select({ id: this.t.accountingPeriods.id, fiscalYear: this.t.accountingPeriods.fiscalYear, startDate: this.t.accountingPeriods.startDate, endDate: this.t.accountingPeriods.endDate, code: this.t.accountingPeriods.code })
        .from(this.t.accountingPeriods)
        .where(
          and(
            eq(this.t.accountingPeriods.installationId, actor.installationId),
            eq(this.t.accountingPeriods.companyId, actor.companyId),
          ),
        );

      if (existing.some((p: any) => p.fiscalYear === fiscalYear)) {
        throw new ConflictException(`Accounting periods already exist for fiscal year ${fiscalYear}.`);
      }

      const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
      ];
      const rowsToInsert: any[] = [];
      for (let i = 0; i < 12; i++) {
        const totalMonth = startMonth - 1 + i;
        const year = fiscalYear + Math.floor(totalMonth / 12);
        const monthIndex = totalMonth % 12; // 0..11
        const monthNum = monthIndex + 1;
        const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
        const mm = String(monthNum).padStart(2, '0');
        const ddEnd = String(lastDay).padStart(2, '0');
        const startDate = `${year}-${mm}-01`;
        const endDate = `${year}-${mm}-${ddEnd}`;
        const periodNumber = i + 1;
        const code = `${fiscalYear}-P${String(periodNumber).padStart(2, '0')}`;
        const name = `${monthNames[monthIndex]} ${year}`;

        const overlapping = existing.find((p: any) => !(endDate < p.startDate || startDate > p.endDate));
        if (overlapping) {
          throw new ConflictException(`Generated period ${code} (${startDate}..${endDate}) overlaps existing period ${overlapping.code}.`);
        }

        rowsToInsert.push({
          installationId: actor.installationId,
          companyId: actor.companyId,
          fiscalYear,
          periodNumber,
          code,
          name,
          startDate,
          endDate,
          status: 'OPEN',
        });
      }

      const created = await tx.insert(this.t.accountingPeriods).values(rowsToInsert).returning();
      await writeCompanyAudit(tx, this.t, actor, 'ledger.periods.generated', {
        fiscalYear,
        startMonth,
        periodCount: created.length,
      });

      return created;
    });
  }

  async setPeriodStatus(actor: AuthenticatedSession, periodId: string, nextStatus: AccountingPeriodStatus) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['ledger.periods.manage']);
      const [period] = await tx
        .select()
        .from(this.t.accountingPeriods)
        .where(
          and(
            eq(this.t.accountingPeriods.id, periodId),
            eq(this.t.accountingPeriods.installationId, actor.installationId),
            eq(this.t.accountingPeriods.companyId, actor.companyId),
          ),
        )
        .limit(1);

      if (!period) throw new NotFoundException('Accounting period not found.');
      if (period.status === 'LOCKED' && nextStatus !== 'LOCKED') {
        throw new ConflictException('Locked accounting periods are permanently sealed and cannot be reopened or modified.');
      }
      if (period.status === nextStatus) {
        return period;
      }

      const now = new Date();
      const updateFields: Record<string, unknown> = { status: nextStatus };
      if (nextStatus === 'OPEN') {
        updateFields.closedAt = null;
        updateFields.closedByUserId = null;
      } else {
        updateFields.closedAt = period.closedAt ?? now;
        updateFields.closedByUserId = actor.userId;
      }

      const [updated] = await tx
        .update(this.t.accountingPeriods)
        .set(updateFields)
        .where(
          and(
            eq(this.t.accountingPeriods.id, periodId),
            eq(this.t.accountingPeriods.installationId, actor.installationId),
            eq(this.t.accountingPeriods.companyId, actor.companyId),
          ),
        )
        .returning();

      const action =
        nextStatus === 'CLOSED'
          ? 'ledger.period.closed'
          : nextStatus === 'LOCKED'
            ? 'ledger.period.locked'
            : 'ledger.period.reopened';
      await writeCompanyAudit(tx, this.t, actor, action, {
        periodId,
        code: updated.code,
        previousStatus: period.status,
        status: nextStatus,
      });

      return updated;
    });
  }

  async ensureSettingsRow(tx: any, actor: AuthenticatedSession) {
    const [existing] = await tx
      .select()
      .from(this.t.financeSettings)
      .where(
        and(
          eq(this.t.financeSettings.installationId, actor.installationId),
          eq(this.t.financeSettings.companyId, actor.companyId),
        ),
      )
      .limit(1);

    if (existing) return existing;

    await tx
      .insert(this.t.financeSettings)
      .values({
        installationId: actor.installationId,
        companyId: actor.companyId,
        baseCurrency: 'SAR',
        decimalPlaces: 2,
        fiscalYearStartMonth: 1,
        requireJournalApproval: true,
        nextJournalNumber: 1,
      })
      .onConflictDoNothing();

    const [row] = await tx
      .select()
      .from(this.t.financeSettings)
      .where(
        and(
          eq(this.t.financeSettings.installationId, actor.installationId),
          eq(this.t.financeSettings.companyId, actor.companyId),
        ),
      )
      .limit(1);

    return row;
  }
}
