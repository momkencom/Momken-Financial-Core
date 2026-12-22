import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { FinanceService } from './finance.service';

const installationId = '11111111-1111-4111-8111-111111111111';
const companyA = '22222222-2222-4222-8222-222222222222';
const companyB = '22222222-2222-4222-8222-222222222223';
const adminId = '33333333-3333-4333-8333-333333333333';
const actorA = { installationId, companyId: companyA, userId: adminId, username: 'admin', sessionId: 'sess-a' };
const actorB = { installationId, companyId: companyB, userId: adminId, username: 'admin', sessionId: 'sess-b' };

describe('FinanceService (Drizzle + SQLite integration)', () => {
  let db: DatabaseService;
  let service: FinanceService;
  const oldEnv = { nodeEnv: process.env.NODE_ENV, sqlitePath: process.env.MFC_SQLITE_PATH };

  beforeEach(async () => {
    process.env.NODE_ENV = 'development';
    process.env.MFC_SQLITE_PATH = ':memory:';
    db = new DatabaseService();
    await db.onModuleInit();
    service = new FinanceService(db);

    const t = db.schema as any;
    await db.db.insert(t.installations).values({ id: installationId, name: 'Test Installation' });
    await db.db.insert(t.companies).values([
      { id: companyA, installationId, code: 'A', name: 'Company A' },
      { id: companyB, installationId, code: 'B', name: 'Company B' },
    ]);
    await db.db.insert(t.users).values({ id: adminId, installationId, username: 'admin', normalizedUsername: 'ADMIN', isActive: true });
    const [mA] = await db.db.insert(t.memberships).values({ installationId, companyId: companyA, userId: adminId }).returning();
    await db.db.insert(t.roles).values({ id: '55555555-5555-4555-8555-555555555551', installationId, companyId: companyA, name: 'Administrator', isSystem: true });
    await db.db.insert(t.membershipRoles).values({ installationId, companyId: companyA, membershipId: mA.id, roleId: '55555555-5555-4555-8555-555555555551' });
    await db.db.insert(t.permissions).values([
      { code: 'finance.settings.manage', description: 'Manage finance settings', module: 'finance' },
      { code: 'ledger.periods.manage', description: 'Manage accounting periods', module: 'ledger' },
      { code: 'ledger.accounts.read', description: 'Read accounts', module: 'ledger' },
    ]);
    await db.db.insert(t.rolePermissions).values([
      { installationId, companyId: companyA, roleId: '55555555-5555-4555-8555-555555555551', permissionCode: 'finance.settings.manage' },
      { installationId, companyId: companyA, roleId: '55555555-5555-4555-8555-555555555551', permissionCode: 'ledger.periods.manage' },
      { installationId, companyId: companyA, roleId: '55555555-5555-4555-8555-555555555551', permissionCode: 'ledger.accounts.read' },
    ]);
  });

  afterEach(async () => {
    await db.onModuleDestroy();
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.sqlitePath === undefined) delete process.env.MFC_SQLITE_PATH; else process.env.MFC_SQLITE_PATH = oldEnv.sqlitePath;
  });

  it('initializes default company finance settings and updates currency and workflow policy with audit event', async () => {
    const initial = await service.getSettings(actorA);
    expect(initial.baseCurrency).toBe('SAR');
    expect(initial.decimalPlaces).toBe(2);
    expect(initial.requireJournalApproval).toBe(true);

    const updated = await service.updateSettings(actorA, {
      baseCurrency: 'usd',
      decimalPlaces: 2,
      fiscalYearStartMonth: 4,
      requireJournalApproval: false,
    });
    expect(updated.baseCurrency).toBe('USD');
    expect(updated.fiscalYearStartMonth).toBe(4);
    expect(updated.requireJournalApproval).toBe(false);

    await expect(service.updateSettings(actorA, { baseCurrency: 'US' })).rejects.toBeInstanceOf(BadRequestException);
    const events = await db.db.select().from((db.schema as any).auditEvents);
    expect(events.map((e: any) => e.action)).toContain('finance.settings.updated');
  });

  it('generates 12 monthly fiscal periods spanning fiscal start month and enforces period close/reopen/lock rules', async () => {
    await service.updateSettings(actorA, { fiscalYearStartMonth: 4 });
    const generated = await service.generateFiscalYearPeriods(actorA, 2026);
    expect(generated).toHaveLength(12);
    expect(generated[0].code).toBe('2026-P01');
    expect(generated[0].startDate).toBe('2026-04-01');
    expect(generated[11].endDate).toBe('2027-03-31');

    // Duplicate fiscal year generation blocked
    await expect(service.generateFiscalYearPeriods(actorA, 2026)).rejects.toBeInstanceOf(ConflictException);

    // Overlapping manual period blocked
    await expect(
      service.createPeriod(actorA, {
        fiscalYear: 2027,
        periodNumber: 1,
        code: 'OVERLAP',
        name: 'Overlap',
        startDate: '2027-03-15',
        endDate: '2027-04-15',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Close -> Reopen -> Lock -> Cannot reopen
    const closed = await service.setPeriodStatus(actorA, generated[0].id, 'CLOSED');
    expect(closed.status).toBe('CLOSED');
    const reopened = await service.setPeriodStatus(actorA, generated[0].id, 'OPEN');
    expect(reopened.status).toBe('OPEN');
    const locked = await service.setPeriodStatus(actorA, generated[0].id, 'LOCKED');
    expect(locked.status).toBe('LOCKED');
    await expect(service.setPeriodStatus(actorA, generated[0].id, 'OPEN')).rejects.toBeInstanceOf(ConflictException);
  });

  it('enforces RBAC permission checks and blocks cross-company access', async () => {
    await expect(service.getSettings(actorB)).rejects.toBeInstanceOf(ForbiddenException);
    const t = db.schema as any;
    await db.db.delete(t.rolePermissions).where(sql`${t.rolePermissions.permissionCode} = 'finance.settings.manage'`);
    await expect(service.updateSettings(actorA, { baseCurrency: 'EUR' })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
