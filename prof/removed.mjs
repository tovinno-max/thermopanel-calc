/**
 * Selective panel removal for /prof/ only.
 * A panel is named by its grid cell, `${row}:${column}`, so the same cell
 * stays removed after a reload. Counts ignore keys that are no longer on
 * the wall, including panels a cutout has already swallowed.
 */

import { outlineOf } from '../v2/layout.js';
import { openingIssues } from './openings.mjs';

function liveOpenings(openings, widthMm, heightMm) {
  const issues = openingIssues(openings, widthMm, heightMm);
  return (Array.isArray(openings) ? openings : []).filter((opening) => (
    opening && opening.widthMm > 0 && opening.heightMm > 0 && !issues.has(opening.id)
  ));
}

const KEY = /^-?\d+:-?\d+$/;

export function panelKey(panel) {
  return `${panel.row}:${panel.column}`;
}

export function parseRemovedPanels(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const keys = [];
  for (const item of value.slice(0, 2500)) {
    if (typeof item !== 'string' || !KEY.test(item) || seen.has(item)) continue;
    seen.add(item);
    keys.push(item);
  }
  return keys;
}

export function removedSet(wall) {
  return new Set(parseRemovedPanels(wall && wall.removedPanels));
}

export function isRemoved(wall, panel) {
  return removedSet(wall).has(panelKey(panel));
}

export function toggleRemovedPanel(removedPanels, key) {
  const keys = parseRemovedPanels(removedPanels);
  if (!KEY.test(key)) return keys;
  return keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key];
}

/** Drop removed panels from a layout that already accounts for openings. */
export function applyRemovedPanels(layout, removedPanels) {
  const keys = removedSet({ removedPanels });
  if (!layout || layout.overflow || !keys.size) {
    return { layout, removedCount: 0, removedPanels: [] };
  }
  const kept = [];
  const gone = [];
  for (const panel of layout.panels) {
    if (keys.has(panelKey(panel))) gone.push(panel);
    else kept.push(panel);
  }
  const cut = kept.reduce((sum, panel) => sum + (panel.cut ? 1 : 0), 0);
  return {
    layout: {
      ...layout,
      panels: kept,
      whole: kept.length - cut,
      cut,
      total: kept.length,
    },
    removedCount: gone.length,
    removedPanels: gone,
  };
}

export function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const xi = points[i][0];
    const yi = points[i][1];
    const xj = points[j][0];
    const yj = points[j][1];
    const crosses = (yi > y) !== (yj > y)
      && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/** Drawn panel contour, including the part that sticks out past the red wall line. */
export function panelOutline(panel) {
  return outlineOf(panel.orientation).map(([lx, ly]) => [panel.x + lx, panel.y + ly]);
}

/**
 * One filled outline for every removed panel. Shared edges disappear, so the
 * empty place stays a flat #efefef field with no seam between neighbours.
 */
export function clearedOutlines(panels, widthMm, heightMm) {
  const polygons = (Array.isArray(panels) ? panels : [])
    .map((panel) => panelOutline(panel))
    .filter((points) => points.length >= 3);
  return unionPolygons(polygons);
}

export function unionPolygons(polygons) {
  const rects = [];
  for (const polygon of polygons) rects.push(...rectsOf(polygon));
  if (!rects.length) return [];
  const xs = uniqueSorted(rects.flatMap((rect) => [rect.x0, rect.x1]));
  const ys = uniqueSorted(rects.flatMap((rect) => [rect.y0, rect.y1]));
  const cols = xs.length - 1;
  const rows = ys.length - 1;
  if (cols < 1 || rows < 1) return [];
  const covered = Array.from({ length: rows }, () => Array(cols).fill(false));
  for (let row = 0; row < rows; row += 1) {
    const y = (ys[row] + ys[row + 1]) / 2;
    for (let col = 0; col < cols; col += 1) {
      const x = (xs[col] + xs[col + 1]) / 2;
      covered[row][col] = rects.some((rect) => x > rect.x0 && x < rect.x1 && y > rect.y0 && y < rect.y1);
    }
  }
  const edges = [];
  const add = (x1, y1, x2, y2) => edges.push({ x1, y1, x2, y2, used: false });
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (!covered[row][col]) continue;
      const x0 = xs[col];
      const x1 = xs[col + 1];
      const y0 = ys[row];
      const y1 = ys[row + 1];
      if (row === 0 || !covered[row - 1][col]) add(x0, y0, x1, y0);
      if (col === cols - 1 || !covered[row][col + 1]) add(x1, y0, x1, y1);
      if (row === rows - 1 || !covered[row + 1][col]) add(x1, y1, x0, y1);
      if (col === 0 || !covered[row][col - 1]) add(x0, y1, x0, y0);
    }
  }
  return stitch(edges);
}

