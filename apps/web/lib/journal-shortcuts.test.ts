import test from 'node:test';
import assert from 'node:assert/strict';
import { JOURNAL_SHORTCUTS, matchJournalShortcut } from './journal-shortcuts';

test('maps every documented function key to its journal action', () => {
  assert.equal(matchJournalShortcut({ key: 'F1' }), 'help');
  assert.equal(matchJournalShortcut({ key: 'F2' }), 'editCell');
  assert.equal(matchJournalShortcut({ key: 'F3' }), 'search');
  assert.equal(matchJournalShortcut({ key: 'F4' }), 'addRow');
  assert.equal(matchJournalShortcut({ key: 'F6' }), 'duplicateRow');
  assert.equal(matchJournalShortcut({ key: 'F7' }), 'autoBalance');
  assert.equal(matchJournalShortcut({ key: 'F8' }), 'deleteRow');
  assert.equal(matchJournalShortcut({ key: 'F9' }), 'saveDraft');
  assert.equal(matchJournalShortcut({ key: 'F10' }), 'saveSubmit');
});

test('ignores modified shortcuts and browser-reserved keys', () => {
  assert.equal(matchJournalShortcut({ key: 'F4', ctrlKey: true }), null);
  assert.equal(matchJournalShortcut({ key: 'F9', metaKey: true }), null);
  assert.equal(matchJournalShortcut({ key: 'F10', altKey: true }), null);
  assert.equal(matchJournalShortcut({ key: 'F6', shiftKey: true }), null);
  assert.equal(matchJournalShortcut({ key: 'F5' }), null);
  assert.equal(matchJournalShortcut({ key: 'F11' }), null);
  assert.equal(matchJournalShortcut({ key: 'F12' }), null);
  assert.equal(matchJournalShortcut({ key: 'a' }), null);
});

test('blocks destructive/workflow shortcuts while F1 help modal is open', () => {
  assert.equal(matchJournalShortcut({ key: 'F1' }, { helpOpen: true }), 'help');
  assert.equal(matchJournalShortcut({ key: 'Escape' }, { helpOpen: true }), 'escape');
  assert.equal(matchJournalShortcut({ key: 'F4' }, { helpOpen: true }), null);
  assert.equal(matchJournalShortcut({ key: 'F8' }, { helpOpen: true }), null);
  assert.equal(matchJournalShortcut({ key: 'F9' }, { helpOpen: true }), null);
  assert.equal(matchJournalShortcut({ key: 'F10' }, { helpOpen: true }), null);
});

test('cheat sheet definitions contain unique keys and valid categories', () => {
  const keys = JOURNAL_SHORTCUTS.map((s) => s.keys);
  assert.equal(new Set(keys).size, keys.length);
  for (const sc of JOURNAL_SHORTCUTS) {
    assert.ok(['workbench', 'rows', 'navigation'].includes(sc.category));
  }
});
