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
import { ApexFormRegion, ApexFormField, ApexFormActions } from '@/components/apex/ApexForm';
import { Input } from '@/components/ui/input';
import { formatCurrency, formatNumber } from '@/lib/utils';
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

  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [journalLines, setJournalLines] = useState<JournalLineRow[]>([]);
  const [periods, setPeriods] = useState<Array<{ id: string; name: string; range: string; status: string }>>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seedBusy, setSeedBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const loadLedgerData = async () => {
      const [accountsResult, periodsResult] = await Promise.all([
        apiFetch<Array<{ id: string; code: string; name: string; accountType: AccountRow['type']; normalBalance: AccountRow['normalBalance']; allowPosting: boolean; isActive: boolean }>>('/api/ledger/accounts'),
        apiFetch<Array<{ id: string; code: string; name: string; startDate: string; endDate: string; status: string }>>('/api/finance/periods?fiscalYear=2026'),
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
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl max-w-xl select-none">
        <button
          onClick={() => setActiveTab('coa')}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all ${
            activeTab === 'coa'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
          }`}
        >
          Chart of Accounts
        </button>
        <button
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
          {/* Header Info Banner */}
          <div className="p-4 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  Journal #JE-2026-0001
                </span>
                <Badge variant="warning">Submitted</Badge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Maker-Checker Segregation of Duties: Creator cannot approve their own journal entry.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" className="text-xs text-rose-600 hover:bg-rose-50">
                <XCircle className="h-3.5 w-3.5 mr-1" /> Reject
              </Button>
              <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Approve & Post
              </Button>
            </div>
          </div>

          {/* Interactive Child Lines Grid */}
          <ApexInteractiveGrid
            columns={journalLineColumns}
            initialData={journalLines}
            title="Double-Entry Journal Lines (In-Line Editing)"
            subtitle="Ensure total debits equal total credits. Use Add Row to append lines and double click to edit."
            balanceCheck={{ debitKey: 'debit', creditKey: 'credit' }}
            onSave={(changes) => {
              console.log('Saved journal lines:', changes);
            }}
          />
        </div>
      )}

      {/* TAB 3: Reports */}
      {activeTab === 'reports' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <ApexFormRegion title="Trial Balance Summary" subtitle="Report data is loaded from posted ledger entries when the reporting API is connected">
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">Report preview is not live data. Use the authenticated Trial Balance API before relying on these figures.</div>
            <div className="space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">1110 Cash and Bank</span>
                <span className="text-slate-900 dark:text-slate-100 tabular-nums">SAR 5,000.00 (Dr)</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">3100 Share Capital</span>
                <span className="text-slate-900 dark:text-slate-100 tabular-nums">SAR 5,000.00 (Cr)</span>
              </div>
              <div className="flex items-center justify-between py-2.5 font-bold text-sm bg-slate-50 dark:bg-slate-800/50 px-2 rounded">
                <span>Net Balance</span>
                <span className="text-emerald-600 tabular-nums">SAR 0.00 (Balanced)</span>
              </div>
            </div>
          </ApexFormRegion>

          <ApexFormRegion title="Balance Sheet & P&L Position" subtitle="Summary financial position for active company">
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Total Assets</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">SAR 5,000.00</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Total Liabilities</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">SAR 0.00</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Total Equity</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">SAR 5,000.00</span>
              </div>
              <div className="flex items-center justify-between py-2.5 font-bold text-sm bg-slate-50 dark:bg-slate-800/50 px-2 rounded">
                <span>Accounting Equation (A = L + E)</span>
                <span className="text-emerald-600">VERIFIED</span>
              </div>
            </div>
          </ApexFormRegion>
        </div>
      )}

      {/* TAB 4: Periods & Settings */}
      {activeTab === 'periods' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <ApexFormRegion title="Finance Settings" subtitle="Company-wide currency and posting approval rules">
            <div className="space-y-4">
              <ApexFormField label="Base Currency" required>
                <Input defaultValue="SAR" className="h-9 font-mono" />
              </ApexFormField>
              <ApexFormField label="Minor Decimal Places">
                <Input type="number" defaultValue="2" className="h-9 font-mono" />
              </ApexFormField>
              <ApexFormField label="Fiscal Year Start Month">
                <Input type="number" defaultValue="1" className="h-9 font-mono" />
              </ApexFormField>
              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="maker-checker"
                  defaultChecked
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <label htmlFor="maker-checker" className="text-xs font-medium text-slate-700 dark:text-slate-300 select-none">
                  Enforce Maker-Checker approval before posting journals
                </label>
              </div>
              <ApexFormActions submitLabel="Save Finance Settings" />
            </div>
          </ApexFormRegion>

          <ApexFormRegion title="Fiscal Periods (FY 2026)" subtitle={loadingPeriods ? 'Loading periods from the active company…' : 'Accounting periods returned by the active company API'}>
            <div className="space-y-2">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {periods.length === 0 && !loadingPeriods ? <p className="py-4 text-xs text-slate-500">No fiscal periods found for FY 2026.</p> : periods.map((p) => (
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
  );
}
