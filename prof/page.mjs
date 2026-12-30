/**
 * Published /prof/ page. The older profAppSource stays unchanged because
 * /color/ is still built from it.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { profAppSource, profIndexSource, profOpeningsSource, profStyleSource } from './patch.mjs';

const here = dirname(fileURLToPath(import.meta.url));

function once(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`prof page missing: ${label}`);
  return source.replace(from, to);
}

export function profPageAppSource() {
  let app = profAppSource();
  app = once(
    app,
    "import { applyOpenings, openingIssues, openingLabel, placeOpening, WINDOW_PRESET, DOOR_PRESET, clampOpeningMm, sanitizeOpening } from './openings.js';",
    `import { applyOpenings, openingIssues, openingLabel, placeOpening, WINDOW_PRESET, DOOR_PRESET, clampOpeningMm, sanitizeOpening } from './openings.js';
import { applyRemovedPanels, clearedOutlines, hitPanel, isRemoved, panelKey, panelOutline, parseRemovedPanels, toggleRemovedPanel } from './removed.js';
import { shouldToggleDeletedPanel } from './gesture.js';
import { initOrdersUi, openSaveProject } from './orders-ui.js';
import { SHAPES, SHAPE_LABELS, applyShapeFields, centeredPeakOffsetM, centeredTopOffsetM, clampPeakOffsetM, clipPathPoints, evaluateShapedWall, normalizeWallShape, placeOpeningInWall, shapeDimensionLabels, shapeSizeLabel, shapedOpeningIssues, switchWallShape, wallSpec } from './shapes.js';`,
    'imports',
  );
  app = once(app, 'const loaded = load();', 'let deleteMode = false;\nconst loaded = load();', 'delete mode');
  app = once(app, "copy.id = 'copy-result';", "copy.id = 'save-project';", 'save button id');
  app = once(app, "copy.textContent = 'Скопировать итог';", "copy.textContent = 'Сохранить проект';", 'save button text');
  app = once(app, 'copy.addEventListener(\'click\', () => copySummary(copy));', 'copy.addEventListener(\'click\', () => openSaveProject());', 'save button click');
  app = once(
    app,
    '  arrows.append(nudgeControl(wall));',
    '  arrows.append(nudgeControl(wall), stepControl(wall), deleteModeButton(), duplicateWallButton(wall));',
    'arrows row',
  );
  app = once(
    app,
    '  actions.append(stepControl(wall), resetButton(wall), viewControl(wall, article, svg));',
    '  actions.append(resetButton(wall), viewControl(wall, article, svg));',
    'actions row',
  );
  app = once(
    app,
    `    document.documentElement.classList.add('drag-lock');
    svg.classList.add('dragging');
    gesture = null;
    beginGesture(svg, wall);`,
    `    if (event.pointerType !== 'mouse') document.documentElement.classList.add('drag-lock');
    svg.classList.add('dragging');
    gesture = null;
    beginGesture(svg, wall);`,
    'mouse drag lock',
  );
  app = once(
    app,
    `      { id: 'wall-1', name: 'Стена 1', widthM: 10, heightM: 3, offsetX: DEFAULT_OFFSET_X, offsetY: DEFAULT_OFFSET_Y, step: 10 },
      { id: 'wall-2', name: 'Стена 2', widthM: 6, heightM: 3, offsetX: DEFAULT_OFFSET_X, offsetY: DEFAULT_OFFSET_Y, step: 10 },`,
    `      { id: 'wall-1', name: 'Стена 1', widthM: 10, heightM: 3, offsetX: DEFAULT_OFFSET_X, offsetY: DEFAULT_OFFSET_Y, step: 10, openings: [], removedPanels: [] },
      { id: 'wall-2', name: 'Стена 2', widthM: 6, heightM: 3, offsetX: DEFAULT_OFFSET_X, offsetY: DEFAULT_OFFSET_Y, step: 10, openings: [], removedPanels: [] },`,
    'fallback walls',
  );
  app = once(
    app,
    '  tools.append(arrows, actions);',
    '  tools.append(arrows, actions, deleteHint(), restorePanelsButton(wall));',
    'delete tools',
  );
  app = once(
    app,
    `    step: 10,
    openings: [],
  });`,
    `    step: 10,
    openings: [],
    removedPanels: [],
  });`,
    'new wall',
  );
  app = once(
    app,
    `  const applied = applyOpenings(layout, widthMm, heightMm, wall.openings || []);
  const openingArea = applied.openingAreaMm2 / 1_000_000;
  return {
    wall,
    widthMm,
    heightMm,
    area: Math.max(0, gross - openingArea),
    openingArea,
    layout: applied.layout,
    sliver: applied.sliver,
    order: applied.layout.overflow ? 0 : panelsWithMargin(applied.layout.total),
  };`,
    `  const applied = applyOpenings(layout, widthMm, heightMm, wall.openings || []);
  const openingArea = applied.openingAreaMm2 / 1_000_000;
  const placed = applied.layout;
  const removed = applyRemovedPanels(placed, wall.removedPanels);
  return {
    wall,
    widthMm,
    heightMm,
    area: Math.max(0, gross - openingArea),
    openingArea,
    layout: removed.layout,
    placedPanels: placed.overflow ? [] : placed.panels,
    removedCount: removed.removedCount,
    sliver: applied.sliver,
    order: removed.layout.overflow ? 0 : panelsWithMargin(removed.layout.total),
  };`,
    'removed panels',
  );
  app = once(
    app,
    '    openings: parseProfOpenings(value.openings),',
    '    openings: parseProfOpenings(value.openings),\n    removedPanels: parseRemovedPanels(value.removedPanels),',
    'parse removed',
  );
  app = once(
    app,
    `    wall.offsetX = DEFAULT_OFFSET_X;
    wall.offsetY = DEFAULT_OFFSET_Y;
    refresh();
    saveNow();`,
    `    wall.offsetX = DEFAULT_OFFSET_X;
    wall.offsetY = DEFAULT_OFFSET_Y;
    wall.removedPanels = [];
    refresh();
    saveNow();`,
    'reset removed',
  );
  app = once(
    app,
    '    lines.push(`Панелей: ${row.layout.total} (целых ${row.layout.whole}, с подрезкой ${row.layout.cut})`);',
    '    lines.push(`Панелей: ${row.layout.total} (целых ${row.layout.whole}, с подрезкой ${row.layout.cut})`);\n    if (row.removedCount > 0) lines.push(`Убрано вручную: ${row.removedCount} шт.`);',
    'copy removed',
  );
  app = once(
    app,
    `  for (const panel of layout.panels) {
    const points = outlineOf(panel.orientation)`,
    `  drawClearedPanels(svg, row);
  for (const panel of layout.panels) {
    const points = outlineOf(panel.orientation)`,
    'clear grid',
  );
  app = once(app, '  drawProfOpenings(svg, row);', '  drawRemovedGhosts(svg, row);\n  drawProfOpenings(svg, row);', 'ghosts');
  app = once(app, 'Площадь проёмов:', 'Площадь вырезов:', 'summary cutouts');
  app = once(app, 'lines.push(`Проёмы: ${formatArea(row.openingArea)}`);', 'lines.push(`Вырезы: ${formatArea(row.openingArea)}`);', 'copy cutouts');
  app = once(app, "['Площадь проёмов', formatArea(data.openingArea || 0), 'openings']", "['Площадь вырезов', formatArea(data.openingArea || 0), 'openings']", 'stats cutouts');
  app = once(app, 'проёмы ${formatArea(row.openingArea)}', 'вырезы ${formatArea(row.openingArea)}', 'pdf cutouts');
  app = once(
    app,
    '      area: row.openingArea > 0 ? `${formatArea(row.area)}, вырезы ${formatArea(row.openingArea)}` : formatArea(row.area),',
    '      area: `${row.openingArea > 0 ? `${formatArea(row.area)}, вырезы ${formatArea(row.openingArea)}` : formatArea(row.area)}${row.removedCount > 0 ? `, Убрано вручную: ${row.removedCount} шт.` : \'\'}`,',
    'pdf removed',
  );
  app = once(app, 'Проёмы не вычитаются.', 'Вырезы вычитаются из площади.', 'period cutouts');
  app = once(
    app,
    "if (item.kind !== 'window' && item.kind !== 'door') return null;",
    "const kind = item.kind === 'window' || item.kind === 'door' || item.kind === 'cut' ? item.kind : item.type;\n    if (kind !== 'window' && kind !== 'door' && kind !== 'cut') return null;",
    'parse cut kind',
  );
  app = once(app, '      kind: item.kind,', '      kind,', 'parse cut value');
  app = once(app, "title.textContent = 'Проёмы';", "title.textContent = 'Вырезы';", 'cut title');
  app = once(
    app,
    `  buttons.append(
    openingAddButton(wall, 'window', '+ Окно'),
    openingAddButton(wall, 'door', '+ Дверь'),
  );`,
    "  buttons.append(openingAddButton(wall, 'cut', 'Добавить вырез'));",
    'cut button',
  );
  app = once(
    app,
    "const preset = kind === 'door' ? DOOR_PRESET : WINDOW_PRESET;",
    "const preset = { ...WINDOW_PRESET, kind: 'cut' };",
    'cut preset',
  );
  app = once(
    app,
    `  buttons.append(openingAddButton(wall, 'cut', 'Добавить вырез'));
  const list = document.createElement('div');
  list.className = 'opening-list';
  box.append(title, buttons, list);
  renderOpeningList(wall, list);`,
    `  const list = document.createElement('div');
  list.className = 'opening-list';
  buttons.append(openingAddButton(wall, 'cut', 'Добавить вырез', list));
  box.append(title, buttons, list);
  renderOpeningList(wall, list);`,
    'opening list ref',
  );
  app = once(
    app,
    'function openingAddButton(wall, kind, text) {',
    'function openingAddButton(wall, kind, text, list) {',
    'opening add list',
  );
  app = once(
    app,
    `    wall.openings = [...(wall.openings || []), { id: crypto.randomUUID(), ...placed }];
    mount();
    saveNow();`,
    `    wall.openings = [...(wall.openings || []), { id: crypto.randomUUID(), ...placed }];
    renderOpeningList(wall, list || wallOpeningList(wall));
    refresh();
    saveNow();`,
    'opening add refresh',
  );
  app = once(
    app,
    `    wall.openings = wall.openings.filter((item) => item.id !== opening.id);
    mount();
    saveNow();`,
    `    wall.openings = wall.openings.filter((item) => item.id !== opening.id);
    renderOpeningList(wall, card.parentElement);
    refresh();
    saveNow();`,
    'opening remove refresh',
  );
  app = once(app, "empty.textContent = 'Проёмов нет.';", "empty.textContent = 'Вырезов нет.';", 'cut empty');
  app = once(
    app,
    "name.textContent = opening.kind === 'door' ? 'Дверь' : 'Окно';",
    'name.textContent = `Вырез ${wall.openings.indexOf(opening) + 1}`;',
    'cut card',
  );
  app = once(app, "remove.textContent = 'Удалить проём';", "remove.textContent = 'Удалить вырез';", 'cut remove');
  if (app.includes('Проём') || app.includes('проём') || app.includes('+ Окно') || app.includes('+ Дверь')) {
    throw new Error('prof page still uses opening wording');
  }
  if (app.includes("thermopanel-calc-v2") || app.includes('thermopanel-calc-color')) {
    throw new Error('prof page uses another storage key');
  }
  return `${app}\n${profDuplicateBrowserSource()}\n${readFileSync(resolve(here, 'delete.js'), 'utf8')}\n${readFileSync(resolve(here, 'shapes-ui.js'), 'utf8')}
initOrdersUi({
  getWalls: () => state.walls,
  setWalls: (walls) => { state.walls = walls; },
  mount,
  saveNow,
  getRows: () => lastRows,
  parseWall,
});
`;
}

export function profPageIndexSource() {
  return profIndexSource()
    .replace(
      'Окна и двери вычитаются из площади. Панель, которая целиком попала в проём, в заказ не входит. Подрезанная по краю проёма входит целиком.',
      'Вырезы вычитаются из площади. Панель, которая целиком попала в вырез, в заказ не входит. Подрезанная по краю выреза входит целиком.',
    )
    .replace(
      '<h1>Проф версия</h1>',
      `<div class="top-heading">
          <h1>Проф версия</h1>
          <div id="orders-bar" class="orders-bar"></div>
        </div>`,
    );
}

export function profPageStyleSource() {
  return `${profStyleSource()}
html { scrollbar-gutter: stable; }
html.drag-lock,
html.drag-lock body {
  overflow: visible;
  overflow-x: hidden;
  touch-action: none;
}
html, body, .page, .summary, .wall, .stage, .canvas-wrap, .drawing, .tools, .stats {
  overflow-anchor: none;
}
.arrows-row { flex-wrap: wrap; }
.actions-row { flex-wrap: wrap; }
.delete-toggle, .duplicate-wall { min-height: 44px; }
.duplicate-wall:disabled {
  opacity: 0.55;
  cursor: default;
}
.wall.fullscreen .duplicate-wall { display: none; }
.wall.fullscreen .openings,
.wall.fullscreen .warn { display: none; }
.wall.fullscreen .tools { flex: none; }
.delete-toggle[aria-pressed="true"] {
  background: var(--ink);
  color: #fff;
  border-color: var(--ink);
}
.delete-hint {
  flex: none;
  width: 100%;
  margin: 0;
  min-height: 1.35em;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1.35;
}
.delete-hint[data-on="0"] { visibility: hidden; }
.restore-panels { align-self: start; min-height: 44px; }
.restore-panels[data-empty="1"] {
  visibility: hidden;
  pointer-events: none;
}
.drawing { user-select: none; touch-action: none; }
.drawing.delete-mode { cursor: pointer; }
.drawing.delete-mode.dragging { cursor: grabbing; }
@media (max-width: 759px) {
  .arrows-row { flex-wrap: wrap; }
  .arrows-row .nudges { width: 100%; }
  .arrows-row .step,
  .arrows-row .delete-toggle,
  .arrows-row .duplicate-wall { flex: 0 1 auto; max-width: 100%; }
}
.top-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
.orders-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.orders-open { min-height: 44px; }
.orders-active {
  margin: 0;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.prof-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 16px 12px;
  overflow: auto;
  background: rgba(28, 28, 28, 0.45);
}
.prof-dialog {
  width: min(640px, 100%);
  max-width: 100%;
  margin: 12px 0 24px;
  padding: 16px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
}
.prof-overlay:has(.orders-dialog) {
  padding: 8px 12px;
}
.prof-dialog.orders-dialog {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 12px 16px 10px;
}
.prof-dialog h2, .prof-dialog h3 { margin: 0 0 10px; }
.prof-form, .orders-panel, .orders-sync, .order-card { min-width: 0; }
.orders-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.orders-panel > .prof-field,
.orders-panel > .orders-sync,
.orders-panel > .orders-backup,
.orders-panel > .text-btn { flex: none; }
.prof-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0 0 10px;
  min-width: 0;
}
.prof-field input, .orders-key-row input, #orders-search {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
}
.prof-note, .orders-sync-hint, .orders-sync-status {
  margin: 0 0 10px;
  color: var(--muted);
  font-size: 0.92rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.order-meta {
  margin: 0;
  color: var(--muted);
  font-size: 0.85rem;
  line-height: 1.3;
  white-space: nowrap;
}
.prof-error, .orders-sync-status[data-error="1"] { color: var(--wall); }
.prof-dialog-actions, .orders-backup, .orders-sync-actions, .order-card-actions, .orders-key-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.prof-dialog-actions .text-btn, .orders-backup .text-btn, .orders-sync-actions .text-btn, .orders-key-row .text-btn {
  min-height: 44px;
  flex: 1 1 140px;
}
.orders-sync-decoy {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}
.orders-sync-decoy input {
  width: 1px;
  min-height: 0;
  padding: 0;
  border: 0;
}
@keyframes orders-search-autofill {
  from { outline-color: currentColor; }
  to { outline-color: currentColor; }
}
#orders-search:-webkit-autofill {
  animation-name: orders-search-autofill;
  animation-duration: 0.001s;
}
.order-card-actions .text-btn {
  min-height: 36px;
  padding: 4px 10px;
  flex: 1 1 72px;
}
.prof-primary {
  background: var(--ink);
  color: #fff;
  border-color: var(--ink);
}
.orders-list-wrap {
  flex: none;
  height: 260px;
  max-height: 260px;
  overflow-y: auto;
  overflow-x: hidden;
  margin: 0 0 12px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #f3f3f3;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}
.orders-list { display: flex; flex-direction: column; gap: 6px; margin: 0; }
.order-card {
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fafafa;
}
.order-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 10px;
  min-width: 0;
}
.order-card h3 { margin: 0; font-size: 0.95rem; overflow-wrap: anywhere; }
.order-card-actions { margin-top: 6px; }
.order-active-mark {
  margin: 4px 0 0;
  font-size: 0.8rem;
  font-weight: 650;
  line-height: 1.3;
}
.orders-backup { margin: 6px 0 8px; }
.orders-sync {
  margin-top: 0;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}
.orders-sync-hint a { color: var(--dim); overflow-wrap: anywhere; }
.orders-key-row input { flex: 1 1 180px; }
@media (max-width: 759px) {
  .prof-dialog { padding: 12px; }
  .prof-dialog.orders-dialog { padding: 12px; }
  .orders-open { width: 100%; }
}
@media (max-width: 520px) {
  .order-card-actions .text-btn {
    padding: 6px 6px;
    font-size: 13px;
    min-width: 0;
    white-space: nowrap;
  }
}
@media (max-width: 420px) {
  .orders-list-wrap {
    height: 200px;
    max-height: 200px;
  }
  .order-card-actions .text-btn { flex: 1 1 0; min-width: 0; }
}
.fields .shape-switch,
.fields .shape-dims { grid-column: 1 / -1; }
.fields.shape-extra {
  grid-template-columns: minmax(0, 1fr);
}
.fields.shape-extra .name,
.fields.shape-extra .remove { grid-column: 1 / -1; }
.shape-dims {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  min-width: 0;
}
.shape-dims .field span { overflow-wrap: anywhere; }
@media (min-width: 760px) {
  .fields.shape-extra {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
  }
  .fields.shape-extra .name,
  .fields.shape-extra .shape-switch,
  .fields.shape-extra .shape-dims { grid-column: 1 / -1; }
  .fields.shape-extra .remove { grid-column: auto; }
  .shape-dims { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
.shape-switch {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  min-width: 0;
}
.shape-btn {
  min-width: 0;
  min-height: 44px;
  padding: 6px 4px;
  border: 1px solid #c8c8c8;
  border-radius: 8px;
  background: #fff;
  font-size: 0.82rem;
  line-height: 1.2;
  white-space: nowrap;
}
.shape-btn[aria-pressed="true"] {
  background: var(--ink);
  color: #fff;
  border-color: var(--ink);
}
@media (max-width: 520px) {
  .shape-switch { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .shape-btn { font-size: 0.9rem; padding: 8px 6px; }
}
`;
}

function bustLocalImports(source, version) {
  return source
    .replace(/(from\s+['"])(\.\/[^'"?]+\.js)(['"])/g, `$1$2?v=${version}$3`)
    .replace(/(import\(['"])(\.\/[^'"?]+\.js)(['"]\))/g, `$1$2?v=${version}$3`);
}

/** Short content hash for /prof/ assets, then ?v= on the page and local imports. */
export function bustProfAssets(files) {
  const hash = createHash('sha256');
  for (const name of Object.keys(files).sort()) {
    hash.update(name);
    hash.update('\0');
    hash.update(files[name]);
    hash.update('\0');
  }
  const version = hash.digest('hex').slice(0, 8);
  const published = {};
  for (const [name, body] of Object.entries(files)) {
    if (name === 'index.html') {
      published[name] = body
        .replace('href="./styles.css"', `href="./styles.css?v=${version}"`)
        .replace('src="./app.js"', `src="./app.js?v=${version}"`);
    } else if (name.endsWith('.js') && typeof body === 'string') {
      published[name] = bustLocalImports(body, version);
    } else {
      published[name] = body;
    }
  }
  return { version, files: published };
}

