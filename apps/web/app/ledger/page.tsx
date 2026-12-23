'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexInteractiveGrid, GridColumn } from '@/components/apex/ApexInteractiveGrid';
import { ApexFormRegion, ApexFormField } from '@/components/apex/ApexForm';
import { JournalWorkbench, WorkbenchBranch } from '@/components/apex/JournalWorkbench';
import { FullJournal, JournalDetailDrawer } from '@/components/apex/JournalDetailDrawer';
import { useI18n } from '@/components/apex/I18nProvider';
import { Input } from '@/components/ui/input';
import { apiFetch, apiMutate } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';

interface AccountRow {
  id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  normalBalance: 'DEBIT' | 'CREDIT';
  allowPosting: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
}

interface PeriodRow {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'CLOSED' | 'LOCKED';
}

interface JournalRow {
  id: string;
  journalNumber: string | null;
  entryDate: string;
  description: string;
  reference: string | null;
  status: string;
  currencyCode: string;
  totalDebitMinor: number;
  totalCreditMinor: number;
  lineCount: number;
}

interface TrialBalanceResponse {
  currencyCode: string;
  decimalPlaces: number;
  filters?: { fromDate: string | null; toDate: string | null; periodCode: string | null };
  totalDebitMinor: number;
  totalCreditMinor: number;
  balanced: boolean;
  accounts: Array<{
    accountId: string;
    code: string;
    name: string;
    accountType: string;
    normalBalance: string;
    debitMinor: number;
    creditMinor: number;
    netDebitMinor: number;
    netCreditMinor: number;
    signedBalanceMinor: number;
  }>;
}

interface AccountLedgerResponse {
  currencyCode: string;
  decimalPlaces: number;
  filters?: { fromDate: string | null; toDate: string | null; periodCode: string | null };
  account: { id: string; code: string; name: string; accountType: string; normalBalance: string };
  openingBalanceMinor: number;
  closingBalanceMinor: number;
  movements: Array<{
    lineId: string;
    journalEntryId: string;
    journalNumber: string | null;
    entryDate: string;
    entryDescription: string;
    lineDescription: string | null;
    reference: string | null;
    status: string;
    debitMinor: number;
    creditMinor: number;
    runningBalanceMinor: number;
  }>;
}

