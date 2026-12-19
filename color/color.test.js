import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { layoutWall, outlineOf, panelsWithMargin } from '../v2/layout.js';
import { applyOpenings } from '../prof/openings.mjs';
import { BRICK_COLORS, JOINT_CHOICES, brickTone, findColor, jointHex } from './palette.mjs';
import { brickFaces, clipPolygon, fitOpeningLabel } from './masonry.mjs';
import {
  applyRemovedPanels,
  clearedOutlines,
  hitPanel,
  panelKey,
  parseRemovedPanels,
  pointInPolygon,
  toggleRemovedPanel,
} from './removed.mjs';
import { colorAppSource, colorIndexSource, colorOpeningsSource } from './patch.mjs';
import { shouldToggleDeletedPanel } from './gesture.mjs';

const expected = [
  ['Белый', '#DFE1E6', '#5B5B5F'],
  ['Бежевый', '#E7D8AD', '#2B2A29'],
  ['Серый', '#86878C', '#28292C'],
  ['Тёмно-коричневый', '#43343B', '#463F49'],
  ['Красно-коричневый', '#604140', '#3B3740'],
  ['Красный', '#A3443A', '#372C34'],
  ['Оранжевый', '#BD753F', '#7C7171'],
  ['Жёлтый', '#BC9753', '#5E5C5D'],
  ['Графит', '#313139', '#87868E'],
  ['Персиковый', '#EDB47A', '#563016'],
];

test('the palette is the ten measured sample colours', () => {
  assert.deepEqual(BRICK_COLORS.map((color) => [color.name, color.brick, color.joint]), expected);
  assert.deepEqual(JOINT_CHOICES.map((choice) => choice.hex).filter(Boolean), ['#FDFDFD', '#87868E', '#2B2A29']);
  const peach = findColor('persikovyy');
  assert.equal(jointHex(peach, 'sample'), '#563016');
  assert.equal(jointHex(peach, 'white'), '#FDFDFD');
  assert.equal(brickTone(peach, 130, 5), brickTone(peach, 130, 5));
  assert.ok([peach.dark, peach.brick, peach.light].includes(brickTone(peach, 130, 5)));
});

test('bricks stay inside the wall and out of an opening, and the panel count does not change', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const before = layout.total;
  const opening = { id: 'w', kind: 'window', widthMm: 1200, heightMm: 1400, xMm: 2000, yMm: 900 };
  const applied = applyOpenings(layout, 10_000, 3000, [opening]);
  assert.equal(applied.layout.total, 60);
  assert.equal(panelsWithMargin(before), 63);
  const color = findColor('persikovyy');
  for (const panel of layout.panels) {
    for (const face of brickFaces(panel, color, 10_000, 3000, [opening])) {
      assert.ok(face.x >= -0.1 && face.y >= -0.1);
      assert.ok(face.x + face.w <= 10_000.1 && face.y + face.h <= 3000.1);
      const overlap = Math.min(face.x + face.w, 3200) - Math.max(face.x, 2000);
      const overlapY = Math.min(face.y + face.h, 2300) - Math.max(face.y, 900);
      assert.ok(!(overlap > 0.5 && overlapY > 0.5), `${face.x},${face.y}`);
    }
    const clipped = clipPolygon(
      outlineOf(panel.orientation).map(([x, y]) => [panel.x + x, panel.y + y]),
      0,
      0,
      10_000,
      3000,
    );
    for (const [x, y] of clipped) {
      assert.ok(x >= -0.1 && x <= 10_000.1 && y >= -0.1 && y <= 3000.1);
    }
  }
});

