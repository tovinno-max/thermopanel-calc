import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWall, panelsWithMargin } from '../v2/layout.js';
import { applyOpenings, clampOpeningMm, openingIssues, placeOpening, sanitizeOpening, WINDOW_PRESET, DOOR_PRESET } from './openings.mjs';

const windowOpening = { id: 'w', kind: 'window', widthMm: 1200, heightMm: 1400, xMm: 2000, yMm: 900 };
const doorOpening = { id: 'd', kind: 'door', widthMm: 900, heightMm: 2100, xMm: 6000, yMm: 0 };

test('10×3 at −125/0 without openings stays 60 panels and 63 to order', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  assert.equal(layout.total, 60);
  assert.equal(panelsWithMargin(layout.total), 63);
  const applied = applyOpenings(layout, 10_000, 3000, []);
  assert.equal(applied.layout.total, 60);
  assert.equal(applied.excluded, 0);
});

test('the example window and door cut panels but do not swallow one whole', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const applied = applyOpenings(layout, 10_000, 3000, [windowOpening, doorOpening]);
  assert.equal(applied.excluded, 0);
  assert.equal(applied.sliver, 2);
  assert.equal(applied.layout.whole, 34);
  assert.equal(applied.layout.cut, 26);
  assert.equal(applied.layout.total, 60);
  assert.equal(panelsWithMargin(applied.layout.total), 63);
  assert.equal(applied.openingAreaMm2, 1200 * 1400 + 900 * 2100);
  assert.ok(applied.layout.panels.filter((panel) => panel.sliver).every((panel) => panel.cut === false));
});

test('a panel whose courses lie fully inside an opening is not counted', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const covered = { id: 'cover', kind: 'window', widthMm: 1100, heightMm: 700, xMm: 2080, yMm: 560 };
  const applied = applyOpenings(layout, 10_000, 3000, [covered]);
  assert.equal(applied.excluded, 1);
  assert.equal(applied.layout.total, layout.total - 1);
  assert.equal(applied.layout.panels.some((panel) => panel.x === 2125 && panel.y === 600), false);
});

test('an opening outside the wall, a negative size, or an overlap does not change the count', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const outside = { id: 'out', kind: 'window', widthMm: 1200, heightMm: 1400, xMm: 9500, yMm: 900 };
  const negative = { id: 'bad', kind: 'door', widthMm: -10, heightMm: 2100, xMm: 1000, yMm: 0 };
  const zero = { id: 'zero', kind: 'window', widthMm: 0, heightMm: 1400, xMm: 1000, yMm: 900 };
  const a = { id: 'a', kind: 'window', widthMm: 1000, heightMm: 1000, xMm: 1000, yMm: 500 };
  const b = { id: 'b', kind: 'window', widthMm: 1000, heightMm: 1000, xMm: 1500, yMm: 800 };
  for (const openings of [[outside], [negative], [zero], [a, b]]) {
    const applied = applyOpenings(layout, 10_000, 3000, openings);
    assert.equal(applied.layout.total, layout.total);
    assert.equal(applied.openingAreaMm2, 0);
  }
  const issues = openingIssues([outside, negative, zero, a, b], 10_000, 3000);
  assert.match(issues.get('out'), /за стену/);
  assert.match(issues.get('bad'), /больше нуля/);
  assert.match(issues.get('zero'), /больше нуля/);
  assert.match(issues.get('a'), /накладывается/);
  assert.match(issues.get('b'), /накладывается/);
});

test('a new window looks for a free spot and a door starts at the floor', () => {
  const windowPlaced = placeOpening(WINDOW_PRESET, [], 10_000, 3000);
  assert.equal(windowPlaced.yMm, 900);
  assert.equal(windowPlaced.widthMm, 1200);
  assert.ok(windowPlaced.xMm >= 0);
  const door = placeOpening(DOOR_PRESET, [windowPlaced], 10_000, 3000);
  assert.equal(door.yMm, 0);
  assert.equal(door.heightMm, 2100);
  const issues = openingIssues(
    [{ id: 'w', ...windowPlaced }, { id: 'd', ...door }],
    10_000,
    3000,
  );
  assert.equal(issues.size, 0);
});

test('invalid cutout sizes and positions stay finite and cannot explode the layout', () => {
  assert.equal(clampOpeningMm(-10), 0);
  assert.equal(clampOpeningMm(Number.NaN), 0);
  assert.equal(clampOpeningMm(Number.POSITIVE_INFINITY), 0);
  assert.equal(clampOpeningMm(1e20), 200_000);
  assert.equal(clampOpeningMm(-1e20, { signed: true }), -200_000);
  const cleaned = sanitizeOpening({
    id: 'huge',
    kind: 'cut',
    widthMm: 1e20,
    heightMm: Number.NaN,
    xMm: -1e20,
    yMm: Number.POSITIVE_INFINITY,
  });
  assert.deepEqual(
    { widthMm: cleaned.widthMm, heightMm: cleaned.heightMm, xMm: cleaned.xMm, yMm: cleaned.yMm },
    { widthMm: 200_000, heightMm: 0, xMm: -200_000, yMm: 0 },
  );
  const layout = layoutWall(10_000, 3000, -125, 0);
  const applied = applyOpenings(layout, 10_000, 3000, [{
    id: 'boom',
    kind: 'window',
    widthMm: 1e20,
    heightMm: 1e20,
    xMm: 0,
    yMm: 0,
  }]);
  assert.equal(applied.layout.total, layout.total);
  assert.equal(applied.openingAreaMm2, 0);
  assert.ok(applied.layout.total >= 0);
});
