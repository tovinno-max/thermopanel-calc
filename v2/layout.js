/**
 * Layout v2.
 *
 * Panels are the v1 1000×600 mm rectangles (bounding box of the A/B outline).
 * They are placed the same way as v1: rows bottom-up, horizontal pitch 875 mm,
 * row height 600 mm, odd rows shifted right by 500 mm, columns alternating
 * A / B (B is A turned 180°). On a rectangle the rotation does not change the
 * outline, but the column orientation is still the v1 rule.
 *
 * A panel is kept when its rectangle covers a part of the wall that the
 * neighbouring panel does not already cover. The 125 mm lap (1000 − 875) is
 * shared, so a sheet that only repeats that lap is not ordered. At offset 0
 * that is v1's rule: an even row starts flush on the left, an odd row keeps
 * the panel shifted out past the left edge. A cut panel still counts as one.
 * Cut means the 1000×600 rectangle is not entirely inside the wall. The v1
 * outline reaches every side of that box, so on these walls the cut test
 * matches v1.
 *
 * The pattern repeats every 875 mm horizontally and every 1200 mm vertically
 * (one unshifted row plus one shifted row). Offsets are rounded to a
 * millimetre and folded into that period, nearest to zero.
 */

export const PANEL_W_MM = 1000;
export const PANEL_H_MM = 600;
export const PITCH_X_MM = 875;
export const PITCH_Y_MM = 600;
export const ROW_SHIFT_MM = 500;
export const PERIOD_X_MM = PITCH_X_MM;
export const PERIOD_Y_MM = PITCH_Y_MM * 2;
export const MARGIN_PERCENT = 5;

const MAX_SIDE_MM = 80_000;
const MAX_PANELS = 2_500;

export function metersToMm(meters) {
  if (!Number.isFinite(meters)) return 0;
  return Math.round(meters * 1000);
}

export function offsetBounds(period) {
  const max = Math.floor(period / 2);
  return { min: max + 1 - period, max };
}

function wrapAxis(value, period) {
  if (!Number.isFinite(value)) return 0;
  const { max } = offsetBounds(period);
  let wrapped = Math.round(value);
  wrapped = ((wrapped % period) + period) % period;
  if (wrapped > max) wrapped -= period;
  return wrapped === 0 ? 0 : wrapped;
}

/** Signed offset inside one pattern period, in whole millimetres. */
export function wrapOffset(offsetX, offsetY) {
  return {
    x: wrapAxis(offsetX, PERIOD_X_MM),
    y: wrapAxis(offsetY, PERIOD_Y_MM),
  };
}

/** ceil(count × (1 + margin/100)), same rounding as v1. */
export function panelsWithMargin(count, marginPercent = MARGIN_PERCENT) {
  if (!(count > 0)) return 0;
  const scaled = Math.max(0, Math.round(marginPercent * 100));
  return Math.ceil((count * (10_000 + scaled)) / 10_000 - 1e-9);
}

