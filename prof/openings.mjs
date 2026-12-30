/**
 * Openings for the /prof/ page only. A panel is dropped when every part of it
 * that lies on the wall also lies inside an opening. A panel the opening only
 * cuts still counts as one. If all that remains outside the opening is a strip
 * at most one tooth wide (125 mm), it still counts, as a whole panel: that
 * strip covers the wall.
 */

import { TOOTH_MM, courseRectsOf } from '../v2/layout.js';

export const WINDOW_PRESET = { kind: 'window', widthMm: 1200, heightMm: 1400, yMm: 900 };
export const DOOR_PRESET = { kind: 'door', widthMm: 900, heightMm: 2100, yMm: 0 };

/** Same 200 m cap as wall sizes. Larger cutouts cannot freeze the drawing. */
export const MAX_OPENING_MM = 200_000;

const EPS = 1e-6;

export function clampOpeningMm(value, { signed = false } = {}) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return 0;
  const rounded = Math.round(number);
  if (signed) return Math.min(MAX_OPENING_MM, Math.max(-MAX_OPENING_MM, rounded));
  return Math.min(MAX_OPENING_MM, Math.max(0, rounded));
}

export function sanitizeOpening(opening) {
  if (!opening || typeof opening !== 'object') return opening;
  return {
    ...opening,
    widthMm: clampOpeningMm(opening.widthMm),
    heightMm: clampOpeningMm(opening.heightMm),
    xMm: clampOpeningMm(opening.xMm, { signed: true }),
    yMm: clampOpeningMm(opening.yMm, { signed: true }),
  };
}

function sanitizedOpenings(openings) {
  return (Array.isArray(openings) ? openings : []).map(sanitizeOpening);
}

export function applyOpenings(layout, widthMm, heightMm, openings) {
  const active = activeOpenings(sanitizedOpenings(openings), widthMm, heightMm);
  const openingAreaMm2 = unionArea(active.map(rectOf));
  if (!active.length || !layout || layout.overflow) {
    return { layout, sliver: 0, excluded: 0, openingAreaMm2 };
  }
  const panels = [];
  let sliver = 0;
  let excluded = 0;
  for (const panel of layout.panels) {
    const cover = coverage(panel, widthMm, heightMm, active);
    if (!(cover.freeArea > 0.5)) {
      excluded += 1;
      continue;
    }
    const narrow = cover.maxSpan <= TOOTH_MM + 0.001;
    if (narrow) sliver += 1;
    const bitten = cover.freeArea + 0.5 < cover.onWall;
    panels.push({
      ...panel,
      cut: narrow ? false : panel.cut || bitten,
      sliver: narrow,
    });
  }
  const cut = panels.reduce((sum, panel) => sum + (panel.cut ? 1 : 0), 0);
  return {
    layout: {
      ...layout,
      panels,
      whole: panels.length - cut,
      cut,
      total: panels.length,
    },
    sliver,
    excluded,
    openingAreaMm2,
  };
}

export function openingIssues(openings, widthMm, heightMm) {
  const list = sanitizedOpenings(openings);
  const issues = new Map();
  for (const opening of list) {
    if (!opening) continue;
    if (!(opening.widthMm > 0) || !(opening.heightMm > 0)) {
      issues.set(opening.id, 'Ширина и высота должны быть больше нуля.');
    }
  }
  const sized = list.filter((opening) => opening && opening.widthMm > 0 && opening.heightMm > 0);
  for (const opening of sized) {
    if (issues.has(opening.id)) continue;
    if (!insideWall(opening, widthMm, heightMm)) {
      issues.set(opening.id, 'Проём выходит за стену.');
    }
  }
  for (const opening of sized) {
    if (issues.has(opening.id)) continue;
    const hits = sized.some((other) => other !== opening && overlaps(opening, other));
    if (hits) issues.set(opening.id, 'Проём накладывается на другой.');
  }
  return issues;
}

export function placeOpening(preset, openings, widthMm, heightMm) {
  const gap = 200;
  const list = Array.isArray(openings) ? openings : [];
  let x = gap;
  for (let guard = 0; guard < 500; guard += 1) {
    const candidate = {
      kind: preset.kind,
      widthMm: preset.widthMm,
      heightMm: preset.heightMm,
      xMm: x,
      yMm: preset.yMm,
    };
    const fits = insideWall(candidate, widthMm, heightMm);
    const clear = list.every((opening) => !overlaps(candidate, opening));
    if (fits && clear) return candidate;
    x += gap;
    if (x > widthMm) break;
  }
  return {
    kind: preset.kind,
    widthMm: preset.widthMm,
    heightMm: preset.heightMm,
    xMm: gap,
    yMm: preset.yMm,
  };
}

