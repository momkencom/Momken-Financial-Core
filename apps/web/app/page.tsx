'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Building2,
  Users,
  ShieldCheck,
  History,
  Grid3X3,
  ArrowRight,
  TrendingUp,
  CreditCard,
  Building,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexInteractiveGrid, GridColumn } from '@/components/apex/ApexInteractiveGrid';
import { formatCurrency } from '@/lib/utils';

interface RecentJournal {
  id: string;
  number: string;
  date: string;
  description: string;
  status: string;
  debit: number;
  credit: number;
}

export default function DashboardPage() {
  const [stats, setStats] = useState({
    totalAccounts: 14,
    totalJournals: 1,
    totalDebits: 5000.0,
    openPeriods: 12,
    activeCompanies: 1,
    activeUsers: 1,
    licenseTier: 'ENTERPRISE',
  });

  const [recentJournals, setRecentJournals] = useState<RecentJournal[]>([
    {
      id: 'je-1',
      number: 'JE-2026-0001',
      date: '2026-12-22',
      description: 'Initial capital investment deposit',
      status: 'Submitted',
      debit: 5000.0,
      credit: 5000.0,
    },
    {
      id: 'je-2',
      number: 'JE-2026-0002',
      date: '2026-12-22',
      description: 'Prepaid annual office lease',
      status: 'Draft',
      debit: 24000.0,
      credit: 24000.0,
    },
    {
      id: 'je-3',
      number: 'JE-2026-0003',
      date: '2026-12-22',
      description: 'Consulting services invoice received',
      status: 'Approved',
      debit: 7500.0,
      credit: 7500.0,
    },
  ]);

  const columns: GridColumn<RecentJournal>[] = [
    { key: 'number', label: 'Journal #', width: '130px', editable: false },
    { key: 'date', label: 'Entry Date', type: 'date', width: '120px' },
    { key: 'description', label: 'Memo / Description', width: '280px' },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      width: '120px',
      options: [
        { value: 'Draft', label: 'Draft' },
        { value: 'Submitted', label: 'Submitted' },
        { value: 'Approved', label: 'Approved' },
        { value: 'Posted', label: 'Posted' },
      ],
      render: (val) => {
        const variant =
          val === 'Posted'
            ? 'success'
            : val === 'Approved'
            ? 'info'
            : val === 'Submitted'
            ? 'warning'
            : 'secondary';
        return <Badge variant={variant}>{val}</Badge>;
      },
    },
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
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* 1. Unified Page Header */}
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home' }, { label: 'Overview' }]}
        title="Financial Operations & Executive Overview"
        subtitle="Real-time multi-company balance sheet status, balanced ledger journals, and Oracle APEX interactive grid data."
        actions={
          <div className="flex items-center gap-2">
            <Link href="/interactive-grid">
              <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                <Grid3X3 className="h-3.5 w-3.5 text-emerald-600" />
                Interactive Grid Studio
              </Button>
            </Link>
            <Link href="/ledger">
              <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs">
                <BookOpen className="h-3.5 w-3.5" />
                Accounting Workspace
              </Button>
            </Link>
          </div>
        }
      />

      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200" role="status">
        <strong className="font-semibold">Demonstration workspace:</strong> figures and journal rows below are sample data, not live company balances. Grid edits are local and are not posted to the accounting ledger.
      </div>

      {/* 2. Executive KPI Cards Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Sample Journal Volume
            </span>
            <span className="p-2 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatCurrency(36500.0)}
            </span>
            <span className="text-xs text-slate-400 block mt-1">Across active fiscal periods</span>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Chart of Accounts
            </span>
            <span className="p-2 rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
              <BookOpen className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {stats.totalAccounts}
            </span>
            <span className="text-xs text-slate-400 block mt-1">10 postable · 4 headers</span>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Fiscal Periods
            </span>
            <span className="p-2 rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {stats.openPeriods}
            </span>
            <span className="text-xs text-slate-400 block mt-1">FY 2026 Open for Posting</span>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Audit Hash Chain
            </span>
            <span className="p-2 rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              Not verified
            </span>
            <span className="text-xs text-slate-400 block mt-1">SHA-256 cryptographic link</span>
          </div>
        </div>
      </div>

      {/* 3. Embedded Oracle APEX Interactive Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Interactive Grid: Recent Journals Ledger
            </h2>
            <p className="text-xs text-slate-500">
              Experience Oracle APEX style in-line editing: double-click any cell, edit values, use keyboard shortcuts, or add new rows.
            </p>
          </div>
          <Link href="/interactive-grid" className="text-xs font-medium text-emerald-600 hover:underline flex items-center gap-1">
            Open Full APEX Studio <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <ApexInteractiveGrid
          columns={columns}
          initialData={recentJournals}
          title="Balanced Journals (Interactive Grid)"
          subtitle="Double-click to edit memo or status in-place. Batch changes can be saved or reverted."
          balanceCheck={{ debitKey: 'debit', creditKey: 'credit' }}
          onSave={async () => {
            throw new Error('This is sample data only. The demo grid is not connected to ledger persistence.');
          }}
        />
      </div>

      {/* 4. Operational Shortcuts Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href="/ledger"
          className="p-5 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 hover:border-emerald-500/50 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400 group-hover:scale-105 transition-transform">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Accounting & Ledger
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage Chart of Accounts, Journals, Reports, and Fiscal Periods.
              </p>
            </div>
          </div>
        </Link>

        <Link
          href="/organization"
          className="p-5 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 hover:border-emerald-500/50 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400 group-hover:scale-105 transition-transform">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Organization Hierarchy
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Companies, legal entities, and branch operating units.
              </p>
            </div>
          </div>
        </Link>

        <Link
          href="/audit"
          className="p-5 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 hover:border-emerald-500/50 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-400 group-hover:scale-105 transition-transform">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Tamper-Evident Audit
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Cryptographic SHA-256 hash-chain verification and compliance export.
              </p>
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}
