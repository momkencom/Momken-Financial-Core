'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Keyboard, Scale, Send, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApexInteractiveGrid, ApexInteractiveGridHandle, GridColumn } from './ApexInteractiveGrid';
import { ApexFormRegion, ApexFormField } from './ApexForm';
import { JournalShortcutsDialog } from './JournalShortcutsDialog';
import { matchJournalShortcut } from '@/lib/journal-shortcuts';
import { apiMutate } from '@/lib/api';
import { useI18n } from './I18nProvider';

export interface WorkbenchAccount {
  id: string;
  code: string;
  name: string;
  accountType?: string;
  type?: string;
  allowPosting: boolean;
  isActive?: boolean;
  status?: 'ACTIVE' | 'ARCHIVED';
}

export interface WorkbenchBranch {
  id: string;
  code: string;
  name: string;
}

export interface JournalDraftInitial {
  id: string;
  journalNumber: string | null;
  entryDate: string;
  description: string;
  reference: string | null;
  currencyCode: string;
  branchId?: string | null;
  lines: Array<{
    id?: string;
    accountId: string;
    branchId?: string | null;
    description?: string | null;
    debitMinor: number;
    creditMinor: number;
  }>;
}

interface LineRow {
  id: string;
  accountId: string;
  description: string;
  branchId: string;
  debit: number;
  credit: number;
}

