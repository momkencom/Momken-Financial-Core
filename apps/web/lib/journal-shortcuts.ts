export type JournalShortcutAction =
  | 'help'
  | 'editCell'
  | 'search'
  | 'addRow'
  | 'duplicateRow'
  | 'autoBalance'
  | 'deleteRow'
  | 'saveDraft'
  | 'saveSubmit'
  | 'escape';

export interface JournalShortcutEvent {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

export interface JournalShortcutDefinition {
  id: Exclude<JournalShortcutAction, 'escape'> | 'nav' | 'commit' | 'nextCell' | 'cancel';
  keys: string;
  labelKey:
    | 'scHelp'
    | 'scEditCell'
    | 'scSearch'
    | 'scAddRow'
    | 'scDuplicateRow'
    | 'scAutoBalance'
    | 'scDeleteRow'
    | 'scSaveDraft'
    | 'scSaveSubmit'
    | 'scNavigate'
    | 'scCommitDown'
    | 'scNextCell'
    | 'scCancel';
  category: 'workbench' | 'rows' | 'navigation';
}

export const JOURNAL_SHORTCUTS: JournalShortcutDefinition[] = [
  { id: 'help', keys: 'F1', labelKey: 'scHelp', category: 'workbench' },
  { id: 'autoBalance', keys: 'F7', labelKey: 'scAutoBalance', category: 'workbench' },
  { id: 'saveDraft', keys: 'F9', labelKey: 'scSaveDraft', category: 'workbench' },
  { id: 'saveSubmit', keys: 'F10', labelKey: 'scSaveSubmit', category: 'workbench' },
  { id: 'search', keys: 'F3', labelKey: 'scSearch', category: 'rows' },
  { id: 'addRow', keys: 'F4', labelKey: 'scAddRow', category: 'rows' },
  { id: 'duplicateRow', keys: 'F6', labelKey: 'scDuplicateRow', category: 'rows' },
  { id: 'deleteRow', keys: 'F8', labelKey: 'scDeleteRow', category: 'rows' },
  { id: 'editCell', keys: 'F2', labelKey: 'scEditCell', category: 'navigation' },
  { id: 'nav', keys: '↑ ↓ ← →', labelKey: 'scNavigate', category: 'navigation' },
  { id: 'commit', keys: 'Enter', labelKey: 'scCommitDown', category: 'navigation' },
  { id: 'nextCell', keys: 'Tab / Shift+Tab', labelKey: 'scNextCell', category: 'navigation' },
  { id: 'cancel', keys: 'Esc', labelKey: 'scCancel', category: 'navigation' },
];

export function matchJournalShortcut(
  event: JournalShortcutEvent,
  options: { helpOpen?: boolean } = {},
): JournalShortcutAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }

  const key = event.key;

  if (options.helpOpen) {
    if (key === 'Escape') return 'escape';
    if (key === 'F1') return 'help';
    return null;
  }

  if (event.shiftKey) {
    return null;
  }

  switch (key) {
    case 'F1':
      return 'help';
    case 'F2':
      return 'editCell';
    case 'F3':
      return 'search';
    case 'F4':
      return 'addRow';
    case 'F6':
      return 'duplicateRow';
    case 'F7':
      return 'autoBalance';
    case 'F8':
      return 'deleteRow';
    case 'F9':
      return 'saveDraft';
    case 'F10':
      return 'saveSubmit';
    default:
      return null;
  }
}
