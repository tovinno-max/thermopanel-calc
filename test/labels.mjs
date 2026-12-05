/**
 * Dimensions from the red wall edge to the joint line of the panel body.
 *
 * Joint line, where the running bond closes (pitch 875 mm):
 * - Right-hand joint of a panel, local x = 1000. That is the end of a
 *   4-brick course. It is the same line as local x = 125 on the next panel,
 *   where a 3-brick course begins. The tooth tip of each long course ends
 *   on this line and does not cross it.
 * - Left-hand joint of a panel, local x = 125. That is the start of a
 *   3-brick course, and local x = 1000 of the previous panel.
 *
 * A left edge piece is measured from the left red line to its right-hand
 * joint. A right edge piece is measured from the right red line to its
 * left-hand joint. The number sits past that joint, inside the neighbour.
 * A cut row is measured from the red line to the seam with the next row
 * of panels (panel.y, or panel.y + 600), and the number sits past that seam.
 */

import { PANEL_H_MM, PANEL_W_MM } from '../v2/layout.js';

const TOOTH = 125;
const BLUE = '#1a4e89';
const GREEN = '#0c6b4c';
const ROW = 75;

export function planAnnotations({ panels, widthMm, heightMm, mmPerPx }) {
  const dimensions = [];
  for (const row of groupRows(panels)) {
    const height = rowHeight(row, heightMm);
    if (height >= 200) {
      const left = leftEdge(row, widthMm);
      const right = rightEdge(row, widthMm);
      if (left) dimensions.push(horizontalDim(left, 'left', widthMm, heightMm, mmPerPx));
      if (right) dimensions.push(horizontalDim(right, 'right', widthMm, heightMm, mmPerPx));
    }
    const vertical = verticalDim(row, widthMm, heightMm, mmPerPx);
    if (vertical) dimensions.push(vertical);
  }
  const labels = dimensions.map((dim) => dim.label);
  return { labels, leaders: [], dimensions };
}

function groupRows(panels) {
  const rows = new Map();
  for (const panel of panels) {
    const key = Math.round(panel.y);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(panel);
  }
  return [...rows.values()];
}

function rowHeight(row, heightMm) {
  let span = 0;
  for (const panel of row) {
    const y0 = Math.max(panel.y, 0);
    const y1 = Math.min(panel.y + PANEL_H_MM, heightMm);
    span = Math.max(span, y1 - y0);
  }
  return span;
}

function leftEdge(row, widthMm) {
  let best = null;
  for (const panel of row) {
    if (!(panel.x < 0)) continue;
    const joint = panel.x + PANEL_W_MM;
    if (!(joint > TOOTH) || !(joint < widthMm)) continue;
    if (!best || joint > best.joint) best = { panel, joint, value: Math.round(joint) };
  }
  return best;
}

function rightEdge(row, widthMm) {
  let best = null;
  for (const panel of row) {
    if (!(panel.x + PANEL_W_MM > widthMm)) continue;
    const joint = panel.x + TOOTH;
    const value = Math.round(widthMm - joint);
    if (!(value > TOOTH) || !(joint > 0)) continue;
    if (!best || value > best.value) best = { panel, joint, value };
  }
  return best;
}

function horizontalDim(edge, side, widthMm, heightMm, mmPerPx) {
  const { panel, joint, value } = edge;
  const y = lineY(panel, heightMm);
  const xRed = side === 'left' ? 0 : widthMm;
  const label = makeLabel(String(value), 13, mmPerPx, BLUE);
  const gap = 8 * mmPerPx;
  const cx = side === 'left'
    ? joint + gap + label.w / 2
    : joint - gap - label.w / 2;
  place(label, cx, y, widthMm, heightMm);
  const dim = baseDim({
    axis: 'x',
    side,
    value,
    joint,
    color: BLUE,
    x1: xRed,
    y1: y,
    x2: joint,
    y2: y,
    rowY: panel.y,
    label,
    arrowPx: 7,
  }, widthMm, heightMm, mmPerPx);
  dim.lines.push(extension(dim, label));
  return dim;
}

function verticalDim(row, widthMm, heightMm, mmPerPx) {
  const host = row.slice().sort((a, b) => b.remainW - a.remainW)[0];
  if (!host) return null;
  const topCut = host.y < heightMm && host.y + PANEL_H_MM > heightMm + 0.5 && host.y > 0;
  const bottomCut = host.y < -0.5 && host.y + PANEL_H_MM > 0 && host.y + PANEL_H_MM < heightMm;
  if (!topCut && !bottomCut) return null;
  const joint = topCut ? host.y : host.y + PANEL_H_MM;
  const value = Math.round(topCut ? heightMm - joint : joint);
  if (!(value > 0)) return null;
  const x = Math.round(widthMm * 0.5);
  const label = makeLabel(String(value), 13, mmPerPx, GREEN);
  const gap = 8 * mmPerPx;
  const cy = topCut ? joint - gap - label.h / 2 : joint + gap + label.h / 2;
  place(label, x, cy, widthMm, heightMm);
  const dim = baseDim({
    axis: 'y',
    side: topCut ? 'top' : 'bottom',
    value,
    joint,
    color: GREEN,
    x1: x,
    y1: topCut ? heightMm : 0,
    x2: x,
    y2: joint,
    rowY: host.y,
    label,
    arrowPx: 7,
  }, widthMm, heightMm, mmPerPx);
  dim.lines.push(extension(dim, label));
  return dim;
}

