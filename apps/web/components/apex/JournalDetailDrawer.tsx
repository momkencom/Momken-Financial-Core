'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  History,
  Pencil,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { apiFetch, apiMutate } from '@/lib/api';
import { useI18n } from './I18nProvider';

interface JournalLine {
  id: string;
  lineNumber: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  description: string | null;
  debitMinor: number;
  creditMinor: number;
}

export interface FullJournal {
  id: string;
  journalNumber: string | null;
  entryDate: string;
  description: string;
  reference: string | null;
  currencyCode: string;
  status: string;
  branchId?: string | null;
  rejectionReason?: string | null;
  createdAt?: string;
  submittedAt?: string | null;
  approvedAt?: string | null;
  postedAt?: string | null;
  reversedAt?: string | null;
  totalDebitMinor: number;
  totalCreditMinor: number;
  lines: JournalLine[];
}

interface JournalAuditEvent {
  id: string;
  action: string;
  actorUsername: string | null;
  metadata: Record<string, unknown>;
  eventHash: string | null;
  createdAt: string;
}

interface JournalDetailDrawerProps {
  journalId: string | null;
  decimalPlaces: number;
  onClose: () => void;
  onEditDraft: (journal: FullJournal) => void;
  onActionCompleted: () => Promise<void> | void;
  onOpenAccountLedger?: (accountId: string) => void;
}

function statusBadgeVariant(status: string): 'success' | 'warning' | 'info' | 'secondary' | 'destructive' {
  switch (status.toUpperCase()) {
    case 'POSTED':
      return 'success';
    case 'SUBMITTED':
      return 'warning';
    case 'APPROVED':
      return 'info';
    case 'REVERSED':
      return 'destructive';
    default:
      return 'secondary';
  }
}