function mod(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

/** `Math.floor(-0)` is -0, and that fails a strict panel comparison. */
function zero(value) {
  return value === 0 ? 0 : value;
}

function rowShift(row) {
  return mod(row, 2) === 1 ? ROW_SHIFT_MM : 0;
}

function orientationAt(column) {
  return mod(column, 2) === 0 ? 'A' : 'B';
}

/**
 * Columns of one row. The row is an infinite run at `origin + n * pitch`.
 * Coverage starts at the rightmost panel that still contains the left edge,
 * which drops a sheet that would only repeat the 125 mm lap, then keeps every
 * sheet that still owns a positive stretch of the wall.
 */
function columnsForRow(origin, widthMm) {
  let column = Math.floor(-origin / PITCH_X_MM);
  for (let guard = 0; guard < 4; guard += 1) {
    const x = origin + column * PITCH_X_MM;
    if (x + PANEL_W_MM > 0) break;
    column += 1;
  }

  const columns = [];
  let covered = false;
  for (let guard = 0; guard < 500; guard += 1) {
    const x = origin + column * PITCH_X_MM;
    if (x >= widthMm) break;
    const ownLeft = Math.max(x + (PANEL_W_MM - PITCH_X_MM), 0);
    const ownRight = Math.min(x + PITCH_X_MM, widthMm);
    const addsCoverage = ownRight - ownLeft > 0;
    if (!addsCoverage && covered) break;
    if (x + PANEL_W_MM > 0) {
      columns.push(zero(column));
      covered = true;
    }
    column += 1;
  }
  return columns;
}

function empty(offset, overflow) {
  return {
    panels: [],
    whole: 0,
    cut: 0,
    total: 0,
    overflow,
    offsetX: offset.x,
    offsetY: offset.y,
  };
}

/**
 * @returns {{
 *   panels: Array<{
 *     column: number, row: number, x: number, y: number,
 *     orientation: 'A' | 'B', cut: boolean,
 *     cutLeft: number, cutRight: number, cutTop: number, cutBottom: number,
 *     remainW: number, remainH: number
 *   }>,
 *   whole: number, cut: number, total: number, overflow: boolean,
 *   offsetX: number, offsetY: number
 * }}
 */
export function layoutWall(widthMm, heightMm, offsetX = 0, offsetY = 0) {
  const offset = wrapOffset(offsetX, offsetY);
  widthMm = Math.round(widthMm);
  heightMm = Math.round(heightMm);
  if (!(widthMm > 0) || !(heightMm > 0)) return empty(offset, false);
  if (widthMm > MAX_SIDE_MM || heightMm > MAX_SIDE_MM) return empty(offset, true);

  const rowSpan = Math.ceil((heightMm + PANEL_H_MM) / PITCH_Y_MM) + 4;
  const colSpan = Math.ceil((widthMm + PANEL_W_MM) / PITCH_X_MM) + 4;
  if (rowSpan * colSpan > MAX_PANELS * 4 || rowSpan > 400 || colSpan > 400) {
    return empty(offset, true);
  }

  const panels = [];
  const rowMin = Math.floor((-offset.y - PANEL_H_MM) / PITCH_Y_MM) - 1;
  const rowMax = Math.ceil((heightMm - offset.y) / PITCH_Y_MM) + 1;

  for (let row = rowMin; row <= rowMax; row += 1) {
    const y = zero(offset.y + row * PITCH_Y_MM);
    if (y >= heightMm || y + PANEL_H_MM <= 0) continue;
    const origin = offset.x + rowShift(row);
    for (const column of columnsForRow(origin, widthMm)) {
      const x = zero(origin + column * PITCH_X_MM);
      const remainW = Math.min(x + PANEL_W_MM, widthMm) - Math.max(x, 0);
      const remainH = Math.min(y + PANEL_H_MM, heightMm) - Math.max(y, 0);
      if (remainW <= 0 || remainH <= 0) continue;
      const cutLeft = Math.max(0, -x);
      const cutRight = Math.max(0, x + PANEL_W_MM - widthMm);
      const cutBottom = Math.max(0, -y);
      const cutTop = Math.max(0, y + PANEL_H_MM - heightMm);
      const cut = cutLeft > 0 || cutRight > 0 || cutBottom > 0 || cutTop > 0;
      panels.push({
        column,
        row,
        x,
        y,
        orientation: orientationAt(column),
        cut,
        cutLeft,
        cutRight,
        cutTop,
        cutBottom,
        remainW,
        remainH,
      });
      if (panels.length > MAX_PANELS) return empty(offset, true);
    }
  }

  panels.sort((a, b) => a.row - b.row || a.column - b.column);
  const cut = panels.reduce((sum, panel) => sum + (panel.cut ? 1 : 0), 0);
  return {
    panels,
    whole: panels.length - cut,
    cut,
    total: panels.length,
    overflow: false,
    offsetX: offset.x,
    offsetY: offset.y,
  };
}
