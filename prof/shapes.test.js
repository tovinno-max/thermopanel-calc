import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWall, outlineOf, panelsWithMargin } from '../v2/layout.js';
import { applyOpenings } from './openings.mjs';
import { hitPanel, panelKey, panelOutline, pointInPolygon } from './removed.mjs';
import { copyWall } from './duplicate.mjs';
import { cloneWalls } from './orders.mjs';
import {
  applyShapeFields,
  centeredPeakOffsetM,
  centeredTopOffsetM,
  clipLayoutToPolygon,
  evaluateShapedWall,
  layoutShapedWall,
  normalizeWallShape,
  pointInOrOnPolygon,
  shapeDimensionLabels,
  switchWallShape,
  wallPolygonMm,
  wallSpec,
} from './shapes.mjs';

function rectWall(overrides = {}) {
  return {
    id: 'wall-1',
    name: 'Стена 1',
    widthM: 10,
    heightM: 3,
    offsetX: -125,
    offsetY: 0,
    step: 10,
    openings: [],
    removedPanels: [],
    ...overrides,
  };
}

test('a rectangle keeps the old 10×3 layout, area and 5% order', () => {
  const wall = rectWall();
  const row = evaluateShapedWall(wall);
  const layout = layoutWall(10_000, 3000, -125, 0);
  assert.equal(row.spec.shape, 'rect');
  assert.equal(row.area, 30);
  assert.equal(row.layout.total, layout.total);
  assert.equal(row.layout.whole, layout.whole);
  assert.equal(row.layout.cut, layout.cut);
  assert.equal(row.order, panelsWithMargin(layout.total));
  assert.equal(row.layout.total, 60);
});

test('old saved walls without a shape field open as rectangles', () => {
  const saved = {
    id: 'legacy',
    name: 'Фасад',
    widthM: 8,
    heightM: 2.5,
    offsetX: -125,
    offsetY: 0,
    step: 10,
    openings: [],
    removedPanels: [],
  };
  const wall = applyShapeFields({ ...saved }, saved);
  assert.equal(wall.shape, 'rect');
  const row = evaluateShapedWall(wall);
  assert.equal(row.area, 20);
  assert.equal(row.layout.total, layoutWall(8000, 2500, -125, 0).total);
  const packed = cloneWalls([saved]);
  assert.equal(packed[0].shape, undefined);
  const opened = applyShapeFields({ ...packed[0] }, packed[0]);
  assert.equal(opened.shape, 'rect');
  assert.equal(evaluateShapedWall(opened).area, 20);
});

test('slope and trapezoid and gable areas follow the given formulas', () => {
  const slope = rectWall({ shape: 'slope', widthM: 10, hLeftM: 4, hRightM: 2, heightM: 4 });
  assert.equal(evaluateShapedWall(slope).area, 30);
  const trap = rectWall({
    shape: 'trapezoid',
    wBottomM: 10,
    wTopM: 6,
    heightM: 3,
    topOffsetManual: false,
  });
  normalizeWallShape(trap);
  assert.equal(trap.topOffsetM, 2);
  assert.equal(evaluateShapedWall(trap).area, 24);
  const gable = rectWall({ shape: 'gable', widthM: 8, heightM: 3, peakOffsetManual: false });
  normalizeWallShape(gable);
  assert.equal(gable.peakOffsetM, 4);
  assert.equal(evaluateShapedWall(gable).area, 12);
});

test('openings and removed panels stay in the area and panel counts', () => {
  const cutout = { id: 'cut-1', kind: 'cut', widthMm: 1200, heightMm: 1400, xMm: 2000, yMm: 400 };
  const slope = rectWall({
    shape: 'slope',
    widthM: 10,
    hLeftM: 4,
    hRightM: 2,
    heightM: 4,
    openings: [cutout],
  });
  const withHole = evaluateShapedWall(slope);
  assert.equal(withHole.openingArea, 1.68);
  assert.equal(withHole.area, 30 - 1.68);
  const key = panelKey(withHole.placedPanels[0]);
  slope.removedPanels = [key];
  const removed = evaluateShapedWall(slope);
  assert.equal(removed.area, 30 - 1.68);
  assert.equal(removed.removedCount, 1);
  assert.equal(removed.layout.total, withHole.layout.total - 1);

  const rect = rectWall({ openings: [cutout] });
  const rectRow = evaluateShapedWall(rect);
  const applied = applyOpenings(layoutWall(10_000, 3000, -125, 0), 10_000, 3000, [cutout]);
  assert.equal(rectRow.layout.total, applied.layout.total);
  rect.removedPanels = [panelKey(rectRow.placedPanels.find((panel) => !panel.cut))];
  const rectRemoved = evaluateShapedWall(rect);
  assert.equal(rectRemoved.area, rectRow.area);
  assert.equal(rectRemoved.layout.total, rectRow.layout.total - 1);
});

