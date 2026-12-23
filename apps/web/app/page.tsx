'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CircleAlert,
  ClipboardCheck,
  FileBarChart,
  Plus,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { MonthlyTrendPoint, RevenueExpenseChart } from '@/components/apex/RevenueExpenseChart';
import { useI18n } from '@/components/apex/I18nProvider';
import { apiFetch } from '@/lib/api';

type Account = {
  id: string;
  code: string;
  name: string;
  accountType: string;
  allowPosting: boolean;
  isActive: boolean;
};

type Journal = {
  id: string;
  journalNumber: string | null;
  entryDate: string;
  description: string;
  status: string;
  currencyCode: string;
  totalDebitMinor: number;
  totalCreditMinor: number;
  lineCount: number;
};

type Period = {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
};

type FinanceSettings = {
  baseCurrency: string;
  decimalPlaces: number;
};

type FinancialStatements = {
  currencyCode: string;
  decimalPlaces: number;
  incomeStatement: {
    totalRevenueMinor: number;
    totalExpenseMinor: number;
    netIncomeMinor: number;
  };
  balanceSheet: {
    totalAssetsMinor: number;
    totalLiabilitiesMinor: number;
    totalEquityMinor: number;
    balanced: boolean;
  };
};

type DashboardData = {
  accounts: Account[] | null;
  periods: Period[] | null;
  journals: Journal[] | null;
  journalTotal: number | null;
  draftCount: number | null;
  reviewCount: number | null;
  approvedCount: number | null;
  statements: FinancialStatements | null;
  settings: FinanceSettings | null;
};

const emptyData: DashboardData = {
  accounts: null,
  periods: null,
  journals: null,
  journalTotal: null,
  draftCount: null,
  reviewCount: null,
  approvedCount: null,
  statements: null,
  settings: null,
};

function formatMinor(value: number, currency: string, decimalPlaces: number) {
  const amount = value / (10 ** decimalPlaces);
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).format(amount);
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function statusVariant(status: string): 'success' | 'warning' | 'info' | 'secondary' | 'destructive' {
  switch (status.toUpperCase()) {
    case 'POSTED':
    case 'OPEN':
      return 'success';
    case 'SUBMITTED':
      return 'warning';
    case 'APPROVED':
      return 'info';
    case 'REJECTED':
    case 'LOCKED':
      return 'destructive';
    default:
      return 'secondary';
  }
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  loading,
  href,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ElementType;
  loading: boolean;
  href?: string;
}) {
  const content = (
    <div className="h-full rounded-lg border border-slate-200 bg-white p-4 transition-colors dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="mt-2 truncate text-2xl font-semibold tracking-tight tabular-nums text-slate-950 dark:text-slate-50" aria-live="polite">
            {loading ? 'Loading…' : value}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p>
        </div>
        <span className="rounded-md bg-emerald-50 p-2 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
    </div>
  );

  return href ? <Link href={href} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2">{content}</Link> : content;
}

