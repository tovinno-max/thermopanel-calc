/**
 * Non-rectangular walls for /prof/ only.
 * Rectangle keeps the old width × height path. Slope, trapezoid and gable
 * use a convex outline: layout is built on the bounding box, then panels
 * outside the outline are dropped and panels that cross it are marked cut.
 */

import {
  TOOTH_MM,
  courseRectsOf,
  layoutWall,
  metersToMm,
  outlineOf,
  panelsWithMargin,
} from '../v2/layout.js';
import { applyOpenings, openingIssues } from './openings.mjs';
import { applyRemovedPanels, panelKey } from './removed.mjs';

export const SHAPES = ['rect', 'slope', 'trapezoid', 'gable'];
export const SHAPE_LABELS = {
  rect: 'Прямоугольник',
  slope: 'Скос',
  trapezoid: 'Трапеция',
  gable: 'Фронтон',
};

const EPS = 1e-6;

export function normalizeShape(value) {
  return SHAPES.includes(value) ? value : 'rect';
}

function meter(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 200 ? value : fallback;
}

function signedMeter(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) && value >= -200 && value <= 200 ? value : fallback;
}

export function centeredTopOffsetM(wBottomM, wTopM) {
  const bottom = Number(wBottomM) || 0;
  const top = Number(wTopM) || 0;
  return (bottom - top) / 2;
}

export function centeredPeakOffsetM(widthM) {
  return (Number(widthM) || 0) / 2;
}

export function clampPeakOffsetM(peakOffsetM, widthM) {
  const width = Math.max(0, Number(widthM) || 0);
  const peak = Number(peakOffsetM);
  if (!Number.isFinite(peak)) return centeredPeakOffsetM(width);
  return Math.min(width, Math.max(0, peak));
}

/** Fill missing shape fields. Old saves without `shape` stay rectangles. */
export function normalizeWallShape(wall) {
  if (!wall || typeof wall !== 'object') return wall;
  const shape = normalizeShape(wall.shape);
  wall.shape = shape;
  const widthM = meter(wall.widthM, 0);
  const heightM = meter(wall.heightM, 0);
  wall.widthM = widthM;
  wall.heightM = heightM;
  if (shape === 'slope') {
    wall.hLeftM = meter(wall.hLeftM, heightM);
    wall.hRightM = meter(wall.hRightM, heightM);
    wall.heightM = Math.max(wall.hLeftM, wall.hRightM);
  } else if (shape === 'trapezoid') {
    wall.wBottomM = meter(wall.wBottomM, widthM);
    wall.wTopM = meter(wall.wTopM, wall.wBottomM);
    wall.widthM = Math.max(wall.wBottomM, wall.wTopM, widthM);
    if (wall.topOffsetManual !== true) {
      wall.topOffsetManual = false;
      wall.topOffsetM = centeredTopOffsetM(wall.wBottomM, wall.wTopM);
    } else {
      wall.topOffsetM = signedMeter(wall.topOffsetM, centeredTopOffsetM(wall.wBottomM, wall.wTopM));
    }
  } else if (shape === 'gable') {
    if (wall.peakOffsetManual !== true) {
      wall.peakOffsetManual = false;
      wall.peakOffsetM = centeredPeakOffsetM(widthM);
    } else {
      wall.peakOffsetM = clampPeakOffsetM(wall.peakOffsetM, widthM);
    }
  }
  return wall;
}

export function applyShapeFields(wall, source) {
  const raw = source && typeof source === 'object' ? source : {};
  wall.shape = normalizeShape(raw.shape);
  if (wall.shape === 'slope') {
    wall.hLeftM = meter(raw.hLeftM, wall.heightM);
    wall.hRightM = meter(raw.hRightM, wall.heightM);
  } else if (wall.shape === 'trapezoid') {
    wall.wBottomM = meter(raw.wBottomM, wall.widthM);
    wall.wTopM = meter(raw.wTopM, wall.wBottomM);
    wall.topOffsetManual = raw.topOffsetManual === true;
    wall.topOffsetM = wall.topOffsetManual
      ? signedMeter(raw.topOffsetM, centeredTopOffsetM(wall.wBottomM, wall.wTopM))
      : centeredTopOffsetM(wall.wBottomM, wall.wTopM);
  } else if (wall.shape === 'gable') {
    wall.peakOffsetManual = raw.peakOffsetManual === true;
    wall.peakOffsetM = wall.peakOffsetManual
      ? clampPeakOffsetM(raw.peakOffsetM, wall.widthM)
      : centeredPeakOffsetM(wall.widthM);
  }
  return normalizeWallShape(wall);
}

