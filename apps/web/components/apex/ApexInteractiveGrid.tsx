'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  Plus,
  Save,
  RotateCcw,
  Trash2,
  Copy,
  Download,
  Filter,
  ArrowUpDown,
  Columns,
  Calculator,
  Check,
  X,
  FileSpreadsheet,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatNumber, formatCurrency } from '@/lib/utils';

export type ColumnType = 'text' | 'number' | 'currency' | 'select' | 'date' | 'boolean';

export interface GridColumn<T> {
  key: keyof T & string;
  label: string;
  type?: ColumnType;
  options?: { value: string | number; label: string }[];
  editable?: boolean;
  width?: string;
  align?: 'left' | 'right' | 'center';
  aggregate?: 'sum' | 'count' | 'avg';
  render?: (value: any, row: T, isDirty?: boolean) => React.ReactNode;
}

export interface ApexInteractiveGridProps<T extends { id: string | number }> {
  columns: GridColumn<T>[];
  initialData: T[];
  title?: string;
  subtitle?: string;
  primaryKey?: keyof T & string;
  readOnly?: boolean;
  currencyCode?: string;
  onSave?: (changes: { modified: T[]; added: T[]; deleted: (string | number)[] }) => Promise<void> | void;
  onRowSelect?: (row: T | null) => void;
  toolbarExtra?: React.ReactNode;
  filterPlaceholder?: string;
  balanceCheck?: {
    debitKey: keyof T & string;
    creditKey: keyof T & string;
  };
}