test('an opening label stays inside its own opening when the next one is flush against it', () => {
  const windowOpening = { kind: 'window', widthMm: 1200, heightMm: 1400, xMm: 200, yMm: 900 };
  const door = { kind: 'door', widthMm: 900, heightMm: 2100, xMm: 1400, yMm: 0 };
  for (const mmPerPx of [8, 12, 16]) {
    for (const opening of [windowOpening, door]) {
      const fitted = fitOpeningLabel(opening, mmPerPx);
      assert.ok(fitted.w <= opening.widthMm, `${opening.kind} width ${fitted.w}`);
      assert.ok(fitted.h <= opening.heightMm, `${opening.kind} height ${fitted.h}`);
      const left = opening.xMm + opening.widthMm / 2 - fitted.w / 2;
      const right = left + fitted.w;
      assert.ok(left >= opening.xMm - 0.1 && right <= opening.xMm + opening.widthMm + 0.1);
    }
  }
  const tight = fitOpeningLabel(windowOpening, 16);
  assert.deepEqual(tight.lines, ['Вырез', '1200×1400']);
});

test('the colour page does not replace the root, trial, or prof storage keys', () => {
  const root = readFileSync(new URL('../v2/app.js', import.meta.url), 'utf8');
  const prof = readFileSync(new URL('../prof/patch.mjs', import.meta.url), 'utf8');
  assert.match(root, /thermopanel-calc-v2/);
  assert.doesNotMatch(root, /thermopanel-calc-color/);
  assert.match(prof, /thermopanel-calc-prof/);
  assert.doesNotMatch(prof, /thermopanel-calc-color/);
});

test('removed panels are stored by grid cell and ignored when the key is stale', () => {
  assert.deepEqual(parseRemovedPanels(['1:2', '1:2', 'nope', 4, '-1:0']), ['1:2', '-1:0']);
  assert.deepEqual(toggleRemovedPanel(['0:1'], '0:1'), []);
  assert.deepEqual(toggleRemovedPanel([], '2:3'), ['2:3']);
});

test('deleting a whole panel and a cut panel recounts the wall and the 5% order', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  assert.equal(layout.total, 60);
  const whole = layout.panels.find((panel) => !panel.cut);
  const cut = layout.panels.find((panel) => panel.cut);
  assert.ok(whole && cut);
  const afterWhole = applyRemovedPanels(layout, [panelKey(whole)]);
  assert.equal(afterWhole.removedCount, 1);
  assert.equal(afterWhole.layout.total, 59);
  assert.equal(afterWhole.layout.whole, layout.whole - 1);
  assert.equal(afterWhole.layout.cut, layout.cut);
  assert.equal(panelsWithMargin(afterWhole.layout.total), 62);
  const afterBoth = applyRemovedPanels(layout, [panelKey(whole), panelKey(cut)]);
  assert.equal(afterBoth.removedCount, 2);
  assert.equal(afterBoth.layout.total, 58);
  assert.equal(afterBoth.layout.cut, layout.cut - 1);
  assert.equal(panelsWithMargin(afterBoth.layout.total), 61);
  const restoredOne = applyRemovedPanels(layout, toggleRemovedPanel([panelKey(whole), panelKey(cut)], panelKey(whole)));
  assert.equal(restoredOne.layout.total, 59);
  assert.equal(restoredOne.removedCount, 1);
  const restoredAll = applyRemovedPanels(layout, []);
  assert.equal(restoredAll.layout.total, 60);
  assert.equal(panelsWithMargin(restoredAll.layout.total), 63);
});

test('a panel already swallowed by an opening does not change the removed count', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const covered = { id: 'cover', kind: 'window', widthMm: 1100, heightMm: 700, xMm: 2080, yMm: 560 };
  const applied = applyOpenings(layout, 10_000, 3000, [covered]);
  assert.equal(applied.excluded, 1);
  const swallowed = layout.panels.find((panel) => panel.x === 2125 && panel.y === 600);
  const visible = applied.layout.panels.find((panel) => panel.cut);
  assert.ok(swallowed && visible);
  const removed = applyRemovedPanels(applied.layout, [panelKey(visible), panelKey(swallowed)]);
  assert.equal(removed.removedCount, 1);
  assert.equal(removed.layout.total, applied.layout.total - 1);
  assert.equal(panelsWithMargin(removed.layout.total), panelsWithMargin(applied.layout.total - 1));
  const staleOnly = applyRemovedPanels(applied.layout, [panelKey(swallowed)]);
  assert.equal(staleOnly.removedCount, 0);
  assert.equal(staleOnly.layout.total, applied.layout.total);
});