export function switchWallShape(wall, nextShape) {
  const shape = normalizeShape(nextShape);
  normalizeWallShape(wall);
  const prev = wall.shape;
  if (shape === prev) return wall;
  const widthM = wall.widthM;
  const heightM = wall.heightM;
  if (shape === 'rect') {
    if (prev === 'slope') wall.heightM = Math.max(wall.hLeftM || 0, wall.hRightM || 0, heightM);
    if (prev === 'trapezoid') wall.widthM = Math.max(wall.wBottomM || 0, widthM);
    wall.shape = 'rect';
  } else if (shape === 'slope') {
    wall.shape = 'slope';
    wall.hLeftM = prev === 'slope' ? wall.hLeftM : heightM;
    wall.hRightM = prev === 'slope' ? wall.hRightM : heightM;
  } else if (shape === 'trapezoid') {
    wall.shape = 'trapezoid';
    wall.wBottomM = prev === 'trapezoid' ? wall.wBottomM : widthM;
    wall.wTopM = prev === 'trapezoid' ? wall.wTopM : widthM;
    wall.topOffsetManual = false;
    wall.topOffsetM = centeredTopOffsetM(wall.wBottomM, wall.wTopM);
  } else if (shape === 'gable') {
    wall.shape = 'gable';
    wall.peakOffsetManual = false;
    wall.peakOffsetM = centeredPeakOffsetM(widthM);
  }
  return normalizeWallShape(wall);
}

function shiftPolygon(points) {
  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
  }
  if (!Number.isFinite(minX)) return { points: [], shiftX: 0, shiftY: 0 };
  const shiftX = minX < 0 ? -minX : 0;
  const shiftY = minY < 0 ? -minY : 0;
  return {
    points: points.map(([x, y]) => [x + shiftX, y + shiftY]),
    shiftX,
    shiftY,
  };
}

function boundsOf(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, widthMm: 0, heightMm: 0 };
  return {
    minX,
    minY,
    maxX,
    maxY,
    widthMm: Math.max(0, Math.round(maxX - minX)),
    heightMm: Math.max(0, Math.round(maxY - minY)),
  };
}

function uniquePoints(points) {
  const out = [];
  for (const point of points) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev[0] - point[0]) < EPS && Math.abs(prev[1] - point[1]) < EPS) continue;
    out.push(point);
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.abs(first[0] - last[0]) < EPS && Math.abs(first[1] - last[1]) < EPS) out.pop();
  }
  return out;
}

export function wallPolygonMm(wall) {
  normalizeWallShape(wall);
  const shape = wall.shape;
  if (shape === 'slope') {
    const width = metersToMm(wall.widthM);
    const hLeft = metersToMm(wall.hLeftM);
    const hRight = metersToMm(wall.hRightM);
    return uniquePoints([
      [0, 0],
      [width, 0],
      [width, hRight],
      [0, hLeft],
    ]);
  }
  if (shape === 'trapezoid') {
    const wBottom = metersToMm(wall.wBottomM);
    const wTop = metersToMm(wall.wTopM);
    const height = metersToMm(wall.heightM);
    const topOffset = Math.round((Number(wall.topOffsetM) || 0) * 1000);
    const raw = wTop > 0
      ? [[0, 0], [wBottom, 0], [topOffset + wTop, height], [topOffset, height]]
      : [[0, 0], [wBottom, 0], [topOffset, height]];
    return shiftPolygon(uniquePoints(raw)).points;
  }
  if (shape === 'gable') {
    const width = metersToMm(wall.widthM);
    const height = metersToMm(wall.heightM);
    const peak = Math.round(clampPeakOffsetM(wall.peakOffsetM, wall.widthM) * 1000);
    return uniquePoints([
      [0, 0],
      [width, 0],
      [peak, height],
    ]);
  }
  const width = metersToMm(wall.widthM);
  const height = metersToMm(wall.heightM);
  return uniquePoints([
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ]);
}

