/**
 * Trial dimensions for /test/ only. The root page keeps the outside scrap sizes.
 *
 * Reference point, the same one the count of the offcut uses:
 * the widest brick course that still lies on the wall. That is the course
 * `remainW` is measured on. A long course is four bricks, local x 0…1000,
 * so its outer end is the tooth tip. `sideTipLocalY` is the height of that
 * tip (the middle long course). A short course is three bricks, local x
 * 125…875, and its outer end is the shoulder, not the tooth.
 * The dimension runs from that end face, on the side that is still whole,
 * to the red cut line. A height cut uses the panel's top or bottom end face
 * (local y 0 or 600) the same way. The number is the piece that stays.
 */

import { PANEL_H_MM, PANEL_W_MM, courseRectsOf, outlineOf, sideTipLocalY } from '../v2/layout.js';

const PAD = 36;
const GAP = 64;

export function planAnnotations({ panels, widthMm, heightMm, mmPerPx }) {
  const dimensions = [];
  const dimLabels = [];

  for (const panel of panels) {
    if (!panel.cut) continue;
    if (panel.cutLeft > 0 || panel.cutRight > 0) {
      const dim = horizontalDimension(panel, widthMm, heightMm, mmPerPx);
      if (dim) {
        dimensions.push(dim);
        dimLabels.push(dim.label);
      }
    }
    const remain = remainLabel(panel, widthMm, heightMm, mmPerPx);
    if (remain) dimLabels.push(remain);
  }
  for (const dim of rowHeights(panels, widthMm, heightMm, mmPerPx)) {
    dimensions.push(dim);
    dimLabels.push(dim.label);
  }

  layoutDimText(dimensions, widthMm, heightMm, mmPerPx);
  const settled = settle(dimLabels, dimensions, panels, widthMm, heightMm, mmPerPx);
  const labels = [
    ...settled.filter((label) => label.kind !== 'remain' || label.keep),
    ...axisLabels(settled, panels, widthMm, heightMm, mmPerPx),
  ];
  return { labels, leaders: [], dimensions };
}

function horizontalDimension(panel, widthMm, heightMm, mmPerPx) {
  const course = widestCourse(panel, widthMm, heightMm);
  if (!course) return null;
  const x1 = Math.max(course.x0, 0);
  const x2 = Math.min(course.x1, widthMm);
  const value = Math.round(x2 - x1);
  if (!(value > 0)) return null;
  const wholeSide = course.x0 < -0.5 && course.x1 <= widthMm + 0.5
    ? 'right'
    : course.x1 > widthMm + 0.5 && course.x0 >= -0.5
      ? 'left'
      : 'both';
  const yRef = referenceY(panel, course, wholeSide === 'left' ? 'left' : 'right', heightMm);
  const band0 = Math.max(panel.y, 0);
  const band1 = Math.min(panel.y + PANEL_H_MM, heightMm);
  const yLine = offsetLine(yRef, band0, band1, mmPerPx);
  const text = String(value);
  const fontPx = 13;
  const w = textWidth(text, fontPx, mmPerPx);
  const h = textHeight(fontPx, mmPerPx);
  const clearance = 10 * mmPerPx;
  let cx = (x1 + x2) / 2;
  let cy = clearSide(yLine, h, clearance, band0, band1, heightMm);
  if (w >= (x2 - x1) - clearance) {
    const inward = (x1 + x2) / 2 < widthMm / 2 ? 1 : -1;
    cx = inward > 0 ? x2 + w / 2 + clearance : x1 - w / 2 - clearance;
  }
  const parked = clampCenter(cx, cy, w, h, widthMm, heightMm);
  const lines = dimensionLines(x1, yLine, x2, yLine, yRef, parked.cx, w, false, mmPerPx, false, widthMm, heightMm);
  return {
    axis: 'x',
    value,
    wholeSide,
    reference: course.long ? 'tooth-tip' : 'course-end',
    x1,
    y1: yLine,
    x2,
    y2: yLine,
    lines,
    arrowPx: (x2 - x1) / mmPerPx >= 28 ? 7 : 0,
    rowY: panel.y,
    band0,
    band1,
    label: labelFrom({
      kind: 'dim',
      text,
      lines: [text],
      fontPx,
      w,
      h,
      cx: parked.cx,
      cy: parked.cy,
      fill: '#1a4e89',
      weight: 650,
    }),
  };
}