function rectsOf(polygon) {
  const ys = uniqueSorted(polygon.map((point) => point[1]));
  const rects = [];
  for (let index = 0; index < ys.length - 1; index += 1) {
    const y0 = ys[index];
    const y1 = ys[index + 1];
    if (!(y1 - y0 > 1e-6)) continue;
    const mid = (y0 + y1) / 2;
    const xs = [];
    for (let edge = 0; edge < polygon.length; edge += 1) {
      const a = polygon[edge];
      const b = polygon[(edge + 1) % polygon.length];
      if ((a[1] > mid) === (b[1] > mid)) continue;
      const t = (mid - a[1]) / ((b[1] - a[1]) || 1e-12);
      xs.push(a[0] + (b[0] - a[0]) * t);
    }
    xs.sort((a, b) => a - b);
    for (let pair = 0; pair + 1 < xs.length; pair += 2) {
      if (xs[pair + 1] - xs[pair] > 1e-6) rects.push({ x0: xs[pair], y0, x1: xs[pair + 1], y1 });
    }
  }
  return rects;
}

function uniqueSorted(values) {
  return [...new Set(values.map((value) => Math.round(value * 1000) / 1000))].sort((a, b) => a - b);
}

function stitch(edges) {
  const key = (x, y) => `${x},${y}`;
  const outgoing = new Map();
  for (const edge of edges) {
    const start = key(edge.x1, edge.y1);
    if (!outgoing.has(start)) outgoing.set(start, []);
    outgoing.get(start).push(edge);
  }
  const polygons = [];
  for (const edge of edges) {
    if (edge.used) continue;
    const points = [];
    let current = edge;
    for (let guard = 0; guard < edges.length + 2; guard += 1) {
      current.used = true;
      points.push([current.x1, current.y1]);
      const next = (outgoing.get(key(current.x2, current.y2)) || []).find((item) => !item.used);
      if (!next) break;
      current = next;
      if (current === edge) break;
    }
    if (points.length >= 3) polygons.push(simplify(points));
  }
  return polygons;
}

function simplify(points) {
  const out = [];
  for (let index = 0; index < points.length; index += 1) {
    const prev = points[(index + points.length - 1) % points.length];
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const straight = (prev[0] === current[0] && current[0] === next[0])
      || (prev[1] === current[1] && current[1] === next[1]);
    if (!straight) out.push(current);
  }
  return out;
}

/**
 * Topmost panel under a point, including the drawn part past the red wall
 * line. Openings are ignored so a tap inside a cutout does not remove the
 * panel that was cut around it.
 */
export function hitPanel(panels, x, y, widthMm, heightMm, openings) {
  const holes = liveOpenings(openings, widthMm, heightMm);
  if (holes.some((hole) => (
    x >= hole.xMm && x <= hole.xMm + hole.widthMm && y >= hole.yMm && y <= hole.yMm + hole.heightMm
  ))) return null;
  const list = Array.isArray(panels) ? panels : [];
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const panel = list[index];
    const outline = panelOutline(panel);
    if (outline.length >= 3 && hitsOutline(x, y, outline)) return panel;
  }
  return null;
}

/** Fill or the drawn stroke, including a point that lands on a course edge. */
function hitsOutline(x, y, points) {
  if (pointInPolygon(x, y, points)) return true;
  const slop = 8;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    if (distanceToSegment(x, y, points[j][0], points[j][1], points[i][0], points[i][1]) <= slop) return true;
  }
  return false;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
