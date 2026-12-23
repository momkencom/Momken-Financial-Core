'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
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
  Check,
  X,
  FileSpreadsheet,
  AlertCircle,
  Bookmark,
  BookmarkPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatNumber, formatCurrency } from '@/lib/utils';
import { downloadCsv } from '@/lib/csv';
import {
  resolveHorizontalArrow,
  shouldExitEditorOnHorizontalArrow,
  stepGridCell,
} from '@/lib/grid-navigation';
import { useI18n } from './I18nProvider';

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

interface SavedGridView {
  id: string;
  name: string;
  searchQuery: string;
  activeFilters: { column: string; value: string }[];
  visibleColumns: string[];
  sortConfig: { key: string; direction: 'asc' | 'desc' } | null;
}

export interface ApexInteractiveGridHandle<T> {
  addRow: () => void;
  duplicateActiveRow: () => void;
  deleteActiveRow: () => void;
  editActiveCell: () => void;
  focusSearch: () => void;
  commitActiveEdit: () => T[];
}

export interface ApexInteractiveGridProps<T extends { id: string | number }> {
  columns: GridColumn<T>[];
  initialData: T[];
  title?: string;
  subtitle?: string;
  primaryKey?: keyof T & string;
  readOnly?: boolean;
  currencyCode?: string;
  storageKey?: string;
  hideSaveBar?: boolean;
  onSave?: (changes: { modified: T[]; added: T[]; deleted: (string | number)[] }) => Promise<void> | void;
  onRowsChange?: (rows: T[]) => void;
  onRowSelect?: (row: T | null) => void;
  defaultNewRow?: () => Partial<T>;
  validateRow?: (row: T) => Record<string, string>;
  serverErrors?: Record<string | number, Record<string, string>>;
  showRowDuplicateAction?: boolean;
  showShortcutHints?: boolean;
  autoAddRowOnTab?: boolean;
  actionsRef?: React.MutableRefObject<ApexInteractiveGridHandle<T> | null>;
  toolbarExtra?: React.ReactNode;
  filterPlaceholder?: string;
  balanceCheck?: {
    debitKey: keyof T & string;
    creditKey: keyof T & string;
  };
}