export default function LedgerPage() {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<'coa' | 'journals' | 'reports' | 'periods'>('coa');
  const [journalStatusFilter, setJournalStatusFilter] = useState('');
  const [journalSearch, setJournalSearch] = useState('');
  const [journalFromDate, setJournalFromDate] = useState('');
  const [journalToDate, setJournalToDate] = useState('');
  const fiscalYear = new Date().getFullYear();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'coa' || tab === 'journals' || tab === 'reports' || tab === 'periods') {
      setActiveTab(tab);
    }
    const status = params.get('status');
    if (
      status === 'DRAFT' ||
      status === 'SUBMITTED' ||
      status === 'APPROVED' ||
      status === 'POSTED' ||
      status === 'REVERSED'
    ) {
      setJournalStatusFilter(status);
    }
  }, []);

  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [branches, setBranches] = useState<WorkbenchBranch[]>([]);
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seedBusy, setSeedBusy] = useState(false);

  // Journals & Drawer & Bulk actions
  const [journals, setJournals] = useState<JournalRow[]>([]);
  const [loadingJournals, setLoadingJournals] = useState(false);
  const [journalBusy, setJournalBusy] = useState(false);
  const [journalError, setJournalError] = useState<string | null>(null);
  const [journalNotice, setJournalNotice] = useState<string | null>(null);
  const [selectedJournalIds, setSelectedJournalIds] = useState<Set<string>>(new Set());
  const [detailJournalId, setDetailJournalId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<FullJournal | null>(null);

  // Reports & GL Drilldown
  const [reportPeriodId, setReportPeriodId] = useState('');
  const [reportFromDate, setReportFromDate] = useState('');
  const [reportToDate, setReportToDate] = useState('');
  const [report, setReport] = useState<any>(null);
  const [trialBalance, setTrialBalance] = useState<TrialBalanceResponse | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [accountLedger, setAccountLedger] = useState<AccountLedgerResponse | null>(null);
  const [ledgerBusy, setLedgerBusy] = useState(false);

  // Settings & Periods
  const [financeSettings, setFinanceSettings] = useState({
    baseCurrency: 'SAR',
    decimalPlaces: 2,
    fiscalYearStartMonth: 1,
    requireJournalApproval: true,
  });
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [periodBusy, setPeriodBusy] = useState<string | null>(null);
  const [periodNotice, setPeriodNotice] = useState<string | null>(null);

  const mapAccounts = (
    rows: Array<{
      id: string;
      code: string;
      name: string;
      accountType: AccountRow['type'];
      normalBalance: AccountRow['normalBalance'];
      allowPosting: boolean;
      isActive: boolean;
    }>,
  ): AccountRow[] =>
    rows.map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      type: a.accountType,
      normalBalance: a.normalBalance,
      allowPosting: a.allowPosting,
      status: a.isActive ? 'ACTIVE' : 'ARCHIVED',
    }));

  const loadPeriods = useCallback(async () => {
    setLoadingPeriods(true);
    const periodsResult = await apiFetch<PeriodRow[]>(`/api/finance/periods?fiscalYear=${fiscalYear}`);
    if (periodsResult.data) setPeriods(periodsResult.data);
    setLoadingPeriods(false);
  }, [fiscalYear]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoadingAccounts(true);
      setLoadingPeriods(true);
      setLoadError(null);
      const [accountsResult, periodsResult, settingsResult, branchResult] = await Promise.all([
        apiFetch<
          Array<{
            id: string;
            code: string;
            name: string;
            accountType: AccountRow['type'];
            normalBalance: AccountRow['normalBalance'];
            allowPosting: boolean;
            isActive: boolean;
          }>
        >('/api/ledger/accounts'),
        apiFetch<PeriodRow[]>(`/api/finance/periods?fiscalYear=${fiscalYear}`),
        apiFetch<{
          baseCurrency: string;
          decimalPlaces: number;
          fiscalYearStartMonth: number;
          requireJournalApproval: boolean;
        }>('/api/finance/settings'),
        apiFetch<WorkbenchBranch[]>('/api/organization/branches'),
      ]);

      if (!active) return;
      if (accountsResult.data) setAccounts(mapAccounts(accountsResult.data));
      else if (accountsResult.error) setLoadError(accountsResult.error);

      if (periodsResult.data) setPeriods(periodsResult.data);
      if (branchResult.data) setBranches(branchResult.data);
      if (settingsResult.data) {
        setFinanceSettings({
          baseCurrency: settingsResult.data.baseCurrency,
          decimalPlaces: settingsResult.data.decimalPlaces,
          fiscalYearStartMonth: settingsResult.data.fiscalYearStartMonth,
          requireJournalApproval: settingsResult.data.requireJournalApproval,
        });
      }
      setLoadingAccounts(false);
      setLoadingPeriods(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [fiscalYear]);

  const seedStarterAccounts = async () => {
    setSeedBusy(true);
    setLoadError(null);
    const seeded = await apiMutate<{ createdCount: number }>('/api/ledger/accounts/seed-starter', {
      method: 'POST',
    });
    if (seeded.error) {
      setLoadError(seeded.error);
      setSeedBusy(false);
      return;
    }
    const refreshed = await apiFetch<
      Array<{
        id: string;
        code: string;
        name: string;
        accountType: AccountRow['type'];
        normalBalance: AccountRow['normalBalance'];
        allowPosting: boolean;
        isActive: boolean;
      }>
    >('/api/ledger/accounts');
    if (refreshed.data) setAccounts(mapAccounts(refreshed.data));
    else if (refreshed.error) setLoadError(refreshed.error);
    setSeedBusy(false);
  };

  const loadJournals = useCallback(async () => {
    setLoadingJournals(true);
    setJournalError(null);
    const params = new URLSearchParams({ limit: '200', offset: '0' });
    if (journalStatusFilter) params.set('status', journalStatusFilter);
    if (journalSearch.trim()) params.set('search', journalSearch.trim());
    if (journalFromDate) params.set('fromDate', journalFromDate);
    if (journalToDate) params.set('toDate', journalToDate);
    const result = await apiFetch<{ items: JournalRow[]; total: number }>(
      `/api/ledger/journals?${params.toString()}`,
    );
    if (result.data) {
      setJournals(result.data.items);
      setSelectedJournalIds((prev) => {
        const valid = new Set(result.data!.items.map((j) => j.id));
        return new Set(Array.from(prev).filter((id) => valid.has(id)));
      });
    } else {
      setJournalError(result.error ?? 'Could not load journals.');
    }
    setLoadingJournals(false);
  }, [journalStatusFilter, journalSearch, journalFromDate, journalToDate]);

  const buildReportQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (reportPeriodId) params.set('periodId', reportPeriodId);
    if (reportFromDate) params.set('fromDate', reportFromDate);
    if (reportToDate) params.set('toDate', reportToDate);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [reportPeriodId, reportFromDate, reportToDate]);

  const loadReports = useCallback(async () => {
    setReportBusy(true);
    setReportError(null);
    const qs = buildReportQuery();
    const [statements, tb] = await Promise.all([
      apiFetch<any>(`/api/ledger/reports/financial-statements${qs}`),
      apiFetch<TrialBalanceResponse>(`/api/ledger/reports/trial-balance${qs}`),
    ]);
    if (statements.error || tb.error) setReportError(statements.error ?? tb.error ?? null);
    if (statements.data) setReport(statements.data);
    if (tb.data) setTrialBalance(tb.data);
    setReportBusy(false);
  }, [buildReportQuery]);

  const loadAccountLedger = useCallback(
    async (accountId: string) => {
      if (!accountId) {
        setAccountLedger(null);
        return;
      }
      setLedgerBusy(true);
      const qs = buildReportQuery();
      const res = await apiFetch<AccountLedgerResponse>(
        `/api/ledger/reports/account-ledger/${accountId}${qs}`,
      );
      if (res.data) setAccountLedger(res.data);
      else if (res.error) setReportError(res.error);
      setLedgerBusy(false);
    },
    [buildReportQuery],
  );

  useEffect(() => {
    if (activeTab === 'journals') void loadJournals();
    if (activeTab === 'reports') {
      void loadReports();
      if (selectedAccountId) void loadAccountLedger(selectedAccountId);
    }
  }, [activeTab, loadJournals, loadReports, loadAccountLedger, selectedAccountId]);

  const openAccountDrilldown = (accountId: string) => {
    setSelectedAccountId(accountId);
    setActiveTab('reports');
    setDetailJournalId(null);
  };

  const handleBulkAction = async (action: 'submit' | 'approve' | 'post') => {
    const ids = Array.from(selectedJournalIds);
    if (ids.length === 0) return;
    setJournalBusy(true);
    setJournalError(null);
    setJournalNotice(null);
    const res = await apiMutate<{
      action: string;
      succeeded: Array<{ id: string }>;
      failed: Array<{ id: string; error: string }>;
    }>('/api/ledger/journals/bulk-action', {
      method: 'POST',
      body: JSON.stringify({ action, journalIds: ids }),
    });
    if (res.error || !res.data) {
      setJournalError(res.error || 'Bulk action failed.');
    } else {
      const ok = res.data.succeeded.length;
      const fail = res.data.failed.length;
      if (fail > 0) {
        setJournalError(
          `Bulk ${action}: ${ok} succeeded, ${fail} failed (${res.data.failed[0].error}).`,
        );
      } else {
        setJournalNotice(`Bulk ${action}: ${ok} journal(s) updated.`);
      }
      setSelectedJournalIds(new Set());
      await loadJournals();
    }
    setJournalBusy(false);
  };

  const handleEditDraftById = async (id: string) => {
    setJournalBusy(true);
    const res = await apiFetch<FullJournal>(`/api/ledger/journals/${id}`);
    setJournalBusy(false);
    if (res.data) {
      setEditingDraft(res.data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setJournalError(res.error || 'Unable to load draft journal.');
    }
  };

  const handleDeleteDraft = async (id: string) => {
    setJournalBusy(true);
    setJournalError(null);
    const res = await apiMutate(`/api/ledger/journals/${id}`, { method: 'DELETE' });
    if (res.error) setJournalError(res.error);
    else {
      setJournalNotice('Draft journal deleted.');
      if (editingDraft?.id === id) setEditingDraft(null);
      await loadJournals();
    }
    setJournalBusy(false);
  };

  const saveFinanceSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    setSettingsBusy(true);
    setSettingsMessage(null);
    const result = await apiMutate('/api/finance/settings', {
      method: 'PATCH',
      body: JSON.stringify(financeSettings),
    });
    setSettingsMessage(result.error ?? 'Finance settings saved.');
    setSettingsBusy(false);
  };

  const generateFiscalYear = async () => {
    setPeriodBusy('generate');
    setPeriodNotice(null);
    const res = await apiMutate('/api/finance/periods/generate', {
      method: 'POST',
      body: JSON.stringify({ fiscalYear }),
    });
    if (res.error) setPeriodNotice(res.error);
    else {
      setPeriodNotice(`FY ${fiscalYear} periods generated.`);
      await loadPeriods();
    }
    setPeriodBusy(null);
  };

  const runPeriodAction = async (id: string, action: 'close' | 'reopen' | 'lock') => {
    setPeriodBusy(`${id}:${action}`);
    setPeriodNotice(null);
    const res = await apiMutate(`/api/finance/periods/${id}/${action}`, { method: 'POST' });
    if (res.error) setPeriodNotice(res.error);
    else {
      setPeriodNotice(`Period ${action === 'close' ? 'closed' : action === 'reopen' ? 'reopened' : 'locked'}.`);
      await loadPeriods();
    }
    setPeriodBusy(null);
  };

  const formatMinor = (
    minor: number,
    currencyCode = financeSettings.baseCurrency,
    decimalPlaces = financeSettings.decimalPlaces,
  ) =>
    `${currencyCode} ${(minor / 10 ** decimalPlaces).toLocaleString('en-US', {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    })}`;

  const exportJournalsCsv = () => {
    downloadCsv(
      `journals_${new Date().toISOString().slice(0, 10)}.csv`,
      [t.journals, t.journalEntryDate, t.journalReference, t.journalDescription, t.status, t.currency, t.debit, t.credit],
      journals.map((j) => [
        j.journalNumber ?? 'DRAFT',
        j.entryDate,
        j.reference ?? '',
        j.description,
        j.status,
        j.currencyCode,
        (j.totalDebitMinor / 10 ** financeSettings.decimalPlaces).toFixed(financeSettings.decimalPlaces),
        (j.totalCreditMinor / 10 ** financeSettings.decimalPlaces).toFixed(financeSettings.decimalPlaces),
      ]),
    );
  };

  const exportTrialBalanceCsv = () => {
    if (!trialBalance) return;
    const f = 10 ** trialBalance.decimalPlaces;
    downloadCsv(
      `trial_balance_${trialBalance.filters?.periodCode ?? 'all'}.csv`,
      [t.accountCode, t.accountName, t.accountType, t.debit, t.credit, t.balance],
      trialBalance.accounts.map((a) => [
        a.code,
        a.name,
        a.accountType,
        (a.debitMinor / f).toFixed(trialBalance.decimalPlaces),
        (a.creditMinor / f).toFixed(trialBalance.decimalPlaces),
        (a.signedBalanceMinor / f).toFixed(trialBalance.decimalPlaces),
      ]),
    );
  };

  const exportAccountLedgerCsv = () => {
    if (!accountLedger) return;
    const f = 10 ** accountLedger.decimalPlaces;
    downloadCsv(
      `gl_${accountLedger.account.code}.csv`,
      [t.journalEntryDate, t.journals, t.journalReference, t.journalDescription, t.debit, t.credit, t.runningBalance],
      accountLedger.movements.map((m) => [
        m.entryDate,
        m.journalNumber ?? '',
        m.reference ?? '',
        m.lineDescription || m.entryDescription,
        (m.debitMinor / f).toFixed(accountLedger.decimalPlaces),
        (m.creditMinor / f).toFixed(accountLedger.decimalPlaces),
        (m.runningBalanceMinor / f).toFixed(accountLedger.decimalPlaces),
      ]),
    );
  };

  const coaColumns: GridColumn<AccountRow>[] = [
    { key: 'code', label: t.accountCode, width: '100px' },
    {
      key: 'name',
      label: t.accountName,
      width: '260px',
      render: (val, row) => (
        <div className="flex items-center justify-between gap-2">
          <span>{val}</span>
          {row.allowPosting && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openAccountDrilldown(row.id);
              }}
              className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
            >
              {t.viewLedger}
            </button>
          )}
        </div>
      ),
    },
    {
      key: 'type',
      label: t.accountType,
      type: 'select',
      width: '130px',
      options: [
        { value: 'ASSET', label: 'Asset' },
        { value: 'LIABILITY', label: 'Liability' },
        { value: 'EQUITY', label: 'Equity' },
        { value: 'REVENUE', label: 'Revenue' },
        { value: 'EXPENSE', label: 'Expense' },
      ],
    },
    {
      key: 'normalBalance',
      label: t.normalBalance,
      type: 'select',
      width: '125px',
      options: [
        { value: 'DEBIT', label: t.debit },
        { value: 'CREDIT', label: t.credit },
      ],
    },
    {
      key: 'allowPosting',
      label: t.postingAllowed,
      type: 'boolean',
      width: '115px',
      render: (val) => (
        <Badge variant={val ? 'success' : 'outline'}>{val ? t.postable : t.headerOnly}</Badge>
      ),
    },
    {
      key: 'status',
      label: t.status,
      type: 'select',
      width: '110px',
      options: [
        { value: 'ACTIVE', label: t.active },
        { value: 'ARCHIVED', label: t.archived },
      ],
      render: (val) => <Badge variant={val === 'ACTIVE' ? 'success' : 'secondary'}>{val}</Badge>,
    },
  ];

  const periodBadgeVariant = (status: PeriodRow['status']) => {
    if (status === 'OPEN') return 'success';
    if (status === 'CLOSED') return 'warning';
    return 'destructive';
  };

  const allVisibleSelected =
    journals.length > 0 && journals.every((j) => selectedJournalIds.has(j.id));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="print:hidden">
        <ApexPageHeader
          breadcrumbs={[{ label: t.home, href: '/' }, { label: t.accountingLedger }]}
          title={t.ledgerPageTitle}
          subtitle={t.ledgerPageSubtitle}
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void seedStarterAccounts()}
              disabled={seedBusy}
              className="gap-1.5 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              {seedBusy ? t.seeding : t.seedStarterCoA}
            </Button>
          }
        />
      </div>

      {loadError && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          {loadError}
        </div>
      )}

      <div
        role="tablist"
        aria-label={t.accountingLedger}
        className="print:hidden flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl max-w-2xl select-none"
      >
        {(
          [
            ['coa', t.chartOfAccounts],
            ['journals', t.journals],
            ['reports', t.financialReports],
            ['periods', t.periodsSettings],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            aria-controls="ledger-workspace-panel"
            onClick={() => setActiveTab(key)}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 ${
              activeTab === key
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div id="ledger-workspace-panel" role="tabpanel">
        {activeTab === 'coa' && (
          <ApexInteractiveGrid
            columns={coaColumns}
            initialData={accounts}
            storageKey="ledger-coa"
            title={t.chartOfAccounts}
            subtitle={loadingAccounts ? t.loading : t.selectAccountPrompt}
            onSave={async ({ modified, added, deleted }) => {
              const toPayload = (account: AccountRow) => ({
                code: account.code,
                name: account.name,
                accountType: account.type,
                normalBalance: account.normalBalance,
                allowPosting: account.allowPosting,
                isActive: account.status === 'ACTIVE',
              });
              for (const account of added) {
                const result = await apiMutate('/api/ledger/accounts', {
                  method: 'POST',
                  body: JSON.stringify(toPayload(account)),
                });
                if (result.error) throw new Error(result.error);
              }
              for (const account of modified) {
                const result = await apiMutate(`/api/ledger/accounts/${account.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify(toPayload(account)),
                });
                if (result.error) throw new Error(result.error);
              }
              for (const id of deleted) {
                const result = await apiMutate(`/api/ledger/accounts/${id}`, {
                  method: 'DELETE',
                });
                if (result.error) throw new Error(result.error);
              }
              const refreshed = await apiFetch<
                Array<{
                  id: string;
                  code: string;
                  name: string;
                  accountType: AccountRow['type'];
                  normalBalance: AccountRow['normalBalance'];
                  allowPosting: boolean;
                  isActive: boolean;
                }>
              >('/api/ledger/accounts');
              if (!refreshed.data) {
                throw new Error(refreshed.error ?? 'Failed to refresh accounts.');
              }
              setAccounts(mapAccounts(refreshed.data));
            }}
          />
        )}

        {activeTab === 'journals' && (
          <div className="space-y-6">
            <JournalWorkbench
              accounts={accounts}
              branches={branches}
              baseCurrency={financeSettings.baseCurrency}
              decimalPlaces={financeSettings.decimalPlaces}
              editingJournal={editingDraft}
              onCancelEdit={() => setEditingDraft(null)}
              onSaved={async () => {
                setEditingDraft(null);
                await loadJournals();
              }}
              storageKey="ledger-journal-workbench"
            />

            {journalError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                {journalError}
              </div>
            )}

            {journalNotice && (
              <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                {journalNotice}
              </div>
            )}

            <ApexFormRegion
              title={t.journalRegister}
              subtitle={loadingJournals ? t.loading : `${journals.length} ${t.journals.toLowerCase()}`}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={exportJournalsCsv} disabled={journals.length === 0} className="h-8 text-xs gap-1.5">
                    <Download className="h-3.5 w-3.5" />
                    {t.exportCsv}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void loadJournals()} disabled={loadingJournals} className="h-8 text-xs gap-1.5">
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingJournals ? 'animate-spin' : ''}`} />
                    {t.refresh}
                  </Button>
                </div>
              }
            >
              {/* Filters */}
              <div className="mb-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <Input
                  placeholder={t.search}
                  value={journalSearch}
                  onChange={(e) => setJournalSearch(e.target.value)}
                  className="h-8 text-xs"
                />
                <select
                  aria-label={t.status}
                  value={journalStatusFilter}
                  onChange={(e) => setJournalStatusFilter(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-background px-2.5 text-xs dark:border-slate-700"
                >
                  <option value="">{t.allStatuses}</option>
                  <option value="DRAFT">{t.draft}</option>
                  <option value="SUBMITTED">{t.submitted}</option>
                  <option value="APPROVED">{t.approved}</option>
                  <option value="POSTED">{t.posted}</option>
                  <option value="REVERSED">{t.reversed}</option>
                </select>
                <Input
                  type="date"
                  aria-label={t.fromDate}
                  value={journalFromDate}
                  onChange={(e) => setJournalFromDate(e.target.value)}
                  className="h-8 text-xs"
                />
                <Input
                  type="date"
                  aria-label={t.toDate}
                  value={journalToDate}
                  onChange={(e) => setJournalToDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              {/* Bulk action bar */}
              {selectedJournalIds.size > 0 && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                  <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                    {selectedJournalIds.size} {t.selectedCount}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" disabled={journalBusy} onClick={() => void handleBulkAction('submit')} className="h-7 text-xs gap-1">
                      <Send className="h-3 w-3" /> {t.bulkSubmit}
                    </Button>
                    <Button size="sm" variant="outline" disabled={journalBusy} onClick={() => void handleBulkAction('approve')} className="h-7 text-xs gap-1">
                      <CheckCircle2 className="h-3 w-3" /> {t.bulkApprove}
                    </Button>
                    <Button size="sm" disabled={journalBusy} onClick={() => void handleBulkAction('post')} className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white">
                      <CheckCircle2 className="h-3 w-3" /> {t.bulkPost}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelectedJournalIds(new Set())} className="h-7 text-xs">
                      {t.clearSelection}
                    </Button>
                  </div>
                </div>
              )}

              {loadingJournals ? (
                <p className="text-xs text-muted-foreground py-4" role="status">{t.loading}</p>
              ) : journals.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">{t.noJournalsFound}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-start">
                        <th className="p-2 w-8 text-center">
                          <input
                            type="checkbox"
                            aria-label="Select all journals"
                            checked={allVisibleSelected}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedJournalIds(new Set(journals.map((j) => j.id)));
                              else setSelectedJournalIds(new Set());
                            }}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                        </th>
                        <th className="p-2 text-start">{t.journals}</th>
                        <th className="p-2 text-start">{t.journalEntryDate}</th>
                        <th className="p-2 text-start">{t.journalDescription}</th>
                        <th className="p-2 text-start">{t.status}</th>
                        <th className="p-2 text-end">{t.debit}</th>
                        <th className="p-2 text-start">{t.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {journals.map((j) => (
                        <tr key={j.id} className="align-middle hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Select ${j.journalNumber ?? j.description}`}
                              checked={selectedJournalIds.has(j.id)}
                              onChange={(e) => {
                                setSelectedJournalIds((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(j.id);
                                  else next.delete(j.id);
                                  return next;
                                });
                              }}
                              className="rounded border-slate-300 text-emerald-600"
                            />
                          </td>
                          <td className="p-2 font-mono whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDetailJournalId(j.id)}
                              className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                            >
                              {j.journalNumber ?? t.draft}
                            </button>
                          </td>
                          <td className="p-2 whitespace-nowrap font-mono">{j.entryDate}</td>
                          <td className="p-2 min-w-44">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{j.description}</div>
                            <div className="text-[11px] text-slate-400">
                              {j.lineCount} {t.linesCount} · {j.currencyCode}
                              {j.reference ? ` · ${j.reference}` : ''}
                            </div>
                          </td>
                          <td className="p-2">
                            <Badge
                              variant={
                                j.status === 'POSTED'
                                  ? 'success'
                                  : j.status === 'SUBMITTED'
                                    ? 'warning'
                                    : j.status === 'APPROVED'
                                      ? 'info'
                                      : j.status === 'REVERSED'
                                        ? 'destructive'
                                        : 'secondary'
                              }
                            >
                              {j.status}
                            </Badge>
                          </td>
                          <td className="p-2 text-end font-mono tabular-nums whitespace-nowrap">
                            {formatMinor(j.totalDebitMinor, j.currencyCode)}
                          </td>
                          <td className="p-2">
                            <div className="flex flex-wrap gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setDetailJournalId(j.id)}
                                className="h-7 text-[11px] gap-1"
                              >
                                <Eye className="h-3 w-3" />
                                {t.viewDetails}
                              </Button>
                              {j.status === 'DRAFT' && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={journalBusy}
                                    onClick={() => void handleEditDraftById(j.id)}
                                    className="h-7 text-[11px] gap-1"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    {t.edit}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={journalBusy}
                                    onClick={() => void handleDeleteDraft(j.id)}
                                    className="h-7 text-[11px] text-rose-600"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ApexFormRegion>
          </div>
        )}

        {activeTab === 'reports' && (
          <div className="space-y-6">
            {/* Report Filters Bar */}
            <div className="print:hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">{t.period}</label>
                  <select
                    value={reportPeriodId}
                    onChange={(e) => {
                      setReportPeriodId(e.target.value);
                      if (e.target.value) {
                        setReportFromDate('');
                        setReportToDate('');
                      }
                    }}
                    className="h-8 min-w-44 rounded-md border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs"
                  >
                    <option value="">{t.allPeriods}</option>
                    {periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">{t.fromDate}</label>
                  <Input
                    type="date"
                    value={reportFromDate}
                    onChange={(e) => {
                      setReportFromDate(e.target.value);
                      setReportPeriodId('');
                    }}
                    className="h-8 w-36 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">{t.toDate}</label>
                  <Input
                    type="date"
                    value={reportToDate}
                    onChange={(e) => {
                      setReportToDate(e.target.value);
                      setReportPeriodId('');
                    }}
                    className="h-8 w-36 text-xs"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setReportPeriodId('');
                    setReportFromDate('');
                    setReportToDate('');
                  }}
                  className="h-8 text-xs"
                >
                  {t.reset}
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={exportTrialBalanceCsv} disabled={!trialBalance} className="h-8 text-xs gap-1.5">
                  <Download className="h-3.5 w-3.5" />
                  {t.exportCsv}
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => window.print()} className="h-8 text-xs gap-1.5">
                  <Printer className="h-3.5 w-3.5" />
                  {t.printPdf}
                </Button>
              </div>
            </div>

            {reportError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                {reportError}
              </div>
            )}

            {reportBusy ? (
              <p className="text-xs text-muted-foreground">{t.loading}</p>
            ) : (
              <>
                {report && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <ApexFormRegion title={t.incomeStatement}>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between border-b py-2">
                          <span>{t.totalRevenue}</span>
                          <strong className="font-mono">{formatMinor(report.incomeStatement.totalRevenueMinor, report.currencyCode, report.decimalPlaces)}</strong>
                        </div>
                        <div className="flex justify-between border-b py-2">
                          <span>{t.totalExpenses}</span>
                          <strong className="font-mono">{formatMinor(report.incomeStatement.totalExpenseMinor, report.currencyCode, report.decimalPlaces)}</strong>
                        </div>
                        <div className="flex justify-between py-2 font-bold">
                          <span>{t.netIncome}</span>
                          <strong className="font-mono">{formatMinor(report.incomeStatement.netIncomeMinor, report.currencyCode, report.decimalPlaces)}</strong>
                        </div>
                      </div>
                    </ApexFormRegion>
                    <ApexFormRegion title={t.balanceSheet}>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between border-b py-2">
                          <span>{t.totalAssets}</span>
                          <strong className="font-mono">{formatMinor(report.balanceSheet.totalAssetsMinor, report.currencyCode, report.decimalPlaces)}</strong>
                        </div>
                        <div className="flex justify-between border-b py-2">
                          <span>{t.totalLiabilities}</span>
                          <strong className="font-mono">{formatMinor(report.balanceSheet.totalLiabilitiesMinor, report.currencyCode, report.decimalPlaces)}</strong>
                        </div>
                        <div className="flex justify-between border-b py-2">
                          <span>{t.totalEquity}</span>
                          <strong className="font-mono">{formatMinor(report.balanceSheet.totalEquityMinor, report.currencyCode, report.decimalPlaces)}</strong>
                        </div>
                        <div className="flex justify-between py-2 font-bold">
                          <span>{t.accountingEquation}</span>
                          <Badge variant={report.balanceSheet.balanced ? 'success' : 'destructive'}>
                            {report.balanceSheet.balanced ? t.balancedBadge : t.outOfBalanceBadge}
                          </Badge>
                        </div>
                      </div>
                    </ApexFormRegion>
                  </div>
                )}

                {trialBalance && (
                  <ApexFormRegion
                    title={t.trialBalance}
                    subtitle={t.selectAccountPrompt}
                    actions={
                      <Badge variant={trialBalance.balanced ? 'success' : 'destructive'}>
                        {trialBalance.balanced ? t.balancedBadge : t.outOfBalanceBadge}
                      </Badge>
                    }
                  >
                    {trialBalance.accounts.length === 0 ? (
                      <p className="text-xs text-slate-500">{t.noMovements}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b text-start">
                              <th className="p-2 text-start">{t.accountCode}</th>
                              <th className="p-2 text-start">{t.accountName}</th>
                              <th className="p-2 text-start">{t.accountType}</th>
                              <th className="p-2 text-end">{t.debit}</th>
                              <th className="p-2 text-end">{t.credit}</th>
                              <th className="p-2 text-end">{t.balance}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {trialBalance.accounts.map((row) => (
                              <tr
                                key={row.accountId}
                                onClick={() => setSelectedAccountId(row.accountId)}
                                className={`cursor-pointer hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 ${
                                  selectedAccountId === row.accountId ? 'bg-emerald-50/70 dark:bg-emerald-950/30' : ''
                                }`}
                              >
                                <td className="p-2 font-mono text-emerald-700 dark:text-emerald-400 font-semibold">{row.code}</td>
                                <td className="p-2 font-medium">{row.name}</td>
                                <td className="p-2 text-slate-500">{row.accountType}</td>
                                <td className="p-2 text-end font-mono tabular-nums">{formatMinor(row.debitMinor, trialBalance.currencyCode, trialBalance.decimalPlaces)}</td>
                                <td className="p-2 text-end font-mono tabular-nums">{formatMinor(row.creditMinor, trialBalance.currencyCode, trialBalance.decimalPlaces)}</td>
                                <td className="p-2 text-end font-mono tabular-nums font-semibold">{formatMinor(row.signedBalanceMinor, trialBalance.currencyCode, trialBalance.decimalPlaces)}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t-2 font-semibold">
                              <td className="p-2" colSpan={3}>{t.totals}</td>
                              <td className="p-2 text-end font-mono tabular-nums">{formatMinor(trialBalance.totalDebitMinor, trialBalance.currencyCode, trialBalance.decimalPlaces)}</td>
                              <td className="p-2 text-end font-mono tabular-nums">{formatMinor(trialBalance.totalCreditMinor, trialBalance.currencyCode, trialBalance.decimalPlaces)}</td>
                              <td className="p-2" />
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}
                  </ApexFormRegion>
                )}

                {/* General Ledger Drilldown Panel */}
                <ApexFormRegion
                  title={t.generalLedgerDrilldown}
                  subtitle={
                    accountLedger
                      ? `${accountLedger.account.code} — ${accountLedger.account.name} (${accountLedger.account.normalBalance})`
                      : t.selectAccountPrompt
                  }
                  actions={
                    <div className="print:hidden flex flex-wrap items-center gap-2">
                      <select
                        value={selectedAccountId}
                        onChange={(e) => setSelectedAccountId(e.target.value)}
                        className="h-8 min-w-52 rounded-md border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs"
                      >
                        <option value="">{t.accountName}…</option>
                        {accounts.filter((a) => a.allowPosting).map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} — {a.name}
                          </option>
                        ))}
                      </select>
                      {accountLedger && (
                        <Button type="button" size="sm" variant="outline" onClick={exportAccountLedgerCsv} className="h-8 text-xs gap-1.5">
                          <Download className="h-3.5 w-3.5" />
                          {t.exportCsv}
                        </Button>
                      )}
                    </div>
                  }
                >
                  {ledgerBusy ? (
                    <p className="text-xs text-slate-500">{t.loading}</p>
                  ) : !accountLedger ? (
                    <div className="py-6 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                      <FileText className="h-6 w-6 text-slate-300 dark:text-slate-700" />
                      <span>{t.selectAccountPrompt}</span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-4 text-xs bg-slate-50 dark:bg-slate-800/40 rounded-lg px-4 py-2.5">
                        <span>
                          {t.openingBalance}:{' '}
                          <strong className="font-mono">
                            {formatMinor(accountLedger.openingBalanceMinor, accountLedger.currencyCode, accountLedger.decimalPlaces)}
                          </strong>
                        </span>
                        <span>
                          {t.closingBalance}:{' '}
                          <strong className="font-mono">
                            {formatMinor(accountLedger.closingBalanceMinor, accountLedger.currencyCode, accountLedger.decimalPlaces)}
                          </strong>
                        </span>
                      </div>
                      {accountLedger.movements.length === 0 ? (
                        <p className="text-xs text-slate-500 py-3">{t.noMovements}</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b text-start">
                                <th className="p-2 text-start">{t.journalEntryDate}</th>
                                <th className="p-2 text-start">{t.journals}</th>
                                <th className="p-2 text-start">{t.journalDescription}</th>
                                <th className="p-2 text-end">{t.debit}</th>
                                <th className="p-2 text-end">{t.credit}</th>
                                <th className="p-2 text-end">{t.runningBalance}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {accountLedger.movements.map((m) => (
                                <tr key={m.lineId}>
                                  <td className="p-2 font-mono whitespace-nowrap">{m.entryDate}</td>
                                  <td className="p-2 font-mono whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => setDetailJournalId(m.journalEntryId)}
                                      className="text-emerald-700 dark:text-emerald-400 hover:underline font-semibold"
                                    >
                                      {m.journalNumber ?? '—'}
                                    </button>
                                  </td>
                                  <td className="p-2">{m.lineDescription || m.entryDescription}</td>
                                  <td className="p-2 text-end font-mono tabular-nums">
                                    {m.debitMinor > 0 ? formatMinor(m.debitMinor, accountLedger.currencyCode, accountLedger.decimalPlaces) : '—'}
                                  </td>
                                  <td className="p-2 text-end font-mono tabular-nums">
                                    {m.creditMinor > 0 ? formatMinor(m.creditMinor, accountLedger.currencyCode, accountLedger.decimalPlaces) : '—'}
                                  </td>
                                  <td className="p-2 text-end font-mono tabular-nums font-semibold">
                                    {formatMinor(m.runningBalanceMinor, accountLedger.currencyCode, accountLedger.decimalPlaces)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </ApexFormRegion>
              </>
            )}
          </div>
        )}

        {activeTab === 'periods' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <ApexFormRegion title={t.financeSettings}>
              <form className="space-y-4" onSubmit={saveFinanceSettings}>
                <ApexFormField label={t.baseCurrency} required>
                  <Input value={financeSettings.baseCurrency} maxLength={3} onChange={(e) => setFinanceSettings((v) => ({ ...v, baseCurrency: e.target.value.toUpperCase() }))} className="h-9 font-mono" required />
                </ApexFormField>
                <ApexFormField label={t.decimalPlaces}>
                  <Input type="number" min="0" max="4" value={financeSettings.decimalPlaces} onChange={(e) => setFinanceSettings((v) => ({ ...v, decimalPlaces: Number(e.target.value) }))} className="h-9 font-mono" />
                </ApexFormField>
                <ApexFormField label={t.fiscalYearStartMonth}>
                  <Input type="number" min="1" max="12" value={financeSettings.fiscalYearStartMonth} onChange={(e) => setFinanceSettings((v) => ({ ...v, fiscalYearStartMonth: Number(e.target.value) }))} className="h-9 font-mono" />
                </ApexFormField>
                <div className="flex items-center gap-2 pt-2">
                  <input type="checkbox" id="maker-checker" checked={financeSettings.requireJournalApproval} onChange={(e) => setFinanceSettings((v) => ({ ...v, requireJournalApproval: e.target.checked }))} className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                  <label htmlFor="maker-checker" className="text-xs font-medium text-slate-700 dark:text-slate-300 select-none">
                    {t.requireJournalApproval}
                  </label>
                </div>
                {settingsMessage && <p role="status" className="text-xs text-muted-foreground">{settingsMessage}</p>}
                <Button type="submit" disabled={settingsBusy}>{settingsBusy ? t.saving : t.save}</Button>
              </form>
            </ApexFormRegion>

            <ApexFormRegion
              title={`${t.periodsSettings} (FY ${fiscalYear})`}
              actions={
                <Button
                  size="sm"
                  variant="outline"
                  disabled={periodBusy !== null}
                  onClick={() => void generateFiscalYear()}
                  className="text-xs gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {periodBusy === 'generate' ? t.generating : `${t.generateFiscalYear} ${fiscalYear}`}
                </Button>
              }
            >
              <div className="space-y-2">
                {periodNotice && <p role="status" className="text-xs text-slate-600 dark:text-slate-300 pb-2">{periodNotice}</p>}
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {periods.length === 0 && !loadingPeriods ? (
                    <p className="py-4 text-xs text-slate-500">
                      {t.generateFiscalYear} {fiscalYear}
                    </p>
                  ) : (
                    periods.map((p) => (
                      <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{p.code}</span>
                          <span className="text-slate-500 ms-2">{p.name}</span>
                          <span className="block text-[11px] text-slate-400 font-mono">
                            {p.startDate} → {p.endDate}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={periodBadgeVariant(p.status)}>{p.status}</Badge>
                          {p.status === 'OPEN' && (
                            <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={periodBusy !== null} onClick={() => void runPeriodAction(p.id, 'close')}>
                              {t.close}
                            </Button>
                          )}
                          {p.status === 'CLOSED' && (
                            <>
                              <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={periodBusy !== null} onClick={() => void runPeriodAction(p.id, 'reopen')}>
                                {t.reopen}
                              </Button>
                              <Button size="sm" variant="destructive" className="h-7 text-[11px]" disabled={periodBusy !== null} onClick={() => void runPeriodAction(p.id, 'lock')}>
                                {t.lock}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </ApexFormRegion>
          </div>
        )}
      </div>

      <JournalDetailDrawer
        journalId={detailJournalId}
        decimalPlaces={financeSettings.decimalPlaces}
        onClose={() => setDetailJournalId(null)}
        onEditDraft={(journal) => {
          setEditingDraft(journal);
          setActiveTab('journals');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onActionCompleted={async () => {
          await loadJournals();
          if (activeTab === 'reports') await loadReports();
        }}
        onOpenAccountLedger={openAccountDrilldown}
      />
    </div>
  );
}