export function profPageOpeningsSource() {
  return profOpeningsSource()
    .replaceAll('Проём выходит за стену.', 'Вырез выходит за стену.')
    .replaceAll('Проём накладывается на другой.', 'Вырез накладывается на другой.')
    .replace("const name = opening.kind === 'door' ? 'Дверь' : 'Окно';", "const name = 'Вырез';");
}

export function profGestureSource() {
  return readFileSync(resolve(here, 'gesture.mjs'), 'utf8');
}

export function profDuplicateBrowserSource() {
  return `${readFileSync(resolve(here, 'duplicate.mjs'), 'utf8').replaceAll('export ', '').replace('const WALL_LIMIT = wallLimit();\n\n', '')}
function wallOpeningList(wall) {
  const article = wallsEl.querySelector('[data-id="' + cssEscape(wall.id) + '"]');
  return article ? article.querySelector('.opening-list') : null;
}

function duplicateWallButton(wall) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn duplicate-wall';
  button.textContent = 'Дублировать стену';
  button.disabled = !canDuplicateWall(state.walls.length);
  button.addEventListener('click', () => {
    if (!canDuplicateWall(state.walls.length)) return;
    if (!insertWallCopy(state.walls, wall)) return;
    mount();
    saveNow();
  });
  return button;
}
`;
}