test('slope clipping drops panels outside the outline and marks crossed panels cut', () => {
  for (const [hLeftM, hRightM] of [[4, 2], [2, 4]]) {
    const wall = rectWall({ shape: 'slope', widthM: 10, hLeftM, hRightM, heightM: Math.max(hLeftM, hRightM) });
    const spec = wallSpec(wall);
    const raw = layoutWall(spec.widthMm, spec.heightMm, -125, 0);
    const clipped = clipLayoutToPolygon(raw, spec.polygon);
    const laid = layoutShapedWall(wall, -125, 0);
    assert.equal(laid.layout.total, clipped.total);
    assert.ok(clipped.total < raw.total, `${hLeftM}>${hRightM} should drop panels`);
    assert.ok(clipped.cut > 0);
    assert.ok(clipped.whole > 0);
    assert.equal(clipped.whole + clipped.cut, clipped.total);
    const high = Math.max(hLeftM, hRightM) * 1000;
    const outside = raw.panels.filter((panel) => !clipped.panels.some((item) => item.row === panel.row && item.column === panel.column));
    assert.ok(outside.length > 0);
    const lowSide = hLeftM > hRightM ? 9000 : 200;
    const lowHeight = Math.min(hLeftM, hRightM) * 1000;
    const topCorner = raw.panels.find((panel) => (
      panel.x < lowSide && panel.x + 1000 > lowSide && panel.y >= lowHeight
    ));
    assert.ok(topCorner, `${hLeftM}/${hRightM} needs a panel above the low side`);
    assert.equal(clipped.panels.some((panel) => panel.row === topCorner.row && panel.column === topCorner.column), false);
    assert.ok(high > 0);
  }
});

test('symmetric and asymmetric trapezoids clip the layout to the outline', () => {
  const symmetric = rectWall({
    shape: 'trapezoid',
    wBottomM: 10,
    wTopM: 6,
    heightM: 3,
    topOffsetManual: false,
  });
  const asym = rectWall({
    shape: 'trapezoid',
    wBottomM: 10,
    wTopM: 6,
    heightM: 3,
    topOffsetM: 0.4,
    topOffsetManual: true,
  });
  for (const wall of [symmetric, asym]) {
    normalizeWallShape(wall);
    const spec = wallSpec(wall);
    const raw = layoutWall(spec.widthMm, spec.heightMm, -125, 0);
    const clipped = layoutShapedWall(wall, -125, 0).layout;
    assert.ok(clipped.total <= raw.total);
    assert.ok(clipped.cut > 0);
    assert.equal(clipped.whole + clipped.cut, clipped.total);
    const polygon = wallPolygonMm(wall);
    assert.ok(polygon.length >= 3);
  }
  assert.equal(centeredTopOffsetM(10, 6), 2);
  const triangle = rectWall({
    shape: 'trapezoid',
    wBottomM: 8,
    wTopM: 0,
    heightM: 3,
    topOffsetManual: false,
  });
  normalizeWallShape(triangle);
  assert.equal(triangle.topOffsetM, 4);
  assert.equal(wallPolygonMm(triangle).length, 3);
  assert.equal(evaluateShapedWall(triangle).area, 12);
  const flat = rectWall({
    shape: 'trapezoid',
    wBottomM: 8,
    wTopM: 8,
    heightM: 3,
    topOffsetManual: false,
  });
  normalizeWallShape(flat);
  assert.equal(flat.topOffsetM, 0);
  assert.equal(evaluateShapedWall(flat).area, 24);
});

