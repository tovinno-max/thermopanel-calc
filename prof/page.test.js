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
import { bustProfAssets, profGistSource, profOrdersSource, profOrdersUiSource, profPageAppSource, profPageIndexSource, profPageOpeningsSource, profPageStyleSource, profPublishedFiles, profShapesSource } from './page.mjs';
import {
  ACTIVE_KEY,
  ORDERS_KEY,
  SYNC_KEY,
  cloneWalls,
  createOrder,
  exportFileName,
  exportOrdersJson,
  findOrder,
  importOrdersJson,
  loadStore,
  memoryStorage,
  mergeOrders,
  removeOrder,
  saveActiveId,
  saveStore,
  saveSync,
  searchOrders,
  upsertOrder,
} from './orders.mjs';
import { createOrdersGist, findOrdersGist, githubErrorMessage, syncOrders, updateOrdersGist } from './gist.mjs';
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
  assert.match(app, /excluded-hatch-/);
  assert.match(app, /patternTransform: 'rotate\(45\)'/);
  assert.match(app, /data-excluded/);
  assert.match(app, /drawRemovedGhosts\(svg, row\);\n  drawProfOpenings\(svg, row\);/);
  assert.doesNotMatch(app, /clipDrawnPanels/);
  assert.doesNotMatch(app, /clip-path/);
  assert.match(app, /raiseWallOutline/);
  assert.match(app, /fitDrawing/);
  assert.match(app, /clientToWorld = function \(svg, wall, clientX, clientY\)/);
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
  assert.match(published['app.js'], /from '\.\/orders-ui\.js\?v=[0-9a-f]{8}'/);
  assert.match(published['app.js'], /from '\.\/shapes\.js\?v=[0-9a-f]{8}'/);
  assert.match(published['shapes.js'], /from '\.\/layout\.js\?v=[0-9a-f]{8}'/);
  assert.match(app, /SHAPE_LABELS/);
  assert.match(app, /shape-switch/);
  assert.match(profShapesSource(), /Прямоугольник/);
  assert.match(profShapesSource(), /Фронтон/);
  assert.match(profShapesSource(), /Скос/);
  assert.match(profShapesSource(), /Трапеция/);
  assert.match(profPageStyleSource(), /\.shape-switch \{/);
  assert.match(profShapesSource(), /clipLayoutToPolygon/);
  assert.match(published['removed.js'], /from '\.\/openings\.js\?v=[0-9a-f]{8}'/);
  assert.match(published['orders-ui.js'], /from '\.\/orders\.js\?v=[0-9a-f]{8}'/);
  assert.match(published['orders-ui.js'], /from '\.\/gist\.js\?v=[0-9a-f]{8}'/);
  assert.match(published['gist.js'], /from '\.\/orders\.js\?v=[0-9a-f]{8}'/);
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
    shape: 'slope',
    hLeftM: 4,
    hRightM: 2,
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
  assert.equal(copy.shape, 'slope');
  assert.equal(copy.hLeftM, 4);
  assert.equal(copy.hRightM, 2);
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

test('the prof page saves projects and lists orders instead of copying the summary', () => {
  const app = profPageAppSource();
  const html = profPageIndexSource();
  const ui = profOrdersUiSource();
  assert.match(app, /copy\.id = 'save-project'/);
  assert.match(app, /copy\.textContent = 'Сохранить проект'/);
  assert.match(app, /openSaveProject\(\)/);
  assert.doesNotMatch(app, /copy-result/);
  assert.doesNotMatch(app, /Скопировать итог/);
  assert.match(app, /initOrdersUi\(/);
  assert.match(html, /id="orders-bar"/);
  assert.match(html, /Заказы|orders-bar/);
  assert.match(ui, /Заказы \(\$\{store\.orders\.length\}\)/);
  assert.match(ui, /Имя клиента \/ объект/);
  assert.match(ui, /Обновить текущий/);
  assert.match(ui, /Сохранить как новый/);
  assert.match(ui, /textButton\('Экспорт'\)/);
  assert.match(ui, /textButton\('Импорт'\)/);
  assert.doesNotMatch(ui, /Экспорт \.json/);
  assert.doesNotMatch(ui, /Импорт \.json/);
  assert.match(ui, /Облачная синхронизация \(GitHub\)/);
  assert.match(ui, /https:\/\/github.com\/settings\/tokens\/new\?scopes=gist&description=thermopanel-prof/);
  assert.match(ui, /meta\.textContent = formatDateRu\(order\.date\)/);
  assert.doesNotMatch(ui, /orderSummaryText/);
  assert.doesNotMatch(ui, /formatDateRu\(order\.date\)\} · /);
  assert.match(ui, /Открыт сейчас/);
  assert.match(ui, /textButton\('Открыть'\)/);
  assert.match(ui, /textButton\('Обновить'\)/);
  assert.match(ui, /textButton\('Удалить'\)/);
  assert.match(ui, /orders-list-wrap/);
  assert.match(ui, /body\.append\(field\('Поиск', search\), listWrap, syncBlock\(\), backup, close\)/);
  const searchAt = ui.indexOf("search.id = 'orders-search'");
  const listAt = ui.indexOf("listWrap.id = 'orders-list-wrap'");
  const syncAt = ui.indexOf("title.textContent = 'Облачная синхронизация (GitHub)'");
  const exportAt = ui.indexOf("textButton('Экспорт')");
  const importAt = ui.indexOf("textButton('Импорт')");
  const appendAt = ui.indexOf("body.append(field('Поиск', search), listWrap, syncBlock(), backup, close)");
  assert.ok(searchAt > 0 && listAt > searchAt && syncAt > 0 && exportAt > syncAt && importAt > exportAt && appendAt > importAt);
  assert.match(profOrdersSource(), /thermopanel-calc-prof-orders/);
  assert.match(profGistSource(), /public: false/);
  const styles = profPageStyleSource();
  assert.match(styles, /\.orders-open \{ min-height: 44px; \}/);
  assert.match(styles, /\.orders-list-wrap \{[\s\S]*height: 260px;[\s\S]*max-height: 260px;[\s\S]*overflow-y: auto;/);
  assert.match(styles, /@media \(max-width: 420px\) \{\n  \.orders-list-wrap \{\n    height: 200px;\n    max-height: 200px;\n  \}/);
  assert.match(styles, /\.prof-dialog\.orders-dialog \{[\s\S]*margin: 0;/);
  assert.match(styles, /\.order-card-head \{/);
  assert.match(styles, /\.order-card-actions \.text-btn \{/);
  assert.match(app, /Скачать PDF/);
  assert.match(app, /id = 'download-pdf'|pdfButton.id = 'download-pdf'/);
});

test('the orders search stays empty and ignores login autofill next to the GitHub token', () => {
  const ui = profOrdersUiSource();
  const styles = profPageStyleSource();
  assert.match(ui, /search\.name = 'orders-search'/);
  assert.match(ui, /search\.autocomplete = 'off'/);
  assert.match(ui, /search\.type = 'search'/);
  assert.match(ui, /search\.readOnly = true/);
  assert.match(ui, /function resetOrdersSearch/);
  assert.match(ui, /resetOrdersSearch\(\{ refresh: false \}\)/);
  assert.match(ui, /resetOrdersSearch\(\);/);
  assert.match(ui, /keyInput\.name = 'prof-sync-token'/);
  assert.match(ui, /keyInput\.autocomplete = 'new-password'/);
  assert.match(ui, /orders-sync-decoy/);
  assert.match(ui, /body\.autocomplete = 'off'/);
  assert.match(styles, /\.orders-sync-decoy \{/);
  assert.match(styles, /#orders-search:-webkit-autofill/);
  assert.match(styles, /orders-search-autofill/);
});

function sampleWalls() {
  return [
    {
      id: 'wall-1',
      name: 'Стена 1',
      widthM: 10,
      heightM: 3,
      offsetX: -125,
      offsetY: 0,
      step: 10,
      openings: [{ id: 'cut-1', kind: 'cut', widthMm: 1200, heightMm: 1400, xMm: 200, yMm: 900 }],
      removedPanels: ['0:1'],
    },
  ];
}

function sampleOrder(overrides = {}) {
  return createOrder({
    id: 'order-1',
    name: 'Иванов, дом',
    date: '2026-12-21',
    walls: sampleWalls(),
    stats: { wallsCount: 1, totalPanels: 60, orderPanels: 63, totalArea: 30 },
    now: '2026-12-21T10:00:00.000Z',
    ...overrides,
  });
}

test('saving, overwriting, opening, deleting and searching orders stays in local storage', () => {
  const storage = memoryStorage();
  let store = loadStore(storage);
  const first = sampleOrder();
  store = upsertOrder(store, first);
  saveStore(storage, store);
  saveActiveId(storage, first.id);
  assert.equal(storage.getItem(ORDERS_KEY).includes('Иванов, дом'), true);
  assert.equal(storage.getItem(ACTIVE_KEY), 'order-1');

  const opened = findOrder(loadStore(storage), 'order-1');
  const walls = cloneWalls(opened.walls);
  assert.equal(walls[0].offsetX, -125);
  assert.equal(walls[0].openings[0].xMm, 200);
  assert.deepEqual(walls[0].removedPanels, ['0:1']);
  walls[0].widthM = 8;
  assert.equal(opened.walls[0].widthM, 10);

  const overwritten = sampleOrder({
    name: 'Иванов, дом',
    walls: [{ ...sampleWalls()[0], widthM: 8, openings: [], removedPanels: [] }],
    stats: { wallsCount: 1, totalPanels: 48, orderPanels: 51, totalArea: 24 },
    now: '2026-12-21T12:00:00.000Z',
  });
  store = upsertOrder(loadStore(storage), overwritten);
  saveStore(storage, store);
  assert.equal(loadStore(storage).orders.length, 1);
  assert.equal(findOrder(loadStore(storage), 'order-1').walls[0].widthM, 8);
  assert.equal(findOrder(loadStore(storage), 'order-1').updatedAt, '2026-12-21T12:00:00.000Z');

  const second = sampleOrder({
    id: 'order-2',
    name: 'Петров склад',
    date: '2026-11-02',
    now: '2026-12-20T09:00:00.000Z',
  });
  store = upsertOrder(loadStore(storage), second);
  saveStore(storage, store);
  assert.deepEqual(searchOrders(loadStore(storage).orders, 'иванов').map((order) => order.id), ['order-1']);
  assert.deepEqual(searchOrders(loadStore(storage).orders, '02.11.2026').map((order) => order.id), ['order-2']);
  assert.equal(searchOrders(loadStore(storage).orders, 'нет такого').length, 0);

  store = removeOrder(loadStore(storage), 'order-1', '2026-12-21T13:00:00.000Z');
  saveStore(storage, store);
  assert.equal(findOrder(loadStore(storage), 'order-1'), null);
  assert.equal(loadStore(storage).deleted['order-1'], '2026-12-21T13:00:00.000Z');
  assert.equal(loadStore(storage).orders[0].id, 'order-2');
});

test('json export and import never include the github token and keep existing orders', () => {
  const storage = memoryStorage();
  saveSync(storage, { token: 'ghp_secret_token_value', gistId: 'gist-1', lastSyncAt: '2026-12-21T10:00:00.000Z' });
  let store = upsertOrder(loadStore(storage), sampleOrder());
  saveStore(storage, store);
  const exported = exportOrdersJson(loadStore(storage));
  assert.equal(exported.includes('ghp_secret_token_value'), false);
  assert.equal(exported.includes('token'), false);
  assert.equal(exported.includes(SYNC_KEY), false);
  assert.equal(exportFileName(new Date(2026, 11, 21)), 'thermopanel-orders-2026-12-21.json');

  const incoming = exportOrdersJson(upsertOrder({ orders: [], deleted: {} }, sampleOrder({
    id: 'order-2',
    name: 'Сидоров',
    now: '2026-12-21T11:00:00.000Z',
  })));
  store = importOrdersJson(incoming, loadStore(storage));
  saveStore(storage, store);
  assert.equal(loadStore(storage).orders.length, 2);
  assert.ok(findOrder(loadStore(storage), 'order-1'));
  assert.ok(findOrder(loadStore(storage), 'order-2'));
  assert.throws(() => importOrdersJson('{', loadStore(storage)), /повреждён|JSON/);
  assert.throws(() => importOrdersJson('{"hello":true}', loadStore(storage)), /списка заказов/);
  assert.equal(storage.getItem(SYNC_KEY).includes('ghp_secret_token_value'), true);
});

test('mergeOrders keeps the newer copy and does not revive a deleted order', () => {
  const older = sampleOrder({ now: '2026-12-20T10:00:00.000Z', name: 'Старое имя' });
  const newer = sampleOrder({ now: '2026-12-21T10:00:00.000Z', name: 'Новое имя' });
  const mergedNewer = mergeOrders({ orders: [older], deleted: {} }, { orders: [newer], deleted: {} });
  assert.equal(mergedNewer.orders[0].name, 'Новое имя');

  const localDeleted = mergeOrders(
    { orders: [], deleted: { 'order-1': '2026-12-21T12:00:00.000Z' } },
    { orders: [newer], deleted: {} },
  );
  assert.equal(localDeleted.orders.length, 0);
  assert.equal(localDeleted.deleted['order-1'], '2026-12-21T12:00:00.000Z');

  const revived = mergeOrders(
    { orders: [sampleOrder({ now: '2026-12-21T13:00:00.000Z', name: 'Снова сохранён' })], deleted: {} },
    { orders: [], deleted: { 'order-1': '2026-12-21T12:00:00.000Z' } },
  );
  assert.equal(revived.orders[0].name, 'Снова сохранён');
  assert.equal(revived.deleted['order-1'], undefined);

  const again = mergeOrders(localDeleted, { orders: [newer], deleted: {} });
  assert.deepEqual(again, localDeleted);
});

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

test('the gist client finds, creates a private gist, patches and reports 401', async () => {
  const calls = [];
  const remoteStore = { version: 1, orders: [sampleOrder()], deleted: {} };
  const fetchFind = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET', body: options.body, headers: options.headers });
    if (String(url).includes('/gists?per_page=100')) {
      return jsonResponse(200, [{ id: 'gist-9', files: { 'thermopanel-prof-orders.json': { filename: 'thermopanel-prof-orders.json' } } }]);
    }
    if (String(url).endsWith('/gists/gist-9') && (options.method || 'GET') === 'GET') {
      return jsonResponse(200, {
        id: 'gist-9',
        files: { 'thermopanel-prof-orders.json': { content: exportOrdersJson(remoteStore), truncated: false } },
      });
    }
    if (String(url).endsWith('/gists/gist-9') && options.method === 'PATCH') {
      return jsonResponse(200, { id: 'gist-9' });
    }
    return jsonResponse(500, { message: 'unexpected' });
  };

  const found = await findOrdersGist('token-1', fetchFind);
  assert.equal(found.id, 'gist-9');

  const synced = await syncOrders({
    token: 'token-1',
    gistId: '',
    localStore: upsertOrder(remoteStore, sampleOrder({
      id: 'order-2',
      name: 'Новый',
      now: '2026-12-21T14:00:00.000Z',
    })),
    fetchImpl: fetchFind,
    now: () => '2026-12-21T15:00:00.000Z',
  });
  assert.equal(synced.gistId, 'gist-9');
  assert.equal(synced.store.orders.length, 2);
  assert.equal(calls.some((call) => call.method === 'PATCH' && String(call.url).endsWith('/gists/gist-9')), true);
  const patch = calls.find((call) => call.method === 'PATCH');
  assert.equal(patch.body.includes('token-1'), false);
  assert.equal(patch.body.includes('thermopanel-prof-orders.json'), true);

  const created = [];
  const fetchCreate = async (url, options = {}) => {
    created.push({ url, method: options.method || 'GET', body: options.body });
    if (String(url).includes('/gists?per_page=100')) return jsonResponse(200, []);
    if (String(url).endsWith('/gists') && options.method === 'POST') {
      const payload = JSON.parse(options.body);
      assert.equal(payload.public, false);
      assert.equal(payload.description, 'Термопанели /prof/ — заказы');
      assert.ok(payload.files['thermopanel-prof-orders.json']);
      return jsonResponse(201, { id: 'gist-new' });
    }
    return jsonResponse(500, {});
  };
  const made = await createOrdersGist('token-1', exportOrdersJson(remoteStore), fetchCreate);
  assert.equal(made.id, 'gist-new');
  const firstSync = await syncOrders({
    token: 'token-1',
    localStore: remoteStore,
    fetchImpl: fetchCreate,
    now: () => '2026-12-21T15:00:00.000Z',
  });
  assert.equal(firstSync.gistId, 'gist-new');

  const fetchPatch = async (url, options = {}) => {
    if (options.method === 'PATCH') return jsonResponse(200, { id: 'gist-9' });
    return jsonResponse(500, {});
  };
  const patched = await updateOrdersGist('token-1', 'gist-9', exportOrdersJson(remoteStore), fetchPatch);
  assert.equal(patched.id, 'gist-9');

  const fetch401 = async () => jsonResponse(401, { message: 'Bad credentials' });
  await assert.rejects(() => findOrdersGist('bad', fetch401), /Неверный ключ/);
  assert.equal(githubErrorMessage(401), 'Неверный ключ GitHub. Проверьте токен и подключите снова.');
  assert.match(githubErrorMessage(403), /gist/);
  assert.match(githubErrorMessage(404), /удалён/);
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
