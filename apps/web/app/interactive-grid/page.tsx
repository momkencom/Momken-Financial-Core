'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { JournalWorkbench, WorkbenchAccount, WorkbenchBranch } from '@/components/apex/JournalWorkbench';
import { useI18n } from '@/components/apex/I18nProvider';
import { apiFetch, apiMutate } from '@/lib/api';

export default function JournalWorkbenchPage() {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<WorkbenchAccount[]>([]);
  const [branches, setBranches] = useState<WorkbenchBranch[]>([]);
  const [settings, setSettings] = useState({ baseCurrency: 'SAR', decimalPlaces: 2 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seedBusy, setSeedBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [accRes, branchRes, setRes] = await Promise.all([
      apiFetch<WorkbenchAccount[]>('/api/ledger/accounts'),
      apiFetch<WorkbenchBranch[]>('/api/organization/branches'),
      apiFetch<{ baseCurrency: string; decimalPlaces: number }>('/api/finance/settings'),
    ]);
    if (accRes.data) setAccounts(accRes.data);
    else if (accRes.error) setError(accRes.error);
    if (branchRes.data) setBranches(branchRes.data);
    if (setRes.data) {
      setSettings({
        baseCurrency: setRes.data.baseCurrency || 'SAR',
        decimalPlaces: setRes.data.decimalPlaces ?? 2,
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSeedStarter = async () => {
    setSeedBusy(true);
    const res = await apiMutate('/api/ledger/accounts/seed-starter', { method: 'POST' });
    setSeedBusy(false);
    if (res.error) setError(res.error);
    else await loadData();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ApexPageHeader
        breadcrumbs={[
          { label: t.home, href: '/' },
          { label: t.accountingLedger, href: '/ledger' },
          { label: t.journalWorkbench },
        ]}
        title={t.workbenchTitle}
        subtitle={t.workbenchSubtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {accounts.length === 0 && !loading && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={seedBusy}
                onClick={() => void handleSeedStarter()}
                className="text-xs gap-1.5"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                {seedBusy ? t.seeding : t.seedStarterCoA}
              </Button>
            )}
            <Link href="/ledger?tab=journals">
              <Button variant="outline" size="sm" className="text-xs gap-1.5">
                {t.journalRegister}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        }
      />

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-500">{t.loading}</p>
      ) : (
        <JournalWorkbench
          accounts={accounts}
          branches={branches}
          baseCurrency={settings.baseCurrency}
          decimalPlaces={settings.decimalPlaces}
          storageKey="workbench-route-lines"
        />
      )}
    </div>
  );
}