export function openingLabel(opening) {
  const name = opening.kind === 'door' ? 'Дверь' : 'Окно';
  return `${name} ${Math.round(opening.widthMm)}×${Math.round(opening.heightMm)}`;
}

function activeOpenings(openings, widthMm, heightMm) {
  const issues = openingIssues(openings, widthMm, heightMm);
  return (Array.isArray(openings) ? openings : []).filter((opening) => opening && !issues.has(opening.id));
}

function coverage(panel, widthMm, heightMm, openings) {
  let onWall = 0;
  let freeArea = 0;
  let maxSpan = 0;
  for (const course of courseRectsOf(panel.orientation)) {
    const x0 = Math.max(panel.x + course.x, 0);
    const x1 = Math.min(panel.x + course.x + course.w, widthMm);
    const y0 = Math.max(panel.y + course.y, 0);
    const y1 = Math.min(panel.y + course.y + course.h, heightMm);
    if (!(x1 - x0 > EPS) || !(y1 - y0 > EPS)) continue;
    onWall += (x1 - x0) * (y1 - y0);
    const piece = freePiece(x0, x1, y0, y1, openings);
    freeArea += piece.area;
    if (piece.span > maxSpan) maxSpan = piece.span;
  }
  return { onWall, freeArea, maxSpan };
}

function freePiece(x0, x1, y0, y1, openings) {
  const cuts = [y0, y1];
  for (const opening of openings) {
    const top = opening.yMm + opening.heightMm;
    if (opening.yMm > y0 + EPS && opening.yMm < y1 - EPS) cuts.push(opening.yMm);
    if (top > y0 + EPS && top < y1 - EPS) cuts.push(top);
  }
  cuts.sort((a, b) => a - b);
  let area = 0;
  let span = 0;
  for (let index = 0; index < cuts.length - 1; index += 1) {
    const ya = cuts[index];
    const yb = cuts[index + 1];
    if (!(yb - ya > EPS)) continue;
    const mid = (ya + yb) / 2;
    const blocks = openings
      .filter((opening) => opening.yMm <= mid + EPS && opening.yMm + opening.heightMm >= mid - EPS)
      .map((opening) => [opening.xMm, opening.xMm + opening.widthMm]);
    for (const [a, b] of subtractIntervals(x0, x1, blocks)) {
      area += (b - a) * (yb - ya);
      if (b - a > span) span = b - a;
    }
  }
  return { area, span };
}

function subtractIntervals(x0, x1, blocks) {
  let free = [[x0, x1]];
  for (const [b0, b1] of blocks) {
    const next = [];
    for (const [a, b] of free) {
      if (b1 <= a + EPS || b0 >= b - EPS) {
        next.push([a, b]);
        continue;
      }
      if (b0 > a + EPS) next.push([a, Math.min(b0, b)]);
      if (b1 < b - EPS) next.push([Math.max(b1, a), b]);
    }
    free = next.filter(([a, b]) => b - a > EPS);
  }
  return free;
}

function unionArea(rects) {
  if (!rects.length) return 0;
  const xs = [...new Set(rects.flatMap((rect) => [rect.x0, rect.x1]))].sort((a, b) => a - b);
  let area = 0;
  for (let index = 0; index < xs.length - 1; index += 1) {
    const x0 = xs[index];
    const x1 = xs[index + 1];
    if (!(x1 - x0 > EPS)) continue;
    const mid = (x0 + x1) / 2;
    const bands = rects
      .filter((rect) => rect.x0 <= mid + EPS && rect.x1 >= mid - EPS)
      .map((rect) => [rect.y0, rect.y1])
      .sort((a, b) => a[0] - b[0]);
    let cover = 0;
    let end = -Infinity;
    for (const [y0, y1] of bands) {
      if (y0 > end) {
        cover += y1 - y0;
        end = y1;
      } else if (y1 > end) {
        cover += y1 - end;
        end = y1;
      }
    }
    area += cover * (x1 - x0);
  }
  return area;
}

function rectOf(opening) {
  return {
    x0: opening.xMm,
    x1: opening.xMm + opening.widthMm,
    y0: opening.yMm,
    y1: opening.yMm + opening.heightMm,
  };
}

function insideWall(opening, widthMm, heightMm) {
  return opening.xMm >= -EPS
    && opening.yMm >= -EPS
    && opening.xMm + opening.widthMm <= widthMm + EPS
    && opening.yMm + opening.heightMm <= heightMm + EPS;
}

function overlaps(a, b) {
  if (!(a.widthMm > 0) || !(a.heightMm > 0) || !(b.widthMm > 0) || !(b.heightMm > 0)) return false;
  return a.xMm < b.xMm + b.widthMm - EPS
    && b.xMm < a.xMm + a.widthMm - EPS
    && a.yMm < b.yMm + b.heightMm - EPS
    && b.yMm < a.yMm + a.heightMm - EPS;
}
