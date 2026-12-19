import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWall, panelsWithMargin } from '../v2/layout.js';
import { applyOpenings } from './openings.mjs';
import {
  applyRemovedPanels,
  clearedOutlines,
  hitPanel,
  panelKey,
  panelOutline,
  pointInPolygon,
  toggleRemovedPanel,
} from './removed.mjs';
import { bustProfAssets, profPageAppSource, profPageIndexSource, profPageOpeningsSource, profPageStyleSource, profPublishedFiles } from './page.mjs';
import { WALL_LIMIT, canDuplicateWall, copyWall, duplicateWallName, insertWallCopy, wallLimit } from './duplicate.mjs';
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

function outlineBox(panel) {
  const points = panelOutline(panel);
  return {
    minX: Math.min(...points.map((point) => point[0])),
    maxX: Math.max(...points.map((point) => point[0])),
    minY: Math.min(...points.map((point) => point[1])),
    maxY: Math.max(...points.map((point) => point[1])),
  };
}

function pointOutside(panel, outside) {
  const box = outlineBox(panel);
  for (let y = box.minY + 2; y <= box.maxY - 2; y += 8) {
    for (let x = box.minX + 2; x <= box.maxX - 2; x += 8) {
      if (outside(x, y) && pointInPolygon(x, y, panelOutline(panel))) return [x, y];
    }
  }
  return null;
}

