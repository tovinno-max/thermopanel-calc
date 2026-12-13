/**
 * Brick faces for /color/ only. Rectangles are clipped to the wall and the
 * openings are cut out, so nothing is drawn past the wall or inside a hole.
 * The panel count is not decided here.
 */

import { openingIssues } from '../prof/openings.mjs';
import { brickTone } from './palette.mjs';

const BRICK_W = 240;
const BRICK_H = 65;
const GAP = 10;
const EDGE = 5;
const ROW = 75;
const STEP = BRICK_W + GAP;

const ROWS_A = [4, 3, 4, 3, 4, 3, 4, 3];
const ROWS_B = [3, 4, 3, 4, 3, 4, 3, 4];

export function liveOpenings(openings, widthMm, heightMm) {
  const issues = openingIssues(openings, widthMm, heightMm);
  return (Array.isArray(openings) ? openings : []).filter((opening) => (
    opening && opening.widthMm > 0 && opening.heightMm > 0 && !issues.has(opening.id)
  ));
}

export function brickFaces(panel, color, widthMm, heightMm, openings) {
  const holes = liveOpenings(openings, widthMm, heightMm).map((opening) => ({
    x: opening.xMm,
    y: opening.yMm,
    w: opening.widthMm,
    h: opening.heightMm,
  }));
  const rows = panel.orientation === 'B' ? ROWS_B : ROWS_A;
  const faces = [];
  rows.forEach((bricks, course) => {
    const y = panel.y + EDGE + course * ROW;
    const x0 = panel.x + (bricks === 4 ? EDGE : 125 + EDGE);
    for (let index = 0; index < bricks; index += 1) {
      const raw = { x: x0 + index * STEP, y, w: BRICK_W, h: BRICK_H };
      for (const piece of cutRect(raw, widthMm, heightMm, holes)) {
        faces.push({
          ...piece,
          fill: color ? brickTone(color, raw.x, raw.y) : '#cccccc',
        });
      }
    }
  });
  return faces;
}

/** Label that stays inside its own opening, even when the next opening is flush against it. */
export function fitOpeningLabel(opening, mmPerPx) {
  const name = opening.kind === 'door' ? 'Дверь' : 'Окно';
  const size = `${Math.round(opening.widthMm)}×${Math.round(opening.heightMm)}`;
  const measure = (line, fontPx) => line.length * fontPx * 0.72;
  const scale = mmPerPx > 0 ? mmPerPx : 1;
  const pad = Math.min(opening.widthMm, opening.heightMm) * 0.08;
  const maxW = Math.max(1, opening.widthMm - pad * 2);
  const maxH = Math.max(1, opening.heightMm - pad * 2);
  for (let fontPx = 13; fontPx >= 6; fontPx -= 1) {
    const oneW = measure(`${name} ${size}`, fontPx) * scale;
    const oneH = fontPx * 1.35 * scale;
    if (oneW <= maxW && oneH <= maxH) {
      return { lines: [`${name} ${size}`], fontPx, w: oneW, h: oneH };
    }
    const twoW = Math.max(measure(name, fontPx), measure(size, fontPx)) * scale;
    const twoH = fontPx * 2.5 * scale;
    if (twoW <= maxW && twoH <= maxH) {
      return { lines: [name, size], fontPx, w: twoW, h: twoH };
    }
  }
  const fontPx = 6;
  const w = Math.min(Math.max(measure(name, fontPx), measure(size, fontPx)) * scale, maxW);
  const h = Math.min(fontPx * 2.5 * scale, maxH);
  return { lines: [name, size], fontPx, w, h };
}

export function clipPolygon(points, x0, y0, x1, y1) {
  const hitX = (a, b, x) => {
    const t = (x - a[0]) / ((b[0] - a[0]) || 1e-12);
    return [x, a[1] + (b[1] - a[1]) * t];
  };
  const hitY = (a, b, y) => {
    const t = (y - a[1]) / ((b[1] - a[1]) || 1e-12);
    return [a[0] + (b[0] - a[0]) * t, y];
  };
  const clip = (poly, inside, cross) => {
    if (!poly.length) return [];
    const out = [];
    for (let index = 0; index < poly.length; index += 1) {
      const current = poly[index];
      const next = poly[(index + 1) % poly.length];
      const inCurrent = inside(current);
      const inNext = inside(next);
      if (inCurrent && inNext) out.push(next);
      else if (inCurrent && !inNext) out.push(cross(current, next));
      else if (!inCurrent && inNext) {
        out.push(cross(current, next));
        out.push(next);
      }
    }
    return out;
  };
  let poly = points;
  poly = clip(poly, (point) => point[0] >= x0 - 1e-6, (a, b) => hitX(a, b, x0));
  poly = clip(poly, (point) => point[0] <= x1 + 1e-6, (a, b) => hitX(a, b, x1));
  poly = clip(poly, (point) => point[1] >= y0 - 1e-6, (a, b) => hitY(a, b, y0));
  poly = clip(poly, (point) => point[1] <= y1 + 1e-6, (a, b) => hitY(a, b, y1));
  return poly;
}

function cutRect(rect, widthMm, heightMm, holes) {
  const x0 = Math.max(rect.x, 0);
  const y0 = Math.max(rect.y, 0);
  const x1 = Math.min(rect.x + rect.w, widthMm);
  const y1 = Math.min(rect.y + rect.h, heightMm);
  if (!(x1 - x0 > 0.4) || !(y1 - y0 > 0.4)) return [];
  let pieces = [{ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }];
  for (const hole of holes) {
    const next = [];
    for (const piece of pieces) next.push(...subtract(piece, hole));
    pieces = next;
  }
  return pieces;
}

function subtract(rect, hole) {
  const x0 = Math.max(rect.x, hole.x);
  const y0 = Math.max(rect.y, hole.y);
  const x1 = Math.min(rect.x + rect.w, hole.x + hole.w);
  const y1 = Math.min(rect.y + rect.h, hole.y + hole.h);
  if (!(x1 - x0 > 0.4) || !(y1 - y0 > 0.4)) return [rect];
  const parts = [];
  if (x0 - rect.x > 0.4) parts.push({ x: rect.x, y: rect.y, w: x0 - rect.x, h: rect.h });
  if (rect.x + rect.w - x1 > 0.4) parts.push({ x: x1, y: rect.y, w: rect.x + rect.w - x1, h: rect.h });
  if (y0 - rect.y > 0.4) parts.push({ x: x0, y: rect.y, w: x1 - x0, h: y0 - rect.y });
  if (rect.y + rect.h - y1 > 0.4) parts.push({ x: x0, y: y1, w: x1 - x0, h: rect.y + rect.h - y1 });
  return parts;
}