test('gable clipping works for a centred peak and a shifted peak', () => {
  const centred = rectWall({ shape: 'gable', widthM: 8, heightM: 3, peakOffsetManual: false });
  const shifted = rectWall({
    shape: 'gable',
    widthM: 8,
    heightM: 3,
    peakOffsetM: 1.5,
    peakOffsetManual: true,
  });
  for (const wall of [centred, shifted]) {
    normalizeWallShape(wall);
    const spec = wallSpec(wall);
    const raw = layoutWall(spec.widthMm, spec.heightMm, -125, 0);
    const clipped = layoutShapedWall(wall, -125, 0).layout;
    assert.ok(clipped.total < raw.total);
    assert.ok(clipped.cut > 0);
    assert.equal(evaluateShapedWall(wall).area, 12);
    assert.equal(wallPolygonMm(wall).length, 3);
  }
  assert.equal(centeredPeakOffsetM(8), 4);
  shifted.widthM = 10;
  normalizeWallShape(shifted);
  assert.equal(shifted.peakOffsetM, 1.5);
  const recentre = rectWall({ shape: 'gable', widthM: 8, heightM: 3, peakOffsetManual: false });
  recentre.widthM = 10;
  normalizeWallShape(recentre);
  assert.equal(recentre.peakOffsetM, 5);
});

test('duplicating a wall copies the shape and its sizes', () => {
  const wall = rectWall({
    shape: 'trapezoid',
    wBottomM: 9,
    wTopM: 5,
    heightM: 3.2,
    topOffsetM: 1.1,
    topOffsetManual: true,
    openings: [{ id: 'cut-1', kind: 'cut', widthMm: 800, heightMm: 600, xMm: 400, yMm: 200 }],
    removedPanels: ['0:1'],
  });
  let n = 0;
  const copy = copyWall(wall, () => `id-${++n}`);
  assert.equal(copy.shape, 'trapezoid');
  assert.equal(copy.wBottomM, 9);
  assert.equal(copy.wTopM, 5);
  assert.equal(copy.heightM, 3.2);
  assert.equal(copy.topOffsetM, 1.1);
  assert.equal(copy.topOffsetManual, true);
  copy.wTopM = 4;
  assert.equal(wall.wTopM, 5);

  const gable = copyWall(rectWall({
    shape: 'gable',
    widthM: 7,
    heightM: 2.8,
    peakOffsetM: 2,
    peakOffsetManual: true,
  }), () => `g-${++n}`);
  assert.equal(gable.shape, 'gable');
  assert.equal(gable.peakOffsetM, 2);
  assert.equal(gable.peakOffsetManual, true);

  const slope = copyWall(rectWall({
    shape: 'slope',
    widthM: 6,
    hLeftM: 3.5,
    hRightM: 1.5,
    heightM: 3.5,
  }), () => `s-${++n}`);
  assert.equal(slope.shape, 'slope');
  assert.equal(slope.hLeftM, 3.5);
  assert.equal(slope.hRightM, 1.5);
});

test('saving and loading keeps slope, trapezoid and gable fields', () => {
  const walls = [
    rectWall({ shape: 'slope', widthM: 10, hLeftM: 4, hRightM: 2.2, heightM: 4 }),
    rectWall({
      id: 'wall-2',
      shape: 'trapezoid',
      wBottomM: 9,
      wTopM: 5,
      heightM: 3,
      topOffsetM: 1,
      topOffsetManual: true,
    }),
    rectWall({
      id: 'wall-3',
      shape: 'gable',
      widthM: 8,
      heightM: 3,
      peakOffsetM: 2.5,
      peakOffsetManual: true,
    }),
  ];
  const packed = cloneWalls(walls);
  const loaded = packed.map((item) => applyShapeFields({ ...item }, item));
  assert.equal(loaded[0].shape, 'slope');
  assert.equal(loaded[0].hLeftM, 4);
  assert.equal(loaded[0].hRightM, 2.2);
  assert.equal(evaluateShapedWall(loaded[0]).area, 10 * (4 + 2.2) / 2);
  assert.equal(loaded[1].shape, 'trapezoid');
  assert.equal(loaded[1].topOffsetM, 1);
  assert.equal(loaded[1].topOffsetManual, true);
  assert.equal(evaluateShapedWall(loaded[1]).area, (9 + 5) * 3 / 2);
  assert.equal(loaded[2].shape, 'gable');
  assert.equal(loaded[2].peakOffsetM, 2.5);
  assert.equal(evaluateShapedWall(loaded[2]).area, 12);
});

