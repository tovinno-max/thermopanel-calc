import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWall, panelsWithMargin } from '../v2/layout.js';
import { applyOpenings } from './openings.mjs';
import {
  applyRemovedPanels,
  clearedOutlines,
  hitPanel,
  panelKey,
  pointInPolygon,
  toggleRemovedPanel,
} from './removed.mjs';
import { profPageAppSource, profPageIndexSource, profPageOpeningsSource } from './page.mjs';
import { shouldToggleDeletedPanel } from './gesture.mjs';
import { profAppSource } from './patch.mjs';

test('deleting a whole panel and a cut panel recounts the wall and the 5% order', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  assert.equal(layout.total, 60);
  const whole = layout.panels.find((panel) => !panel.cut);
  const cut = layout.panels.find((panel) => panel.cut);
  const afterWhole = applyRemovedPanels(layout, [panelKey(whole)]);
  assert.equal(afterWhole.layout.total, 59);
  assert.equal(afterWhole.layout.whole, layout.whole - 1);
  assert.equal(panelsWithMargin(afterWhole.layout.total), 62);
  const afterBoth = applyRemovedPanels(layout, [panelKey(whole), panelKey(cut)]);
  assert.equal(afterBoth.layout.total, 58);
  assert.equal(afterBoth.layout.cut, layout.cut - 1);
  assert.equal(panelsWithMargin(afterBoth.layout.total), 61);
  const restored = applyRemovedPanels(layout, toggleRemovedPanel([panelKey(whole), panelKey(cut)], panelKey(whole)));
  assert.equal(restored.removedCount, 1);
  assert.equal(applyRemovedPanels(layout, []).layout.total, 60);
});

test('a panel already swallowed by a cutout does not change the removed count', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const covered = { id: 'cover', kind: 'window', widthMm: 1100, heightMm: 700, xMm: 2080, yMm: 560 };
  const applied = applyOpenings(layout, 10_000, 3000, [covered]);
  const swallowed = layout.panels.find((panel) => panel.x === 2125 && panel.y === 600);
  const visible = applied.layout.panels.find((panel) => panel.cut);
  const removed = applyRemovedPanels(applied.layout, [panelKey(visible), panelKey(swallowed)]);
  assert.equal(removed.removedCount, 1);
  assert.equal(removed.layout.total, applied.layout.total - 1);
  assert.equal(applyRemovedPanels(applied.layout, [panelKey(swallowed)]).removedCount, 0);
});

test('two neighbouring removed panels become one outline with no shared seam', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const left = layout.panels.find((panel) => panel.row === 0 && panel.column === 0);
  const right = layout.panels.find((panel) => panel.row === 0 && panel.column === 1);
  const outlines = clearedOutlines([left, right], 10_000, 3000);
  assert.equal(outlines.length, 1);
  assert.equal(pointInPolygon(left.x + 400, left.y + 200, outlines[0]), true);
  assert.equal(pointInPolygon(right.x + 200, right.y + 200, outlines[0]), true);
});

test('a tap on a panel hits that panel, and a tap inside a cutout hits none', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const panel = layout.panels.find((item) => !item.cut && item.row === 1 && item.column === 2);
  assert.equal(panelKey(hitPanel(layout.panels, panel.x + 400, panel.y + 300, 10_000, 3000, [])), panelKey(panel));
  const cutout = { id: 'w', kind: 'window', widthMm: 1200, heightMm: 1400, xMm: 2000, yMm: 900 };
  assert.equal(hitPanel(layout.panels, 2600, 1600, 10_000, 3000, [cutout]), null);
});

test('the published prof page stores removals and calls openings cutouts', () => {
  const app = profPageAppSource();
  const legacy = profAppSource();
  assert.match(app, /thermopanel-calc-prof/);
  assert.doesNotMatch(app, /thermopanel-calc-color/);
  assert.doesNotMatch(app, /thermopanel-calc-v2/);
  assert.match(app, /removedPanels: parseRemovedPanels/);
  assert.match(app, /wall\.removedPanels = \[\]/);
  assert.match(app, /drawClearedPanels\(svg, row\);\n  for \(const panel of layout\.panels\)/);
  assert.match(app, /fill: '#efefef'/);
  assert.match(app, /Удалить панели/);
  assert.match(app, /Вернуть панели/);
  assert.match(app, /Убрано вручную/);
  assert.match(app, /Добавить вырез/);
  assert.match(app, /Вырезов нет\./);
  assert.match(app, /Удалить вырез/);
  assert.match(app, /Площадь вырезов/);
  assert.match(app, /item\.type/);
  assert.doesNotMatch(app, /\+ Окно|\+ Дверь|Проём|проём/);
  assert.match(profPageIndexSource(), /Вырезы вычитаются из площади/);
  assert.match(profPageOpeningsSource(), /Вырез выходит за стену/);
  assert.match(profPageOpeningsSource(), /const name = 'Вырез'/);
  assert.match(legacy, /\+ Окно/);
  assert.match(legacy, /thermopanel-calc-prof/);
  assert.match(app, /shouldToggleDeletedPanel/);
  assert.match(app, /behavior: 'instant'/);
  assert.doesNotMatch(app, /deleteGesture\.mode = 'sheets'/);
});

test('delete mode keeps a slightly shaky mouse click and ignores a longer move', () => {
  assert.equal(shouldToggleDeletedPanel('mouse', 0), true);
  assert.equal(shouldToggleDeletedPanel('mouse', Math.hypot(6, 6)), true);
  assert.equal(shouldToggleDeletedPanel('mouse', 14), false);
  assert.equal(shouldToggleDeletedPanel('touch', 9), true);
  assert.equal(shouldToggleDeletedPanel('touch', 12), false);
  const wall = { offsetX: -125, offsetY: 0 };
  const before = { ...wall };
  if (!shouldToggleDeletedPanel('mouse', 20)) {
    assert.deepEqual(wall, before);
  }
});