export function wallSpec(wall) {
  normalizeWallShape(wall);
  const polygon = wallPolygonMm(wall);
  const box = boundsOf(polygon);
  const shape = wall.shape;
  let areaMm2 = 0;
  if (shape === 'slope') {
    areaMm2 = metersToMm(wall.widthM) * (metersToMm(wall.hLeftM) + metersToMm(wall.hRightM)) / 2;
  } else if (shape === 'trapezoid') {
    areaMm2 = (metersToMm(wall.wBottomM) + metersToMm(wall.wTopM)) * metersToMm(wall.heightM) / 2;
  } else if (shape === 'gable') {
    areaMm2 = metersToMm(wall.widthM) * metersToMm(wall.heightM) / 2;
  } else {
    areaMm2 = metersToMm(wall.widthM) * metersToMm(wall.heightM);
  }
  const ready = box.widthMm > 0 && box.heightMm > 0 && areaMm2 > 0 && polygon.length >= 3;
  return {
    shape,
    polygon,
    widthMm: box.widthMm,
    heightMm: box.heightMm,
    areaM2: ready ? areaMm2 / 1_000_000 : 0,
    ready,
    clip: shape !== 'rect',
  };
}

export function shapeSizeLabel(wall, formatMeters) {
  normalizeWallShape(wall);
  const fmt = typeof formatMeters === 'function' ? formatMeters : (value) => String(value);
  if (wall.shape === 'slope') {
    return `${fmt(wall.widthM)} м, скос ${fmt(wall.hLeftM)}/${fmt(wall.hRightM)} м`;
  }
  if (wall.shape === 'trapezoid') {
    return `${fmt(wall.wBottomM)}/${fmt(wall.wTopM)}×${fmt(wall.heightM)} м`;
  }
  if (wall.shape === 'gable') {
    return `${fmt(wall.widthM)}×${fmt(wall.heightM)} м, фронтон`;
  }
  return `${fmt(wall.widthM)}×${fmt(wall.heightM)} м`;
}

export function shapeDimensionLabels(wall) {
  normalizeWallShape(wall);
  const spec = wallSpec(wall);
  const labels = [];
  const poly = spec.polygon;
  if (poly.length < 3) return labels;
  const fmt = (mm) => {
    const metres = mm / 1000;
    if (Math.abs(metres - Math.round(metres)) < 1e-6) return `${Math.round(metres)} м`;
    return `${metres.toFixed(2).replace('.', ',')} м`;
  };
  // Keep size labels outside the full panel overhang, same envelope as a rectangle.
  const side = 1000 + 240;
  const vert = 600 + 240;
  if (wall.shape === 'rect') {
    labels.push({ text: fmt(spec.widthMm), x: spec.widthMm / 2, y: -vert, anchor: 'middle' });
    labels.push({ text: fmt(spec.heightMm), x: spec.widthMm + side, y: spec.heightMm / 2, anchor: 'start' });
    return labels;
  }
  if (wall.shape === 'slope') {
    const w = metersToMm(wall.widthM);
    const hL = metersToMm(wall.hLeftM);
    const hR = metersToMm(wall.hRightM);
    labels.push({ text: fmt(w), x: w / 2, y: -vert, anchor: 'middle' });
    labels.push({ text: `слева ${fmt(hL)}`, x: -side, y: hL / 2, anchor: 'end' });
    labels.push({ text: `справа ${fmt(hR)}`, x: w + side, y: hR / 2, anchor: 'start' });
    return labels;
  }
  if (wall.shape === 'trapezoid') {
    const bottom = poly[0];
    const right = poly[1];
    labels.push({ text: `низ ${fmt(metersToMm(wall.wBottomM))}`, x: (bottom[0] + right[0]) / 2, y: -vert, anchor: 'middle' });
    labels.push({ text: `верх ${fmt(metersToMm(wall.wTopM))}`, x: spec.widthMm / 2, y: spec.heightMm + vert, anchor: 'middle' });
    labels.push({ text: fmt(spec.heightMm), x: spec.widthMm + side, y: spec.heightMm / 2, anchor: 'start' });
    return labels;
  }
  if (wall.shape === 'gable') {
    labels.push({ text: fmt(metersToMm(wall.widthM)), x: spec.widthMm / 2, y: -vert, anchor: 'middle' });
    labels.push({ text: fmt(metersToMm(wall.heightM)), x: spec.widthMm + side, y: spec.heightMm / 2, anchor: 'start' });
    const peak = Math.round(clampPeakOffsetM(wall.peakOffsetM, wall.widthM) * 1000);
    labels.push({ text: `конёк ${fmt(peak)}`, x: peak, y: spec.heightMm + vert, anchor: 'middle' });
  }
  return labels;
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

function onSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length ? ((x - ax) * dx + (y - ay) * dy) / length : 0;
  if (t < -EPS || t > 1 + EPS) return false;
  const px = ax + t * dx;
  const py = ay + t * dy;
  return Math.hypot(x - px, y - py) <= 0.6;
}

