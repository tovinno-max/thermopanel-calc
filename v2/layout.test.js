import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PERIOD_X_MM,
  PERIOD_Y_MM,
  layoutWall,
  metersToMm,
  offsetBounds,
  panelsWithMargin,
  wrapOffset,
} from './layout.js';

function wall(widthM, heightM, offsetX = 0, offsetY = 0) {
  return layoutWall(metersToMm(widthM), metersToMm(heightM), offsetX, offsetY);
}

function signature(result) {
  return result.panels.map((panel) =>
    [panel.column, panel.row, panel.x, panel.y, panel.orientation, panel.cut].join(':'),
  );
}

test('10×3 m at zero offset matches the v1 layout count', () => {
  const result = wall(10, 3);
  assert.equal(result.overflow, false);
  assert.equal(result.whole, 53);
  assert.equal(result.cut, 7);
  assert.equal(result.total, 60);
  assert.equal(panelsWithMargin(result.total), 63);
  assert.deepEqual(
    result.panels.find((panel) => panel.column === 0 && panel.row === 0),
    {
      column: 0,
      row: 0,
      x: 0,
      y: 0,
      orientation: 'A',
      cut: false,
      cutLeft: 0,
      cutRight: 0,
      cutTop: 0,
      cutBottom: 0,
      remainW: 1000,
      remainH: 600,
    },
  );
  assert.equal(
    result.panels.find((panel) => panel.column === 1 && panel.row === 0)?.orientation,
    'B',
  );
  const left = result.panels.find((panel) => panel.column === -1 && panel.row === 1);
  assert.ok(left);
  assert.equal(left.x, -375);
  assert.equal(left.y, 600);
  assert.equal(left.orientation, 'B');
  assert.equal(left.cut, true);
  assert.equal(left.cutLeft, 375);
  assert.equal(left.remainW, 625);
  assert.equal(left.remainH, 600);
  const right = result.panels.find((panel) => panel.column === 11 && panel.row === 0);
  assert.ok(right);
  assert.equal(right.x, 9625);
  assert.equal(right.cutRight, 625);
  assert.equal(right.remainW, 375);
  const oddRight = result.panels.find((panel) => panel.column === 10 && panel.row === 1);
  assert.ok(oddRight);
  assert.equal(oddRight.x, 9250);
  assert.equal(oddRight.cutRight, 250);
  assert.equal(oddRight.remainW, 750);
  assert.equal(result.panels.some((panel) => panel.row === 0 && panel.column < 0), false);
});

test('6×3 m at zero offset matches the v1 layout count', () => {
  const result = wall(6, 3);
  assert.equal(result.whole, 30);
  assert.equal(result.cut, 7);
  assert.equal(result.total, 37);
  assert.equal(panelsWithMargin(result.total), 39);
});

test('both example walls order 102 panels with a 5% margin', () => {
  const first = wall(10, 3).total;
  const second = wall(6, 3).total;
  assert.equal(first + second, 97);
  assert.equal(panelsWithMargin(first) + panelsWithMargin(second), 102);
  assert.equal(panelsWithMargin(first + second), 102);
});

test('a cut panel is still one panel, and every flag matches the rectangle', () => {
  const result = wall(10, 3);
  for (const panel of result.panels) {
    const outside = panel.x < 0 || panel.y < 0 || panel.x + 1000 > 10_000 || panel.y + 600 > 3000;
    assert.equal(panel.cut, outside);
    assert.ok(panel.remainW > 0 && panel.remainH > 0);
    assert.equal(panel.remainW + panel.cutLeft + panel.cutRight, 1000);
    assert.equal(panel.remainH + panel.cutBottom + panel.cutTop, 600);
  }
});

test('a 10×2.8 m wall cuts the top row by 200 mm and the bottom stays flush', () => {
  const result = wall(10, 2.8);
  expectTop(result);
});

function expectTop(result) {
  assert.equal(result.offsetY, 0);
  const tops = result.panels.filter((panel) => panel.cutTop > 0);
  const bottoms = result.panels.filter((panel) => panel.cutBottom > 0);
  assert.ok(tops.length > 0);
  assert.ok(tops.every((panel) => panel.cutTop === 200 && panel.remainH === 400));
  assert.equal(bottoms.length, 0);
}

test('shifting the 10×2.8 m wall up by 200 mm cuts both the top and the bottom', () => {
  const result = wall(10, 2.8, 0, 200);
  assert.equal(result.offsetY, 200);
  assert.ok(result.panels.some((panel) => panel.cutTop === 400 && panel.remainH === 200));
  assert.ok(result.panels.some((panel) => panel.cutBottom === 400 && panel.remainH === 200));
});

test('shifting 140 mm horizontally adds the new left offcut on even rows', () => {
  const result = wall(10, 3, 140, 0);
  assert.equal(result.offsetX, 140);
  assert.equal(result.offsetY, 0);
  assert.equal(result.whole, 53);
  assert.equal(result.cut, 10);
  assert.equal(result.total, 63);
  assert.equal(panelsWithMargin(result.total), 67);
  const corner = result.panels.find((panel) => panel.row === 0 && panel.column === -1);
  assert.ok(corner);
  assert.equal(corner.x, -735);
  assert.equal(corner.cutLeft, 735);
  assert.equal(corner.remainW, 265);
});

test('offset folds into one pattern period without changing the picture', () => {
  const boundsX = offsetBounds(PERIOD_X_MM);
  const boundsY = offsetBounds(PERIOD_Y_MM);
  assert.deepEqual(boundsX, { min: -437, max: 437 });
  assert.deepEqual(boundsY, { min: -599, max: 600 });
  assert.deepEqual(wrapOffset(875, 1200), { x: 0, y: 0 });
  assert.deepEqual(wrapOffset(438, 601), { x: -437, y: -599 });
  assert.deepEqual(wrapOffset(-438, -600), { x: 437, y: 600 });
  assert.deepEqual(wrapOffset(140.4, -0.4), { x: 140, y: 0 });
  assert.deepEqual(
    signature(wall(10, 3, 875, 1200)),
    signature(wall(10, 3, 0, 0)),
  );
  assert.deepEqual(
    signature(wall(10, 3, 140 + 875 * 3, 40 - 1200 * 2)),
    signature(wall(10, 3, 140, 40)),
  );
  for (const value of [-1000, -437, 0, 437, 874, 900]) {
    const wrapped = wrapOffset(value, value);
    assert.ok(wrapped.x >= boundsX.min && wrapped.x <= boundsX.max);
    assert.ok(wrapped.y >= boundsY.min && wrapped.y <= boundsY.max);
  }
});

test('odd rows keep the 500 mm running-bond shift, including below the wall', () => {
  const result = wall(10, 3, 0, 500);
  const shifted = result.panels.find((panel) => panel.row === -1 && panel.column === 0);
  assert.ok(shifted);
  assert.equal(shifted.x, 500);
  assert.equal(shifted.y, -100);
  assert.equal(shifted.orientation, 'A');
  assert.equal(shifted.cutBottom, 100);
  assert.equal(shifted.remainH, 500);
});

test('empty and oversized walls do not invent panels', () => {
  assert.equal(wall(0, 3).total, 0);
  assert.equal(wall(10, 0).total, 0);
  assert.equal(layoutWall(-5, 3000, 0, 0).total, 0);
  const overflow = layoutWall(100_000, 100_000, 0, 0);
  assert.equal(overflow.overflow, true);
  assert.equal(overflow.total, 0);
  assert.equal(panelsWithMargin(0), 0);
});
