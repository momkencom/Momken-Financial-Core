import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { FinanceService } from '../finance/finance.service';
import { LedgerService } from './ledger.service';

const installationId = '11111111-1111-4111-8111-111111111111';
const companyA = '22222222-2222-4222-8222-222222222222';
const companyB = '22222222-2222-4222-8222-222222222223';
const makerId = '33333333-3333-4333-8333-333333333331';
const checkerId = '33333333-3333-4333-8333-333333333332';

const maker = { installationId, companyId: companyA, userId: makerId, username: 'maker', sessionId: 's-maker' };
const checker = { installationId, companyId: companyA, userId: checkerId, username: 'checker', sessionId: 's-checker' };

describe('LedgerService (Drizzle + SQLite integration)', () => {
  let db: DatabaseService;
  let finance: FinanceService;
  let ledger: LedgerService;
  let companyBBranchId: string;
  const oldEnv = { nodeEnv: process.env.NODE_ENV, sqlitePath: process.env.MFC_SQLITE_PATH };

  beforeEach(async () => {
    process.env.NODE_ENV = 'development';
    process.env.MFC_SQLITE_PATH = ':memory:';
    db = new DatabaseService();
    await db.onModuleInit();
    finance = new FinanceService(db);
    ledger = new LedgerService(db, finance);

    const t = db.schema as any;
    await db.db.insert(t.installations).values({ id: installationId, name: 'Test Installation' });
    await db.db.insert(t.companies).values([
      { id: companyA, installationId, code: 'MAIN', name: 'Main Co' },
      { id: companyB, installationId, code: 'OTHER', name: 'Other Co' },
    ]);
    const [otherBranch] = await db.db
      .insert(t.branches)
      .values({ installationId, companyId: companyB, code: 'OB1', name: 'Other Branch' })
      .returning();
    companyBBranchId = otherBranch.id;

    await db.db.insert(t.users).values([
      { id: makerId, installationId, username: 'maker', normalizedUsername: 'MAKER', isActive: true },
      { id: checkerId, installationId, username: 'checker', normalizedUsername: 'CHECKER', isActive: true },
    ]);
    const [mMaker] = await db.db.insert(t.memberships).values({ installationId, companyId: companyA, userId: makerId }).returning();
    const [mChecker] = await db.db.insert(t.memberships).values({ installationId, companyId: companyA, userId: checkerId }).returning();

    const roleId = '55555555-5555-4555-8555-555555555551';
    await db.db.insert(t.roles).values({ id: roleId, installationId, companyId: companyA, name: 'Accountant', isSystem: false });
    await db.db.insert(t.membershipRoles).values([
      { installationId, companyId: companyA, membershipId: mMaker.id, roleId },
      { installationId, companyId: companyA, membershipId: mChecker.id, roleId },
    ]);

    const perms = [
      'finance.settings.manage',
      'ledger.periods.manage',
      'ledger.accounts.read',
      'ledger.accounts.manage',
      'ledger.journals.read',
      'ledger.journals.create',
      'ledger.journals.approve',
      'ledger.journals.post',
      'ledger.journals.reverse',
      'ledger.reports.read',
    ];
    await db.db.insert(t.permissions).values(perms.map((code) => ({ code, description: code, module: 'ledger' })));
    await db.db.insert(t.rolePermissions).values(
      perms.map((permissionCode) => ({ installationId, companyId: companyA, roleId, permissionCode })),
    );
  });

  afterEach(async () => {
    await db.onModuleDestroy();
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.sqlitePath === undefined) delete process.env.MFC_SQLITE_PATH; else process.env.MFC_SQLITE_PATH = oldEnv.sqlitePath;
  });

  it('seeds starter Chart of Accounts idempotently and enforces account hierarchy and usage guards', async () => {
    const first = await ledger.seedStarterAccounts(maker);
    expect(first.createdCount).toBe(14);
    const second = await ledger.seedStarterAccounts(maker);
    expect(second.createdCount).toBe(0);

    const accounts = await ledger.listAccounts(maker);
    const header = accounts.find((a: any) => a.code === '1000');
    const cash = accounts.find((a: any) => a.code === '1110');
    expect(header.allowPosting).toBe(false);
    expect(cash.parentAccountId).toBe(header.id);

    // Deleting parent with children fails
    await expect(ledger.deleteAccount(maker, header.id)).rejects.toBeInstanceOf(ConflictException);
    // Self-parenting fails
    await expect(ledger.updateAccount(maker, cash.id, { parentAccountId: cash.id })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('executes full double-entry journal workflow with SoD approval, idempotency, period check, reversal, and balanced reports', async () => {
    await finance.generateFiscalYearPeriods(maker, 2026);
    await ledger.seedStarterAccounts(maker);
    const accounts = await ledger.listAccounts(maker);
    const byCode = new Map<string, any>(accounts.map((a: any) => [a.code, a]));

    const headerCashGroup = byCode.get('1000');
    const cash = byCode.get('1110');
    const revenue = byCode.get('4100');
    const expense = byCode.get('5100');

    // Reject posting to header account
    await expect(
      ledger.createJournal(maker, {
        entryDate: '2026-05-10',
        description: 'Invalid header posting',
        lines: [
          { accountId: headerCashGroup.id, debitMinor: 10000 },
          { accountId: revenue.id, creditMinor: 10000 },
        ],
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Reject unbalanced journal
    await expect(
      ledger.createJournal(maker, {
        entryDate: '2026-05-10',
        description: 'Unbalanced',
        lines: [
          { accountId: cash.id, debitMinor: 10000 },
          { accountId: revenue.id, creditMinor: 9000 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Reject cross-company branch reference
    await expect(
      ledger.createJournal(maker, {
        entryDate: '2026-05-10',
        description: 'Cross-company branch',
        branchId: companyBBranchId,
        lines: [
          { accountId: cash.id, debitMinor: 5000 },
          { accountId: revenue.id, creditMinor: 5000 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Idempotent draft creation
    const draft1 = await ledger.createJournal(maker, {
      entryDate: '2026-05-10',
      description: 'May consulting invoice collected',
      reference: 'INV-1001',
      idempotencyKey: 'inv-1001',
      lines: [
        { accountId: cash.id, debitMinor: 150000 },
        { accountId: revenue.id, creditMinor: 150000 },
      ],
    });
    const draft2 = await ledger.createJournal(maker, {
      entryDate: '2026-05-10',
      description: 'Duplicate request',
      idempotencyKey: 'inv-1001',
      lines: [
        { accountId: cash.id, debitMinor: 150000 },
        { accountId: revenue.id, creditMinor: 150000 },
      ],
    });
    expect(draft2.id).toBe(draft1.id);

    // Posting before approval fails when requireJournalApproval=true
    await expect(ledger.postJournal(checker, draft1.id)).rejects.toBeInstanceOf(ConflictException);

    // Submit -> maker cannot self-approve (SoD) -> checker approves -> checker posts
    const submitted = await ledger.submitJournal(maker, draft1.id);
    expect(submitted.status).toBe('SUBMITTED');
    await expect(ledger.approveJournal(maker, draft1.id)).rejects.toBeInstanceOf(ForbiddenException);
    const approved = await ledger.approveJournal(checker, draft1.id);
    expect(approved.status).toBe('APPROVED');

    const posted = await ledger.postJournal(checker, draft1.id);
    expect(posted.status).toBe('POSTED');
    expect(posted.journalNumber).toBe('JE-2026-000001');

    // Editing or deleting a POSTED journal is blocked
    await expect(ledger.updateJournal(maker, posted.id, { description: 'Tamper' })).rejects.toBeInstanceOf(ConflictException);
    await expect(ledger.deleteJournal(maker, posted.id)).rejects.toBeInstanceOf(ConflictException);

    // Create and post an expense journal
    const expDraft = await ledger.createJournal(maker, {
      entryDate: '2026-05-12',
      description: 'Office supplies',
      lines: [
        { accountId: expense.id, debitMinor: 40000 },
        { accountId: cash.id, creditMinor: 40000 },
      ],
    });
    await ledger.submitJournal(maker, expDraft.id);
    await ledger.approveJournal(checker, expDraft.id);
    const expPosted = await ledger.postJournal(checker, expDraft.id);
    expect(expPosted.journalNumber).toBe('JE-2026-000002');

    // Verify Trial Balance, Account Ledger, and Financial Statements
    const tb = await ledger.getTrialBalance(maker);
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebitMinor).toBe(190000);
    expect(tb.totalCreditMinor).toBe(190000);

    const cashStmt = await ledger.getAccountLedger(maker, cash.id);
    expect(cashStmt.closingBalanceMinor).toBe(110000);
    expect(cashStmt.movements).toHaveLength(2);

    const fs = await ledger.getFinancialStatements(maker);
    expect(fs.incomeStatement.totalRevenueMinor).toBe(150000);
    expect(fs.incomeStatement.totalExpenseMinor).toBe(40000);
    expect(fs.incomeStatement.netIncomeMinor).toBe(110000);
    expect(fs.balanceSheet.balanced).toBe(true);
    expect(fs.balanceSheet.totalAssetsMinor).toBe(110000);

    // Reverse the expense journal -> reverses back to zero net expense, and double reversal fails
    const rev = await ledger.reverseJournal(checker, expPosted.id, { entryDate: '2026-05-15', reason: 'Entered in error' });
    expect(rev.original.status).toBe('REVERSED');
    expect(rev.reversal.journalNumber).toBe('JE-2026-000003');
    await expect(ledger.reverseJournal(checker, expPosted.id)).rejects.toBeInstanceOf(ConflictException);

    const fsAfterReversal = await ledger.getFinancialStatements(maker);
    expect(fsAfterReversal.incomeStatement.netIncomeMinor).toBe(150000);
    expect(fsAfterReversal.balanceSheet.balanced).toBe(true);

    // Posting into a CLOSED period fails
    const periods = await finance.listPeriods(maker, { fiscalYear: 2026 });
    const mayPeriod = periods.find((p: any) => p.startDate === '2026-05-01');
    await finance.setPeriodStatus(maker, mayPeriod.id, 'CLOSED');
    const blockedDraft = await ledger.createJournal(maker, {
      entryDate: '2026-05-20',
      description: 'Late entry',
      lines: [
        { accountId: cash.id, debitMinor: 1000 },
        { accountId: revenue.id, creditMinor: 1000 },
      ],
    });
    await ledger.submitJournal(maker, blockedDraft.id);
    await ledger.approveJournal(checker, blockedDraft.id);
    await expect(ledger.postJournal(checker, blockedDraft.id)).rejects.toBeInstanceOf(ConflictException);
  });

  it('enforces membership branch-level ABAC across journal creation, queries, workflow transitions, and reports', async () => {
    await finance.generateFiscalYearPeriods(maker, 2026);
    await ledger.seedStarterAccounts(maker);
    const accounts = await ledger.listAccounts(maker);
    const byCode = new Map<string, any>(accounts.map((a: any) => [a.code, a]));
    const cash = byCode.get('1110');
    const revenue = byCode.get('4100');

    const t = db.schema as any;
    const [branchA] = await db.db.insert(t.branches).values({ installationId, companyId: companyA, code: 'RYD', name: 'Riyadh' }).returning();
    const [branchB] = await db.db.insert(t.branches).values({ installationId, companyId: companyA, code: 'JED', name: 'Jeddah' }).returning();

    // Checker posts one journal in Riyadh and one in Jeddah
    const jA = await ledger.createJournal(checker, {
      entryDate: '2026-06-05',
      description: 'Riyadh sales',
      branchId: branchA.id,
      lines: [
        { accountId: cash.id, debitMinor: 50000 },
        { accountId: revenue.id, creditMinor: 50000 },
      ],
    });
    const jB = await ledger.createJournal(checker, {
      entryDate: '2026-06-06',
      description: 'Jeddah sales',
      branchId: branchB.id,
      lines: [
        { accountId: cash.id, debitMinor: 80000 },
        { accountId: revenue.id, creditMinor: 80000 },
      ],
    });
    await ledger.submitJournal(checker, jA.id);
    await ledger.submitJournal(checker, jB.id);
    // Maker (currently unrestricted) approves and checker posts both
    await ledger.approveJournal(maker, jA.id);
    await ledger.approveJournal(maker, jB.id);
    await ledger.postJournal(checker, jA.id);
    await ledger.postJournal(checker, jB.id);

    // Now restrict maker to Riyadh (branchA) only
    const [makerMembership] = await db.db
      .select()
      .from(t.memberships)
      .where(and(eq(t.memberships.userId, makerId), eq(t.memberships.companyId, companyA)));
    const makerMembershipId = makerMembership.id;
    await db.db
      .update(t.memberships)
      .set({ branchScopeMode: 'RESTRICTED' })
      .where(eq(t.memberships.id, makerMembershipId));
    await db.db.insert(t.membershipBranchScopes).values({
      installationId,
      companyId: companyA,
      membershipId: makerMembershipId,
      branchId: branchA.id,
    });

    // Restricted maker sees only Riyadh in listJournals and cannot read Jeddah directly
    const visible = await ledger.listJournals(maker);
    expect(visible.items.map((item: any) => item.id)).toEqual([jA.id]);
    await expect(ledger.getJournal(maker, jB.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(ledger.listJournals(maker, { branchId: branchB.id })).rejects.toBeInstanceOf(ForbiddenException);

    // Restricted maker cannot create unscoped or Jeddah journals, but can create Riyadh journals
    await expect(
      ledger.createJournal(maker, {
        entryDate: '2026-06-10',
        description: 'Unscoped entry',
        lines: [
          { accountId: cash.id, debitMinor: 1000 },
          { accountId: revenue.id, creditMinor: 1000 },
        ],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      ledger.createJournal(maker, {
        entryDate: '2026-06-10',
        description: 'Jeddah entry',
        branchId: branchB.id,
        lines: [
          { accountId: cash.id, debitMinor: 1000 },
          { accountId: revenue.id, creditMinor: 1000 },
        ],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const allowedDraft = await ledger.createJournal(maker, {
      entryDate: '2026-06-10',
      description: 'Riyadh follow-up',
      branchId: branchA.id,
      lines: [
        { accountId: cash.id, debitMinor: 2500 },
        { accountId: revenue.id, creditMinor: 2500 },
      ],
    });
    expect(allowedDraft.branchId).toBe(branchA.id);

    // Financial reports for restricted maker aggregate only Riyadh (50,000), excluding Jeddah (80,000)
    const restrictedTb = await ledger.getTrialBalance(maker);
    expect(restrictedTb.totalDebitMinor).toBe(50000);
    await expect(ledger.getTrialBalance(maker, { branchId: branchB.id })).rejects.toBeInstanceOf(ForbiddenException);

    const unrestrictedTb = await ledger.getTrialBalance(checker);
    expect(unrestrictedTb.totalDebitMinor).toBe(130000);
  });

  it('supports journal audit trail, bulk actions with SoD enforcement, monthly trends, and period-filtered account ledger', async () => {
    const periods = await finance.generateFiscalYearPeriods(maker, 2026);
    await ledger.seedStarterAccounts(maker);
    const accounts = await ledger.listAccounts(maker);
    const byCode = new Map<string, any>(accounts.map((a: any) => [a.code, a]));
    const cash = byCode.get('1110');
    const revenue = byCode.get('4100');
    const expense = byCode.get('5100');

    const j1 = await ledger.createJournal(maker, {
      entryDate: '2026-03-10',
      description: 'March consulting revenue',
      lines: [
        { accountId: cash.id, debitMinor: 120000 },
        { accountId: revenue.id, creditMinor: 120000 },
      ],
    });
    const j2 = await ledger.createJournal(maker, {
      entryDate: '2026-03-15',
      description: 'March office expenses',
      lines: [
        { accountId: expense.id, debitMinor: 35000 },
        { accountId: cash.id, creditMinor: 35000 },
      ],
    });

    // Bulk submit by maker
    const submitRes = await ledger.bulkJournalAction(maker, 'submit', [j1.id, j2.id]);
    expect(submitRes.succeeded).toHaveLength(2);
    expect(submitRes.failed).toHaveLength(0);

    // Self-approval fails via SoD inside bulk action
    const selfApprove = await ledger.bulkJournalAction(maker, 'approve', [j1.id, j2.id]);
    expect(selfApprove.succeeded).toHaveLength(0);
    expect(selfApprove.failed).toHaveLength(2);

    // Checker approves and posts both in bulk
    const approveRes = await ledger.bulkJournalAction(checker, 'approve', [j1.id, j2.id]);
    expect(approveRes.succeeded).toHaveLength(2);
    const postRes = await ledger.bulkJournalAction(checker, 'post', [j1.id, j2.id]);
    expect(postRes.succeeded).toHaveLength(2);

    // Audit trail contains create, submit, approve, and post events with actor usernames
    const trail = await ledger.getJournalAuditEvents(maker, j1.id);
    expect(trail.map((e: any) => e.action)).toEqual([
      'ledger.journal.created',
      'ledger.journal.submitted',
      'ledger.journal.approved',
      'ledger.journal.posted',
    ]);
    expect(trail[0].actorUsername).toBe('maker');
    expect(trail[2].actorUsername).toBe('checker');

    // Monthly trends bucket revenue and expense into March (month index 2)
    const trends = await ledger.getMonthlyTrends(maker, { year: 2026 });
    expect(trends.months).toHaveLength(12);
    expect(trends.months[2]).toMatchObject({
      month: '2026-03',
      revenueMinor: 120000,
      expenseMinor: 35000,
      netIncomeMinor: 85000,
    });
    expect(trends.months[0].revenueMinor).toBe(0);

    // Period-filtered Account Ledger for Cash in March 2026
    const marchPeriod = periods.find((p: any) => p.startDate === '2026-03-01');
    const cashLedger = await ledger.getAccountLedger(maker, cash.id, { periodId: marchPeriod.id });
    expect(cashLedger.filters.periodCode).toBe(marchPeriod.code);
    expect(cashLedger.movements).toHaveLength(2);
    expect(cashLedger.closingBalanceMinor).toBe(85000);
  });
});
