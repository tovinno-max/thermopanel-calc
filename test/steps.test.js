import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SHIFT_STEP, SHIFT_STEPS, normalizeShiftStep } from '../v2/steps.js';

test('the shift step is 1, 5 or 10 mm and defaults to 10', () => {
  assert.deepEqual(SHIFT_STEPS, [1, 5, 10]);
  assert.equal(DEFAULT_SHIFT_STEP, 10);
  assert.equal(SHIFT_STEPS.includes(20), false);
});

test('a stored step of 20 or any other invalid value becomes 10', () => {
  assert.equal(normalizeShiftStep(1), 1);
  assert.equal(normalizeShiftStep(5), 5);
  assert.equal(normalizeShiftStep(10), 10);
  for (const step of [20, 0, 2, 7, 15, 25, -1, null, undefined, '10', 10.5]) {
    assert.equal(normalizeShiftStep(step), 10, String(step));
  }
});