test('bricks of a removed panel leave the facade geometry', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const color = findColor('persikovyy');
  const target = layout.panels.find((panel) => !panel.cut && panel.row === 1 && panel.column === 2);
  assert.ok(target);
  const facesOf = (panel) => brickFaces(panel, color, 10_000, 3000, []);
  const before = layout.panels.flatMap(facesOf);
  const kept = applyRemovedPanels(layout, [panelKey(target)]).layout.panels;
  const after = kept.flatMap(facesOf);
  const removedFaces = facesOf(target);
  assert.ok(removedFaces.length > 0);
  assert.equal(after.length, before.length - removedFaces.length);
  const sample = removedFaces[0];
  assert.equal(
    after.some((face) => face.x === sample.x && face.y === sample.y && face.w === sample.w && face.h === sample.h),
    false,
  );
});

test('a tap on a panel hits that panel, and a tap inside an opening hits none', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const panel = layout.panels.find((item) => !item.cut && item.row === 1 && item.column === 2);
  assert.ok(panel);
  const hit = hitPanel(layout.panels, panel.x + 400, panel.y + 300, 10_000, 3000, []);
  assert.equal(panelKey(hit), panelKey(panel));
  const opening = { id: 'w', kind: 'window', widthMm: 1200, heightMm: 1400, xMm: 2000, yMm: 900 };
  assert.equal(hitPanel(layout.panels, 2600, 1600, 10_000, 3000, [opening]), null);
});

test('two neighbouring removed panels become one outline with no shared seam', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const left = layout.panels.find((panel) => panel.row === 0 && panel.column === 0);
  const right = layout.panels.find((panel) => panel.row === 0 && panel.column === 1);
  assert.ok(left && right);
  const outlines = clearedOutlines([left, right], 10_000, 3000);
  assert.equal(outlines.length, 1);
  assert.equal(pointInPolygon(left.x + 400, left.y + 200, outlines[0]), true);
  assert.equal(pointInPolygon(right.x + 200, right.y + 200, outlines[0]), true);
  const seamX = left.x + 1000;
  const seamHits = outlines[0].filter((point, index) => {
    const next = outlines[0][(index + 1) % outlines[0].length];
    return Math.abs(point[0] - seamX) < 0.2 && Math.abs(next[0] - seamX) < 0.2;
  });
  assert.equal(seamHits.length, 0);
});

test('the colour page keeps removed panels in its own storage and reset clears them', () => {
  const app = colorAppSource();
  assert.match(app, /thermopanel-calc-color/);
  assert.match(app, /removedPanels: parseRemovedPanels/);
  assert.match(app, /wall\.removedPanels = \[\]/);
  assert.match(app, /Удалить панели/);
  assert.match(app, /Вернуть панели/);
  assert.match(app, /Убрано вручную/);
  assert.match(app, /drawClearedPanels/);
  assert.match(app, /fill: '#efefef'/);
  assert.match(app, /Добавить вырез/);
  assert.match(app, /Вырезов нет\./);
  assert.match(app, /Удалить вырез/);
  assert.match(app, /Площадь вырезов/);
  assert.match(app, /item\.type/);
  assert.doesNotMatch(app, /\+ Окно|\+ Дверь|Проём|проём/);
  assert.match(colorIndexSource(), /Вырезы вычитаются из площади/);
  assert.match(colorOpeningsSource(), /Вырез выходит за стену/);
  assert.match(colorOpeningsSource(), /Вырез накладывается на другой/);
  assert.doesNotMatch(colorOpeningsSource(), /Проём|Окно|Дверь/);
  assert.doesNotMatch(app, /thermopanel-calc-prof/);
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