export function profRemovedSource() {
  return readFileSync(resolve(here, 'removed.mjs'), 'utf8')
    .replaceAll("from '../v2/layout.js'", "from './layout.js'")
    .replaceAll("from './openings.mjs'", "from './openings.js'");
}

export function profOrdersSource() {
  return readFileSync(resolve(here, 'orders.mjs'), 'utf8');
}

export function profGistSource() {
  return readFileSync(resolve(here, 'gist.mjs'), 'utf8')
    .replaceAll("from './orders.mjs'", "from './orders.js'");
}

export function profOrdersUiSource() {
  return readFileSync(resolve(here, 'orders-ui.mjs'), 'utf8')
    .replaceAll("from './orders.mjs'", "from './orders.js'")
    .replaceAll("from './gist.mjs'", "from './gist.js'");
}

export function profShapesSource() {
  return readFileSync(resolve(here, 'shapes.mjs'), 'utf8')
    .replaceAll("from '../v2/layout.js'", "from './layout.js'")
    .replaceAll("from './openings.mjs'", "from './openings.js'")
    .replaceAll("from './removed.mjs'", "from './removed.js'");
}

export function profPublishedFiles(labelsSource, pdfBundle) {
  return bustProfAssets({
    'index.html': profPageIndexSource(),
    'app.js': profPageAppSource(),
    'openings.js': profPageOpeningsSource(),
    'removed.js': profRemovedSource(),
    'gesture.js': profGestureSource(),
    'orders.js': profOrdersSource(),
    'gist.js': profGistSource(),
    'orders-ui.js': profOrdersUiSource(),
    'shapes.js': profShapesSource(),
    'styles.css': profPageStyleSource(),
    'labels.js': labelsSource,
    'layout.js': readFileSync(resolve(here, '../v2/layout.js'), 'utf8'),
    'steps.js': readFileSync(resolve(here, '../v2/steps.js'), 'utf8'),
    'pdf.js': pdfBundle,
  }).files;
}
