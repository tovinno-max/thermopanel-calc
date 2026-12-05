/**
 * Layout v2.
 *
 * The outline is the same comb v1 draws around the bricks: eight courses,
 * 240×65 mm brick, 10 mm joint, 5 mm edge. A course of 4 is 1000 mm wide.
 * A course of 3 is 750 mm and inset 125 mm each side. The outline steps at
 * the course boundary (every 75 mm), which is where v1 changes courseLeft /
 * courseRight. Orientation A is long-short from the bottom; B is A turned
 * 180°. Pitch 875 mm lets a long course fill the neighbour's recess.
 *
 * A panel is counted only when one of those courses covers part of the wall.
 * It is cut when any outline point lies outside the wall. The pattern repeats
 * every 875 mm horizontally and every 1200 mm vertically. Offsets are rounded
 * to a millimetre and folded into that period, nearest to zero.
 */

export const BRICK_W_MM = 240;
export const BRICK_H_MM = 65;
export const JOINT_MM = 10;
export const EDGE_MM = 5;
export const BRICK_PITCH_MM = BRICK_W_MM + JOINT_MM;
export const ROW_MM = BRICK_H_MM + JOINT_MM;
export const TOOTH_MM = BRICK_PITCH_MM / 2;
export const PANEL_W_MM = 1000;
export const PANEL_H_MM = 600;
export const PANEL_USEFUL_M2 = 0.525;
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

/** Bottom-up course widths. A is long at the bottom; B is A rotated 180°. */
const ROWS_A = [4, 3, 4, 3, 4, 3, 4, 3];
const ROWS_B = [3, 4, 3, 4, 3, 4, 3, 4];

function coursesOf(orientation) {
  return orientation === 'A' ? ROWS_A : ROWS_B;
}

function courseLeft(bricks) {
  return bricks === 4 ? 0 : TOOTH_MM;
}

function courseRight(bricks) {
  return bricks === 4 ? PANEL_W_MM : PANEL_W_MM - TOOTH_MM;
}

/** Same stepping rule as v1's outlineFor: the edge changes at the course boundary. */
export function outlineFor(courses) {
  const count = courses.length;
  const height = count * ROW_MM;
  const bottomLeft = courseLeft(courses[0]);
  const bottomRight = courseRight(courses[0]);
  const pts = [
    [bottomLeft, 0],
    [bottomRight, 0],
  ];
  let x = bottomRight;
  for (let course = 0; course < count; course += 1) {
    const y0 = course * ROW_MM;
    const y1 = y0 + ROW_MM;
    const right = courseRight(courses[course]);
    if (x !== right) {
      pts.push([right, y0]);
      x = right;
    }
    pts.push([right, y1]);
  }
  const topLeft = courseLeft(courses[count - 1]);
  pts.push([topLeft, height]);
  x = topLeft;
  for (let course = count - 1; course >= 0; course -= 1) {
    const y0 = course * ROW_MM;
    const y1 = y0 + ROW_MM;
    const left = courseLeft(courses[course]);
    if (x !== left) {
      pts.push([left, y1]);
      x = left;
    }
    const closesStart = course === 0 && left === bottomLeft && y0 === 0;
    if (!closesStart) pts.push([left, y0]);
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (last && first && last[0] === first[0] && last[1] === first[1]) pts.pop();
  return pts;
}

export function outlineOf(orientation) {
  return outlineFor(coursesOf(orientation));
}

export function courseRectsOf(orientation) {
  return coursesOf(orientation).map((bricks, course) => {
    const x = courseLeft(bricks);
    return { x, y: course * ROW_MM, w: courseRight(bricks) - x, h: ROW_MM };
  });
}

/** Local y of a long-course tooth tip, so a side dimension meets the outermost edge. */
export function sideTipLocalY(orientation, side) {
  const courses = courseRectsOf(orientation);
  const longs = courses.filter((course) =>
    side === 'left' ? course.x === 0 : course.x + course.w === PANEL_W_MM,
  );
  const course = longs[Math.floor((longs.length - 1) / 2)] ?? courses[0];
  return course.y + course.h / 2;
}

function overlap(a1, a2, b1, b2) {
  return Math.min(a2, b2) - Math.max(a1, b1);
}

function shapeAt(x, y, orientation, widthMm, heightMm) {
  let hits = false;
  let maxW = 0;
  let yIn0 = Infinity;
  let yIn1 = -Infinity;
  for (const course of courseRectsOf(orientation)) {
    const ow = overlap(x + course.x, x + course.x + course.w, 0, widthMm);
    const oh = overlap(y + course.y, y + course.y + course.h, 0, heightMm);
    if (ow > 1e-6 && oh > 1e-6) {
      hits = true;
      if (ow > maxW) maxW = ow;
      yIn0 = Math.min(yIn0, Math.max(y + course.y, 0));
      yIn1 = Math.max(yIn1, Math.min(y + course.y + course.h, heightMm));
    }
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let inside = true;
  for (const [lx, ly] of outlineOf(orientation)) {
    const px = x + lx;
    const py = y + ly;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    if (px < -1e-6 || py < -1e-6 || px > widthMm + 1e-6 || py > heightMm + 1e-6) inside = false;
  }
  return {
    hits,
    cut: hits && !inside,
    remainW: Math.round(maxW),
    remainH: hits ? Math.round(yIn1 - yIn0) : 0,
    cutLeft: Math.max(0, Math.round(-minX)),
    cutRight: Math.max(0, Math.round(maxX - widthMm)),
    cutBottom: Math.max(0, Math.round(-minY)),
    cutTop: Math.max(0, Math.round(maxY - heightMm)),
    tipLeft: minX,
    tipRight: maxX,
    tipBottom: minY,
    tipTop: maxY,
  };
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
    let column = Math.floor((-origin - PANEL_W_MM) / PITCH_X_MM) - 1;
    for (let guard = 0; guard < 500; guard += 1) {
      const x = zero(origin + column * PITCH_X_MM);
      if (x >= widthMm) break;
      if (x + PANEL_W_MM > 0) {
      const orientation = orientationAt(column);
      const shape = shapeAt(x, y, orientation, widthMm, heightMm);
      if (shape.hits) {
      panels.push({
        column: zero(column),
        row,
        x,
        y,
        orientation,
        cut: shape.cut,
        cutLeft: shape.cutLeft,
        cutRight: shape.cutRight,
        cutTop: shape.cutTop,
        cutBottom: shape.cutBottom,
        remainW: shape.remainW,
        remainH: shape.remainH,
        tipLeft: shape.tipLeft,
        tipRight: shape.tipRight,
        tipBottom: shape.tipBottom,
        tipTop: shape.tipTop,
      });
      if (panels.length > MAX_PANELS) return empty(offset, true);
      }
      }
      column += 1;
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