export function pointInOrOnPolygon(x, y, points) {
  if (pointInPolygon(x, y, points)) return true;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    if (onSegment(x, y, points[j][0], points[j][1], points[i][0], points[i][1])) return true;
  }
  return false;
}

function polygonArea(points) {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    area += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  }
  return Math.abs(area) / 2;
}

function clipEdge(points, inside, intersect) {
  if (!points.length) return [];
  const out = [];
  let prev = points[points.length - 1];
  let prevIn = inside(prev);
  for (const current of points) {
    const currIn = inside(current);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, current));
      out.push(current);
    } else if (prevIn) {
      out.push(intersect(prev, current));
    }
    prev = current;
    prevIn = currIn;
  }
  return out;
}

/** Sutherland–Hodgman clip of a subject polygon against a convex clip polygon. */
export function clipPolygon(subject, clip) {
  if (!Array.isArray(subject) || subject.length < 3 || !Array.isArray(clip) || clip.length < 3) return [];
  let output = subject.map((point) => [point[0], point[1]]);
  for (let i = 0; i < clip.length; i += 1) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const inside = (point) => (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]) >= -EPS;
    const intersect = (p, q) => {
      const dx = q[0] - p[0];
      const dy = q[1] - p[1];
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const den = dx * ey - dy * ex;
      const t = Math.abs(den) < 1e-12 ? 0 : ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den;
      return [p[0] + t * dx, p[1] + t * dy];
    };
    output = clipEdge(output, inside, intersect);
    if (output.length < 3) return [];
  }
  return uniquePoints(output);
}

