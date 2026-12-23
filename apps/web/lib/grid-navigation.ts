export interface GridCellCoord {
  rowIdx: number;
  colIdx: number;
}

export type GridMoveResult =
  | { kind: 'cell'; rowIdx: number; colIdx: number }
  | { kind: 'append-row' }
  | { kind: 'boundary'; edge: 'start' | 'end' };

export function stepGridCell(
  current: GridCellCoord,
  direction: 'up' | 'down' | 'next' | 'prev' | 'row-start' | 'row-end' | 'grid-start' | 'grid-end',
  rowCount: number,
  colCount: number,
  options: {
    wrapRows?: boolean;
    autoAppendAtEnd?: boolean;
  } = {},
): GridMoveResult {
  if (rowCount <= 0 || colCount <= 0) {
    return { kind: 'boundary', edge: 'start' };
  }

  const row = Math.min(Math.max(0, current.rowIdx), rowCount - 1);
  const col = Math.min(Math.max(0, current.colIdx), colCount - 1);
  const wrapRows = options.wrapRows ?? true;

  switch (direction) {
    case 'up':
      return { kind: 'cell', rowIdx: Math.max(0, row - 1), colIdx: col };
    case 'down':
      return { kind: 'cell', rowIdx: Math.min(rowCount - 1, row + 1), colIdx: col };
    case 'row-start':
      return { kind: 'cell', rowIdx: row, colIdx: 0 };
    case 'row-end':
      return { kind: 'cell', rowIdx: row, colIdx: colCount - 1 };
    case 'grid-start':
      return { kind: 'cell', rowIdx: 0, colIdx: 0 };
    case 'grid-end':
      return { kind: 'cell', rowIdx: rowCount - 1, colIdx: colCount - 1 };
    case 'next': {
      if (col < colCount - 1) {
        return { kind: 'cell', rowIdx: row, colIdx: col + 1 };
      }
      if (wrapRows && row < rowCount - 1) {
        return { kind: 'cell', rowIdx: row + 1, colIdx: 0 };
      }
      if (options.autoAppendAtEnd) {
        return { kind: 'append-row' };
      }
      return { kind: 'boundary', edge: 'end' };
    }
    case 'prev': {
      if (col > 0) {
        return { kind: 'cell', rowIdx: row, colIdx: col - 1 };
      }
      if (wrapRows && row > 0) {
        return { kind: 'cell', rowIdx: row - 1, colIdx: colCount - 1 };
      }
      return { kind: 'boundary', edge: 'start' };
    }
  }
}

export function resolveHorizontalArrow(
  key: 'ArrowLeft' | 'ArrowRight',
  isRtl: boolean,
): 'next' | 'prev' {
  if (key === 'ArrowRight') {
    return isRtl ? 'prev' : 'next';
  }
  return isRtl ? 'next' : 'prev';
}

export interface EditorArrowCheckInput {
  key: 'ArrowLeft' | 'ArrowRight';
  isRtl: boolean;
  inputType?: string;
  valueLength: number;
  selectionStart: number | null;
  selectionEnd: number | null;
}

export function shouldExitEditorOnHorizontalArrow(input: EditorArrowCheckInput): boolean {
  const { key, inputType, valueLength, selectionStart, selectionEnd } = input;

  // Non-text inputs (number, select, date, checkbox) don't expose meaningful text caret ranges.
  if (
    inputType === 'number' ||
    inputType === 'select' ||
    inputType === 'checkbox' ||
    inputType === 'date'
  ) {
    return true;
  }

  // If selection APIs aren't available or the entire value is selected, allow leaving the cell.
  if (selectionStart === null || selectionEnd === null) {
    return true;
  }
  if (valueLength === 0) {
    return true;
  }
  const allSelected = selectionStart === 0 && selectionEnd === valueLength;
  if (allSelected) {
    return true;
  }

  const movingToStart = input.isRtl ? key === 'ArrowRight' : key === 'ArrowLeft';
  if (movingToStart) {
    return selectionStart === 0 && selectionEnd === 0;
  }
  return selectionStart === valueLength && selectionEnd === valueLength;
}