export default function DashboardPage() {
  const { t } = useI18n();
  const [data, setData] = useState<DashboardData>(emptyData);
  const [trendYear, setTrendYear] = useState(() => new Date().getFullYear());
  const [trends, setTrends] = useState<MonthlyTrendPoint[]>([]);
  const [trendsLoading, setTrendsLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    let active = true;
    const loadTrends = async () => {
      setTrendsLoading(true);
      const res = await apiFetch<{ months: MonthlyTrendPoint[] }>(
        `/api/ledger/reports/monthly-trends?year=${trendYear}`,
      );
      if (!active) return;
      if (res.data?.months) setTrends(res.data.months);
      else setTrends([]);
      setTrendsLoading(false);
    };
    void loadTrends();
    return () => { active = false; };
  }, [trendYear, refreshKey]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const fiscalYear = new Date().getFullYear();
      const [
        accountsResult,
        periodsResult,
        journalsResult,
        draftsResult,
        reviewResult,
        approvedResult,
        statementsResult,
        settingsResult,
      ] = await Promise.all([
        apiFetch<Account[]>('/api/ledger/accounts'),
        apiFetch<Period[]>(`/api/finance/periods?fiscalYear=${fiscalYear}`),
        apiFetch<{ items: Journal[]; total: number }>('/api/ledger/journals?limit=8&offset=0'),
        apiFetch<{ items: Journal[]; total: number }>('/api/ledger/journals?status=DRAFT&limit=1&offset=0'),
        apiFetch<{ items: Journal[]; total: number }>('/api/ledger/journals?status=SUBMITTED&limit=1&offset=0'),
        apiFetch<{ items: Journal[]; total: number }>('/api/ledger/journals?status=APPROVED&limit=1&offset=0'),
        apiFetch<FinancialStatements>('/api/ledger/reports/financial-statements'),
        apiFetch<FinanceSettings>('/api/finance/settings'),
      ]);

      if (!active) return;
      const nextErrors: string[] = [];
      if (!accountsResult.data) nextErrors.push(`Chart of accounts: ${accountsResult.error ?? 'unavailable'}`);
      if (!periodsResult.data) nextErrors.push(`Fiscal periods: ${periodsResult.error ?? 'unavailable'}`);
      if (!journalsResult.data) nextErrors.push(`Journal register: ${journalsResult.error ?? 'unavailable'}`);
      if (!draftsResult.data) nextErrors.push(`Draft queue: ${draftsResult.error ?? 'unavailable'}`);
      if (!reviewResult.data) nextErrors.push(`Approval queue: ${reviewResult.error ?? 'unavailable'}`);
      if (!approvedResult.data) nextErrors.push(`Approved queue: ${approvedResult.error ?? 'unavailable'}`);
      if (!statementsResult.data) nextErrors.push(`Financial snapshot: ${statementsResult.error ?? 'unavailable'}`);
      if (!settingsResult.data) nextErrors.push(`Finance settings: ${settingsResult.error ?? 'unavailable'}`);

      setData({
        accounts: accountsResult.data ?? null,
        periods: periodsResult.data ?? null,
        journals: journalsResult.data?.items ?? null,
        journalTotal: journalsResult.data?.total ?? null,
        draftCount: draftsResult.data?.total ?? null,
        reviewCount: reviewResult.data?.total ?? null,
        approvedCount: approvedResult.data?.total ?? null,
        statements: statementsResult.data ?? null,
        settings: settingsResult.data ?? null,
      });
      setErrors(nextErrors);
      setUpdatedAt(new Date());
      setLoading(false);
    };

    void load();
    return () => { active = false; };
  }, [refreshKey]);

  const currency = data.statements?.currencyCode ?? data.settings?.baseCurrency ?? '—';
  const decimalPlaces = data.statements?.decimalPlaces ?? data.settings?.decimalPlaces ?? 2;
  const openPeriods = data.periods?.filter((period) => period.status === 'OPEN').length;
  const activeAccounts = data.accounts?.filter((account) => account.isActive).length;
  const postableAccounts = data.accounts?.filter((account) => account.isActive && account.allowPosting).length;

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6">
      <ApexPageHeader
        breadcrumbs={[{ label: t.home }, { label: t.overview }]}
        title={t.dashboardTitle}
        subtitle={t.dashboardSubtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} className="gap-2">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              {t.refresh}
            </Button>
            <Link href="/interactive-grid">
              <Button size="sm" className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t.openWorkbench}
              </Button>
            </Link>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs dark:border-slate-800">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <Activity className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          <span>Company workspace</span>
          <span className="text-slate-300 dark:text-slate-700">/</span>
          <span>{new Date().getFullYear()} fiscal year</span>
        </div>
        <p className="text-slate-500" aria-live="polite">
          {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : 'Waiting for live company data'}
        </p>
      </div>

      {errors.length > 0 && (
        <section className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-900/70 dark:bg-amber-950/30" aria-labelledby="data-issues-title">
          <div className="flex items-start gap-3">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="data-issues-title" className="text-sm font-semibold text-amber-950 dark:text-amber-100">Some workspace data could not be loaded</h2>
              <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">Unavailable sections are left blank rather than replaced with sample figures.</p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-amber-900 dark:text-amber-200">
                {errors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            </div>
          </div>
        </section>
      )}

      <section aria-labelledby="financial-position-title" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="financial-position-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">Financial position</h2>
            <p className="mt-0.5 text-xs text-slate-500">Posted ledger balances · {currency}</p>
          </div>
          <Link href="/ledger?tab=reports" className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-300">
            View reports <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label={t.totalRevenue} value={data.statements ? formatMinor(data.statements.incomeStatement.totalRevenueMinor, currency, decimalPlaces) : '—'} detail={t.incomeStatement} icon={ArrowUpRight} loading={loading && !data.statements} />
          <MetricCard label={t.totalExpenses} value={data.statements ? formatMinor(data.statements.incomeStatement.totalExpenseMinor, currency, decimalPlaces) : '—'} detail={t.incomeStatement} icon={ArrowDownRight} loading={loading && !data.statements} />
          <MetricCard label={t.netIncome} value={data.statements ? formatMinor(data.statements.incomeStatement.netIncomeMinor, currency, decimalPlaces) : '—'} detail={t.revenueExpenseTrend} icon={Wallet} loading={loading && !data.statements} />
          <MetricCard label={t.totalAssets} value={data.statements ? formatMinor(data.statements.balanceSheet.totalAssetsMinor, currency, decimalPlaces) : '—'} detail={data.statements ? (data.statements.balanceSheet.balanced ? t.balancedBadge : t.outOfBalanceBadge) : t.balanceSheet} icon={FileBarChart} loading={loading && !data.statements} />
        </div>
      </section>

      <RevenueExpenseChart
        months={trends}
        currencyCode={currency === '—' ? 'SAR' : currency}
        decimalPlaces={decimalPlaces}
        year={trendYear}
        onYearChange={setTrendYear}
        loading={trendsLoading}
      />

      <section aria-labelledby="work-queues-title" className="space-y-3">
        <div>
          <h2 id="work-queues-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.quickActions}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{t.journalRegister}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label={t.journals} value={data.journalTotal === null ? '—' : data.journalTotal.toLocaleString()} detail={t.journalRegister} icon={BookOpen} loading={loading && data.journalTotal === null} href="/ledger?tab=journals" />
          <MetricCard label={t.draft} value={data.draftCount === null ? '—' : data.draftCount.toLocaleString()} detail={t.submitForApproval} icon={ClipboardCheck} loading={loading && data.draftCount === null} href="/ledger?tab=journals&status=DRAFT" />
          <MetricCard label={t.pendingReview} value={data.reviewCount === null ? '—' : data.reviewCount.toLocaleString()} detail={t.submitted} icon={Activity} loading={loading && data.reviewCount === null} href="/ledger?tab=journals&status=SUBMITTED" />
          <MetricCard label={t.approved} value={data.approvedCount === null ? '—' : data.approvedCount.toLocaleString()} detail={t.post} icon={ClipboardCheck} loading={loading && data.approvedCount === null} href="/ledger?tab=journals&status=APPROVED" />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
        <section className="min-w-0 rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" aria-labelledby="recent-journals-title">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div>
              <h2 id="recent-journals-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent journal entries</h2>
              <p className="mt-0.5 text-xs text-slate-500">Latest activity recorded in the ledger.</p>
            </div>
            <Link href="/ledger?tab=journals" className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-300">Open register</Link>
          </div>
          {loading && !data.journals ? (
            <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading recent journals">
              {[1, 2, 3, 4].map((item) => <div key={item} className="h-9 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />)}
            </div>
          ) : data.journals && data.journals.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/50">
                  <tr>
                    <th scope="col" className="px-4 py-3">Journal</th>
                    <th scope="col" className="px-4 py-3">Date</th>
                    <th scope="col" className="px-4 py-3">Description</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Debit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.journals.map((journal) => (
                    <tr key={journal.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-slate-800 dark:text-slate-200">{journal.journalNumber ?? 'Draft'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-400">{formatDate(journal.entryDate)}</td>
                      <td className="max-w-[260px] truncate px-4 py-3 text-slate-700 dark:text-slate-300" title={journal.description}>{journal.description}</td>
                      <td className="px-4 py-3"><Badge variant={statusVariant(journal.status)}>{journal.status}</Badge></td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatMinor(journal.totalDebitMinor, journal.currencyCode || currency, decimalPlaces)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : data.journals ? (
            <div className="px-4 py-10 text-center">
              <BookOpen className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-700" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No journal entries yet</p>
              <p className="mt-1 text-xs text-slate-500">Create the first journal draft to start your accounting workflow.</p>
              <Link href="/ledger?tab=journals" className="mt-3 inline-flex text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300">Open journal workspace</Link>
            </div>
          ) : (
            <div className="px-4 py-10 text-center text-xs text-slate-500" role="status">
              Journal data is unavailable for this session. Use Refresh to retry or check your ledger permissions.
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900" aria-labelledby="setup-status-title">
            <div className="flex items-center justify-between gap-2">
              <h2 id="setup-status-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">Accounting setup</h2>
              <Badge variant="secondary">{new Date().getFullYear()}</Badge>
            </div>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 dark:text-slate-400">Active accounts</span>
                <strong className="tabular-nums text-slate-900 dark:text-slate-100">{activeAccounts === undefined ? '—' : activeAccounts}</strong>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 dark:text-slate-400">Postable accounts</span>
                <strong className="tabular-nums text-slate-900 dark:text-slate-100">{postableAccounts === undefined ? '—' : postableAccounts}</strong>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 dark:text-slate-400">Open fiscal periods</span>
                <strong className="tabular-nums text-slate-900 dark:text-slate-100">{openPeriods === undefined ? '—' : openPeriods}</strong>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 dark:text-slate-400">Balance sheet</span>
                {data.statements ? <Badge variant={data.statements.balanceSheet.balanced ? 'success' : 'destructive'}>{data.statements.balanceSheet.balanced ? 'Balanced' : 'Review required'}</Badge> : <span className="text-slate-500">Unavailable</span>}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link href="/ledger" className="inline-flex items-center justify-center rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Chart of accounts</Link>
              <Link href="/ledger?tab=periods" className="inline-flex items-center justify-center rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Fiscal periods</Link>
            </div>
          </section>

          <section className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/70 dark:bg-emerald-950/20" aria-labelledby="next-actions-title">
            <h2 id="next-actions-title" className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">Next actions</h2>
            <div className="mt-3 space-y-2">
              <Link href="/ledger?tab=journals" className="flex items-center justify-between gap-2 rounded-md bg-white px-3 py-2.5 text-xs font-medium text-slate-800 hover:bg-emerald-50 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                Create or review journals <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link href="/ledger?tab=reports" className="flex items-center justify-between gap-2 rounded-md bg-white px-3 py-2.5 text-xs font-medium text-slate-800 hover:bg-emerald-50 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                Review financial statements <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link href="/ledger?tab=periods" className="flex items-center justify-between gap-2 rounded-md bg-white px-3 py-2.5 text-xs font-medium text-slate-800 hover:bg-emerald-50 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                Manage fiscal periods <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
