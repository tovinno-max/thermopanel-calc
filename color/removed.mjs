/**
 * Selective panel removal for /color/ only.
 * A panel is named by its grid cell, `${row}:${column}`, so the same cell
 * stays removed after a reload. Counts ignore keys that are no longer on
 * the wall, including panels an opening has already swallowed.
 */

import { outlineOf } from '../v2/layout.js';
import { clipPolygon, liveOpenings } from './masonry.mjs';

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

export function panelOutline(panel, widthMm, heightMm) {
  return clipPolygon(
    outlineOf(panel.orientation).map(([lx, ly]) => [panel.x + lx, panel.y + ly]),
    0,
    0,
    widthMm,
    heightMm,
  );
}

/**
 * Topmost panel under a point on the wall. Openings are ignored so a tap
 * inside a window or door does not remove the panel that was cut around it.
 */
export function hitPanel(panels, x, y, widthMm, heightMm, openings) {
  if (!(x >= 0 && y >= 0 && x <= widthMm && y <= heightMm)) return null;
  const holes = liveOpenings(openings, widthMm, heightMm);
  if (holes.some((hole) => (
    x >= hole.xMm && x <= hole.xMm + hole.widthMm && y >= hole.yMm && y <= hole.yMm + hole.heightMm
  ))) return null;
  const list = Array.isArray(panels) ? panels : [];
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const panel = list[index];
    const outline = panelOutline(panel, widthMm, heightMm);
    if (outline.length >= 3 && pointInPolygon(x, y, outline)) return panel;
  }
  return null;
}