export function JournalDetailDrawer({
  journalId,
  decimalPlaces,
  onClose,
  onEditDraft,
  onActionCompleted,
  onOpenAccountLedger,
}: JournalDetailDrawerProps) {
  const { t } = useI18n();
  const [journal, setJournal] = useState<FullJournal | null>(null);
  const [auditEvents, setAuditEvents] = useState<JournalAuditEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePrompt, setActivePrompt] = useState<'none' | 'reject' | 'reverse' | 'delete'>('none');
  const [reason, setReason] = useState('');
  const [reversalDate, setReversalDate] = useState('');

  const formatMinor = (minor: number, currencyCode: string) =>
    `${currencyCode} ${(minor / 10 ** decimalPlaces).toLocaleString('en-US', {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    })}`;

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    const [jRes, aRes] = await Promise.all([
      apiFetch<FullJournal>(`/api/ledger/journals/${id}`),
      apiFetch<JournalAuditEvent[]>(`/api/ledger/journals/${id}/audit-events`),
    ]);
    if (jRes.error || !jRes.data) {
      setError(jRes.error || 'Could not load journal details.');
      setJournal(null);
    } else {
      setJournal(jRes.data);
      setReversalDate(jRes.data.entryDate);
    }
    setAuditEvents(aRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!journalId) {
      setJournal(null);
      setAuditEvents([]);
      setActivePrompt('none');
      setReason('');
      return;
    }
    void load(journalId);
  }, [journalId, load]);

  useEffect(() => {
    if (!journalId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [journalId, onClose]);

  if (!journalId) return null;

  const runAction = async (action: 'submit' | 'approve' | 'post' | 'reject' | 'reverse' | 'delete') => {
    if (!journal) return;
    setBusy(true);
    setError(null);

    if (action === 'delete') {
      const res = await apiMutate(`/api/ledger/journals/${journal.id}`, { method: 'DELETE' });
      setBusy(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setActivePrompt('none');
      await onActionCompleted();
      onClose();
      return;
    }

    const body =
      action === 'reject'
        ? JSON.stringify({ reason: reason.trim() || 'Rejected from journal detail drawer' })
        : action === 'reverse'
          ? JSON.stringify({
              entryDate: reversalDate || journal.entryDate,
              reason: reason.trim() || 'Reversal from journal detail drawer',
            })
          : undefined;

    const res = await apiMutate(`/api/ledger/journals/${journal.id}/${action}`, {
      method: 'POST',
      ...(body ? { body } : {}),
    });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setActivePrompt('none');
    setReason('');
    await load(journal.id);
    await onActionCompleted();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label={t.close}
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t.journalDetailTitle}
        className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white dark:bg-slate-900 shadow-2xl border-s border-slate-200 dark:border-slate-800"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {journal?.journalNumber ?? t.journalDetailTitle}
              </h2>
              {journal && (
                <Badge variant={statusBadgeVariant(journal.status)}>{journal.status}</Badge>
              )}
            </div>
            {journal && (
              <p className="text-xs text-slate-500 mt-0.5 truncate">{journal.description}</p>
            )}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} className="h-8 w-8 p-0">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <p className="text-xs text-slate-500">{t.loading}</p>
          ) : error && !journal ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
              {error}
            </div>
          ) : journal ? (
            <>
              {error && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                  {error}
                </div>
              )}

              {journal.rejectionReason && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200 flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">{t.rejectionReason}: </span>
                    {journal.rejectionReason}
                  </div>
                </div>
              )}

              {/* Metadata grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 text-xs">
                <div>
                  <span className="text-slate-400 block">{t.journalEntryDate}</span>
                  <strong className="font-mono">{journal.entryDate}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">{t.currency}</span>
                  <strong className="font-mono">{journal.currencyCode}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">{t.journalReference}</span>
                  <strong className="font-mono">{journal.reference || '—'}</strong>
                </div>
                {journal.submittedAt && (
                  <div>
                    <span className="text-slate-400 block">{t.submittedAt}</span>
                    <span className="font-mono text-[11px]">{new Date(journal.submittedAt).toLocaleString()}</span>
                  </div>
                )}
                {journal.approvedAt && (
                  <div>
                    <span className="text-slate-400 block">{t.approvedAt}</span>
                    <span className="font-mono text-[11px]">{new Date(journal.approvedAt).toLocaleString()}</span>
                  </div>
                )}
                {journal.postedAt && (
                  <div>
                    <span className="text-slate-400 block">{t.postedAt}</span>
                    <span className="font-mono text-[11px]">{new Date(journal.postedAt).toLocaleString()}</span>
                  </div>
                )}
              </div>

              {/* Lines Table */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  {t.journalLines} ({journal.lines.length})
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/80 border-b text-start">
                        <th className="p-2.5 text-center w-8">#</th>
                        <th className="p-2.5 text-start">{t.accountName}</th>
                        <th className="p-2.5 text-start">{t.journalDescription}</th>
                        <th className="p-2.5 text-end">{t.debit}</th>
                        <th className="p-2.5 text-end">{t.credit}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {journal.lines.map((line) => (
                        <tr key={line.id}>
                          <td className="p-2.5 text-center font-mono text-slate-400">{line.lineNumber}</td>
                          <td className="p-2.5">
                            {onOpenAccountLedger ? (
                              <button
                                type="button"
                                onClick={() => onOpenAccountLedger(line.accountId)}
                                className="text-start font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                <span className="font-mono">{line.accountCode}</span> — {line.accountName}
                              </button>
                            ) : (
                              <>
                                <span className="font-mono font-semibold">{line.accountCode}</span> — {line.accountName}
                              </>
                            )}
                          </td>
                          <td className="p-2.5 text-slate-500">{line.description || '—'}</td>
                          <td className="p-2.5 text-end font-mono tabular-nums">
                            {line.debitMinor > 0 ? formatMinor(line.debitMinor, journal.currencyCode) : '—'}
                          </td>
                          <td className="p-2.5 text-end font-mono tabular-nums">
                            {line.creditMinor > 0 ? formatMinor(line.creditMinor, journal.currencyCode) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 font-semibold">
                        <td className="p-2.5" colSpan={3}>{t.totals}</td>
                        <td className="p-2.5 text-end font-mono tabular-nums">
                          {formatMinor(journal.totalDebitMinor, journal.currencyCode)}
                        </td>
                        <td className="p-2.5 text-end font-mono tabular-nums">
                          {formatMinor(journal.totalCreditMinor, journal.currencyCode)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Inline Prompt for Reject / Reverse / Delete */}
              {activePrompt === 'reject' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30 p-4 space-y-3 text-xs">
                  <label className="font-semibold block">{t.rejectReasonLabel}</label>
                  <Input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={400}
                    placeholder="Provide clear reason for returning to draft…"
                    className="h-9 text-xs bg-white dark:bg-slate-900"
                  />
                  <div className="flex gap-2">
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => void runAction('reject')}>
                      {t.confirmReject}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setActivePrompt('none')}>
                      {t.cancel}
                    </Button>
                  </div>
                </div>
              )}

              {activePrompt === 'reverse' && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30 p-4 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">{t.reversalDateLabel}</label>
                      <Input
                        type="date"
                        value={reversalDate}
                        onChange={(e) => setReversalDate(e.target.value)}
                        className="h-9 text-xs bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">{t.reversalReasonLabel}</label>
                      <Input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        maxLength={120}
                        placeholder="Correction / accrual reversal…"
                        className="h-9 text-xs bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => void runAction('reverse')}>
                      {t.confirmReverse}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setActivePrompt('none')}>
                      {t.cancel}
                    </Button>
                  </div>
                </div>
              )}

              {activePrompt === 'delete' && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30 p-4 space-y-3 text-xs">
                  <p className="font-semibold text-rose-800 dark:text-rose-200">{t.confirmDeleteDraft}</p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => void runAction('delete')}>
                      {t.deleteDraft}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setActivePrompt('none')}>
                      {t.cancel}
                    </Button>
                  </div>
                </div>
              )}

              {/* Audit Trail */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5" />
                  {t.journalAuditTrail} ({auditEvents.length})
                </h3>
                {auditEvents.length === 0 ? (
                  <p className="text-xs text-slate-400">{t.noAuditEvents}</p>
                ) : (
                  <div className="space-y-2 border-s-2 border-emerald-500/30 ps-4">
                    {auditEvents.map((ev) => (
                      <div key={ev.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {ev.action}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {new Date(ev.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          {ev.actorUsername && (
                            <span>
                              Actor: <strong className="text-slate-700 dark:text-slate-300">{ev.actorUsername}</strong>
                            </span>
                          )}
                          {typeof ev.metadata?.reason === 'string' && ev.metadata.reason && (
                            <span>· {ev.metadata.reason}</span>
                          )}
                          {typeof ev.metadata?.journalNumber === 'string' && ev.metadata.journalNumber && (
                            <span className="font-mono">· {ev.metadata.journalNumber}</span>
                          )}
                          {ev.eventHash && (
                            <span className="font-mono text-[10px] text-slate-400">
                              #{ev.eventHash.slice(0, 12)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer Actions */}
        {journal && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
            <div className="flex flex-wrap gap-2">
              {journal.status === 'DRAFT' && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      onEditDraft(journal);
                      onClose();
                    }}
                    className="h-8 text-xs gap-1"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t.editDraft}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void runAction('submit')}
                    className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {t.submitForApproval}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setActivePrompt('delete')}
                    className="h-8 text-xs gap-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t.deleteDraft}
                  </Button>
                </>
              )}
              {journal.status === 'SUBMITTED' && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void runAction('approve')}
                    className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t.approve}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setReason('');
                      setActivePrompt('reject');
                    }}
                    className="h-8 text-xs gap-1 text-amber-700"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {t.reject}
                  </Button>
                </>
              )}
              {journal.status === 'APPROVED' && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void runAction('post')}
                    className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t.post}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setReason('');
                      setActivePrompt('reject');
                    }}
                    className="h-8 text-xs gap-1 text-amber-700"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {t.reject}
                  </Button>
                </>
              )}
              {journal.status === 'POSTED' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setReason('');
                    setReversalDate(journal.entryDate);
                    setActivePrompt('reverse');
                  }}
                  className="h-8 text-xs gap-1 text-rose-600"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t.reverse}
                </Button>
              )}
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={onClose} className="h-8 text-xs">
              {t.close}
            </Button>
          </div>
        )}
      </aside>
    </div>
  );
}