interface JournalWorkbenchProps {
  accounts: WorkbenchAccount[];
  branches?: WorkbenchBranch[];
  baseCurrency: string;
  decimalPlaces: number;
  editingJournal?: JournalDraftInitial | null;
  onCancelEdit?: () => void;
  onSaved?: (journal: any, submitted: boolean) => Promise<void> | void;
  storageKey?: string;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function makeEmptyLines(): LineRow[] {
  return [
    { id: `line_${Date.now()}_1`, accountId: '', description: '', branchId: '', debit: 0, credit: 0 },
    { id: `line_${Date.now()}_2`, accountId: '', description: '', branchId: '', debit: 0, credit: 0 },
  ];
}

export function JournalWorkbench({
  accounts,
  branches = [],
  baseCurrency,
  decimalPlaces,
  editingJournal = null,
  onCancelEdit,
  onSaved,
  storageKey = 'journal-workbench-lines',
}: JournalWorkbenchProps) {
  const { t } = useI18n();
  const factor = 10 ** decimalPlaces;

  const postableAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => a.allowPosting && (a.isActive !== undefined ? a.isActive : a.status === 'ACTIVE'),
      ),
    [accounts],
  );

  const [entryDate, setEntryDate] = useState(todayIso);
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [currencyCode, setCurrencyCode] = useState(baseCurrency);
  const [headerBranchId, setHeaderBranchId] = useState('');
  const [gridSeed, setGridSeed] = useState<LineRow[]>(() => makeEmptyLines());
  const [liveLines, setLiveLines] = useState<LineRow[]>(gridSeed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string | number, Record<string, string>>>({});
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const gridApiRef = useRef<ApexInteractiveGridHandle<LineRow> | null>(null);
  const shortcutHandlersRef = useRef<{
    autoBalance: () => void;
    saveDraft: () => void;
    saveSubmit: () => void;
  }>({ autoBalance: () => {}, saveDraft: () => {}, saveSubmit: () => {} });

  useEffect(() => {
    setCurrencyCode(baseCurrency);
  }, [baseCurrency]);

  useEffect(() => {
    if (editingJournal) {
      setEntryDate(editingJournal.entryDate);
      setDescription(editingJournal.description);
      setReference(editingJournal.reference ?? '');
      setCurrencyCode(editingJournal.currencyCode || baseCurrency);
      setHeaderBranchId(editingJournal.branchId ?? '');
      const mapped: LineRow[] =
        editingJournal.lines.length >= 2
          ? editingJournal.lines.map((l, idx) => ({
              id: l.id ?? `edit_line_${idx}`,
              accountId: l.accountId,
              description: l.description ?? '',
              branchId: l.branchId ?? '',
              debit: Number(l.debitMinor || 0) / factor,
              credit: Number(l.creditMinor || 0) / factor,
            }))
          : makeEmptyLines();
      setGridSeed(mapped);
      setLiveLines(mapped);
      setError(null);
      setNotice(null);
      setServerErrors({});
    }
  }, [editingJournal, baseCurrency, factor]);

  const resetForm = () => {
    setEntryDate(todayIso());
    setDescription('');
    setReference('');
    setCurrencyCode(baseCurrency);
    setHeaderBranchId('');
    const empty = makeEmptyLines();
    setGridSeed(empty);
    setLiveLines(empty);
    setServerErrors({});
  };

  const totals = useMemo(() => {
    const debitMinor = liveLines.reduce((s, l) => s + Math.round((Number(l.debit) || 0) * factor), 0);
    const creditMinor = liveLines.reduce((s, l) => s + Math.round((Number(l.credit) || 0) * factor), 0);
    const diffMinor = debitMinor - creditMinor;
    return {
      debitMinor,
      creditMinor,
      diffMinor,
      balanced: debitMinor > 0 && diffMinor === 0,
    };
  }, [liveLines, factor]);

  const columns: GridColumn<LineRow>[] = useMemo(() => {
    const cols: GridColumn<LineRow>[] = [
      {
        key: 'accountId',
        label: t.accountName,
        type: 'select',
        width: '260px',
        options: postableAccounts.map((a) => ({
          value: a.id,
          label: `${a.code} — ${a.name}`,
        })),
      },
      {
        key: 'description',
        label: t.journalDescription,
        type: 'text',
        width: '220px',
      },
    ];
    if (branches.length > 0) {
      cols.push({
        key: 'branchId',
        label: 'Branch',
        type: 'select',
        width: '150px',
        options: branches.map((b) => ({
          value: b.id,
          label: `${b.code} — ${b.name}`,
        })),
      });
    }
    cols.push(
      {
        key: 'debit',
        label: `${t.debit} (${currencyCode})`,
        type: 'currency',
        align: 'right',
        aggregate: 'sum',
        width: '140px',
      },
      {
        key: 'credit',
        label: `${t.credit} (${currencyCode})`,
        type: 'currency',
        align: 'right',
        aggregate: 'sum',
        width: '140px',
      },
    );
    return cols;
  }, [t, postableAccounts, branches, currencyCode]);

  const validateRow = (row: LineRow): Record<string, string> => {
    const errs: Record<string, string> = {};
    const dr = Number(row.debit) || 0;
    const cr = Number(row.credit) || 0;
    if (dr === 0 && cr === 0 && !row.accountId && !row.description) {
      return errs;
    }
    if (!row.accountId) errs.accountId = 'Select a postable account.';
    if (dr < 0) errs.debit = 'Cannot be negative.';
    if (cr < 0) errs.credit = 'Cannot be negative.';
    if (dr > 0 && cr > 0) {
      errs.debit = 'Enter debit OR credit, not both.';
      errs.credit = 'Enter debit OR credit, not both.';
    } else if (dr === 0 && cr === 0) {
      errs.debit = 'Enter a positive amount.';
    }
    return errs;
  };

  const computeTotals = (lines: LineRow[]) => {
    const debitMinor = lines.reduce((s, l) => s + Math.round((Number(l.debit) || 0) * factor), 0);
    const creditMinor = lines.reduce((s, l) => s + Math.round((Number(l.credit) || 0) * factor), 0);
    const diffMinor = debitMinor - creditMinor;
    return {
      debitMinor,
      creditMinor,
      diffMinor,
      balanced: debitMinor > 0 && diffMinor === 0,
    };
  };

  const handleAutoBalance = () => {
    const currentLines = gridApiRef.current?.commitActiveEdit() ?? liveLines;
    const currentTotals = computeTotals(currentLines);
    if (currentTotals.diffMinor === 0) return;
    const absDiff = Math.abs(currentTotals.diffMinor) / factor;
    const next = [...currentLines];
    const emptyIdx = next.findIndex((l) => (Number(l.debit) || 0) === 0 && (Number(l.credit) || 0) === 0);
    if (emptyIdx !== -1) {
      next[emptyIdx] = {
        ...next[emptyIdx],
        debit: currentTotals.diffMinor < 0 ? Number(absDiff.toFixed(decimalPlaces)) : 0,
        credit: currentTotals.diffMinor > 0 ? Number(absDiff.toFixed(decimalPlaces)) : 0,
      };
    } else {
      next.push({
        id: `auto_${Date.now()}`,
        accountId: '',
        description: '',
        branchId: headerBranchId,
        debit: currentTotals.diffMinor < 0 ? Number(absDiff.toFixed(decimalPlaces)) : 0,
        credit: currentTotals.diffMinor > 0 ? Number(absDiff.toFixed(decimalPlaces)) : 0,
      });
    }
    setGridSeed(next);
    setLiveLines(next);
  };

  const submit = async (submitAfterSave: boolean) => {
    if (busy || postableAccounts.length < 2) return;
    const currentLines = gridApiRef.current?.commitActiveEdit() ?? liveLines;
    const currentTotals = computeTotals(currentLines);

    setError(null);
    setNotice(null);
    setServerErrors({});

    const activeLines = currentLines.filter(
      (l) => l.accountId || (Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0,
    );

    if (!description.trim()) {
      setError('Journal description is required.');
      return;
    }
    if (activeLines.length < 2) {
      setError('Add at least 2 journal lines.');
      return;
    }

    const clientLineErrors: Record<string, Record<string, string>> = {};
    for (const line of activeLines) {
      const errs = validateRow(line);
      if (Object.keys(errs).length > 0) clientLineErrors[line.id] = errs;
    }
    if (Object.keys(clientLineErrors).length > 0) {
      setServerErrors(clientLineErrors);
      setError(t.igValidationErrors);
      return;
    }
    if (!currentTotals.balanced) {
      setError(
        `Journal is out of balance (${currencyCode} ${(Math.abs(currentTotals.diffMinor) / factor).toFixed(decimalPlaces)}).`,
      );
      return;
    }

    const payload = {
      entryDate,
      description: description.trim(),
      reference: reference.trim() || null,
      currencyCode: currencyCode.trim().toUpperCase(),
      branchId: headerBranchId || null,
      lines: activeLines.map((l) => ({
        accountId: l.accountId,
        branchId: l.branchId || null,
        description: l.description.trim() || null,
        debitMinor: Math.round((Number(l.debit) || 0) * factor),
        creditMinor: Math.round((Number(l.credit) || 0) * factor),
      })),
    };

    setBusy(true);
    try {
      const endpoint = editingJournal
        ? `/api/ledger/journals/${editingJournal.id}`
        : '/api/ledger/journals';
      const method = editingJournal ? 'PATCH' : 'POST';
      const saved = await apiMutate<any>(endpoint, {
        method,
        body: JSON.stringify(payload),
      });

      if (saved.error || !saved.data) {
        const msg = saved.error || 'Unable to save journal entry.';
        const lineMatch = /^Line\s+(\d+):\s*(.+)$/i.exec(msg);
        if (lineMatch) {
          const idx = Number(lineMatch[1]) - 1;
          const row = activeLines[idx];
          if (row) {
            setServerErrors({ [row.id]: { accountId: lineMatch[2] } });
          }
        }
        setError(msg);
        return;
      }

      if (submitAfterSave) {
        const submitted = await apiMutate<any>(`/api/ledger/journals/${saved.data.id}/submit`, {
          method: 'POST',
        });
        if (submitted.error) {
          setError(`Saved draft, but submit failed: ${submitted.error}`);
          await onSaved?.(saved.data, false);
          return;
        }
        setNotice(`Journal saved & submitted for approval.`);
        resetForm();
        await onSaved?.(submitted.data ?? saved.data, true);
      } else {
        setNotice(editingJournal ? 'Draft updated successfully.' : 'Draft journal created successfully.');
        resetForm();
        await onSaved?.(saved.data, false);
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    shortcutHandlersRef.current = {
      autoBalance: handleAutoBalance,
      saveDraft: () => void submit(false),
      saveSubmit: () => void submit(true),
    };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = matchJournalShortcut(e, { helpOpen: shortcutsOpen });
      if (!action) return;
      e.preventDefault();
      switch (action) {
        case 'help':
          setShortcutsOpen((prev) => !prev);
          break;
        case 'escape':
          setShortcutsOpen(false);
          break;
        case 'editCell':
          gridApiRef.current?.editActiveCell();
          break;
        case 'search':
          gridApiRef.current?.focusSearch();
          break;
        case 'addRow':
          gridApiRef.current?.addRow();
          break;
        case 'duplicateRow':
          gridApiRef.current?.duplicateActiveRow();
          break;
        case 'deleteRow':
          gridApiRef.current?.deleteActiveRow();
          break;
        case 'autoBalance':
          shortcutHandlersRef.current.autoBalance();
          break;
        case 'saveDraft':
          shortcutHandlersRef.current.saveDraft();
          break;
        case 'saveSubmit':
          shortcutHandlersRef.current.saveSubmit();
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsOpen]);

  return (
    <div className="space-y-4">
      {editingJournal && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <span>
            <strong>{t.editingDraftBanner}:</strong> {editingJournal.journalNumber ?? 'DRAFT'} —{' '}
            {editingJournal.description}
          </span>
          {onCancelEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1"
              onClick={() => {
                resetForm();
                onCancelEdit();
              }}
            >
              <X className="h-3 w-3" />
              {t.backToNewEntry}
            </Button>
          )}
        </div>
      )}

      <ApexFormRegion
        title={editingJournal ? t.editDraft : t.workbenchTitle}
        subtitle={t.workbenchSubtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShortcutsOpen(true)}
              title={`${t.scTitle} (F1)`}
              className="h-8 text-xs gap-1.5 text-slate-600 dark:text-slate-300"
            >
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t.scButtonLabel}</span>
              <kbd
                dir="ltr"
                className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[10px] leading-none text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
              >
                F1
              </kbd>
            </Button>
            {totals.diffMinor !== 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAutoBalance}
                title={`${t.scAutoBalance} (F7)`}
                className="h-8 text-xs gap-1.5"
              >
                <Scale className="h-3.5 w-3.5 text-emerald-600" />
                {t.autoBalance}
                <kbd
                  dir="ltr"
                  className="hidden sm:inline rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[10px] leading-none text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                >
                  F7
                </kbd>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || postableAccounts.length < 2}
              onClick={() => void submit(false)}
              title={`${t.scSaveDraft} (F9)`}
              className="h-8 text-xs gap-1.5"
            >
              <Save className="h-3.5 w-3.5" />
              {busy ? t.saving : editingJournal ? t.updateDraft : t.saveDraft}
              <kbd
                dir="ltr"
                className="hidden sm:inline rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[10px] leading-none text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
              >
                F9
              </kbd>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy || !totals.balanced || postableAccounts.length < 2}
              onClick={() => void submit(true)}
              title={`${t.scSaveSubmit} (F10)`}
              className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Send className="h-3.5 w-3.5" />
              {t.saveAndSubmit}
              <kbd
                dir="ltr"
                className="hidden sm:inline rounded border border-white/30 bg-white/15 px-1 py-0.5 font-mono text-[10px] leading-none text-white"
              >
                F10
              </kbd>
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
          <ApexFormField label={t.journalEntryDate} required>
            <Input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="h-9 text-xs"
            />
          </ApexFormField>
          <ApexFormField label={t.journalReference}>
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={120}
              placeholder="INV-2026-001"
              className="h-9 text-xs font-mono"
            />
          </ApexFormField>
          <ApexFormField label={t.currency}>
            <Input
              value={currencyCode}
              maxLength={3}
              onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())}
              className="h-9 text-xs font-mono"
            />
          </ApexFormField>
          {branches.length > 0 && (
            <ApexFormField label="Header Branch">
              <select
                value={headerBranchId}
                onChange={(e) => setHeaderBranchId(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs"
              >
                <option value="">{t.none}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </ApexFormField>
          )}
          <div className={branches.length > 0 ? 'sm:col-span-2 lg:col-span-1' : 'sm:col-span-2'}>
            <ApexFormField label={t.journalDescription} required>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={400}
                placeholder="Describe this journal entry…"
                className="h-9 text-xs"
              />
            </ApexFormField>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200 flex items-center gap-2"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200 flex items-center gap-2"
          >
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <ApexInteractiveGrid<LineRow>
          columns={columns}
          initialData={gridSeed}
          currencyCode={currencyCode}
          storageKey={storageKey}
          hideSaveBar
          onRowsChange={setLiveLines}
          validateRow={validateRow}
          serverErrors={serverErrors}
          showRowDuplicateAction
          showShortcutHints
          autoAddRowOnTab
          actionsRef={gridApiRef}
          defaultNewRow={() => ({
            accountId: '',
            description: '',
            branchId: headerBranchId,
            debit: 0,
            credit: 0,
          })}
          balanceCheck={{ debitKey: 'debit', creditKey: 'credit' }}
          title={t.journalLines}
          subtitle={`${postableAccounts.length} ${t.postable} · ${currencyCode}`}
        />
      </ApexFormRegion>

      <JournalShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