function rowHeights(panels, widthMm, heightMm, mmPerPx) {
  const groups = new Map();
  for (const panel of panels) {
    if (!(panel.cutTop > 0) && !(panel.cutBottom > 0)) continue;
    const key = `${Math.round(panel.y)}:${panel.remainH}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(panel);
  }
  const dims = [];
  for (const group of groups.values()) {
    const clean = group.find((panel) => panel.cutLeft === 0 && panel.cutRight === 0 && panel.remainW >= 400)
      ?? group.reduce((best, panel) => (panel.remainW > best.remainW ? panel : best));
    const dim = verticalDimension(clean, widthMm, heightMm, mmPerPx, null);
    if (dim) dims.push(dim);
  }
  return dims;
}

function verticalDimension(panel, widthMm, heightMm, mmPerPx, horizontal) {
  const span = keptHeight(panel, widthMm, heightMm);
  const y1 = span.y0;
  const y2 = span.y1;
  const value = panel.remainH;
  if (!(value > 0) || !(y2 > y1)) return null;
  const wholeSide = panel.y < -0.5 && panel.y + PANEL_H_MM <= heightMm + 0.5
    ? 'top'
    : panel.y + PANEL_H_MM > heightMm + 0.5 && panel.y >= -0.5
      ? 'bottom'
      : 'both';
  const face = wholeSide === 'bottom' ? 'bottom' : 'top';
  const xFace = faceCenterX(panel, face, widthMm);
  const piece0 = Math.max(panel.x, 0);
  const piece1 = Math.min(panel.x + PANEL_W_MM, widthMm);
  let xLine = piece0 + (piece1 - piece0) * 0.62;
  xLine = Math.min(Math.max(xLine, 8 * mmPerPx), widthMm - 8 * mmPerPx);
  const text = String(value);
  const fontPx = 13;
  const w = textWidth(text, fontPx, mmPerPx);
  const h = textHeight(fontPx, mmPerPx);
  const clearance = 10 * mmPerPx;
  let cx = xLine + Math.sign(xLine - xFace || 1) * (w / 2 + clearance);
  let cy = (y1 + y2) / 2;
  if (h >= (y2 - y1) - clearance) {
    cx = widthMm * 0.45;
    cy = clearSide((y1 + y2) / 2, h, clearance, 0, heightMm, heightMm);
  }
  const parked = clampCenter(cx, cy, w, h, widthMm, heightMm);
  const lines = dimensionLines(xLine, y1, xLine, y2, xFace, parked.cy, h, false, mmPerPx, true, widthMm, heightMm);
  return {
    axis: 'y',
    value,
    wholeSide,
    reference: 'end-face',
    x1: xLine,
    y1,
    x2: xLine,
    y2,
    lines,
    arrowPx: (y2 - y1) / mmPerPx >= 28 ? 7 : 0,
    label: labelFrom({
      kind: 'dim',
      text,
      lines: [text],
      fontPx,
      w,
      h,
      cx: parked.cx,
      cy: parked.cy,
      fill: '#1a4e89',
      weight: 650,
    }),
  };
}

function keptHeight(panel, widthMm, heightMm) {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const course of courseRectsOf(panel.orientation)) {
    const x0 = panel.x + course.x;
    const x1 = x0 + course.w;
    const cy0 = panel.y + course.y;
    const cy1 = cy0 + course.h;
    const ow = Math.min(x1, widthMm) - Math.max(x0, 0);
    const oh = Math.min(cy1, heightMm) - Math.max(cy0, 0);
    if (!(ow > 0.5) || !(oh > 0.5)) continue;
    y0 = Math.min(y0, Math.max(cy0, 0));
    y1 = Math.max(y1, Math.min(cy1, heightMm));
  }
  if (!Number.isFinite(y0)) return { y0: 0, y1: 0 };
  return { y0, y1 };
}

function widestCourse(panel, widthMm, heightMm) {
  let best = null;
  for (const course of courseRectsOf(panel.orientation)) {
    const x0 = panel.x + course.x;
    const x1 = x0 + course.w;
    const y0 = panel.y + course.y;
    const y1 = y0 + course.h;
    const ow = Math.min(x1, widthMm) - Math.max(x0, 0);
    const oh = Math.min(y1, heightMm) - Math.max(y0, 0);
    if (!(ow > 0.5) || !(oh > 0.5)) continue;
    const long = course.x === 0 && course.w === PANEL_W_MM;
    if (!best || ow > best.ow + 0.5 || (Math.abs(ow - best.ow) <= 0.5 && long && !best.long)) {
      best = { x0, x1, y0, y1, ow, long, localX: course.x, localY: course.y };
    }
  }
  return best;
}

function referenceY(panel, course, side, heightMm) {
  let y = course.long
    ? panel.y + sideTipLocalY(panel.orientation, side)
    : (course.y0 + course.y1) / 2;
  const lo = Math.max(course.y0, 0);
  const hi = Math.min(course.y1, heightMm);
  if (y < lo || y > hi) y = (lo + hi) / 2;
  return y;
}

function faceCenterX(panel, face, widthMm) {
  const courses = courseRectsOf(panel.orientation);
  const course = face === 'bottom' ? courses[0] : courses[courses.length - 1];
  const x0 = Math.max(panel.x + course.x, 0);
  const x1 = Math.min(panel.x + course.x + course.w, widthMm);
  if (!(x1 > x0)) return Math.min(Math.max(panel.x + PANEL_W_MM / 2, 0), widthMm);
  return (x0 + x1) / 2;
}

function clearSide(yLine, h, clearance, band0, band1, heightMm) {
  const above = yLine + h / 2 + clearance;
  const below = yLine - h / 2 - clearance;
  const top = Math.min(band1, heightMm) - 2;
  const bottom = Math.max(band0, 0) + 2;
  if (above + h / 2 <= top) return above;
  if (below - h / 2 >= bottom) return below;
  return above;
}

function offsetLine(yRef, band0, band1, mmPerPx) {
  const margin = Math.min(18 * mmPerPx, Math.max(0, (band1 - band0) / 2 - 1));
  const lo = band0 + margin;
  const hi = band1 - margin;
  if (!(hi > lo)) return (band0 + band1) / 2;
  const center = (band0 + band1) / 2;
  const sign = yRef >= center ? -1 : 1;
  return Math.min(Math.max(yRef + sign * 18 * mmPerPx, lo), hi);
}

function dimensionLines(a, linePos, b, linePos2, ref, textCenter, textSpan, onLine, mmPerPx, vertical, widthMm, heightMm) {
  const over = 5 * mmPerPx;
  const lines = [];
  const clampX = (value) => Math.min(Math.max(value, 0), widthMm);
  const clampY = (value) => Math.min(Math.max(value, 0), heightMm);
  if (vertical) {
    const xRef = clampX(ref);
    const xLine = clampX(a);
    const y1 = clampY(linePos);
    const y2 = clampY(linePos2);
    const sign = Math.sign(xLine - xRef) || 1;
    const xFar = clampX(xLine + sign * over);
    lines.push({ x1: xRef, y1, x2: xFar, y2: y1 });
    lines.push({ x1: xRef, y1: y2, x2: xFar, y2: y2 });
    lines.push({ x1: xLine, y1, x2: xLine, y2 });
    return lines;
  }
  const yRef = clampY(ref);
  const yLine = clampY(linePos);
  const sign = Math.sign(yLine - yRef) || 1;
  const yFar = clampY(yLine + sign * over);
  lines.push({ x1: a, y1: yRef, x2: a, y2: yFar });
  lines.push({ x1: b, y1: yRef, x2: b, y2: yFar });
  if (onLine) {
    const gap = textSpan / 2 + 4 * mmPerPx;
    lines.push({ x1: a, y1: yLine, x2: textCenter - gap, y2: yLine });
    lines.push({ x1: textCenter + gap, y1: yLine, x2: b, y2: yLine });
  } else {
    lines.push({ x1: a, y1: yLine, x2: b, y2: yLine });
  }
  return lines;
}

function remainLabel(panel, widthMm, heightMm, mmPerPx) {
  const text = `${panel.remainW}×${panel.remainH}`;
  const fontPx = 12;
  const w = textWidth(text, fontPx, mmPerPx);
  const h = textHeight(fontPx, mmPerPx);
  const x0 = Math.max(panel.x + 125, 0);
  const x1 = Math.min(panel.x + PANEL_W_MM - 125, widthMm);
  const y0 = Math.max(panel.y, 0);
  const y1 = Math.min(panel.y + PANEL_H_MM, heightMm);
  if (x1 - x0 < w + 8 * mmPerPx || y1 - y0 < h + 8 * mmPerPx) return null;
  return labelFrom({
    kind: 'remain',
    text,
    lines: [text],
    fontPx,
    w,
    h,
    cx: (x0 + x1) / 2,
    cy: (y0 + y1) / 2,
    fill: '#1a4e89',
    weight: 650,
    keep: true,
  });
}

function layoutDimText(dimensions, widthMm, heightMm, mmPerPx) {
  const clearance = 10 * mmPerPx;
  const rows = new Map();
  for (const dim of dimensions) {
    if (dim.axis !== 'x') continue;
    const key = Math.round(dim.rowY);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(dim);
  }
  for (const group of rows.values()) {
    const band0 = Math.min(...group.map((dim) => dim.band0));
    const band1 = Math.max(...group.map((dim) => dim.band1));
    const loose = [];
    for (const dim of group) {
      const label = dim.label;
      if (label.w < dim.x2 - dim.x1 - clearance) {
        const cy = clearSide(dim.y1, label.h, clearance, 0, heightMm, heightMm);
        moveLabel(label, (dim.x1 + dim.x2) / 2, cy, widthMm, heightMm);
        liftOff(label, dim, clearance, widthMm, heightMm);
      } else {
        loose.push(dim);
      }
    }
    loose.sort((a, b) => a.x1 - b.x1);
    loose.forEach((dim, index) => {
      const label = dim.label;
      const inward = (dim.x1 + dim.x2) / 2 < widthMm / 2;
      const cx = inward ? dim.x2 + label.w / 2 + clearance : dim.x1 - label.w / 2 - clearance;
      const mid = (band0 + band1) / 2 + (index - (loose.length - 1) / 2) * (label.h + 8);
      moveLabel(label, cx, mid, widthMm, heightMm);
      liftOff(label, dim, clearance, widthMm, heightMm);
    });
  }
  const dimLabels = dimensions.map((dim) => dim.label);
  nudgeApart(dimLabels, widthMm, heightMm);
  for (const label of dimLabels) liftOffAny(label, dimensions, clearance, widthMm, heightMm);
  nudgeApart(dimLabels, widthMm, heightMm);
}

function liftOffAny(label, dimensions, clearance, widthMm, heightMm) {
  const spots = [
    [label.cx, label.cy + label.h + clearance],
    [label.cx, label.cy - label.h - clearance],
    [label.cx + label.w + clearance, label.cy],
    [label.cx - label.w - clearance, label.cy],
    [label.cx + label.w + clearance, label.cy + label.h],
    [label.cx - label.w - clearance, label.cy - label.h],
  ];
  if (!coversLine(label.box, dimensions)) return;
  for (const [cx, cy] of spots) {
    const next = moved(label, cx, cy, widthMm, heightMm);
    if (!coversLine(next.box, dimensions)) {
      copyBox(label, next);
      return;
    }
  }
}

function nudgeApart(labels, widthMm, heightMm) {
  for (let pass = 0; pass < 24; pass += 1) {
    let movedAny = false;
    for (let i = 0; i < labels.length; i += 1) {
      for (let j = i + 1; j < labels.length; j += 1) {
        if (!boxesOverlap(labels[i].box, labels[j].box)) continue;
        const right = labels[i].cx >= labels[j].cx ? labels[i] : labels[j];
        const left = right === labels[i] ? labels[j] : labels[i];
        const before = right.cx;
        moveLabel(right, right.box.maxX + right.w / 2 + 14, right.cy, widthMm, heightMm);
        if (Math.abs(right.cx - before) < 1) {
          moveLabel(left, left.box.minX - left.w / 2 - 14, left.cy, widthMm, heightMm);
        }
        movedAny = true;
      }
    }
    if (!movedAny) break;
  }
}

function moveLabel(label, cx, cy, widthMm, heightMm) {
  const parked = clampCenter(cx, cy, label.w, label.h, widthMm, heightMm);
  copyBox(label, labelFrom({ ...label, cx: parked.cx, cy: parked.cy }));
}

function liftOff(label, dim, clearance, widthMm, heightMm) {
  if (!coversLine(label.box, [dim])) return;
  const cy = dim.axis === 'x'
    ? dim.y1 + label.h / 2 + clearance
    : label.cy;
  const cx = dim.axis === 'y'
    ? dim.x1 + label.w / 2 + clearance
    : label.cx;
  moveLabel(label, cx, cy, widthMm, heightMm);
}

function settle(labels, dimensions, panels, widthMm, heightMm, mmPerPx) {
  const dims = labels.filter((label) => label.kind === 'dim');
  const remains = labels.filter((label) => label.kind === 'remain');
  // Labels stay on their own row. Stacking them later pulls neighbours onto one line.
  for (const label of remains) {
    const blocked = dims.some((dim) => boxesOverlap(label.box, dim.box))
      || dimensions.some((dim) => dim.lines.some((line) => boxHitsSegment(label.box, line.x1, line.y1, line.x2, line.y2)))
      || hitsOutline(label.box, panels)
      || !insideWall(label.box, widthMm, heightMm);
    label.keep = !blocked;
  }
  return [...dims, ...remains];
}

function coversLine(box, dimensions) {
  return dimensions.some((dim) => dim.lines.some((line) => boxHitsSegment(box, line.x1, line.y1, line.x2, line.y2)));
}

function moved(label, cx, cy, widthMm, heightMm) {
  const parked = clampCenter(cx, cy, label.w, label.h, widthMm, heightMm);
  return labelFrom({ ...label, cx: parked.cx, cy: parked.cy });
}

function copyBox(label, next) {
  label.cx = next.cx;
  label.cy = next.cy;
  label.box = next.box;
}

function axisLabels(labels, panels, widthMm, heightMm, mmPerPx) {
  const fontPx = 12;
  const step = 1000 / mmPerPx < 28 ? 2000 : 1000;
  const marks = (length) => {
    const list = [];
    for (let value = 0; value <= length; value += step) list.push(value);
    if (list[list.length - 1] !== length) list.push(length);
    return list;
  };
  const sample = textHeight(fontPx, mmPerPx);
  let floor = 0;
  for (const panel of panels) floor = Math.min(floor, panel.tipBottom);
  for (const label of labels) {
    if (label.kind === 'remain' && !label.keep) continue;
    if (label.box.maxY <= PAD) floor = Math.min(floor, label.box.minY);
  }
  const placed = [];
  const xAxisCy = floor - GAP - sample / 2;
  for (const x of marks(widthMm)) {
    const text = formatMetres(x);
    const w = textWidth(text, fontPx, mmPerPx) + 6 * mmPerPx;
    const h = sample;
    placed.push(labelFrom({
      kind: 'axis',
      text,
      lines: [text],
      fontPx,
      w,
      h,
      cx: x,
      cy: xAxisCy,
      fill: '#333',
      weight: 500,
    }));
  }
  let left = 0;
  for (const panel of panels) left = Math.min(left, panel.tipLeft);
  for (const label of labels) {
    if (label.kind === 'axis' || (label.kind === 'remain' && !label.keep)) continue;
    if (label.box.maxX < widthMm * 0.35) left = Math.min(left, label.box.minX);
  }
  left -= GAP;
  for (const y of marks(heightMm)) {
    const text = formatMetres(y);
    const w = textWidth(text, fontPx, mmPerPx) + 6 * mmPerPx;
    const h = sample;
    placed.push(labelFrom({
      kind: 'axis',
      text,
      lines: [text],
      fontPx,
      w,
      h,
      cx: left - w / 2,
      cy: y,
      fill: '#333',
      weight: 500,
    }));
  }
  return placed;
}

function formatMetres(mm) {
  const metres = mm / 1000;
  if (Math.abs(metres - Math.round(metres)) < 1e-6) return String(Math.round(metres));
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(metres);
}

function textWidth(line, fontPx, mmPerPx) {
  return String(line).length * fontPx * 0.72 * mmPerPx;
}

function textHeight(fontPx, mmPerPx) {
  return fontPx * mmPerPx * 1.15;
}

function clampCenter(cx, cy, w, h, widthMm, heightMm) {
  const inset = 2;
  const minCx = w / 2 + inset;
  const maxCx = widthMm - w / 2 - inset;
  const minCy = h / 2 + inset;
  const maxCy = heightMm - h / 2 - inset;
  return {
    cx: minCx <= maxCx ? Math.min(Math.max(cx, minCx), maxCx) : widthMm / 2,
    cy: minCy <= maxCy ? Math.min(Math.max(cy, minCy), maxCy) : heightMm / 2,
  };
}

function labelFrom(fields) {
  const { cx, cy, w, h } = fields;
  return {
    ...fields,
    box: {
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: cy - h / 2,
      maxY: cy + h / 2,
    },
  };
}

function insideWall(box, widthMm, heightMm) {
  return box.minX >= -0.5 && box.maxX <= widthMm + 0.5 && box.minY >= -0.5 && box.maxY <= heightMm + 0.5;
}

function hitsOutline(box, panels) {
  for (const panel of panels) {
    const outline = outlineOf(panel.orientation);
    for (let index = 0; index < outline.length; index += 1) {
      const [x1, y1] = outline[index];
      const [x2, y2] = outline[(index + 1) % outline.length];
      if (boxHitsSegment(box, panel.x + x1, panel.y + y1, panel.x + x2, panel.y + y2)) return true;
    }
  }
  return false;
}

export function boxesOverlap(a, b, gap = 0.5) {
  return a.maxX > b.minX + gap
    && a.minX < b.maxX - gap
    && a.maxY > b.minY + gap
    && a.minY < b.maxY - gap;
}

export function boxHitsSegment(box, x1, y1, x2, y2) {
  const minX = Math.min(x1, x2) - 0.5;
  const maxX = Math.max(x1, x2) + 0.5;
  const minY = Math.min(y1, y2) - 0.5;
  const maxY = Math.max(y1, y2) + 0.5;
  if (box.maxX < minX || box.minX > maxX || box.maxY < minY || box.minY > maxY) return false;
  const steps = 12;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (x > box.minX && x < box.maxX && y > box.minY && y < box.maxY) return true;
  }
  return false;
}