export function ApexInteractiveGrid<T extends { id: string | number }>({
  columns,
  initialData,
  title,
  subtitle,
  primaryKey = 'id' as keyof T & string,
  readOnly = false,
  currencyCode = 'SAR',
  onSave,
  onRowSelect,
  toolbarExtra,
  filterPlaceholder = 'Search all records…',
  balanceCheck,
}: ApexInteractiveGridProps<T>) {
  // Grid data and edit tracking
  const [data, setData] = useState<T[]>(initialData);
  const [originalData, setOriginalData] = useState<T[]>(initialData);
  const [dirtyRowIds, setDirtyRowIds] = useState<Set<string | number>>(new Set());
  const [newRowIds, setNewRowIds] = useState<Set<string | number>>(new Set());
  const [deletedRowIds, setDeletedRowIds] = useState<Set<string | number>>(new Set());

  // Selection & Active cell
  const [selectedRowId, setSelectedRowId] = useState<string | number | null>(null);
  const [editingCell, setEditingCell] = useState<{ rowId: string | number; key: string } | null>(null);
  const [editValue, setEditValue] = useState<any>('');

  // Search & Filtering
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilters, setActiveFilters] = useState<{ column: string; value: string }[]>([]);
  const [visibleColumns, setVisibleColumns] = useState<Set<string>>(new Set(columns.map((c) => c.key)));
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

  // Dialog & Menu visibility
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [showFilterDialog, setShowFilterDialog] = useState(false);
  const [filterColumn, setFilterColumn] = useState<string>(columns[0]?.key ?? '');
  const [filterValue, setFilterValue] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | HTMLSelectElement>(null);

  useEffect(() => {
    setData(initialData);
    setOriginalData(initialData);
    setDirtyRowIds(new Set());
    setNewRowIds(new Set());
    setDeletedRowIds(new Set());
  }, [initialData]);

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
    }
  }, [editingCell]);

  const getRowId = (row: T): string | number => {
    return (row as any)[primaryKey] ?? (row as any).id;
  };

  // Handle row selection
  const handleRowClick = (row: T) => {
    const id = getRowId(row);
    setSelectedRowId(id);
    if (onRowSelect) onRowSelect(row);
  };

  // Cell editing triggers
  const startEditing = (row: T, col: GridColumn<T>) => {
    if (readOnly || col.editable === false) return;
    const rowId = getRowId(row);
    if (deletedRowIds.has(rowId)) return;
    setEditingCell({ rowId, key: col.key });
    setEditValue(row[col.key] ?? '');
  };

  const commitEdit = () => {
    if (!editingCell) return;
    const { rowId, key } = editingCell;

    setData((prev) =>
      prev.map((row) => {
        if (getRowId(row) === rowId) {
          const updated = { ...row, [key]: editValue };
          return updated;
        }
        return row;
      })
    );

    if (!newRowIds.has(rowId)) {
      setDirtyRowIds((prev) => new Set(prev).add(rowId));
    }
    setEditingCell(null);
  };

  const cancelEdit = () => {
    setEditingCell(null);
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent, row: T, col: GridColumn<T>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
    } else if (e.key === 'Tab') {
      commitEdit();
    }
  };

  // Add new row
  const handleAddRow = () => {
    const tempId = `new_${Date.now()}`;
    const newRecord: any = { [primaryKey]: tempId };
    columns.forEach((col) => {
      if (col.type === 'number' || col.type === 'currency') newRecord[col.key] = 0;
      else if (col.type === 'boolean') newRecord[col.key] = false;
      else newRecord[col.key] = '';
    });

    setData((prev) => [newRecord, ...prev]);
    setNewRowIds((prev) => new Set(prev).add(tempId));
    setSelectedRowId(tempId);
    // Automatically focus on the first editable column
    const firstEditable = columns.find((c) => c.editable !== false);
    if (firstEditable) {
      setEditingCell({ rowId: tempId, key: firstEditable.key });
      setEditValue('');
    }
  };

  // Duplicate selected row
  const handleDuplicateRow = () => {
    if (!selectedRowId) return;
    const target = data.find((r) => getRowId(r) === selectedRowId);
    if (!target) return;

    const tempId = `dup_${Date.now()}`;
    const duplicated: any = { ...target, [primaryKey]: tempId };
    setData((prev) => [duplicated, ...prev]);
    setNewRowIds((prev) => new Set(prev).add(tempId));
    setSelectedRowId(tempId);
  };

  // Mark row for deletion
  const handleDeleteRow = () => {
    if (!selectedRowId) return;
    if (newRowIds.has(selectedRowId)) {
      // Discard newly added unsaved row immediately
      setData((prev) => prev.filter((r) => getRowId(r) !== selectedRowId));
      setNewRowIds((prev) => {
        const next = new Set(prev);
        next.delete(selectedRowId);
        return next;
      });
      setSelectedRowId(null);
    } else {
      // Toggle deletion status on existing row
      setDeletedRowIds((prev) => {
        const next = new Set(prev);
        if (next.has(selectedRowId)) next.delete(selectedRowId);
        else next.add(selectedRowId);
        return next;
      });
    }
  };

  // Revert all edits
  const handleRevert = () => {
    setData([...originalData]);
    setDirtyRowIds(new Set());
    setNewRowIds(new Set());
    setDeletedRowIds(new Set());
    setEditingCell(null);
    setFeedback('All pending changes have been reverted.');
    setTimeout(() => setFeedback(null), 3000);
  };

  // Save batch
  const handleSaveBatch = async () => {
    if (!onSave) return;
    setIsSaving(true);
    try {
      const modified = data.filter((r) => dirtyRowIds.has(getRowId(r)) && !deletedRowIds.has(getRowId(r)));
      const added = data.filter((r) => newRowIds.has(getRowId(r)) && !deletedRowIds.has(getRowId(r)));
      const deleted = Array.from(deletedRowIds);

      await onSave({ modified, added, deleted });
      setOriginalData([...data.filter((r) => !deletedRowIds.has(getRowId(r)))]);
      setData((prev) => prev.filter((r) => !deletedRowIds.has(getRowId(r))));
      setDirtyRowIds(new Set());
      setNewRowIds(new Set());
      setDeletedRowIds(new Set());
      setFeedback('Changes successfully saved to the ledger.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setFeedback(`Save failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  // Export to CSV
  const handleExportCsv = () => {
    const headers = columns.filter((c) => visibleColumns.has(c.key)).map((c) => `"${c.label}"`).join(',');
    const rows = filteredData.map((row) =>
      columns
        .filter((c) => visibleColumns.has(c.key))
        .map((col) => {
          const val = row[col.key] ?? '';
          return `"${String(val).replace(/"/g, '""')}"`;
        })
        .join(',')
    );
    const csvContent = [headers, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${(title || 'grid').toLowerCase().replace(/\s+/g, '_')}_export.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered and sorted data
  const filteredData = useMemo(() => {
    let result = [...data];

    // Global Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((row) =>
        columns.some((col) => {
          const val = row[col.key];
          return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
        })
      );
    }

    // Column Filters
    if (activeFilters.length > 0) {
      result = result.filter((row) =>
        activeFilters.every((af) => {
          const val = row[af.column as keyof T];
          return String(val ?? '').toLowerCase().includes(af.value.toLowerCase());
        })
      );
    }

    // Sorting
    if (sortConfig) {
      result.sort((a, b) => {
        const valA = a[sortConfig.key as keyof T];
        const valB = b[sortConfig.key as keyof T];
        if (valA === valB) return 0;
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        const comp = valA < valB ? -1 : 1;
        return sortConfig.direction === 'asc' ? comp : -comp;
      });
    }

    return result;
  }, [data, searchQuery, activeFilters, sortConfig, columns]);

  // Aggregation computations
  const aggregations = useMemo(() => {
    const sums: Record<string, number> = {};
    columns.forEach((col) => {
      if (col.aggregate === 'sum' || col.type === 'currency' || col.type === 'number') {
        const total = filteredData.reduce((acc, row) => {
          if (deletedRowIds.has(getRowId(row))) return acc;
          const num = parseFloat(String(row[col.key] || 0));
          return acc + (isNaN(num) ? 0 : num);
        }, 0);
        sums[col.key] = total;
      }
    });
    return sums;
  }, [filteredData, columns, deletedRowIds]);

  // Balance verification
  const balanceState = useMemo(() => {
    if (!balanceCheck) return null;
    const debit = aggregations[balanceCheck.debitKey] ?? 0;
    const credit = aggregations[balanceCheck.creditKey] ?? 0;
    const diff = Math.abs(debit - credit);
    const isBalanced = diff < 0.001;
    return { debit, credit, diff, isBalanced };
  }, [aggregations, balanceCheck]);

  const totalUnsavedChanges = dirtyRowIds.size + newRowIds.size + deletedRowIds.size;

  return (
    <div className="flex flex-col w-full rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
      {/* 1. Header & APEX Region Title */}
      {(title || subtitle) && (
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/50">
          <div>
            {title && <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>}
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          {balanceState && (
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="text-slate-600 dark:text-slate-400">
                Debit: <strong className="text-slate-900 dark:text-slate-100">{formatCurrency(balanceState.debit, currencyCode)}</strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="text-slate-600 dark:text-slate-400">
                Credit: <strong className="text-slate-900 dark:text-slate-100">{formatCurrency(balanceState.credit, currencyCode)}</strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              {balanceState.isBalanced ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <Check className="h-3.5 w-3.5" /> Balanced
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                  <AlertCircle className="h-3.5 w-3.5" /> Diff: {formatCurrency(balanceState.diff, currencyCode)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. Oracle APEX Interactive Grid Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          {/* Global search */}
          <div className="relative min-w-[200px] sm:min-w-[260px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <Input
              type="text"
              placeholder={filterPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-8 text-xs bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Actions & Filters */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowFilterDialog(!showFilterDialog)}
            className="h-8 text-xs gap-1.5"
          >
            <Filter className="h-3.5 w-3.5 text-slate-500" />
            Filter
            {activeFilters.length > 0 && (
              <span className="ml-1 px-1.5 py-0.2 bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 rounded text-[10px] font-bold">
                {activeFilters.length}
              </span>
            )}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowColumnMenu(!showColumnMenu)}
            className="h-8 text-xs gap-1.5"
          >
            <Columns className="h-3.5 w-3.5 text-slate-500" />
            Columns
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="h-8 text-xs gap-1.5"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            Export
          </Button>

          {toolbarExtra}
        </div>

        {/* Right action group: Add Row, Duplicate, Delete, Revert, Save */}
        {!readOnly && (
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={handleAddRow}
              className="h-8 text-xs gap-1 border-emerald-600/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Row
            </Button>

            {selectedRowId && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDuplicateRow}
                  title="Duplicate selected row"
                  className="h-8 text-xs gap-1 text-slate-600 dark:text-slate-300"
                >
                  <Copy className="h-3 w-3" />
                  <span className="hidden sm:inline">Duplicate</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDeleteRow}
                  title={deletedRowIds.has(selectedRowId) ? 'Restore row' : 'Mark row for deletion'}
                  className={`h-8 text-xs gap-1 ${
                    deletedRowIds.has(selectedRowId)
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/30'
                      : 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                  }`}
                >
                  <Trash2 className="h-3 w-3" />
                  <span className="hidden sm:inline">
                    {deletedRowIds.has(selectedRowId) ? 'Restore' : 'Delete'}
                  </span>
                </Button>
              </>
            )}

            {totalUnsavedChanges > 0 && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleRevert}
                  disabled={isSaving}
                  className="h-8 text-xs gap-1 text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Revert
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleSaveBatch}
                  disabled={isSaving}
                  className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save ({totalUnsavedChanges})
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {/* 3. Feedback notification bar */}
      {feedback && (
        <div className="px-4 py-2 text-xs bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-b border-slate-200/80 dark:border-slate-700 flex items-center justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="text-slate-500 hover:text-slate-700">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4. Active Filters Bar */}
      {activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 py-1.5 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200/60 dark:border-slate-800 text-xs">
          <span className="text-slate-400 font-medium">Filters:</span>
          {activeFilters.map((f, idx) => (
            <span
              key={idx}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              <strong>{columns.find((c) => c.key === f.column)?.label || f.column}</strong> contains "{f.value}"
              <button
                onClick={() => setActiveFilters((prev) => prev.filter((_, i) => i !== idx))}
                className="text-slate-400 hover:text-slate-600 ml-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <button
            onClick={() => setActiveFilters([])}
            className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline ml-1"
          >
            Clear all
          </button>
        </div>
      )}

      {/* Filter popover builder */}
      {showFilterDialog && (
        <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Filter by:</span>
          <select
            value={filterColumn}
            onChange={(e) => setFilterColumn(e.target.value)}
            className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
          >
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          <Input
            type="text"
            placeholder="Matching text…"
            value={filterValue}
            onChange={(e) => setFilterValue(e.target.value)}
            className="h-8 w-44 text-xs"
          />
          <Button
            size="sm"
            onClick={() => {
              if (filterValue.trim()) {
                setActiveFilters((prev) => [...prev, { column: filterColumn, value: filterValue.trim() }]);
                setFilterValue('');
                setShowFilterDialog(false);
              }
            }}
            className="h-8 text-xs bg-emerald-600 text-white"
          >
            Apply Filter
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setShowFilterDialog(false)} className="h-8 text-xs">
            Cancel
          </Button>
        </div>
      )}

      {/* Column selector toggle menu */}
      {showColumnMenu && (
        <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Visible Columns:</span>
          {columns.map((col) => (
            <label key={col.key} className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={visibleColumns.has(col.key)}
                onChange={(e) => {
                  const next = new Set(visibleColumns);
                  if (e.target.checked) next.add(col.key);
                  else if (next.size > 1) next.delete(col.key);
                  setVisibleColumns(next);
                }}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>{col.label}</span>
            </label>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setShowColumnMenu(false)} className="h-7 text-xs ml-auto">
            Close
          </Button>
        </div>
      )}

      {/* 5. Main Interactive Data Grid Surface */}
      <div className="w-full overflow-x-auto select-text min-h-[240px]">
        <table className="w-full caption-bottom text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80 sticky top-0 z-10">
              <th className="w-10 px-3 py-2.5 text-center text-[11px] font-semibold text-slate-400 select-none">
                #
              </th>
              {columns
                .filter((c) => visibleColumns.has(c.key))
                .map((col) => {
                  const isSorted = sortConfig?.key === col.key;
                  return (
                    <th
                      key={col.key}
                      style={{ width: col.width }}
                      onClick={() => {
                        setSortConfig((prev) => {
                          if (prev?.key === col.key) {
                            return prev.direction === 'asc' ? { key: col.key, direction: 'desc' } : null;
                          }
                          return { key: col.key, direction: 'asc' };
                        });
                      }}
                      className={`px-3 py-2.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tracking-wider cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 select-none ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      <div className={`inline-flex items-center gap-1 ${col.align === 'right' ? 'justify-end' : ''}`}>
                        <span>{col.label}</span>
                        {isSorted ? (
                          <span className="text-emerald-600 font-bold">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-slate-300 opacity-0 group-hover:opacity-100" />
                        )}
                      </div>
                    </th>
                  );
                })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {filteredData.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="py-12 text-center text-slate-400 text-xs">
                  <div className="flex flex-col items-center justify-center gap-1.5">
                    <FileSpreadsheet className="h-7 w-7 text-slate-300 dark:text-slate-700" />
                    <span>No records found matching current criteria.</span>
                    {!readOnly && (
                      <Button variant="outline" size="sm" onClick={handleAddRow} className="mt-2 text-xs">
                        <Plus className="h-3 w-3 mr-1" /> Add First Row
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              filteredData.map((row, rowIdx) => {
                const rowId = getRowId(row);
                const isSelected = selectedRowId === rowId;
                const isNew = newRowIds.has(rowId);
                const isDirty = dirtyRowIds.has(rowId);
                const isDeleted = deletedRowIds.has(rowId);

                return (
                  <tr
                    key={String(rowId)}
                    onClick={() => handleRowClick(row)}
                    className={`transition-colors h-9 ${
                      isDeleted
                        ? 'bg-rose-50/70 dark:bg-rose-950/20 line-through opacity-60'
                        : isSelected
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                        : isNew
                        ? 'bg-emerald-50/30 dark:bg-emerald-950/15'
                        : isDirty
                        ? 'bg-amber-50/40 dark:bg-amber-950/15'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    {/* Row status & index indicator */}
                    <td className="px-2 py-1 text-center font-mono text-[11px] text-slate-400 select-none">
                      {isNew ? (
                        <span className="text-emerald-600 font-bold" title="New row">
                          *
                        </span>
                      ) : isDirty ? (
                        <span className="text-amber-500 font-bold" title="Modified row">
                          ●
                        </span>
                      ) : isDeleted ? (
                        <span className="text-rose-500 font-bold" title="Marked for deletion">
                          ×
                        </span>
                      ) : (
                        rowIdx + 1
                      )}
                    </td>

                    {/* Columns */}
                    {columns
                      .filter((c) => visibleColumns.has(c.key))
                      .map((col) => {
                        const isEditing = editingCell?.rowId === rowId && editingCell?.key === col.key;
                        const cellVal = row[col.key];

                        return (
                          <td
                            key={col.key}
                            onDoubleClick={() => startEditing(row, col)}
                            className={`px-3 py-1 align-middle text-slate-800 dark:text-slate-200 relative ${
                              col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                            } ${col.editable !== false && !readOnly ? 'cursor-cell' : ''}`}
                          >
                            {isEditing ? (
                              <div className="absolute inset-0 z-20 flex items-center p-1 bg-white dark:bg-slate-900 shadow-md border border-emerald-500 rounded">
                                {col.type === 'select' && col.options ? (
                                  <select
                                    ref={inputRef as any}
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    onBlur={commitEdit}
                                    onKeyDown={(e) => handleKeyDown(e, row, col)}
                                    className="w-full h-full text-xs bg-transparent border-0 outline-none p-0"
                                  >
                                    {col.options.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                ) : col.type === 'boolean' ? (
                                  <input
                                    ref={inputRef as any}
                                    type="checkbox"
                                    checked={Boolean(editValue)}
                                    onChange={(e) => setEditValue(e.target.checked)}
                                    onBlur={commitEdit}
                                    onKeyDown={(e) => handleKeyDown(e, row, col)}
                                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                  />
                                ) : (
                                  <input
                                    ref={inputRef as any}
                                    type={col.type === 'number' || col.type === 'currency' ? 'number' : col.type === 'date' ? 'date' : 'text'}
                                    step={col.type === 'currency' ? '0.01' : '1'}
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    onBlur={commitEdit}
                                    onKeyDown={(e) => handleKeyDown(e, row, col)}
                                    className="w-full h-full text-xs font-mono bg-transparent border-0 outline-none p-0"
                                  />
                                )}
                              </div>
                            ) : col.render ? (
                              col.render(cellVal, row, isDirty)
                            ) : col.type === 'currency' ? (
                              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                                {cellVal !== null && cellVal !== undefined && cellVal !== ''
                                  ? formatNumber(cellVal as any)
                                  : '0.00'}
                              </span>
                            ) : col.type === 'boolean' ? (
                              <span className={`inline-block h-2 w-2 rounded-full ${cellVal ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                            ) : col.type === 'select' && col.options ? (
                              <span>{col.options.find((o) => o.value === cellVal)?.label || String(cellVal ?? '—')}</span>
                            ) : (
                              <span className="truncate block max-w-xs">{cellVal !== null && cellVal !== undefined && cellVal !== '' ? String(cellVal) : '—'}</span>
                            )}
                          </td>
                        );
                      })}
                  </tr>
                );
              })
            )}
          </tbody>

          {/* 6. Summary Aggregation Footer Row */}
          {filteredData.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 font-semibold text-slate-800 dark:text-slate-200 text-xs">
                <td className="px-3 py-2 text-center text-slate-400 font-mono text-[10px]">∑</td>
                {columns
                  .filter((c) => visibleColumns.has(c.key))
                  .map((col) => {
                    const hasSum = col.aggregate === 'sum' || col.type === 'currency';
                    const sum = aggregations[col.key];

                    return (
                      <td
                        key={col.key}
                        className={`px-3 py-2 font-mono tabular-nums ${
                          col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                        }`}
                      >
                        {hasSum && sum !== undefined ? (
                          <span>
                            {col.type === 'currency' ? `${currencyCode} ${formatNumber(sum)}` : formatNumber(sum)}
                          </span>
                        ) : col.key === columns[0]?.key ? (
                          <span className="font-sans text-[11px] font-normal text-slate-500">
                            {filteredData.length} records
                          </span>
                        ) : null}
                      </td>
                    );
                  })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* 7. Footer Status Bar with Navigation Hint */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span>
            Showing <strong>{filteredData.length}</strong> of <strong>{data.length}</strong> row(s)
          </span>
          {totalUnsavedChanges > 0 && (
            <span className="text-amber-600 dark:text-amber-400 font-medium">
              · {totalUnsavedChanges} unsaved changes
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-slate-400">
          <span className="hidden sm:inline">
            Tip: Double-click any cell to edit in-line. Press <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] text-slate-700 dark:text-slate-300">Enter</kbd> to commit, <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] text-slate-700 dark:text-slate-300">Esc</kbd> to cancel.
          </span>
        </div>
      </div>
    </div>
  );
}
