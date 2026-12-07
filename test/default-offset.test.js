import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { layoutWall, panelsWithMargin } from '../v2/layout.js';
import { planAnnotations } from './labels.mjs';

const TOOTH = 125;
const DEFAULT_X = -TOOTH;
const DEFAULT_Y = 0;

test('the root page starts with teeth outside and ignores an unversioned shift', () => {
  const app = readFileSync(new URL('../v2/app.js', import.meta.url), 'utf8');
  assert.match(app, /const DEFAULT_OFFSET_X = -125;/);
  assert.match(app, /const DEFAULT_OFFSET_Y = 0;/);
  assert.match(app, /const STORAGE_VERSION = 2;/);
  assert.match(app, /version: STORAGE_VERSION/);
  assert.match(app, /parsed\.version === STORAGE_VERSION/);
  assert.equal(app.match(/offsetX: DEFAULT_OFFSET_X/g)?.length, 3);
  assert.match(app, /wall\.offsetX = DEFAULT_OFFSET_X/);
  assert.doesNotMatch(app, /offsetX: 0/);
  assert.doesNotMatch(app, /wall\.offsetX = 0/);
});

test('the trial default puts the short-course edge on the left and the teeth outside', () => {
  const wide = layoutWall(10_000, 3000, DEFAULT_X, DEFAULT_Y);
  const narrow = layoutWall(6000, 3000, DEFAULT_X, DEFAULT_Y);
  assert.equal(wide.offsetX, -125);
  assert.equal(wide.offsetY, 0);
  assert.deepEqual(counts(wide), { whole: 50, cut: 10, total: 60, order: 63 });
  assert.deepEqual(counts(narrow), { whole: 27, cut: 10, total: 37, order: 39 });
  assert.equal(wide.total + narrow.total, 97);
  assert.equal(panelsWithMargin(wide.total) + panelsWithMargin(narrow.total), 102);

  const beforeWide = layoutWall(10_000, 3000, 0, 0);
  const beforeNarrow = layoutWall(6000, 3000, 0, 0);
  assert.deepEqual(counts(beforeWide), { whole: 53, cut: 10, total: 63, order: 67 });
  assert.deepEqual(counts(beforeNarrow), { whole: 30, cut: 10, total: 40, order: 42 });
  assert.equal(beforeWide.total + beforeNarrow.total, 103);
  assert.equal(panelsWithMargin(beforeWide.total) + panelsWithMargin(beforeNarrow.total), 109);

  for (const layout of [wide, narrow]) {
    const rows = group(layout.panels);
    for (const row of rows) {
      const left = row.reduce((best, panel) => (panel.x < best.x ? panel : best));
      const even = row[0].row % 2 === 0;
      assert.equal(left.x, even ? -125 : -500);
      assert.ok(left.x < 0);
      if (even) assert.equal(left.x + TOOTH, 0);
      else assert.ok(left.x + TOOTH < 0);
      assert.ok(row.every((panel) => panel.x !== left.x - 875));
      for (let index = 1; index < row.length; index += 1) {
        assert.equal(row[index].x - row[index - 1].x, 875);
        assert.notEqual(row[index].orientation, row[index - 1].orientation);
      }
    }
    assert.equal(layout.panels.some((panel) => panel.remainW < TOOTH), false);
    assert.equal(layout.panels.some((panel) => panel.y < 0 || panel.y + 600 > 3000), false);
  }
});

test('a manual shift still moves the trial grid, and the +140 count stays', () => {
  const nudged = layoutWall(10_000, 3000, DEFAULT_X + 10, 0);
  assert.equal(nudged.offsetX, -115);
  assert.notEqual(nudged.panels[0].x, layoutWall(10_000, 3000, DEFAULT_X, 0).panels[0].x);
  const shifted = layoutWall(10_000, 3000, 140, 0);
  assert.equal(shifted.total, 63);
  assert.equal(panelsWithMargin(shifted.total), 67);
});

test('the 11 mm tooth panels of shift −114/+496 are not in the trial default', () => {
  const reviewed = layoutWall(10_000, 3000, -114, 496);
  const slivers = reviewed.panels.filter((panel) => panel.x === -989);
  assert.equal(slivers.length, 3);
  assert.ok(slivers.every((panel) => panel.remainW === 11 && panel.orientation === 'B'));
  assert.deepEqual(counts(reviewed), { whole: 40, cut: 35, total: 75, order: 79 });

  const aligned = layoutWall(10_000, 3000, DEFAULT_X, DEFAULT_Y);
  assert.equal(aligned.panels.some((panel) => panel.remainW < TOOTH), false);
  assert.equal(aligned.panels.some((panel) => panel.x === -989), false);
});

test('the right edge can still clip a tooth on other widths, and a very small wall does not add a second sheet', () => {
  for (const width of [1000, 2000, 4000, 6000, 8000, 10_000]) {
    const layout = layoutWall(width, 3000, DEFAULT_X, DEFAULT_Y);
    assert.equal(
      layout.panels.some((panel) => panel.remainW > 0 && panel.remainW < TOOTH),
      false,
      String(width),
    );
  }
  const clip = layoutWall(376, 3000, DEFAULT_X, DEFAULT_Y);
  const tooth = clip.panels.find((panel) => panel.remainW === 1 && panel.x === 375);
  assert.ok(tooth);

  const tiny = layoutWall(100, 3000, DEFAULT_X, DEFAULT_Y);
  assert.ok(tiny.total > 0);
  assert.ok(tiny.panels.every((panel) => panel.remainW === 100));
  assert.equal(tiny.panels.some((panel) => panel.x < -500), false);

  const short = layoutWall(10_000, 2800, DEFAULT_X, DEFAULT_Y);
  assert.ok(short.panels.some((panel) => panel.cutTop > 0));
  assert.equal(short.panels.some((panel) => panel.cutBottom > 0), false);
  assert.equal(short.panels.some((panel) => panel.remainW > 0 && panel.remainW < TOOTH), false);
});

test('the new default still dimensions each edge to the joint line', () => {
  const layout = layoutWall(10_000, 3000, DEFAULT_X, DEFAULT_Y);
  const plan = planAnnotations({
    panels: layout.panels,
    widthMm: 10_000,
    heightMm: 3000,
    mmPerPx: 1000 / 92,
  });
  const left = plan.dimensions.filter((dim) => dim.side === 'left').map((dim) => dim.value);
  const right = plan.dimensions.filter((dim) => dim.side === 'right').map((dim) => dim.value);
  assert.deepEqual(left, [875, 500, 875, 500, 875]);
  assert.deepEqual(right, [375, 750, 375, 750, 375]);
  assert.equal(plan.dimensions.some((dim) => dim.axis === 'y'), false);
});

function counts(layout) {
  return {
    whole: layout.whole,
    cut: layout.cut,
    total: layout.total,
    order: panelsWithMargin(layout.total),
  };
}

function group(panels) {
  const rows = new Map();
  for (const panel of panels) {
    if (!rows.has(panel.row)) rows.set(panel.row, []);
    rows.get(panel.row).push(panel);
  }
  return [...rows.values()].map((row) => row.sort((a, b) => a.x - b.x));
}