test('a panel swallowed by a cutout stays out of the count and is listed for drawing', () => {
  const covered = { id: 'cover', kind: 'cut', widthMm: 1100, heightMm: 700, xMm: 2080, yMm: 560 };
  const wall = rectWall({ openings: [covered] });
  const row = evaluateShapedWall(wall);
  const applied = applyOpenings(layoutWall(10_000, 3000, -125, 0), 10_000, 3000, [covered]);
  assert.equal(row.layout.total, applied.layout.total);
  assert.equal(row.excludedPanels.length, 1);
  assert.equal(row.excludedPanels[0].x, 2125);
  assert.equal(row.excludedPanels[0].y, 600);
  assert.equal(row.layout.panels.some((panel) => panel.x === 2125 && panel.y === 600), false);
  assert.equal(row.order, panelsWithMargin(row.layout.total));
});

test('removed and swallowed panels stay out of the 5% order on a slope', () => {
  const covered = { id: 'cover', kind: 'cut', widthMm: 1100, heightMm: 700, xMm: 2080, yMm: 560 };
  const wall = rectWall({
    shape: 'slope',
    widthM: 10,
    hLeftM: 4,
    hRightM: 2,
    heightM: 4,
    openings: [covered],
  });
  const withHole = evaluateShapedWall(wall);
  assert.ok(withHole.excludedPanels.length >= 1);
  const kept = withHole.placedPanels.find((panel) => !panel.cut);
  wall.removedPanels = [panelKey(kept)];
  const removed = evaluateShapedWall(wall);
  assert.equal(removed.layout.total, withHole.layout.total - 1);
  assert.equal(removed.removedCount, 1);
  assert.equal(removed.order, panelsWithMargin(removed.layout.total));
  assert.equal(removed.excludedPanels.length, withHole.excludedPanels.length);
});

test('shape size labels sit outside the full panel overhang', () => {
  const slope = rectWall({ shape: 'slope', widthM: 10, hLeftM: 4, hRightM: 2, heightM: 4 });
  const labels = shapeDimensionLabels(slope);
  assert.ok(labels.some((label) => label.x <= -1000));
  assert.ok(labels.some((label) => label.x >= 10_000 + 1000));
  assert.ok(labels.some((label) => label.y <= -600));
  const gable = rectWall({ shape: 'gable', widthM: 8, heightM: 3, peakOffsetManual: false });
  const gableLabels = shapeDimensionLabels(gable);
  assert.ok(gableLabels.some((label) => label.y >= 3000 + 600));
});

test('a tap on the overhanging part of a slope panel still hits that panel', () => {
  const wall = rectWall({ shape: 'slope', widthM: 10, hLeftM: 4, hRightM: 2, heightM: 4 });
  const row = evaluateShapedWall(wall);
  const polygon = row.polygon;
  let found = null;
  for (const panel of row.placedPanels) {
    const outline = panelOutline(panel);
    const box = {
      minX: Math.min(...outline.map((point) => point[0])),
      maxX: Math.max(...outline.map((point) => point[0])),
      minY: Math.min(...outline.map((point) => point[1])),
      maxY: Math.max(...outline.map((point) => point[1])),
    };
    for (let y = box.minY + 4; y <= box.maxY - 4 && !found; y += 10) {
      for (let x = box.minX + 4; x <= box.maxX - 4; x += 10) {
        if (!pointInOrOnPolygon(x, y, polygon) && pointInPolygon(x, y, outline)) {
          found = { panel, x, y };
          break;
        }
      }
    }
    if (found) break;
  }
  assert.ok(found, 'slope needs a panel that sticks out past the red contour');
  assert.equal(
    panelKey(hitPanel(row.placedPanels, found.x, found.y, row.widthMm, row.heightMm, [])),
    panelKey(found.panel),
  );
  assert.ok(outlineOf(found.panel.orientation).length >= 3);
});

test('switching to rectangle keeps a usable width and height', () => {
  const wall = rectWall({ shape: 'slope', widthM: 10, hLeftM: 4, hRightM: 2, heightM: 4 });
  switchWallShape(wall, 'rect');
  assert.equal(wall.shape, 'rect');
  assert.equal(wall.widthM, 10);
  assert.equal(wall.heightM, 4);
  switchWallShape(wall, 'gable');
  assert.equal(wall.peakOffsetM, 5);
});
