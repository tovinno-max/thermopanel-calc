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
    "import { applyOpenings, openingIssues, openingLabel, placeOpening, WINDOW_PRESET, DOOR_PRESET } from './openings.js';",
    `import { applyOpenings, openingIssues, openingLabel, placeOpening, WINDOW_PRESET, DOOR_PRESET } from './openings.js';
import { applyRemovedPanels, clearedOutlines, hitPanel, isRemoved, panelKey, panelOutline, parseRemovedPanels, toggleRemovedPanel } from './removed.js';
import { shouldToggleDeletedPanel } from './gesture.js';`,
    'imports',
  );
  app = once(app, 'const loaded = load();', 'let deleteMode = false;\nconst loaded = load();', 'delete mode');
  app = once(
    app,
    '  actions.append(stepControl(wall), resetButton(wall), viewControl(wall, article, svg));',
    '  actions.append(stepControl(wall), deleteModeButton(), resetButton(wall), viewControl(wall, article, svg));',
    'delete button',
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
    'size: `${formatMeters(row.wall.widthM)}×${formatMeters(row.wall.heightM)} м`,',
    'size: `${formatMeters(row.wall.widthM)}×${formatMeters(row.wall.heightM)} м${row.removedCount > 0 ? `, Убрано вручную: ${row.removedCount} шт.` : \'\'}`,',
    'pdf removed',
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
  app = once(app, "const preset = kind === 'door' ? DOOR_PRESET : WINDOW_PRESET;", 'const preset = WINDOW_PRESET;', 'cut preset');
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
  return `${app}\n${readFileSync(resolve(here, 'delete.js'), 'utf8')}`;
}

export function profPageIndexSource() {
  return profIndexSource().replace(
    'Окна и двери вычитаются из площади. Панель, которая целиком попала в проём, в заказ не входит. Подрезанная по краю проёма входит целиком.',
    'Вырезы вычитаются из площади. Панель, которая целиком попала в вырез, в заказ не входит. Подрезанная по краю выреза входит целиком.',
  );
}

export function profPageStyleSource() {
  return `${profStyleSource()}
html, body, .page, .summary, .wall, .stage, .canvas-wrap, .drawing, .tools, .stats {
  overflow-anchor: none;
}
.actions-row { flex-wrap: wrap; }
.delete-toggle { min-height: 44px; }
.delete-toggle[aria-pressed="true"] {
  background: var(--ink);
  color: #fff;
  border-color: var(--ink);
}
.delete-hint {
  flex: 1 0 100%;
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

export function profRemovedSource() {
  return readFileSync(resolve(here, 'removed.mjs'), 'utf8')
    .replaceAll("from '../v2/layout.js'", "from './layout.js'")
    .replaceAll("from './openings.mjs'", "from './openings.js'");
}

export function profPublishedFiles(labelsSource, pdfBundle) {
  return bustProfAssets({
    'index.html': profPageIndexSource(),
    'app.js': profPageAppSource(),
    'openings.js': profPageOpeningsSource(),
    'removed.js': profRemovedSource(),
    'gesture.js': profGestureSource(),
    'styles.css': profPageStyleSource(),
    'labels.js': labelsSource,
    'layout.js': readFileSync(resolve(here, '../v2/layout.js'), 'utf8'),
    'steps.js': readFileSync(resolve(here, '../v2/steps.js'), 'utf8'),
    'pdf.js': pdfBundle,
  }).files;
}