function rectPolygon(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

function courseCoverage(panel, polygon) {
  let area = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const course of courseRectsOf(panel.orientation)) {
    const clipped = clipPolygon(
      rectPolygon(panel.x + course.x, panel.y + course.y, panel.x + course.x + course.w, panel.y + course.y + course.h),
      polygon,
    );
    if (clipped.length < 3) continue;
    const piece = polygonArea(clipped);
    if (!(piece > EPS)) continue;
    area += piece;
    for (const [x, y] of clipped) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { area, minX, maxX, minY, maxY };
}

function outlineInside(panel, polygon) {
  for (const [lx, ly] of outlineOf(panel.orientation)) {
    if (!pointInOrOnPolygon(panel.x + lx, panel.y + ly, polygon)) return false;
  }
  return true;
}

export function clipLayoutToPolygon(layout, polygon) {
  if (!layout || layout.overflow) return layout;
  const panels = [];
  for (const panel of layout.panels) {
    const cover = courseCoverage(panel, polygon);
    if (!(cover.area > 0.5)) continue;
    const whole = outlineInside(panel, polygon);
    panels.push({
      ...panel,
      cut: !whole,
      remainW: Number.isFinite(cover.maxX) ? Math.round(cover.maxX - cover.minX) : panel.remainW,
      remainH: Number.isFinite(cover.maxY) ? Math.round(cover.maxY - cover.minY) : panel.remainH,
    });
  }
  const cut = panels.reduce((sum, panel) => sum + (panel.cut ? 1 : 0), 0);
  return {
    ...layout,
    panels,
    whole: panels.length - cut,
    cut,
    total: panels.length,
  };
}

function openingRect(opening) {
  return {
    x0: opening.xMm,
    x1: opening.xMm + opening.widthMm,
    y0: opening.yMm,
    y1: opening.yMm + opening.heightMm,
  };
}

export function openingInsidePolygon(opening, polygon) {
  const corners = [
    [opening.xMm, opening.yMm],
    [opening.xMm + opening.widthMm, opening.yMm],
    [opening.xMm + opening.widthMm, opening.yMm + opening.heightMm],
    [opening.xMm, opening.yMm + opening.heightMm],
  ];
  return corners.every(([x, y]) => pointInOrOnPolygon(x, y, polygon));
}

export function shapedOpeningIssues(openings, wall) {
  const spec = wallSpec(wall);
  const issues = openingIssues(openings, spec.widthMm, spec.heightMm);
  if (!spec.clip) return issues;
  const list = Array.isArray(openings) ? openings : [];
  for (const opening of list) {
    if (!opening || issues.has(opening.id)) continue;
    if (!(opening.widthMm > 0) || !(opening.heightMm > 0)) continue;
    if (!openingInsidePolygon(opening, spec.polygon)) {
      issues.set(opening.id, 'Вырез выходит за стену.');
    }
  }
  return issues;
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

function shapedCoverage(panel, polygon, openings) {
  let onWall = 0;
  let freeArea = 0;
  let maxSpan = 0;
  for (const course of courseRectsOf(panel.orientation)) {
    const clipped = clipPolygon(
      rectPolygon(panel.x + course.x, panel.y + course.y, panel.x + course.x + course.w, panel.y + course.y + course.h),
      polygon,
    );
    if (clipped.length < 3) continue;
    const ys = [...new Set(clipped.map((point) => point[1]))].sort((a, b) => a - b);
    for (let index = 0; index < ys.length - 1; index += 1) {
      const y0 = ys[index];
      const y1 = ys[index + 1];
      if (!(y1 - y0 > EPS)) continue;
      const mid = (y0 + y1) / 2;
      const xs = [];
      for (let edge = 0; edge < clipped.length; edge += 1) {
        const a = clipped[edge];
        const b = clipped[(edge + 1) % clipped.length];
        if ((a[1] > mid) === (b[1] > mid)) continue;
        const t = (mid - a[1]) / ((b[1] - a[1]) || 1e-12);
        xs.push(a[0] + (b[0] - a[0]) * t);
      }
      xs.sort((a, b) => a - b);
      for (let pair = 0; pair + 1 < xs.length; pair += 2) {
        const x0 = xs[pair];
        const x1 = xs[pair + 1];
        if (!(x1 - x0 > EPS)) continue;
        onWall += (x1 - x0) * (y1 - y0);
        const piece = freePiece(x0, x1, y0, y1, openings);
        freeArea += piece.area;
        if (piece.span > maxSpan) maxSpan = piece.span;
      }
    }
  }
  return { onWall, freeArea, maxSpan };
}

export function applyShapedOpenings(layout, wall, openings) {
  const spec = wallSpec(wall);
  if (!spec.clip) return applyOpenings(layout, spec.widthMm, spec.heightMm, openings);
  const issues = shapedOpeningIssues(openings, wall);
  const active = (Array.isArray(openings) ? openings : []).filter((opening) => opening && !issues.has(opening.id));
  const openingAreaMm2 = unionArea(active.map(openingRect));
  if (!active.length || !layout || layout.overflow) {
    return { layout, sliver: 0, excluded: 0, openingAreaMm2 };
  }
  const panels = [];
  let sliver = 0;
  let excluded = 0;
  for (const panel of layout.panels) {
    const cover = shapedCoverage(panel, spec.polygon, active);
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

export function placeOpeningInWall(preset, openings, wall) {
  const spec = wallSpec(wall);
  const gap = 200;
  const list = Array.isArray(openings) ? openings : [];
  const overlaps = (a, b) => a.xMm < b.xMm + b.widthMm - EPS
    && b.xMm < a.xMm + a.widthMm - EPS
    && a.yMm < b.yMm + b.heightMm - EPS
    && b.yMm < a.yMm + a.heightMm - EPS;
  for (let y = Math.max(0, preset.yMm || 0); y + preset.heightMm <= spec.heightMm + EPS; y += gap) {
    for (let x = gap; x + preset.widthMm <= spec.widthMm + EPS; x += gap) {
      const candidate = {
        kind: preset.kind,
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        xMm: x,
        yMm: y,
      };
      const inside = spec.clip
        ? openingInsidePolygon(candidate, spec.polygon)
        : candidate.xMm >= -EPS && candidate.yMm >= -EPS
          && candidate.xMm + candidate.widthMm <= spec.widthMm + EPS
          && candidate.yMm + candidate.heightMm <= spec.heightMm + EPS;
      const clear = list.every((opening) => !overlaps(candidate, opening));
      if (inside && clear) return candidate;
    }
  }
  return {
    kind: preset.kind,
    widthMm: preset.widthMm,
    heightMm: preset.heightMm,
    xMm: gap,
    yMm: Math.max(0, preset.yMm || 0),
  };
}

export function layoutShapedWall(wall, offsetX = -125, offsetY = 0) {
  const spec = wallSpec(wall);
  const layout = layoutWall(spec.widthMm, spec.heightMm, offsetX, offsetY);
  if (!spec.clip || layout.overflow) return { spec, layout };
  return { spec, layout: clipLayoutToPolygon(layout, spec.polygon) };
}

function droppedPanels(before, after) {
  if (!before || before.overflow) return [];
  const kept = new Set((after && Array.isArray(after.panels) ? after.panels : []).map(panelKey));
  return (before.panels || []).filter((panel) => !kept.has(panelKey(panel)));
}

export function evaluateShapedWall(wall) {
  normalizeWallShape(wall);
  const spec = wallSpec(wall);
  const laid = layoutShapedWall(wall, wall.offsetX, wall.offsetY);
  wall.offsetX = laid.layout.offsetX;
  wall.offsetY = laid.layout.offsetY;
  const applied = applyShapedOpenings(laid.layout, wall, wall.openings || []);
  const openingArea = applied.openingAreaMm2 / 1_000_000;
  const placed = applied.layout;
  const excludedPanels = placed.overflow ? [] : droppedPanels(laid.layout, placed);
  const removed = applyRemovedPanels(placed, wall.removedPanels);
  return {
    wall,
    spec,
    widthMm: spec.widthMm,
    heightMm: spec.heightMm,
    area: Math.max(0, spec.areaM2 - openingArea),
    openingArea,
    layout: removed.layout,
    placedPanels: placed.overflow ? [] : placed.panels,
    excludedPanels,
    removedCount: removed.removedCount,
    sliver: applied.sliver,
    order: removed.layout.overflow ? 0 : panelsWithMargin(removed.layout.total),
    polygon: spec.polygon,
  };
}

export function shapeCopyFields(source) {
  const wall = source && typeof source === 'object' ? source : {};
  return {
    shape: normalizeShape(wall.shape),
    hLeftM: wall.hLeftM,
    hRightM: wall.hRightM,
    wBottomM: wall.wBottomM,
    wTopM: wall.wTopM,
    topOffsetM: wall.topOffsetM,
    topOffsetManual: wall.topOffsetManual === true,
    peakOffsetM: wall.peakOffsetM,
    peakOffsetManual: wall.peakOffsetManual === true,
  };
}

export function clipPathPoints(polygon) {
  return (Array.isArray(polygon) ? polygon : []).map(([x, y]) => `${x},${-y}`).join(' ');
}