function lineY(panel, heightMm) {
  const y0 = Math.max(panel.y, 0);
  const y1 = Math.min(panel.y + PANEL_H_MM, heightMm);
  let y = panel.y + ROW * 3 + ROW / 2;
  y = Math.min(Math.max(y, y0 + ROW / 2), y1 - ROW / 2);
  if (!(y > y0) || !(y < y1)) y = (y0 + y1) / 2;
  return y;
}

function baseDim(dim, widthMm, heightMm, mmPerPx) {
  const dx = dim.x2 - dim.x1;
  const dy = dim.y2 - dim.y1;
  const mag = Math.hypot(dx, dy) || 1;
  const ux = dx / mag;
  const uy = dy / mag;
  const lines = [{ x1: dim.x1, y1: dim.y1, x2: dim.x2, y2: dim.y2 }];
  const arrowTips = [];
  const tick = 4 * mmPerPx;
  for (const end of ['red', 'joint']) {
    const x = end === 'red' ? dim.x1 : dim.x2;
    const y = end === 'red' ? dim.y1 : dim.y2;
    if (onWall(x, y, widthMm, heightMm)) {
      lines.push(inwardTick(x, y, -uy, ux, tick, widthMm, heightMm));
    } else {
      const dir = end === 'joint' ? 1 : -1;
      arrowTips.push({ x, y, angle: Math.atan2(-(dir * uy), dir * ux) });
    }
  }
  return { ...dim, lines, arrowTips };
}

function extension(dim, label) {
  const x1 = dim.axis === 'x'
    ? dim.x2
    : dim.x1;
  const y1 = dim.axis === 'y' ? dim.y2 : dim.y1;
  const dx = label.cx - x1;
  const dy = label.cy - y1;
  let t = 1;
  if (dx > 0) t = Math.min(t, (label.box.minX - x1) / dx);
  else if (dx < 0) t = Math.min(t, (label.box.maxX - x1) / dx);
  if (dy > 0) t = Math.min(t, (label.box.minY - y1) / dy);
  else if (dy < 0) t = Math.min(t, (label.box.maxY - y1) / dy);
  t = Math.max(0, t);
  return { x1, y1, x2: x1 + dx * t, y2: y1 + dy * t, extension: true };
}

function inwardTick(x, y, px, py, tick, widthMm, heightMm) {
  const inside = (xx, yy) => xx >= -0.2 && yy >= -0.2 && xx <= widthMm + 0.2 && yy <= heightMm + 0.2;
  let x2 = x + px * tick;
  let y2 = y + py * tick;
  if (!inside(x2, y2)) {
    x2 = x - px * tick;
    y2 = y - py * tick;
  }
  return {
    x1: clamp(x, 0, widthMm),
    y1: clamp(y, 0, heightMm),
    x2: clamp(x2, 0, widthMm),
    y2: clamp(y2, 0, heightMm),
  };
}

function onWall(x, y, widthMm, heightMm) {
  return x <= 1.5 || y <= 1.5 || x >= widthMm - 1.5 || y >= heightMm - 1.5;
}

function makeLabel(text, fontPx, mmPerPx, fill) {
  const pad = 2 * mmPerPx;
  const w = text.length * fontPx * 0.72 * mmPerPx + pad * 2;
  const h = fontPx * mmPerPx * 1.15 + pad * 2;
  return place({
    kind: 'dim',
    text,
    lines: [text],
    fontPx,
    w,
    h,
    fill,
    weight: 650,
    halo: true,
  }, 0, 0, 1e9, 1e9);
}

function place(label, cx, cy, widthMm, heightMm) {
  const minCx = label.w / 2 + 2;
  const maxCx = widthMm - label.w / 2 - 2;
  const minCy = label.h / 2 + 2;
  const maxCy = heightMm - label.h / 2 - 2;
  const x = minCx <= maxCx ? clamp(cx, minCx, maxCx) : widthMm / 2;
  const y = minCy <= maxCy ? clamp(cy, minCy, maxCy) : heightMm / 2;
  label.cx = x;
  label.cy = y;
  label.box = { minX: x - label.w / 2, maxX: x + label.w / 2, minY: y - label.h / 2, maxY: y + label.h / 2 };
  return label;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function boxesOverlap(a, b) {
  return a.maxX > b.minX + 0.5 && a.minX < b.maxX - 0.5 && a.maxY > b.minY + 0.5 && a.minY < b.maxY - 0.5;
}
