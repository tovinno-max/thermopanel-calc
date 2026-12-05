/** Shift steps offered in the calculator. 20 mm is no longer offered. */
export const SHIFT_STEPS = [1, 5, 10];
export const DEFAULT_SHIFT_STEP = 10;

export function normalizeShiftStep(step) {
  return SHIFT_STEPS.includes(step) ? step : DEFAULT_SHIFT_STEP;
}
