'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexInteractiveGrid, GridColumn } from '@/components/apex/ApexInteractiveGrid';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';

interface AuditEventItem {
  id: string;
  action: string;
  actorUserId: string | null;
  actorUsername: string | null;
  targetUserId: string | null;
  targetUsername: string | null;
  metadata: Record<string, unknown>;
  prevHash: string | null;
  eventHash: string | null;
  createdAt: string;
}

interface AuditQueryResponse {
  items: AuditEventItem[];
  total: number;
  limit: number;
  offset: number;
  actions: string[];
}

interface VerifyChainResponse {
  verified: boolean;
  totalEvents: number;
  chainedCount: number;
  legacyUnchainedCount: number;
  headHash: string | null;
  hmacKeyConfigured: boolean;
  brokenLinks: Array<{ id: string; action: string; reason: string }>;
}

interface AuditRow {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  target: string;
  details: string;
  eventHash: string;
  prevHash: string;
}

const PAGE_SIZE = 50;

export default function AuditPage() {
  const [events, setEvents] = useState<AuditEventItem[]>([]);
  const [availableActions, setAvailableActions] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filter inputs
  const [searchInput, setSearchInput] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    search: '',
    action: '',
    from: '',
    to: '',
  });

  // Chain verification
  const [isVerifying, setIsVerifying] = useState(false);
  const [verification, setVerification] = useState<VerifyChainResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const buildFilterParams = useCallback((f: typeof appliedFilters) => {
    const params = new URLSearchParams();
    if (f.search.trim()) params.set('search', f.search.trim());
    if (f.action.trim()) params.set('action', f.action.trim());
    if (f.from) params.set('from', `${f.from}T00:00:00.000Z`);
    if (f.to) params.set('to', `${f.to}T23:59:59.999Z`);
    return params;
  }, []);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const params = buildFilterParams(appliedFilters);
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(offset));

    const res = await apiFetch<AuditQueryResponse>(`/api/accounts/audit-events?${params.toString()}`);
    if (!res.data) {
      setEvents([]);
      setTotal(0);
      setLoadError(res.error || 'Unable to load audit events.');
    } else {
      setEvents(res.data.items);
      setTotal(res.data.total);
      setAvailableActions(res.data.actions);
    }
    setLoading(false);
  }, [appliedFilters, buildFilterParams, offset]);

  const handleVerifyChain = useCallback(async () => {
    setIsVerifying(true);
    setVerifyError(null);
    const res = await apiFetch<VerifyChainResponse>('/api/accounts/audit-events/verify');
    if (!res.data) {
      setVerification(null);
      setVerifyError(res.error || 'Audit hash-chain verification failed to execute.');
    } else {
      setVerification(res.data);
    }
    setIsVerifying(false);
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    void handleVerifyChain();
  }, [handleVerifyChain]);

  const applyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
    setAppliedFilters({
      search: searchInput,
      action: actionFilter,
      from: fromFilter,
      to: toFilter,
    });
  };

  const resetFilters = () => {
    setSearchInput('');
    setActionFilter('');
    setFromFilter('');
    setToFilter('');
    setOffset(0);
    setAppliedFilters({ search: '', action: '', from: '', to: '' });
  };

  const gridRows = useMemo<AuditRow[]>(
    () =>
      events.map((evt) => ({
        id: evt.id,
        timestamp: new Date(evt.createdAt).toISOString().replace('T', ' ').slice(0, 19),
        action: evt.action,
        actor: evt.actorUsername || evt.actorUserId || 'System',
        target: evt.targetUsername || evt.targetUserId || '—',
        details: Object.keys(evt.metadata || {}).length ? JSON.stringify(evt.metadata) : '—',
        eventHash: evt.eventHash ? `${evt.eventHash.slice(0, 16)}…` : 'Unchained',
        prevHash: evt.prevHash ? `${evt.prevHash.slice(0, 16)}…` : 'Genesis',
      })),
    [events],
  );

  const exportUrl = (format: 'csv' | 'json') => {
    const params = buildFilterParams(appliedFilters);
    params.set('format', format);
    return `/api/accounts/audit-events/export?${params.toString()}`;
  };

  const columns: GridColumn<AuditRow>[] = [
    { key: 'timestamp', label: 'Timestamp (UTC)', width: '165px', editable: false },
    {
      key: 'action',
      label: 'Audit Action',
      width: '230px',
      editable: false,
      render: (val) => (
        <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
          {val}
        </span>
      ),
    },
    { key: 'actor', label: 'Actor', width: '120px', editable: false },
    { key: 'target', label: 'Target', width: '120px', editable: false },
    {
      key: 'details',
      label: 'Metadata',
      width: '240px',
      editable: false,
      render: (val) => (
        <span className="font-mono text-[11px] text-slate-500 truncate block max-w-[230px]" title={val}>
          {val}
        </span>
      ),
    },
    {
      key: 'eventHash',
      label: 'Event Hash',
      width: '150px',
      editable: false,
      render: (val) => (
        <span
          className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
            val === 'Unchained'
              ? 'bg-slate-100 text-slate-500 dark:bg-slate-800'
              : 'text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40'
          }`}
        >
          {val}
        </span>
      ),
    },
    {
      key: 'prevHash',
      label: 'Previous Hash',
      width: '150px',
      editable: false,
      render: (val) => (
        <span className="font-mono text-[11px] text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
          {val}
        </span>
      ),
    },
  ];

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + events.length, total);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Audit Log' }]}
        title="Tamper-Evident Cryptographic Audit Log"
        subtitle="Live company-scoped authentication, RBAC, organization, and ledger events verified against a SHA-256 hash-chain."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleVerifyChain()}
              disabled={isVerifying}
              className="gap-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
              Verify Chain Integrity
            </Button>
            <a href={exportUrl('csv')} download>
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </a>
            <a href={exportUrl('json')} download>
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </Button>
            </a>
          </div>
        }
      />

      {/* Chain Integrity Result */}
      {verifyError && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30 text-xs flex items-start gap-3"
        >
          <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <div>
            <span className="font-semibold text-amber-950 dark:text-amber-100 block">
              Chain Integrity Verification Unavailable
            </span>
            <span className="text-amber-900 dark:text-amber-200">{verifyError}</span>
          </div>
        </div>
      )}

      {verification && (
        <div
          role={verification.verified ? 'status' : 'alert'}
          className={`p-4 rounded-xl border text-xs space-y-2 ${
            verification.verified
              ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
              : 'border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {verification.verified ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <span
                  className={`font-semibold block ${
                    verification.verified
                      ? 'text-emerald-900 dark:text-emerald-100'
                      : 'text-rose-900 dark:text-rose-100'
                  }`}
                >
                  {verification.verified
                    ? 'Hash-Chain Integrity Verified'
                    : `Integrity Failure: ${verification.brokenLinks.length} broken link(s) detected`}
                </span>
                <span
                  className={
                    verification.verified
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : 'text-rose-800 dark:text-rose-300'
                  }
                >
                  {verification.chainedCount} chained / {verification.totalEvents} total events
                  {verification.legacyUnchainedCount > 0
                    ? ` · ${verification.legacyUnchainedCount} legacy unchained`
                    : ''}
                  {verification.headHash ? ` · Head: ${verification.headHash.slice(0, 16)}…` : ''}
                </span>
              </div>
            </div>
            <Badge variant={verification.hmacKeyConfigured ? 'success' : 'secondary'}>
              {verification.hmacKeyConfigured ? 'HMAC Key Active' : 'SHA-256 Digest'}
            </Badge>
          </div>
          {verification.brokenLinks.length > 0 && (
            <ul className="list-disc list-inside text-rose-800 dark:text-rose-200 space-y-1 pt-1 border-t border-rose-200 dark:border-rose-900">
              {verification.brokenLinks.map((link) => (
                <li key={link.id}>
                  <span className="font-mono font-semibold">{link.action}</span> ({link.id.slice(0, 8)}…): {link.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Server-side Filter Bar */}
      <form
        onSubmit={applyFilters}
        className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_0.9fr_0.9fr_auto] gap-3 items-end"
      >
        <div className="space-y-1">
          <label htmlFor="audit-search" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Search
          </label>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <Input
              id="audit-search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Actor, target, action, metadata…"
              className="pl-8 h-9 text-xs"
            />
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-action" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Action Prefix
          </label>
          <select
            id="audit-action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="w-full h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs"
          >
            <option value="">All actions</option>
            {availableActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-from" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            From (UTC)
          </label>
          <Input
            id="audit-from"
            type="date"
            value={fromFilter}
            onChange={(e) => setFromFilter(e.target.value)}
            className="h-9 text-xs"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-to" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            To (UTC)
          </label>
          <Input
            id="audit-to"
            type="date"
            value={toFilter}
            onChange={(e) => setToFilter(e.target.value)}
            className="h-9 text-xs"
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="sm" className="h-9 text-xs bg-emerald-600 hover:bg-emerald-700 text-white">
            Apply
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-9 text-xs" onClick={resetFilters}>
            Reset
          </Button>
        </div>
      </form>

      {loadError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"
        >
          {loadError}
        </div>
      )}

      {/* Audit Events Grid */}
      <ApexInteractiveGrid
        columns={columns}
        initialData={gridRows}
        title="Security & Transaction Audit Trail"
        subtitle={
          loading
            ? 'Loading live audit events…'
            : `Showing ${pageStart}–${pageEnd} of ${total} matching event(s).`
        }
        readOnly
        toolbarExtra={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadEvents()}
            disabled={loading}
            className="h-8 text-xs gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {/* Server-side Pagination */}
      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
          <span>
            Page {Math.floor(offset / PAGE_SIZE) + 1} of {Math.ceil(total / PAGE_SIZE)}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
              className="h-8 text-xs gap-1"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={offset + PAGE_SIZE >= total || loading}
              onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
              className="h-8 text-xs gap-1"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