test('a tap on the part of an edge panel past the wall still hits that panel', () => {
  const widthMm = 10_000;
  const heightMm = 3000;
  const layout = layoutWall(widthMm, heightMm, -125, -200);
  const top = layout.panels.find((panel) => outlineBox(panel).maxY > heightMm && outlineBox(panel).minY < heightMm);
  const bottom = layout.panels.find((panel) => outlineBox(panel).minY < 0 && outlineBox(panel).maxY > 0);
  const left = layout.panels.find((panel) => outlineBox(panel).minX < 0 && outlineBox(panel).maxX > 0);
  const right = layout.panels.find((panel) => outlineBox(panel).maxX > widthMm && outlineBox(panel).minX < widthMm);
  const cases = [
    [top, (x, y) => y > heightMm],
    [bottom, (x, y) => y < 0],
    [left, (x, y) => x < 0],
    [right, (x, y) => x > widthMm],
  ];
  for (const [panel, outside] of cases) {
    assert.ok(panel);
    const point = pointOutside(panel, outside);
    assert.ok(point, panelKey(panel));
    assert.equal(panelKey(hitPanel(layout.panels, point[0], point[1], widthMm, heightMm, [])), panelKey(panel));
    assert.equal(panelKey(hitPanel(layout.panels, point[0], point[1] - 0.2, widthMm, heightMm, [])), panelKey(panel));
    const cleared = clearedOutlines([panel], widthMm, heightMm);
    assert.equal(cleared.some((outline) => pointInPolygon(point[0], point[1], outline)), true);
  }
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
  assert.doesNotMatch(app, /deleteBar\(/);
  assert.match(app, /arrows\.append\(nudgeControl\(wall\), stepControl\(wall\), deleteModeButton\(\), duplicateWallButton\(wall\)\)/);
  assert.match(app, /actions\.append\(resetButton\(wall\), viewControl\(wall, article, svg\)\)/);
  assert.match(app, /tools\.append\(arrows, actions, deleteHint\(\), restorePanelsButton\(wall\)\)/);
  assert.match(app, /Дублировать стену/);
  assert.match(app, /kind: 'cut'/);
  assert.match(app, /openings: \[\], removedPanels: \[\]/);
  assert.match(app, /renderOpeningList\(wall, list \|\| wallOpeningList\(wall\)\)/);
  assert.match(app, /renderOpeningList\(wall, card\.parentElement\)/);
  assert.match(app, /if \(event\.pointerType !== 'mouse'\) document\.documentElement\.classList\.add\('drag-lock'\)/);
  assert.match(app, /function wallLimit\(\)/);
  assert.equal(wallLimit(), 30);
  const mountAt = app.indexOf('\nmount();');
  const limitAt = app.indexOf('function wallLimit()');
  assert.ok(mountAt > 0 && limitAt > mountAt);
  assert.doesNotMatch(app, /size: `\$\{formatMeters\(row\.wall\.widthM\)\}×\$\{formatMeters\(row\.wall\.heightM\)\} м\$\{row\.removedCount/);
  assert.match(app, /size: `\$\{formatMeters\(row\.wall\.widthM\)\}×\$\{formatMeters\(row\.wall\.heightM\)\} м`/);
  assert.match(app, /Убрано вручную: \$\{row\.removedCount\} шт\./);
  assert.match(profPageStyleSource(), /scrollbar-gutter: stable/);
  assert.match(profPageStyleSource(), /html\.drag-lock,\nhtml\.drag-lock body \{\n  overflow: visible;\n  overflow-x: hidden;\n  touch-action: none;\n\}/);
  assert.match(profPageStyleSource(), /\.wall\.fullscreen \.duplicate-wall \{ display: none; \}/);
  assert.match(profPageStyleSource(), /\.wall\.fullscreen \.openings/);
  assert.match(profPageStyleSource(), /\.arrows-row \{ flex-wrap: wrap; \}/);
  assert.match(app, /draggable', 'false'/);
  assert.match(app, /stroke: '#dc2626'/);
  assert.match(app, /keepScroll\(\(\) => \{\n    const row = lastRows\.find/);
  assert.match(app, /if \(freezeCanvas && wrap\.style\.height\) return;/);
  assert.match(app, /event\.preventDefault\(\);\n    event\.stopImmediatePropagation\(\);/);
  assert.match(profPageStyleSource(), /background: var\(--ink\)/);
  assert.match(profPageStyleSource(), /color: #fff/);
  assert.match(profPageStyleSource(), /overflow-anchor: none/);
  assert.match(profPageStyleSource(), /\.restore-panels\[data-empty="1"\]/);
  assert.match(profPageStyleSource(), /\.delete-hint\[data-on="0"\]/);
  assert.match(profPageStyleSource(), /\.delete-hint \{\n  flex: none;\n  width: 100%;/);
  const published = profPublishedFiles('export {}', 'pdf');
  assert.match(published['index.html'], /href="\.\/styles\.css\?v=[0-9a-f]{8}"/);
  assert.match(published['index.html'], /src="\.\/app\.js\?v=[0-9a-f]{8}"/);
  assert.match(published['app.js'], /from '\.\/layout\.js\?v=[0-9a-f]{8}'/);
  assert.match(published['app.js'], /from '\.\/removed\.js\?v=[0-9a-f]{8}'/);
  assert.match(published['app.js'], /from '\.\/gesture\.js\?v=[0-9a-f]{8}'/);
  assert.match(published['removed.js'], /from '\.\/openings\.js\?v=[0-9a-f]{8}'/);
  const again = bustProfAssets({ 'app.js': "import './layout.js';", 'index.html': '<link href="./styles.css"><script src="./app.js">' });
  assert.equal(again.version.length, 8);
});

test('duplicating a wall copies offsets, cutouts and removed panels with new ids', () => {
  const wall = {
    id: 'wall-a',
    name: 'Фасад',
    widthM: 10,
    heightM: 3,
    offsetX: -115,
    offsetY: 20,
    step: 5,
    openings: [{ id: 'cut-1', kind: 'cut', widthMm: 1200, heightMm: 1400, xMm: 200, yMm: 900 }],
    removedPanels: ['0:1', '1:2'],
  };
  let n = 0;
  const copy = copyWall(wall, () => `id-${++n}`);
  assert.equal(copy.id, 'id-1');
  assert.equal(copy.name, 'Фасад (копия)');
  assert.equal(copy.widthM, 10);
  assert.equal(copy.heightM, 3);
  assert.equal(copy.offsetX, -115);
  assert.equal(copy.offsetY, 20);
  assert.equal(copy.step, 5);
  assert.deepEqual(copy.removedPanels, ['0:1', '1:2']);
  assert.notEqual(copy.removedPanels, wall.removedPanels);
  assert.equal(copy.openings[0].id, 'id-2');
  assert.notEqual(copy.openings[0].id, wall.openings[0].id);
  assert.equal(copy.openings[0].xMm, 200);
  assert.equal(copy.openings[0].kind, 'cut');
  copy.openings[0].xMm = 400;
  copy.removedPanels.push('2:0');
  assert.equal(wall.openings[0].xMm, 200);
  assert.deepEqual(wall.removedPanels, ['0:1', '1:2']);
  assert.equal(duplicateWallName('я'.repeat(80)).length, 80);
  assert.equal(duplicateWallName('я'.repeat(80)).endsWith(' (копия)'), false);
  const walls = [{ id: 'wall-a', name: 'Фасад' }, { id: 'wall-b', name: 'Торец' }];
  const inserted = insertWallCopy(walls, wall, () => `copy-${++n}`);
  assert.equal(walls.length, 3);
  assert.equal(walls[1].id, inserted.id);
  assert.equal(walls[2].id, 'wall-b');
  assert.equal(canDuplicateWall(29), true);
  assert.equal(canDuplicateWall(WALL_LIMIT), false);
  const packed = Array.from({ length: WALL_LIMIT }, (_, index) => ({ id: `w${index}` }));
  packed[0] = wall;
  assert.equal(insertWallCopy(packed, wall), null);
  assert.equal(packed.length, WALL_LIMIT);
});

test('the summary PDF keeps removed panels off the narrow size column', () => {
  const app = profPageAppSource();
  const sizeAt = app.indexOf('size: `${formatMeters(row.wall.widthM)}×${formatMeters(row.wall.heightM)} м`');
  assert.ok(sizeAt > 0);
  const sizeLine = app.slice(sizeAt, app.indexOf('\n', sizeAt));
  assert.equal(sizeLine.includes('Убрано'), false);
  assert.match(app, /площадь \$\{wall\.area\}|area: `\$\{row\.openingArea > 0/);
  assert.match(app, /Убрано вручную: \$\{row\.removedCount\} шт\./);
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