function readSavedViews(storageKey?: string): SavedGridView[] {
  if (!storageKey || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`mfc_grid_views:${storageKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSavedViews(storageKey: string | undefined, views: SavedGridView[]): void {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`mfc_grid_views:${storageKey}`, JSON.stringify(views));
  } catch {
    // ignore quota errors
  }
}

export function ApexInteractiveGrid<T extends { id: string | number }>({
  columns,
  initialData,
  title,
  subtitle,
  primaryKey = 'id' as keyof T & string,
  readOnly = false,
  currencyCode = 'SAR',
  storageKey,
  hideSaveBar = false,
  onSave,
  onRowsChange,
  onRowSelect,
  defaultNewRow,
  validateRow,
  serverErrors,
  showRowDuplicateAction = false,
  showShortcutHints = false,
  autoAddRowOnTab = false,
  actionsRef,
  toolbarExtra,
  filterPlaceholder,
  balanceCheck,
}: ApexInteractiveGridProps<T>) {
  const { t, dir } = useI18n();
  const [data, setData] = useState<T[]>(initialData);
  const [originalData, setOriginalData] = useState<T[]>(initialData);
  const [dirtyRowIds, setDirtyRowIds] = useState<Set<string | number>>(new Set());
  const [newRowIds, setNewRowIds] = useState<Set<string | number>>(new Set());
  const [deletedRowIds, setDeletedRowIds] = useState<Set<string | number>>(new Set());

  // Selection, keyboard focus & active editor
  const [selectedRowId, setSelectedRowId] = useState<string | number | null>(null);
  const [focusedCell, setFocusedCell] = useState<{ rowId: string | number; key: string } | null>(null);
  const [editingCell, setEditingCell] = useState<{ rowId: string | number; key: string } | null>(null);
  const [editValue, setEditValue] = useState<any>('');

  // Search, filters, column visibility, sorting & saved views
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilters, setActiveFilters] = useState<{ column: string; value: string }[]>([]);
  const [visibleColumns, setVisibleColumns] = useState<Set<string>>(
    () => new Set(columns.map((c) => c.key)),
  );
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [savedViews, setSavedViews] = useState<SavedGridView[]>([]);
  const [newViewName, setNewViewName] = useState('');

  // Menus & status
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [showFilterDialog, setShowFilterDialog] = useState(false);
  const [showViewsMenu, setShowViewsMenu] = useState(false);
  const [filterColumn, setFilterColumn] = useState<string>(columns[0]?.key ?? '');
  const [filterValue, setFilterValue] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'neutral' | 'error' } | null>(null);

  const inputRef = useRef<HTMLInputElement | HTMLSelectElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const skipBlurCommitRef = useRef(false);
  const selectAllOnEditRef = useRef(true);

  useEffect(() => {
    setData(initialData);
    setOriginalData(initialData);
    setDirtyRowIds(new Set());
    setNewRowIds(new Set());
    setDeletedRowIds(new Set());
  }, [initialData]);

  useEffect(() => {
    if (storageKey) {
      setSavedViews(readSavedViews(storageKey));
    }
  }, [storageKey]);

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
      if (inputRef.current instanceof HTMLInputElement && inputRef.current.type !== 'checkbox') {
        if (selectAllOnEditRef.current) {
          inputRef.current.select();
        } else if (inputRef.current.type !== 'number' && inputRef.current.type !== 'date') {
          const len = inputRef.current.value.length;
          inputRef.current.setSelectionRange(len, len);
        }
      }
      selectAllOnEditRef.current = true;
    }
  }, [editingCell]);

  const getRowId = useCallback(
    (row: T): string | number => (row as any)[primaryKey] ?? (row as any).id,
    [primaryKey],
  );

  const visibleCols = useMemo(
    () => columns.filter((c) => visibleColumns.has(c.key)),
    [columns, visibleColumns],
  );

  const editableVisibleCols = useMemo(
    () => visibleCols.filter((c) => !readOnly && c.editable !== false),
    [visibleCols, readOnly],
  );

  // Filtered and sorted data
  const filteredData = useMemo(() => {
    let result = [...data];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((row) =>
        columns.some((col) => {
          const val = row[col.key];
          return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
        }),
      );
    }

    if (activeFilters.length > 0) {
      result = result.filter((row) =>
        activeFilters.every((af) => {
          const val = row[af.column as keyof T];
          return String(val ?? '').toLowerCase().includes(af.value.toLowerCase());
        }),
      );
    }

    if (sortConfig) {
      result.sort((a, b) => {
        const valA = a[sortConfig.key as keyof T];
        const valB = b[sortConfig.key as keyof T];
        if (valA === valB) return 0;
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortConfig.direction === 'asc' ? valA - valB : valB - valA;
        }
        const comp = String(valA).localeCompare(String(valB));
        return sortConfig.direction === 'asc' ? comp : -comp;
      });
    }

    return result;
  }, [data, searchQuery, activeFilters, sortConfig, columns]);

  // Combined client + server validation errors per rowId
  const rowErrorsMap = useMemo(() => {
    const map: Record<string | number, Record<string, string>> = {};
    if (validateRow) {
      for (const row of data) {
        const id = getRowId(row);
        if (deletedRowIds.has(id)) continue;
        const errs = validateRow(row);
        if (errs && Object.keys(errs).length > 0) {
          map[id] = { ...(map[id] ?? {}), ...errs };
        }
      }
    }
    if (serverErrors) {
      for (const [id, errs] of Object.entries(serverErrors)) {
        if (errs && Object.keys(errs).length > 0) {
          map[id] = { ...(map[id] ?? {}), ...errs };
        }
      }
    }
    return map;
  }, [data, validateRow, serverErrors, deletedRowIds, getRowId]);

  const errorRowCount = Object.keys(rowErrorsMap).length;

  const updateRows = useCallback(
    (updater: (prev: T[]) => T[]) => {
      setData((prev) => {
        const next = updater(prev);
        onRowsChange?.(next);
        return next;
      });
    },
    [onRowsChange],
  );

  const handleRowClick = (row: T) => {
    const id = getRowId(row);
    setSelectedRowId(id);
    onRowSelect?.(row);
  };

  const coerceValue = (col: GridColumn<T> | undefined, raw: any) => {
    if (!col) return raw;
    if (col.type === 'number' || col.type === 'currency') {
      if (raw === '' || raw === null || raw === undefined) return 0;
      const num = Number(raw);
      return Number.isFinite(num) ? num : 0;
    }
    if (col.type === 'boolean') return Boolean(raw);
    return raw;
  };

  const startEditing = useCallback(
    (row: T, col: GridColumn<T>, initialOverride?: string) => {
      if (readOnly || col.editable === false) return;
      const rowId = getRowId(row);
      if (deletedRowIds.has(rowId)) return;
      skipBlurCommitRef.current = false;
      selectAllOnEditRef.current = initialOverride === undefined;
      setFocusedCell({ rowId, key: col.key });
      setSelectedRowId(rowId);
      setEditingCell({ rowId, key: col.key });
      setEditValue(initialOverride !== undefined ? initialOverride : (row[col.key] ?? ''));
    },
    [readOnly, getRowId, deletedRowIds],
  );

  const commitEdit = useCallback(
    (overrideValue?: any) => {
      if (!editingCell) return;
      const { rowId, key } = editingCell;
      const col = columns.find((c) => c.key === key);
      const finalValue = coerceValue(col, overrideValue !== undefined ? overrideValue : editValue);

      updateRows((prev) =>
        prev.map((row) => (getRowId(row) === rowId ? { ...row, [key]: finalValue } : row)),
      );

      if (!newRowIds.has(rowId)) {
        setDirtyRowIds((prev) => new Set(prev).add(rowId));
      }
      setEditingCell(null);
    },
    [editingCell, columns, editValue, updateRows, getRowId, newRowIds],
  );

  const cancelEdit = () => {
    skipBlurCommitRef.current = true;
    setEditingCell(null);
  };

  const focusCellElement = (rowId: string | number, key: string) => {
    setFocusedCell({ rowId, key });
    setSelectedRowId(rowId);
    requestAnimationFrame(() => {
      const cell = tableRef.current?.querySelector<HTMLElement>(
        `[data-cell-row="${CSS.escape(String(rowId))}"][data-cell-col="${CSS.escape(key)}"]`,
      );
      if (cell) {
        cell.focus();
        cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  };

  const canAutoAppendOnTab =
    autoAddRowOnTab && !readOnly && !searchQuery.trim() && activeFilters.length === 0;

  const moveFocus = (
    rowIdx: number,
    colIdx: number,
    direction: 'next' | 'prev' | 'up' | 'down' | 'row-start' | 'row-end' | 'grid-start' | 'grid-end',
    options?: { autoAppendAtEnd?: boolean },
  ): 'moved' | 'appended' | 'boundary' => {
    const result = stepGridCell(
      { rowIdx, colIdx },
      direction,
      filteredData.length,
      visibleCols.length,
      { wrapRows: true, autoAppendAtEnd: options?.autoAppendAtEnd },
    );
    if (result.kind === 'append-row') {
      handleAddRow();
      return 'appended';
    }
    if (result.kind === 'boundary') {
      return 'boundary';
    }
    const targetRow = filteredData[result.rowIdx];
    const targetCol = visibleCols[result.colIdx];
    if (targetRow && targetCol) {
      focusCellElement(getRowId(targetRow), targetCol.key);
      return 'moved';
    }
    return 'boundary';
  };

  const moveEditFocus = (rowIdx: number, colKey: string, backwards: boolean): boolean => {
    if (editableVisibleCols.length === 0) return false;
    const edIdx = editableVisibleCols.findIndex((c) => c.key === colKey);
    if (edIdx === -1) return false;

    const result = stepGridCell(
      { rowIdx, colIdx: edIdx },
      backwards ? 'prev' : 'next',
      filteredData.length,
      editableVisibleCols.length,
      { wrapRows: true, autoAppendAtEnd: !backwards && canAutoAppendOnTab },
    );
    if (result.kind === 'append-row') {
      handleAddRow();
      return true;
    }
    if (result.kind === 'boundary') {
      return false;
    }
    const targetRow = filteredData[result.rowIdx];
    const targetCol = editableVisibleCols[result.colIdx];
    if (targetRow && targetCol) {
      requestAnimationFrame(() => startEditing(targetRow, targetCol));
      return true;
    }
    return false;
  };

  // Keyboard navigation while editing a cell
  const handleEditorKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIdx: number,
    col: GridColumn<T>,
    colIdx: number,
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      commitEdit();
      const result = stepGridCell(
        { rowIdx, colIdx },
        e.shiftKey ? 'up' : 'down',
        filteredData.length,
        visibleCols.length,
      );
      if (result.kind === 'cell') {
        const targetRow = filteredData[result.rowIdx];
        if (targetRow) {
          focusCellElement(getRowId(targetRow), col.key);
          return;
        }
      }
      focusCellElement(getRowId(filteredData[rowIdx]), col.key);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
      focusCellElement(getRowId(filteredData[rowIdx]), col.key);
    } else if (e.key === 'Tab') {
      skipBlurCommitRef.current = true;
      commitEdit();
      const moved = moveEditFocus(rowIdx, col.key, e.shiftKey);
      if (moved) {
        e.preventDefault();
      } else {
        // Stay on cell boundary gracefully if native Tab leaves grid
        focusCellElement(getRowId(filteredData[rowIdx]), col.key);
      }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (col.type === 'select') return;
      e.preventDefault();
      skipBlurCommitRef.current = true;
      commitEdit();
      moveFocus(rowIdx, colIdx, e.key === 'ArrowUp' ? 'up' : 'down');
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const target = e.currentTarget;
      const isInput = target instanceof HTMLInputElement;
      const inputType = col.type === 'select' ? 'select' : isInput ? target.type : 'text';
      const canExit = shouldExitEditorOnHorizontalArrow({
        key: e.key,
        isRtl: dir === 'rtl',
        inputType,
        valueLength: isInput ? target.value.length : 0,
        selectionStart: isInput ? target.selectionStart : null,
        selectionEnd: isInput ? target.selectionEnd : null,
      });
      if (!canExit) return;
      e.preventDefault();
      skipBlurCommitRef.current = true;
      commitEdit();
      moveFocus(rowIdx, colIdx, resolveHorizontalArrow(e.key, dir === 'rtl'));
    }
  };

  // Keyboard navigation while a cell is focused (not editing)
  const handleCellKeyDown = (
    e: React.KeyboardEvent,
    row: T,
    rowIdx: number,
    col: GridColumn<T>,
    colIdx: number,
  ) => {
    if (editingCell) return;
    const isRtl = dir === 'rtl';

    if (e.key === 'Enter' || e.key === 'F2') {
      if (!readOnly && col.editable !== false) {
        e.preventDefault();
        startEditing(row, col);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        moveFocus(rowIdx, colIdx, e.shiftKey ? 'up' : 'down');
      }
      return;
    }

    if (e.key === 'Tab') {
      const outcome = moveFocus(rowIdx, colIdx, e.shiftKey ? 'prev' : 'next', {
        autoAppendAtEnd: !e.shiftKey && canAutoAppendOnTab,
      });
      if (outcome !== 'boundary') {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveFocus(rowIdx, colIdx, 'up');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveFocus(rowIdx, colIdx, 'down');
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      moveFocus(rowIdx, colIdx, resolveHorizontalArrow(e.key, isRtl));
    } else if (e.key === 'Home') {
      e.preventDefault();
      moveFocus(rowIdx, colIdx, e.ctrlKey || e.metaKey ? 'grid-start' : 'row-start');
    } else if (e.key === 'End') {
      e.preventDefault();
      moveFocus(rowIdx, colIdx, e.ctrlKey || e.metaKey ? 'grid-end' : 'row-end');
    } else if (e.key === ' ' && col.type === 'boolean' && !readOnly && col.editable !== false) {
      e.preventDefault();
      const rowId = getRowId(row);
      if (deletedRowIds.has(rowId)) return;
      updateRows((prev) =>
        prev.map((r) => (getRowId(r) === rowId ? ({ ...r, [col.key]: !Boolean(r[col.key]) } as T) : r)),
      );
      if (!newRowIds.has(rowId)) {
        setDirtyRowIds((prev) => new Set(prev).add(rowId));
      }
    } else if (
      !readOnly &&
      col.editable !== false &&
      col.type !== 'select' &&
      col.type !== 'boolean' &&
      col.type !== 'date' &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      if ((col.type === 'number' || col.type === 'currency') && !/[0-9.-]/.test(e.key)) {
        return;
      }
      e.preventDefault();
      startEditing(row, col, e.key);
    }
  };

  const commitActiveEdit = useCallback((): T[] => {
    if (!editingCell) return data;
    const { rowId, key } = editingCell;
    const col = columns.find((c) => c.key === key);
    const finalValue = coerceValue(col, editValue);
    const next = data.map((row) => (getRowId(row) === rowId ? { ...row, [key]: finalValue } : row));
    skipBlurCommitRef.current = true;
    setEditingCell(null);
    setData(next);
    onRowsChange?.(next);
    if (!newRowIds.has(rowId)) {
      setDirtyRowIds((prev) => new Set(prev).add(rowId));
    }
    return next;
  }, [editingCell, data, columns, editValue, getRowId, onRowsChange, newRowIds]);

  // Add new row
  const handleAddRow = useCallback(() => {
    if (readOnly) return;
    const baseRows = editingCell ? commitActiveEdit() : data;
    const tempId = `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newRecord: any = { [primaryKey]: tempId };
    columns.forEach((col) => {
      if (col.type === 'number' || col.type === 'currency') newRecord[col.key] = 0;
      else if (col.type === 'boolean') newRecord[col.key] = false;
      else newRecord[col.key] = '';
    });
    if (defaultNewRow) {
      Object.assign(newRecord, defaultNewRow(), { [primaryKey]: tempId });
    }

    const next = [...baseRows, newRecord];
    setData(next);
    onRowsChange?.(next);
    setNewRowIds((prev) => new Set(prev).add(tempId));
    setSelectedRowId(tempId);
    const firstEditable = visibleCols.find((c) => c.editable !== false) ?? columns.find((c) => c.editable !== false);
    if (firstEditable) {
      requestAnimationFrame(() => startEditing(newRecord, firstEditable));
    }
  }, [readOnly, editingCell, commitActiveEdit, data, primaryKey, columns, defaultNewRow, onRowsChange, visibleCols, startEditing]);

  const duplicateRowById = useCallback(
    (rowId: string | number) => {
      if (readOnly || deletedRowIds.has(rowId)) return;
      if (!data.some((r) => getRowId(r) === rowId)) return;

      const pendingEdit = editingCell?.rowId === rowId ? editingCell : null;
      const pendingCol = pendingEdit ? columns.find((c) => c.key === pendingEdit.key) : undefined;
      const tempId = `dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      if (pendingEdit) {
        skipBlurCommitRef.current = true;
        setEditingCell(null);
      }

      updateRows((prev) => {
        const idx = prev.findIndex((r) => getRowId(r) === rowId);
        if (idx === -1) return prev;
        const nextRows = [...prev];
        let resolvedSource = prev[idx];
        if (pendingEdit && pendingCol) {
          resolvedSource = {
            ...resolvedSource,
            [pendingEdit.key]: coerceValue(pendingCol, editValue),
          };
          nextRows[idx] = resolvedSource;
        }
        const duplicated: T = { ...resolvedSource, [primaryKey]: tempId };
        nextRows.splice(idx + 1, 0, duplicated);
        return nextRows;
      });

      if (pendingEdit && !newRowIds.has(rowId)) {
        setDirtyRowIds((prev) => new Set(prev).add(rowId));
      }
      setNewRowIds((prev) => new Set(prev).add(tempId));
      setSelectedRowId(tempId);
      const firstEditable = visibleCols.find((c) => c.editable !== false);
      if (firstEditable) {
        focusCellElement(tempId, firstEditable.key);
      }
    },
    [
      readOnly,
      deletedRowIds,
      data,
      editingCell,
      columns,
      editValue,
      primaryKey,
      updateRows,
      getRowId,
      newRowIds,
      visibleCols,
    ],
  );

  const handleDuplicateRow = () => {
    if (!selectedRowId) return;
    duplicateRowById(selectedRowId);
  };

  const deleteRowById = useCallback(
    (targetId: string | number) => {
      if (readOnly) return;
      if (editingCell?.rowId === targetId) {
        skipBlurCommitRef.current = true;
        setEditingCell(null);
      }
      if (newRowIds.has(targetId) || hideSaveBar) {
        const idx = filteredData.findIndex((r) => getRowId(r) === targetId);
        const fallbackRow =
          idx !== -1 ? filteredData[idx + 1] ?? filteredData[idx - 1] ?? null : null;
        updateRows((prev) => prev.filter((r) => getRowId(r) !== targetId));
        if (newRowIds.has(targetId)) {
          setNewRowIds((prev) => {
            const next = new Set(prev);
            next.delete(targetId);
            return next;
          });
        }
        if (fallbackRow) {
          const nextId = getRowId(fallbackRow);
          setSelectedRowId(nextId);
          const colKey = focusedCell?.key ?? visibleCols.find((c) => c.editable !== false)?.key;
          if (colKey) focusCellElement(nextId, colKey);
        } else {
          setSelectedRowId(null);
          setFocusedCell(null);
        }
      } else {
        setDeletedRowIds((prev) => {
          const next = new Set(prev);
          if (next.has(targetId)) next.delete(targetId);
          else next.add(targetId);
          return next;
        });
      }
    },
    [readOnly, editingCell, newRowIds, hideSaveBar, filteredData, getRowId, updateRows, focusedCell, visibleCols],
  );

  const handleDeleteRow = () => {
    if (!selectedRowId) return;
    deleteRowById(selectedRowId);
  };

  const editActiveCell = useCallback(() => {
    if (readOnly || editingCell) return;
    const firstEditable = visibleCols.find((c) => c.editable !== false);
    if (!firstEditable) return;
    const targetRowId = focusedCell?.rowId ?? selectedRowId ?? (filteredData[0] ? getRowId(filteredData[0]) : null);
    if (targetRowId === null) return;
    const row = data.find((r) => getRowId(r) === targetRowId);
    if (!row) return;
    const targetCol =
      visibleCols.find((c) => c.key === focusedCell?.key && c.editable !== false) ?? firstEditable;
    startEditing(row, targetCol);
  }, [readOnly, editingCell, visibleCols, focusedCell, selectedRowId, filteredData, getRowId, data, startEditing]);

  const focusSearch = useCallback(() => {
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  }, []);

  useEffect(() => {
    if (!actionsRef) return;
    actionsRef.current = {
      addRow: handleAddRow,
      duplicateActiveRow: () => {
        const targetId =
          editingCell?.rowId ??
          focusedCell?.rowId ??
          selectedRowId ??
          (filteredData.length > 0 ? getRowId(filteredData[filteredData.length - 1]) : null);
        if (targetId !== null) duplicateRowById(targetId);
      },
      deleteActiveRow: () => {
        const targetId = editingCell?.rowId ?? focusedCell?.rowId ?? selectedRowId;
        if (targetId !== null) deleteRowById(targetId);
      },
      editActiveCell,
      focusSearch,
      commitActiveEdit,
    };
  }, [
    actionsRef,
    handleAddRow,
    editingCell,
    focusedCell,
    selectedRowId,
    filteredData,
    getRowId,
    duplicateRowById,
    deleteRowById,
    editActiveCell,
    focusSearch,
    commitActiveEdit,
  ]);

  const handleRevert = () => {
    updateRows(() => [...originalData]);
    setDirtyRowIds(new Set());
    setNewRowIds(new Set());
    setDeletedRowIds(new Set());
    setEditingCell(null);
    setFeedback({ text: `${t.igRevert}: OK`, tone: 'neutral' });
    setTimeout(() => setFeedback(null), 2500);
  };

  const handleSaveBatch = async () => {
    if (!onSave) return;
    if (errorRowCount > 0) {
      setFeedback({ text: t.igValidationErrors, tone: 'error' });
      return;
    }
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
      setFeedback({ text: t.igSave, tone: 'neutral' });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setFeedback({ text: err?.message || 'Save failed.', tone: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = visibleCols.map((c) => c.label);
    const rows = filteredData.map((row) => visibleCols.map((col) => row[col.key] ?? ''));
    const safeName = (title || 'grid').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '_');
    downloadCsv(`${safeName}_export.csv`, headers, rows);
  };

  // Saved Views management
  const handleSaveCurrentView = () => {
    const name = newViewName.trim();
    if (!name || !storageKey) return;
    const view: SavedGridView = {
      id: `v_${Date.now()}`,
      name,
      searchQuery,
      activeFilters,
      visibleColumns: Array.from(visibleColumns),
      sortConfig,
    };
    const next = [...savedViews.filter((v) => v.name !== name), view];
    setSavedViews(next);
    writeSavedViews(storageKey, next);
    setNewViewName('');
  };

  const applySavedView = (view: SavedGridView) => {
    setSearchQuery(view.searchQuery);
    setActiveFilters(view.activeFilters);
    const validCols = view.visibleColumns.filter((k) => columns.some((c) => c.key === k));
    if (validCols.length > 0) setVisibleColumns(new Set(validCols));
    setSortConfig(view.sortConfig);
    setShowViewsMenu(false);
  };

  const resetToDefaultView = () => {
    setSearchQuery('');
    setActiveFilters([]);
    setVisibleColumns(new Set(columns.map((c) => c.key)));
    setSortConfig(null);
    setShowViewsMenu(false);
  };

  const deleteSavedView = (id: string) => {
    if (!storageKey) return;
    const next = savedViews.filter((v) => v.id !== id);
    setSavedViews(next);
    writeSavedViews(storageKey, next);
  };

  // Aggregations & balance check
  const aggregations = useMemo(() => {
    const sums: Record<string, number> = {};
    columns.forEach((col) => {
      if (col.aggregate === 'sum' || col.type === 'currency' || col.type === 'number') {
        sums[col.key] = filteredData.reduce((acc, row) => {
          if (deletedRowIds.has(getRowId(row))) return acc;
          const num = parseFloat(String(row[col.key] || 0));
          return acc + (Number.isNaN(num) ? 0 : num);
        }, 0);
      }
    });
    return sums;
  }, [filteredData, columns, deletedRowIds, getRowId]);

  const balanceState = useMemo(() => {
    if (!balanceCheck) return null;
    const debit = aggregations[balanceCheck.debitKey] ?? 0;
    const credit = aggregations[balanceCheck.creditKey] ?? 0;
    const diff = Math.abs(debit - credit);
    const isBalanced = debit > 0 && diff < 0.001;
    return { debit, credit, diff, isBalanced };
  }, [aggregations, balanceCheck]);

  const totalUnsavedChanges = dirtyRowIds.size + newRowIds.size + deletedRowIds.size;
  const showRowActions = !readOnly && showRowDuplicateAction;

  const getCellAlignClass = (align?: 'left' | 'right' | 'center') => {
    if (align === 'right') return 'text-end';
    if (align === 'center') return 'text-center';
    return 'text-start';
  };

  return (
    <div className="flex flex-col w-full rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
      {(title || subtitle) && (
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/50">
          <div>
            {title && <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>}
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          {balanceState && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
              <span className="text-slate-600 dark:text-slate-400">
                {t.debit}:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {formatCurrency(balanceState.debit, currencyCode)}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="text-slate-600 dark:text-slate-400">
                {t.credit}:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {formatCurrency(balanceState.credit, currencyCode)}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              {balanceState.isBalanced ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <Check className="h-3.5 w-3.5" /> {t.igBalanced}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                  <AlertCircle className="h-3.5 w-3.5" /> {t.igOutOfBalance}:{' '}
                  {formatCurrency(balanceState.diff, currencyCode)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[190px] sm:min-w-[240px]">
            <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <Input
              ref={searchInputRef}
              type="text"
              placeholder={filterPlaceholder || (showShortcutHints ? `${t.igSearchPlaceholder} (F3)` : t.igSearchPlaceholder)}
              title={showShortcutHints ? `${t.scSearch} (F3)` : undefined}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="ps-8 pe-7 h-8 text-xs bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setShowFilterDialog(!showFilterDialog);
              setShowColumnMenu(false);
              setShowViewsMenu(false);
            }}
            className="h-8 text-xs gap-1.5"
          >
            <Filter className="h-3.5 w-3.5 text-slate-500" />
            {t.igFilter}
            {activeFilters.length > 0 && (
              <span className="ms-0.5 px-1.5 bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 rounded text-[10px] font-bold">
                {activeFilters.length}
              </span>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setShowColumnMenu(!showColumnMenu);
              setShowFilterDialog(false);
              setShowViewsMenu(false);
            }}
            className="h-8 text-xs gap-1.5"
          >
            <Columns className="h-3.5 w-3.5 text-slate-500" />
            {t.igColumns}
          </Button>

          {storageKey && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setShowViewsMenu(!showViewsMenu);
                setShowFilterDialog(false);
                setShowColumnMenu(false);
              }}
              className="h-8 text-xs gap-1.5"
            >
              <Bookmark className="h-3.5 w-3.5 text-slate-500" />
              {t.igSavedViews}
              {savedViews.length > 0 && (
                <span className="ms-0.5 px-1.5 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 rounded text-[10px] font-bold">
                  {savedViews.length}
                </span>
              )}
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="h-8 text-xs gap-1.5"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            {t.igDownload}
          </Button>

          {toolbarExtra}
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddRow}
              title={showShortcutHints ? `${t.scAddRow} (F4)` : undefined}
              className="h-8 text-xs gap-1 border-emerald-600/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.igAddRow}
              {showShortcutHints && (
                <kbd className="ms-1 hidden sm:inline rounded border border-emerald-600/20 bg-emerald-50 px-1 py-0.5 font-mono text-[10px] leading-none text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  F4
                </kbd>
              )}
            </Button>

            {selectedRowId && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDuplicateRow}
                  title={showShortcutHints ? `${t.scDuplicateRow} (F6)` : undefined}
                  className="h-8 text-xs gap-1 text-slate-600 dark:text-slate-300"
                >
                  <Copy className="h-3 w-3" />
                  <span className="hidden sm:inline">{t.igDuplicate}</span>
                  {showShortcutHints && (
                    <kbd className="ms-1 hidden sm:inline rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[10px] leading-none text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                      F6
                    </kbd>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDeleteRow}
                  title={showShortcutHints ? `${t.scDeleteRow} (F8)` : undefined}
                  className={`h-8 text-xs gap-1 ${
                    deletedRowIds.has(selectedRowId)
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/30'
                      : 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                  }`}
                >
                  <Trash2 className="h-3 w-3" />
                  <span className="hidden sm:inline">
                    {deletedRowIds.has(selectedRowId) ? t.igRestoreRow : t.igDeleteRow}
                  </span>
                  {showShortcutHints && (
                    <kbd className="ms-1 hidden sm:inline rounded border border-rose-200 bg-rose-50 px-1 py-0.5 font-mono text-[10px] leading-none text-rose-600 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
                      F8
                    </kbd>
                  )}
                </Button>
              </>
            )}

            {!hideSaveBar && totalUnsavedChanges > 0 && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRevert}
                  disabled={isSaving}
                  className="h-8 text-xs gap-1 text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t.igRevert}
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={handleSaveBatch}
                  disabled={isSaving || errorRowCount > 0}
                  className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs"
                >
                  <Save className="h-3.5 w-3.5" />
                  {t.igSave} ({totalUnsavedChanges})
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Validation & feedback bars */}
      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`px-4 py-2 text-xs border-b flex items-center justify-between ${
            feedback.tone === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-900'
              : 'bg-slate-100 text-slate-800 border-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {errorRowCount > 0 && (
        <div
          role="alert"
          className="px-4 py-2 text-xs bg-rose-50/90 text-rose-800 border-b border-rose-200 dark:bg-rose-950/30 dark:text-rose-200 dark:border-rose-900 flex items-center gap-2"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>
            {t.igValidationErrors} ({errorRowCount})
          </span>
        </div>
      )}

      {/* Active Filters Bar */}
      {activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 py-1.5 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200/60 dark:border-slate-800 text-xs">
          <span className="text-slate-400 font-medium">{t.igFilter}:</span>
          {activeFilters.map((f, idx) => (
            <span
              key={idx}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              <strong>{columns.find((c) => c.key === f.column)?.label || f.column}</strong>{' '}
              {t.igContains} &ldquo;{f.value}&rdquo;
              <button
                type="button"
                onClick={() => setActiveFilters((prev) => prev.filter((_, i) => i !== idx))}
                className="text-slate-400 hover:text-slate-600 ms-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() => setActiveFilters([])}
            className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline ms-1"
          >
            {t.clearAll}
          </button>
        </div>
      )}

      {/* Filter builder */}
      {showFilterDialog && (
        <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300">{t.igFilterBy}:</span>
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
            placeholder={t.igMatchingText}
            value={filterValue}
            onChange={(e) => setFilterValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filterValue.trim()) {
                setActiveFilters((prev) => [...prev, { column: filterColumn, value: filterValue.trim() }]);
                setFilterValue('');
                setShowFilterDialog(false);
              }
            }}
            className="h-8 w-44 text-xs"
          />
          <Button
            type="button"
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
            {t.igApplyFilter}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setShowFilterDialog(false)} className="h-8 text-xs">
            {t.cancel}
          </Button>
        </div>
      )}

      {/* Column chooser */}
      {showColumnMenu && (
        <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300">{t.igVisibleColumns}:</span>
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
          <Button type="button" size="sm" variant="ghost" onClick={() => setShowColumnMenu(false)} className="h-7 text-xs ms-auto">
            {t.close}
          </Button>
        </div>
      )}

      {/* Saved Views menu */}
      {showViewsMenu && storageKey && (
        <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="text"
              placeholder={t.igViewNamePlaceholder}
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveCurrentView();
              }}
              className="h-8 w-56 text-xs"
            />
            <Button
              type="button"
              size="sm"
              onClick={handleSaveCurrentView}
              disabled={!newViewName.trim()}
              className="h-8 text-xs gap-1 bg-emerald-600 text-white"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {t.igSaveView}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={resetToDefaultView}
              className="h-8 text-xs"
            >
              {t.igDefaultView}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowViewsMenu(false)}
              className="h-7 text-xs ms-auto"
            >
              {t.close}
            </Button>
          </div>
          {savedViews.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {savedViews.map((view) => (
                <div
                  key={view.id}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                >
                  <button
                    type="button"
                    onClick={() => applySavedView(view)}
                    className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    {view.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSavedView(view.id)}
                    aria-label={`${t.igDeleteView} ${view.name}`}
                    className="text-slate-400 hover:text-rose-600 ms-1"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Grid */}
      <div className="w-full overflow-x-auto select-text min-h-[200px]">
        <table ref={tableRef} className="data w-full caption-bottom text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80 sticky top-0 z-10">
              <th className="w-10 px-3 py-2.5 text-center text-[11px] font-semibold text-slate-400 select-none">
                #
              </th>
              {visibleCols.map((col) => {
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
                    className={`group px-3 py-2.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tracking-wider cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 select-none ${getCellAlignClass(col.align)}`}
                  >
                    <div
                      className={`inline-flex items-center gap-1 ${
                        col.align === 'right' ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{col.label}</span>
                      {isSorted ? (
                        <span className="text-emerald-600 font-bold">
                          {sortConfig.direction === 'asc' ? '↑' : '↓'}
                        </span>
                      ) : (
                        <ArrowUpDown className="h-3 w-3 text-slate-300 opacity-50 group-hover:opacity-100" />
                      )}
                    </div>
                  </th>
                );
              })}
              {showRowActions && (
                <th
                  className="w-10 px-2 py-2.5 text-center text-[11px] font-semibold text-slate-400 select-none"
                  aria-label={t.actions}
                />
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {filteredData.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleCols.length + 1 + (showRowActions ? 1 : 0)}
                  className="py-12 text-center text-slate-400 text-xs"
                >
                  <div className="flex flex-col items-center justify-center gap-1.5">
                    <FileSpreadsheet className="h-7 w-7 text-slate-300 dark:text-slate-700" />
                    <span>{t.igNoRecords}</span>
                    {!readOnly && (
                      <Button type="button" variant="outline" size="sm" onClick={handleAddRow} className="mt-2 text-xs">
                        <Plus className="h-3 w-3 me-1" /> {t.igAddRow}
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
                const rowErrors = rowErrorsMap[rowId];
                const hasRowError = Boolean(rowErrors && Object.keys(rowErrors).length > 0);
                const rowErrorText = hasRowError
                  ? Object.values(rowErrors!).join(' • ')
                  : undefined;

                return (
                  <tr
                    key={String(rowId)}
                    onClick={() => handleRowClick(row)}
                    className={`transition-colors h-9 ${
                      isDeleted
                        ? 'bg-rose-50/70 dark:bg-rose-950/20 line-through opacity-60'
                        : hasRowError
                          ? 'bg-rose-50/40 dark:bg-rose-950/15'
                          : isSelected
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                            : isNew
                              ? 'bg-emerald-50/30 dark:bg-emerald-950/15'
                              : isDirty
                                ? 'bg-amber-50/40 dark:bg-amber-950/15'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td
                      title={rowErrorText}
                      className="px-2 py-1 text-center font-mono text-[11px] text-slate-400 select-none"
                    >
                      {hasRowError ? (
                        <AlertCircle className="h-3.5 w-3.5 text-rose-500 mx-auto" />
                      ) : isNew ? (
                        <span className="text-emerald-600 font-bold" title={t.igRowAdded}>
                          *
                        </span>
                      ) : isDirty ? (
                        <span className="text-amber-500 font-bold" title={t.igRowModified}>
                          ●
                        </span>
                      ) : isDeleted ? (
                        <span className="text-rose-500 font-bold" title={t.igRowDeleted}>
                          ×
                        </span>
                      ) : (
                        rowIdx + 1
                      )}
                    </td>

                    {visibleCols.map((col, colIdx) => {
                      const isEditing = editingCell?.rowId === rowId && editingCell?.key === col.key;
                      const isFocused = focusedCell?.rowId === rowId && focusedCell?.key === col.key;
                      const cellError = rowErrors?.[col.key];
                      const cellVal = row[col.key];

                      return (
                        <td
                          key={col.key}
                          tabIndex={
                            isFocused || (!focusedCell && rowIdx === 0 && colIdx === 0) ? 0 : -1
                          }
                          data-cell-row={String(rowId)}
                          data-cell-col={col.key}
                          title={cellError}
                          onFocus={() => setFocusedCell({ rowId, key: col.key })}
                          onDoubleClick={() => startEditing(row, col)}
                          onKeyDown={(e) => handleCellKeyDown(e, row, rowIdx, col, colIdx)}
                          className={`px-3 py-1 align-middle text-slate-800 dark:text-slate-200 relative outline-none ${getCellAlignClass(col.align)} ${
                            col.editable !== false && !readOnly ? 'cursor-cell' : ''
                          } ${
                            cellError
                              ? 'ring-1 ring-inset ring-rose-500 bg-rose-50/70 dark:bg-rose-950/30'
                              : isFocused && !isEditing
                                ? 'ring-1 ring-inset ring-emerald-500/70'
                                : ''
                          }`}
                        >
                          {isEditing ? (
                            <div className="absolute inset-0 z-20 flex items-center px-1.5 bg-white dark:bg-slate-900 shadow-md border border-emerald-500 rounded">
                              {col.type === 'select' && col.options ? (
                                <select
                                  ref={inputRef as any}
                                  value={editValue}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setEditValue(val);
                                  }}
                                  onBlur={() => {
                                    if (!skipBlurCommitRef.current) commitEdit();
                                    skipBlurCommitRef.current = false;
                                  }}
                                  onKeyDown={(e) => handleEditorKeyDown(e, rowIdx, col, colIdx)}
                                  className="w-full h-full text-xs bg-transparent border-0 outline-none p-0"
                                >
                                  <option value="">—</option>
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
                                  onBlur={() => {
                                    if (!skipBlurCommitRef.current) commitEdit();
                                    skipBlurCommitRef.current = false;
                                  }}
                                  onKeyDown={(e) => handleEditorKeyDown(e, rowIdx, col, colIdx)}
                                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                />
                              ) : (
                                <input
                                  ref={inputRef as any}
                                  type={
                                    col.type === 'number' || col.type === 'currency'
                                      ? 'number'
                                      : col.type === 'date'
                                        ? 'date'
                                        : 'text'
                                  }
                                  step={col.type === 'currency' ? '0.01' : '1'}
                                  min={col.type === 'currency' ? '0' : undefined}
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  onBlur={() => {
                                    if (!skipBlurCommitRef.current) commitEdit();
                                    skipBlurCommitRef.current = false;
                                  }}
                                  onKeyDown={(e) => handleEditorKeyDown(e, rowIdx, col, colIdx)}
                                  className={`w-full h-full text-xs bg-transparent border-0 outline-none p-0 ${
                                    col.type === 'number' || col.type === 'currency' ? 'font-mono' : ''
                                  }`}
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
                            <span
                              className={`inline-block h-2 w-2 rounded-full ${
                                cellVal ? 'bg-emerald-500' : 'bg-slate-300'
                              }`}
                            />
                          ) : col.type === 'select' && col.options ? (
                            <span className={cellVal ? '' : 'text-slate-400'}>
                              {col.options.find((o) => String(o.value) === String(cellVal))?.label ||
                                (cellVal ? String(cellVal) : '—')}
                            </span>
                          ) : (
                            <span className="truncate block max-w-xs">
                              {cellVal !== null && cellVal !== undefined && cellVal !== ''
                                ? String(cellVal)
                                : '—'}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    {showRowActions && (
                      <td className="px-1.5 py-1 text-center align-middle">
                        <button
                          type="button"
                          disabled={isDeleted}
                          aria-label={`${t.igDuplicate} #${rowIdx + 1}`}
                          title={t.igDuplicate}
                          onMouseDown={(e) => {
                            if (editingCell?.rowId === rowId) {
                              e.preventDefault();
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateRowById(rowId);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>

          {filteredData.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 font-semibold text-slate-800 dark:text-slate-200 text-xs">
                <td className="px-3 py-2 text-center text-slate-400 font-mono text-[10px]">∑</td>
                {visibleCols.map((col, idx) => {
                  const hasSum = col.aggregate === 'sum' || col.type === 'currency';
                  const sum = aggregations[col.key];
                  return (
                    <td
                      key={col.key}
                      className={`px-3 py-2 font-mono tabular-nums ${getCellAlignClass(col.align)}`}
                    >
                      {hasSum && sum !== undefined ? (
                        <span>
                          {col.type === 'currency'
                            ? `${currencyCode} ${formatNumber(sum)}`
                            : formatNumber(sum)}
                        </span>
                      ) : idx === 0 ? (
                        <span className="font-sans text-[11px] font-normal text-slate-500">
                          {filteredData.length} {t.igRowCount}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
                {showRowActions && <td className="px-1.5 py-2" />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Footer status bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span>
            {t.igShowingRows} <strong>{filteredData.length}</strong> {t.igOf}{' '}
            <strong>{data.length}</strong> {t.igRowCount}
          </span>
          {!hideSaveBar && totalUnsavedChanges > 0 && (
            <span className="text-amber-600 dark:text-amber-400 font-medium">
              · {totalUnsavedChanges} {t.igUnsavedChanges}
            </span>
          )}
        </div>
        <div className="hidden sm:flex items-center gap-2 text-slate-400">
          <span>{t.igEditModeHint}</span>
        </div>
      </div>
    </div>
  );
}
