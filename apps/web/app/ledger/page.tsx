'use client';

import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Plus,
  Sparkles,
  FileText,
  Calendar,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Sliders,
  DollarSign,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexInteractiveGrid, GridColumn } from '@/components/apex/ApexInteractiveGrid';
import { ApexFormRegion, ApexFormField } from '@/components/apex/ApexForm';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';

// Account model
interface AccountRow {
  id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  normalBalance: 'DEBIT' | 'CREDIT';
  allowPosting: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
}

// Journal line model
interface JournalLineRow {
  id: string;
  account: string;
  branch: string;
  memo: string;
  debit: number;
  credit: number;
}

export default function LedgerPage() {
  const [activeTab, setActiveTab] = useState<'coa' | 'journals' | 'reports' | 'periods'>('coa');
  const [journalStatusFilter, setJournalStatusFilter] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'coa' || tab === 'journals' || tab === 'reports' || tab === 'periods') setActiveTab(tab);
    const status = params.get('status');
    if (status === 'DRAFT' || status === 'SUBMITTED' || status === 'APPROVED' || status === 'POSTED' || status === 'REVERSED') setJournalStatusFilter(status);
  }, []);

  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [journalLines, setJournalLines] = useState<JournalLineRow[]>([]);
  const [periods, setPeriods] = useState<Array<{ id: string; name: string; range: string; status: string }>>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seedBusy, setSeedBusy] = useState(false);
  const [journals, setJournals] = useState<Array<{id:string; journalNumber:string|null; entryDate:string; description:string; status:string; currencyCode:string; totalDebitMinor:number; totalCreditMinor:number; lineCount:number}>>([]);
  const [loadingJournals, setLoadingJournals] = useState(false);
  const [journalBusy, setJournalBusy] = useState(false);
  const [journalError, setJournalError] = useState<string | null>(null);
  const [journalDate, setJournalDate] = useState(() => { const now = new Date(); return now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0'); });
  const [journalDescription, setJournalDescription] = useState('');
  const [debitAccountId, setDebitAccountId] = useState('');
  const [creditAccountId, setCreditAccountId] = useState('');
  const [journalAmount, setJournalAmount] = useState('');
  const [report, setReport] = useState<any>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [financeSettings, setFinanceSettings] = useState({ baseCurrency: 'SAR', decimalPlaces: 2, fiscalYearStartMonth: 1, requireJournalApproval: true });
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);


  useEffect(() => {
    let active = true;
    const loadLedgerData = async () => {
      const [accountsResult, periodsResult, settingsResult] = await Promise.all([
        apiFetch<Array<{ id: string; code: string; name: string; accountType: AccountRow['type']; normalBalance: AccountRow['normalBalance']; allowPosting: boolean; isActive: boolean }>>('/api/ledger/accounts'),
        apiFetch<Array<{ id: string; code: string; name: string; startDate: string; endDate: string; status: string }>>('/api/finance/periods?fiscalYear=' + new Date().getFullYear()),
        apiFetch<{ baseCurrency: string; decimalPlaces: number; fiscalYearStartMonth: number; requireJournalApproval: boolean }>('/api/finance/settings'),
      ]);
      if (!active) return;
      if (accountsResult.data) {
        setAccounts(accountsResult.data.map((account) => ({
          id: account.id,
          code: account.code,
          name: account.name,
          type: account.accountType,
          normalBalance: account.normalBalance,
          allowPosting: account.allowPosting,
          status: account.isActive ? 'ACTIVE' : 'ARCHIVED',
        })));
      } else if (accountsResult.status !== 401) {
        setLoadError(accountsResult.error ?? 'Unable to load the chart of accounts.');
      }
      if (settingsResult.data) setFinanceSettings({ baseCurrency: settingsResult.data.baseCurrency, decimalPlaces: settingsResult.data.decimalPlaces, fiscalYearStartMonth: settingsResult.data.fiscalYearStartMonth, requireJournalApproval: settingsResult.data.requireJournalApproval });
      if (periodsResult.data) {
        setPeriods(periodsResult.data.map((period) => ({
          id: period.id,
          name: period.name,
          range: `${period.startDate} → ${period.endDate}`,
          status: period.status,
        })));
      } else if (!loadError && periodsResult.status !== 401) {
        setLoadError(periodsResult.error ?? 'Unable to load accounting periods.');
      }
      setLoadingAccounts(false);
      setLoadingPeriods(false);
    };
    void loadLedgerData();
    return () => { active = false; };
  }, []);

  const seedStarterAccounts = async () => {
    setSeedBusy(true);
    setLoadError(null);
    const csrf = await apiFetch<{ csrfToken: string }>('/api/auth/csrf');
    if (!csrf.data?.csrfToken) {
      setLoadError(csrf.error ?? 'Unable to initialize secure request. Please sign in again.');
      setSeedBusy(false);
      return;
    }
    const seeded = await apiFetch<{ createdCount: number }>('/api/ledger/accounts/seed-starter', {
      method: 'POST',
      headers: { 'x-mfc-csrf': csrf.data.csrfToken },
    });
    if (!seeded.data) {
      setLoadError(seeded.error ?? 'Starter accounts could not be created.');
      setSeedBusy(false);
      return;
    }
    const refreshed = await apiFetch<Array<{ id: string; code: string; name: string; accountType: AccountRow['type']; normalBalance: AccountRow['normalBalance']; allowPosting: boolean; isActive: boolean }>>('/api/ledger/accounts');
    if (refreshed.data) {
      setAccounts(refreshed.data.map((account) => ({
        id: account.id, code: account.code, name: account.name, type: account.accountType,
        normalBalance: account.normalBalance, allowPosting: account.allowPosting,
        status: account.isActive ? 'ACTIVE' : 'ARCHIVED',
      })));
    } else {
      setLoadError(refreshed.error ?? 'Accounts were created but the list could not be refreshed.');
    }
    setSeedBusy(false);
  };


  const getCsrfHeaders = async () => {
    const result = await apiFetch<{ csrfToken: string }>('/api/auth/csrf');
    if (!result.data?.csrfToken) throw new Error(result.error ?? 'Secure session expired. Please sign in again.');
    return { 'x-mfc-csrf': result.data.csrfToken };
  };

  const loadJournals = async () => {
    setLoadingJournals(true);
    setJournalError(null);
    const statusQuery = journalStatusFilter ? `&status=${encodeURIComponent(journalStatusFilter)}` : '';
    const result = await apiFetch<{items: typeof journals; total:number; limit:number; offset:number}>(`/api/ledger/journals?limit=100&offset=0${statusQuery}`);
    if (result.data) setJournals(result.data.items);
    else setJournalError(result.error ?? 'Unable to load journal entries.');
    setLoadingJournals(false);
  };

  const loadReports = async () => {
    setReportBusy(true);
    setReportError(null);
    const result = await apiFetch<any>('/api/ledger/reports/financial-statements');
    if (result.data) setReport(result.data);
    else setReportError(result.error ?? 'Unable to load financial reports.');
    setReportBusy(false);
  };

  useEffect(() => {
    if (activeTab === 'journals') void loadJournals();
    if (activeTab === 'reports') void loadReports();
  }, [activeTab, journalStatusFilter]);

  const createJournal = async (event: React.FormEvent) => {
    event.preventDefault();
    setJournalBusy(true);
    setJournalError(null);
    try {
      const headers = await getCsrfHeaders();
      const scale = 10 ** financeSettings.decimalPlaces;
      const amount = Math.round(Number(journalAmount) * scale);
      if (!Number.isSafeInteger(amount) || amount <= 0 || Math.abs(Number(journalAmount) * scale - amount) > 1e-7) throw new Error(`Enter a valid positive amount (${financeSettings.decimalPlaces} decimal places).`);
      if (!debitAccountId || !creditAccountId || debitAccountId === creditAccountId) throw new Error('Choose two different posting accounts.');
      const result = await apiFetch('/api/ledger/journals', {
        method: 'POST', headers,
        body: JSON.stringify({
          entryDate: journalDate,
          description: journalDescription,
          currencyCode: financeSettings.baseCurrency,
          idempotencyKey: crypto.randomUUID(),
          lines: [
            { accountId: debitAccountId, debitMinor: amount, creditMinor: 0 },
            { accountId: creditAccountId, debitMinor: 0, creditMinor: amount },
          ],
        }),
      });
      if (result.error) throw new Error(result.error);
      setJournalDescription('');
      setJournalAmount('');
      await loadJournals();
    } catch (error) {
      setJournalError(error instanceof Error ? error.message : 'Unable to create journal.');
    } finally {
      setJournalBusy(false);
    }
  };

  const saveFinanceSettings = async (event: React.FormEvent) => {
    event.preventDefault(); setSettingsBusy(true); setSettingsMessage(null);
    try {
      const headers = await getCsrfHeaders();
      const result = await apiFetch('/api/finance/settings', { method: 'PUT', headers, body: JSON.stringify(financeSettings) });
      if (result.error) throw new Error(result.error);
      setSettingsMessage('Finance settings saved.');
    } catch (error) { setSettingsMessage(error instanceof Error ? error.message : 'Unable to save finance settings.'); }
    finally { setSettingsBusy(false); }
  };

  const formatMinor = (minor: number, currencyCode = financeSettings.baseCurrency, decimalPlaces = financeSettings.decimalPlaces) => `${currencyCode} ${(minor / (10 ** decimalPlaces)).toLocaleString('en-US', { minimumFractionDigits: decimalPlaces, maximumFractionDigits: decimalPlaces })}`;

  const runJournalAction = async (id: string, action: 'submit'|'approve'|'post'|'reject'|'reverse') => {
    if (action === 'reject' && !window.confirm('Reject this submitted journal? This action will be recorded in the audit trail.')) return;
    if (action === 'reverse' && !window.confirm('Create a reversal for this posted journal? This action will be recorded in the audit trail.')) return;
    setJournalBusy(true);
    setJournalError(null);
    try {
      const headers = await getCsrfHeaders();
      const body = action === 'reject' ? JSON.stringify({reason:'Rejected from ledger workspace'}) : action === 'reverse' ? JSON.stringify({reason:'Reversal from ledger workspace'}) : undefined;
      const result = await apiFetch(`/api/ledger/journals/${id}/${action}`, { method:'POST', headers, ...(body ? {body} : {}) });
      if (result.error) throw new Error(result.error);
      await loadJournals();
    } catch (error) {
      setJournalError(error instanceof Error ? error.message : 'Journal workflow action failed.');
    } finally {
      setJournalBusy(false);
    }
  };

  // CoA Columns
  const coaColumns: GridColumn<AccountRow>[] = [
    { key: 'code', label: 'Code', width: '100px' },
    { key: 'name', label: 'Account Name', width: '260px' },
    {
      key: 'type',
      label: 'Type',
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
      label: 'Normal Balance',
      type: 'select',
      width: '130px',
      options: [
        { value: 'DEBIT', label: 'Debit' },
        { value: 'CREDIT', label: 'Credit' },
      ],
    },
    {
      key: 'allowPosting',
      label: 'Allow Posting',
      type: 'boolean',
      width: '110px',
      render: (val) => (
        <Badge variant={val ? 'success' : 'outline'}>
          {val ? 'Postable' : 'Header only'}
        </Badge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      width: '110px',
      options: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'ARCHIVED', label: 'Archived' },
      ],
      render: (val) => <Badge variant={val === 'ACTIVE' ? 'success' : 'secondary'}>{val}</Badge>,
    },
  ];

  // Journal Lines Columns
  const journalLineColumns: GridColumn<JournalLineRow>[] = [
    {
      key: 'account',
      label: 'Account',
      type: 'select',
      width: '240px',
      options: accounts
        .filter((a) => a.allowPosting)
        .map((a) => ({ value: `${a.code} — ${a.name}`, label: `${a.code} — ${a.name}` })),
    },
    { key: 'branch', label: 'Branch', width: '160px' },
    { key: 'memo', label: 'Line Memo', width: '220px' },
    {
      key: 'debit',
      label: 'Debit (SAR)',
      type: 'currency',
      align: 'right',
      aggregate: 'sum',
      width: '130px',
    },
    {
      key: 'credit',
      label: 'Credit (SAR)',
      type: 'currency',
      align: 'right',
      aggregate: 'sum',
      width: '130px',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Unified Page Header */}
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Accounting & Ledger' }]}
        title="Double-Entry Accounting & Ledger"
        subtitle="Manage chart of accounts, balanced multi-line journals with maker-checker approvals, statements, and fiscal periods."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={seedStarterAccounts}
              disabled={seedBusy}
              className="gap-1.5 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              {seedBusy ? 'Seeding…' : 'Seed Starter CoA'}
            </Button>
          </div>
        }
      />

      {loadError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{loadError}</div>}

      {/* 2. Sub-tab segmented control */}
      <div role="group" aria-label="Ledger workspaces" className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl max-w-xl select-none">
        <button
          type="button"
          aria-pressed={activeTab === 'coa'}
          onClick={() => setActiveTab('coa')}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 ${
            activeTab === 'coa'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
          }`}
        >
          Chart of Accounts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'journals'}
          aria-controls="ledger-workspace-panel"
          onClick={() => setActiveTab('journals')}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all ${
            activeTab === 'journals'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
          }`}
        >
          Journals & Lines
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reports'}
          aria-controls="ledger-workspace-panel"
          onClick={() => setActiveTab('reports')}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all ${
            activeTab === 'reports'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
          }`}
        >
          Reports
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'periods'}
          aria-controls="ledger-workspace-panel"
          onClick={() => setActiveTab('periods')}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all ${
            activeTab === 'periods'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
          }`}
        >
          Periods & Settings
        </button>
      </div>

      {/* TAB 1: Chart of Accounts */}
      <div id="ledger-workspace-panel">
      {activeTab === 'coa' && (
        <div className="space-y-4">
          <ApexInteractiveGrid
            columns={coaColumns}
            initialData={accounts}
            title="Chart of Accounts"
            subtitle={loadingAccounts ? 'Loading accounts from the active company…' : 'Live accounts from the active company. Changes must be saved through an authorized ledger operation.'}
            onSave={async ({ modified, added, deleted }) => {
              const csrf = await apiFetch<{ csrfToken: string }>('/api/auth/csrf');
              if (!csrf.data?.csrfToken) {
                throw new Error(csrf.error ?? 'Unable to initialize a secure request. Please sign in again.');
              }
              const headers = { 'x-mfc-csrf': csrf.data.csrfToken };
              const toPayload = (account: AccountRow) => ({
                code: account.code,
                name: account.name,
                accountType: account.type,
                normalBalance: account.normalBalance,
                allowPosting: account.allowPosting,
                isActive: account.status === 'ACTIVE',
              });
              for (const account of added) {
                const result = await apiFetch('/api/ledger/accounts', {
                  method: 'POST', headers, body: JSON.stringify(toPayload(account)),
                });
                if (result.error) throw new Error(result.error);
              }
              for (const account of modified) {
                const result = await apiFetch(`/api/ledger/accounts/${account.id}`, {
                  method: 'PATCH', headers, body: JSON.stringify(toPayload(account)),
                });
                if (result.error) throw new Error(result.error);
              }
              for (const id of deleted) {
                const result = await apiFetch(`/api/ledger/accounts/${id}`, {
                  method: 'DELETE', headers,
                });
                if (result.error) throw new Error(result.error);
              }
              const refreshed = await apiFetch<Array<{ id: string; code: string; name: string; accountType: AccountRow['type']; normalBalance: AccountRow['normalBalance']; allowPosting: boolean; isActive: boolean }>>('/api/ledger/accounts');
              if (!refreshed.data) throw new Error(refreshed.error ?? 'Changes were sent but the account list could not be refreshed.');
              setAccounts(refreshed.data.map((account) => ({
                id: account.id, code: account.code, name: account.name, type: account.accountType,
                normalBalance: account.normalBalance, allowPosting: account.allowPosting,
                status: account.isActive ? 'ACTIVE' : 'ARCHIVED',
              })));
            }}
          />
        </div>
      )}

      {/* TAB 2: Journals & Lines */}
      {activeTab === 'journals' && (
        <div className="space-y-6">
          <ApexFormRegion title="Create balanced journal draft" subtitle={`Creates a real DRAFT using ${financeSettings.baseCurrency} with ${financeSettings.decimalPlaces} decimal places.`}>
            <form onSubmit={createJournal} className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div><label htmlFor="journal-entry-date" className="text-xs font-medium">Entry date</label><Input id="journal-entry-date" type="date" value={journalDate} onChange={e=>setJournalDate(e.target.value)} required /></div>
              <div><label htmlFor="journal-description" className="text-xs font-medium">Description</label><Input id="journal-description" value={journalDescription} onChange={e=>setJournalDescription(e.target.value)} maxLength={400} required placeholder="Journal description" /></div>
              <div><label htmlFor="journal-debit-account" className="text-xs font-medium">Debit account</label><select id="journal-debit-account" className="w-full h-9 rounded-md border bg-background px-3 text-sm" value={debitAccountId} onChange={e=>setDebitAccountId(e.target.value)} required><option value="">Select account</option>{accounts.filter(a=>a.allowPosting&&a.status==='ACTIVE').map(a=><option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select></div>
              <div><label htmlFor="journal-credit-account" className="text-xs font-medium">Credit account</label><select id="journal-credit-account" className="w-full h-9 rounded-md border bg-background px-3 text-sm" value={creditAccountId} onChange={e=>setCreditAccountId(e.target.value)} required><option value="">Select account</option>{accounts.filter(a=>a.allowPosting&&a.status==='ACTIVE').map(a=><option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select></div>
              <div><label htmlFor="journal-amount" className="text-xs font-medium">Amount ({financeSettings.baseCurrency})</label><Input id="journal-amount" type="number" min={1 / (10 ** financeSettings.decimalPlaces)} step={1 / (10 ** financeSettings.decimalPlaces)} value={journalAmount} onChange={e=>setJournalAmount(e.target.value)} required /></div>
              <div className="flex items-end"><Button type="submit" disabled={journalBusy||accounts.filter(a=>a.allowPosting&&a.status==='ACTIVE').length<2}><Plus className="h-4 w-4 mr-1"/> {journalBusy?'Saving…':'Create draft'}</Button></div>
            </form>
          </ApexFormRegion>
          {journalError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{journalError}</div>}
          <ApexFormRegion title="Journal register" subtitle={loadingJournals?'Loading journal entries…':'Live journal entries from the active company API'}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="journal-status-filter" className="text-xs font-medium text-slate-600 dark:text-slate-300">Filter by workflow status</label>
              <select id="journal-status-filter" value={journalStatusFilter} onChange={(event) => setJournalStatusFilter(event.target.value)} className="h-9 min-w-44 rounded-md border border-slate-200 bg-background px-3 text-xs dark:border-slate-700">
                <option value="">All statuses</option><option value="DRAFT">Draft</option><option value="SUBMITTED">Submitted</option><option value="APPROVED">Approved</option><option value="POSTED">Posted</option><option value="REVERSED">Reversed</option>
              </select>
            </div>
            {loadingJournals ? <p className="text-sm text-muted-foreground" role="status">Loading…</p> : journalError ? <p className="text-sm text-rose-700 dark:text-rose-300" role="alert">{journalError}</p> : journals.length===0 ? <p className="text-sm text-muted-foreground py-4">No journal entries match this filter.</p> : (
              <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="border-b text-left"><th className="p-2">Journal</th><th className="p-2">Date</th><th className="p-2">Description</th><th className="p-2">Status</th><th className="p-2 text-right">Debit ({financeSettings.baseCurrency})</th><th className="p-2">Actions</th></tr></thead><tbody>
                {journals.map(j=><tr key={j.id} className="border-b align-top"><td className="p-2 font-mono">{j.journalNumber??'Draft'}</td><td className="p-2 whitespace-nowrap">{j.entryDate}</td><td className="p-2 min-w-40">{j.description}<div className="text-slate-400">{j.lineCount} lines · {j.currencyCode}</div></td><td className="p-2"><Badge variant={j.status==='POSTED'?'success':j.status==='SUBMITTED'?'warning':'secondary'}>{j.status}</Badge></td><td className="p-2 text-right font-mono">{formatMinor(j.totalDebitMinor, j.currencyCode)}</td><td className="p-2"><div className="flex flex-wrap gap-1">
                  {j.status==='DRAFT'&&<Button size="sm" variant="outline" disabled={journalBusy} onClick={()=>void runJournalAction(j.id,'submit')}>Submit</Button>}
                  {j.status==='SUBMITTED'&&<><Button size="sm" variant="outline" disabled={journalBusy} onClick={()=>void runJournalAction(j.id,'approve')}>Approve</Button><Button size="sm" variant="outline" disabled={journalBusy} onClick={()=>void runJournalAction(j.id,'reject')}>Reject</Button></>}
                  {j.status==='APPROVED'&&<Button size="sm" disabled={journalBusy} onClick={()=>void runJournalAction(j.id,'post')}>Post</Button>}
                  {(j.status==='POSTED'||j.status==='REVERSED')&&j.status==='POSTED'&&<Button size="sm" variant="outline" disabled={journalBusy} onClick={()=>void runJournalAction(j.id,'reverse')}>Reverse</Button>}
                </div></td></tr>)}
              </tbody></table></div>
            )}
          </ApexFormRegion>
        </div>
      )}

      {/* TAB 3: Reports */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          {reportError&&<div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{reportError}</div>}
          {reportBusy?<p className="text-sm text-muted-foreground">Loading posted ledger reports…</p>:report?(
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <ApexFormRegion title="Income Statement" subtitle="Revenue and expense totals calculated from posted ledger balances">
                <div className="space-y-2 text-xs">
                  
                  <div className="flex justify-between border-b py-2"><span>Revenue</span><strong>{formatMinor(report.incomeStatement.totalRevenueMinor, report.currencyCode, report.decimalPlaces)}</strong></div>
                  <div className="flex justify-between border-b py-2"><span>Expenses</span><strong>{formatMinor(report.incomeStatement.totalExpenseMinor, report.currencyCode, report.decimalPlaces)}</strong></div>
                  <div className="flex justify-between border-b py-2"><span>Net income</span><strong>{formatMinor(report.incomeStatement.netIncomeMinor, report.currencyCode, report.decimalPlaces)}</strong></div>
                </div>
              </ApexFormRegion>
              <ApexFormRegion title="Balance Sheet" subtitle="Computed from posted ledger balances">
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between border-b py-2"><span>Total assets</span><strong>{formatMinor(report.balanceSheet.totalAssetsMinor, report.currencyCode, report.decimalPlaces)}</strong></div>
                  <div className="flex justify-between border-b py-2"><span>Total liabilities</span><strong>{formatMinor(report.balanceSheet.totalLiabilitiesMinor, report.currencyCode, report.decimalPlaces)}</strong></div>
                  <div className="flex justify-between border-b py-2"><span>Total equity</span><strong>{formatMinor(report.balanceSheet.totalEquityMinor, report.currencyCode, report.decimalPlaces)}</strong></div>
                  <div className="flex justify-between border-b py-2"><span>Liabilities + equity + current income</span><strong>{formatMinor(report.balanceSheet.totalLiabilitiesAndEquityMinor, report.currencyCode, report.decimalPlaces)}</strong></div>
                  <div className="flex justify-between py-2 font-bold"><span>Accounting equation</span><Badge variant={report.balanceSheet.balanced?'success':'destructive'}>{report.balanceSheet.balanced?'BALANCED':'OUT OF BALANCE'}</Badge></div>
                </div>
              </ApexFormRegion>
            </div>
          ):<p className="text-sm text-muted-foreground">No report data available.</p>}
        </div>
      )}

      {/* TAB 4: Periods & Settings */}
      {activeTab === 'periods' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <ApexFormRegion title="Finance Settings" subtitle="Live company-wide currency and posting approval rules">
            <form className="space-y-4" onSubmit={saveFinanceSettings}>
              <ApexFormField label="Base Currency" required>
                <Input value={financeSettings.baseCurrency} maxLength={3} onChange={e => setFinanceSettings(v => ({ ...v, baseCurrency: e.target.value.toUpperCase() }))} className="h-9 font-mono" required />
              </ApexFormField>
              <ApexFormField label="Minor Decimal Places">
                <Input type="number" min="0" max="4" value={financeSettings.decimalPlaces} onChange={e => setFinanceSettings(v => ({ ...v, decimalPlaces: Number(e.target.value) }))} className="h-9 font-mono" />
              </ApexFormField>
              <ApexFormField label="Fiscal Year Start Month">
                <Input type="number" min="1" max="12" value={financeSettings.fiscalYearStartMonth} onChange={e => setFinanceSettings(v => ({ ...v, fiscalYearStartMonth: Number(e.target.value) }))} className="h-9 font-mono" />
              </ApexFormField>
              <div className="flex items-center gap-2 pt-2">
                <input type="checkbox" id="maker-checker" checked={financeSettings.requireJournalApproval} onChange={e => setFinanceSettings(v => ({ ...v, requireJournalApproval: e.target.checked }))} className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                <label htmlFor="maker-checker" className="text-xs font-medium text-slate-700 dark:text-slate-300 select-none">Enforce Maker-Checker approval before posting journals</label>
              </div>
              {settingsMessage && <p role="status" className="text-xs text-muted-foreground">{settingsMessage}</p>}
              <Button type="submit" disabled={settingsBusy}>{settingsBusy ? 'Saving…' : 'Save Finance Settings'}</Button>
            </form>
          </ApexFormRegion>

          <ApexFormRegion title={"Fiscal Periods (FY " + new Date().getFullYear() + ")"} subtitle={loadingPeriods ? 'Loading periods from the active company…' : 'Accounting periods returned by the active company API'}>
            <div className="space-y-2">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {periods.length === 0 && !loadingPeriods ? <p className="py-4 text-xs text-slate-500">No fiscal periods found for the current fiscal year.</p> : periods.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{p.id}</span>
                      <span className="text-slate-400 ml-2">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="success">{p.status}</Badge>
                      <span className="text-[10px] text-slate-400">Lifecycle actions are managed through the Finance API.</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </ApexFormRegion>
        </div>
      )}
      </div>
    </div>
  );
}
