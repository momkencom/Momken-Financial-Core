import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveHorizontalArrow,
  shouldExitEditorOnHorizontalArrow,
  stepGridCell,
} from './grid-navigation';

test('stepGridCell handles arrows, clamping, and Home/End shortcuts', () => {
  assert.deepEqual(stepGridCell({ rowIdx: 0, colIdx: 1 }, 'up', 3, 4), {
    kind: 'cell',
    rowIdx: 0,
    colIdx: 1,
  });
  assert.deepEqual(stepGridCell({ rowIdx: 0, colIdx: 1 }, 'down', 3, 4), {
    kind: 'cell',
    rowIdx: 1,
    colIdx: 1,
  });
  assert.deepEqual(stepGridCell({ rowIdx: 2, colIdx: 1 }, 'down', 3, 4), {
    kind: 'cell',
    rowIdx: 2,
    colIdx: 1,
  });
  assert.deepEqual(stepGridCell({ rowIdx: 1, colIdx: 2 }, 'row-start', 3, 4), {
    kind: 'cell',
    rowIdx: 1,
    colIdx: 0,
  });
  assert.deepEqual(stepGridCell({ rowIdx: 1, colIdx: 2 }, 'row-end', 3, 4), {
    kind: 'cell',
    rowIdx: 1,
    colIdx: 3,
  });
  assert.deepEqual(stepGridCell({ rowIdx: 1, colIdx: 2 }, 'grid-start', 3, 4), {
    kind: 'cell',
    rowIdx: 0,
    colIdx: 0,
  });
  assert.deepEqual(stepGridCell({ rowIdx: 1, colIdx: 2 }, 'grid-end', 3, 4), {
    kind: 'cell',
    rowIdx: 2,
    colIdx: 3,
  });
});

test('stepGridCell wraps rows on Tab/Shift+Tab and signals append-row at end', () => {
  assert.deepEqual(stepGridCell({ rowIdx: 0, colIdx: 3 }, 'next', 3, 4), {
    kind: 'cell',
    rowIdx: 1,
    colIdx: 0,
  });
  assert.deepEqual(stepGridCell({ rowIdx: 1, colIdx: 0 }, 'prev', 3, 4), {
    kind: 'cell',
    rowIdx: 0,
    colIdx: 3,
  });
  assert.deepEqual(stepGridCell({ rowIdx: 2, colIdx: 3 }, 'next', 3, 4), {
    kind: 'boundary',
    edge: 'end',
  });
  assert.deepEqual(
    stepGridCell({ rowIdx: 2, colIdx: 3 }, 'next', 3, 4, { autoAppendAtEnd: true }),
    { kind: 'append-row' },
  );
  assert.deepEqual(stepGridCell({ rowIdx: 0, colIdx: 0 }, 'prev', 3, 4), {
    kind: 'boundary',
    edge: 'start',
  });
});

test('resolveHorizontalArrow reverses direction in RTL layouts', () => {
  assert.equal(resolveHorizontalArrow('ArrowRight', false), 'next');
  assert.equal(resolveHorizontalArrow('ArrowLeft', false), 'prev');
  assert.equal(resolveHorizontalArrow('ArrowRight', true), 'prev');
  assert.equal(resolveHorizontalArrow('ArrowLeft', true), 'next');
});

test('shouldExitEditorOnHorizontalArrow respects caret position, selection, and input type', () => {
  // Middle of text: keep arrow inside input
  assert.equal(
    shouldExitEditorOnHorizontalArrow({
      key: 'ArrowRight',
      isRtl: false,
      inputType: 'text',
      valueLength: 5,
      selectionStart: 2,
      selectionEnd: 2,
    }),
    false,
  );
  // End of text moving right (LTR): exit to next cell
  assert.equal(
    shouldExitEditorOnHorizontalArrow({
      key: 'ArrowRight',
      isRtl: false,
      inputType: 'text',
      valueLength: 5,
      selectionStart: 5,
      selectionEnd: 5,
    }),
    true,
  );
  // Start of text moving left (LTR): exit to previous cell
  assert.equal(
    shouldExitEditorOnHorizontalArrow({
      key: 'ArrowLeft',
      isRtl: false,
      inputType: 'text',
      valueLength: 5,
      selectionStart: 0,
      selectionEnd: 0,
    }),
    true,
  );
  // All text selected (just entered edit mode): exit immediately
  assert.equal(
    shouldExitEditorOnHorizontalArrow({
      key: 'ArrowRight',
      isRtl: false,
      inputType: 'text',
      valueLength: 5,
      selectionStart: 0,
      selectionEnd: 5,
    }),
    true,
  );
  // Number and select inputs always allow horizontal arrow navigation
  assert.equal(
    shouldExitEditorOnHorizontalArrow({
      key: 'ArrowLeft',
      isRtl: false,
      inputType: 'number',
      valueLength: 4,
      selectionStart: null,
      selectionEnd: null,
    }),
    true,
  );
  // RTL reverses start/end checks
  assert.equal(
    shouldExitEditorOnHorizontalArrow({
      key: 'ArrowLeft',
      isRtl: true,
      inputType: 'text',
      valueLength: 5,
      selectionStart: 5,
      selectionEnd: 5,
    }),
    true,
  );
  assert.equal(
    shouldExitEditorOnHorizontalArrow({
      key: 'ArrowRight',
      isRtl: true,
      inputType: 'text',
      valueLength: 5,
      selectionStart: 5,
      selectionEnd: 5,
    }),
    false,
  );
});
