import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { profAppSource, profIndexSource, profOpeningsSource, profStyleSource } from '../prof/patch.mjs';

const here = dirname(fileURLToPath(import.meta.url));

function once(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`color patch missing: ${label}`);
  return source.replace(from, to);
}

export function colorAppSource() {
  let app = profAppSource();
  app = once(app, "const STORAGE_KEY = 'thermopanel-calc-prof';", "const STORAGE_KEY = 'thermopanel-calc-color';", 'key');
  app = once(
    app,
    "import { applyOpenings, openingIssues, openingLabel, placeOpening, WINDOW_PRESET, DOOR_PRESET } from './openings.js';",
    `import { applyOpenings, openingIssues, openingLabel, placeOpening, WINDOW_PRESET, DOOR_PRESET } from './openings.js';
import { brickFaces, clipPolygon, fitOpeningLabel } from './masonry.js';
import { BRICK_COLORS, JOINT_CHOICES, findColor, jointHex } from './palette.js';
import { applyRemovedPanels, clearedOutlines, hitPanel, isRemoved, panelKey, panelOutline, parseRemovedPanels, toggleRemovedPanel } from './removed.js';
import { shouldToggleDeletedPanel } from './gesture.js';`,
    'imports',
  );
  app = once(
    app,
    'const loaded = load();',
    `const appearance = {
  colorId: 'persikovyy',
  jointId: 'sample',
  mode: 'color',
  showBounds: false,
  deleteMode: false,
};
const loaded = load();`,
    'appearance',
  );
  app = once(
    app,
    '    const parsed = JSON.parse(raw);',
    '    const parsed = JSON.parse(raw);\n    rememberAppearance(parsed);',
    'load',
  );
  app = once(
    app,
    'localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, walls }));',
    'localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, walls, appearance }));',
    'save',
  );
  app = once(app, '  wallsEl.replaceChildren();', '  wallsEl.replaceChildren(colorBar());', 'bar');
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
    '  article.append(fields, openingSection(wall), stage, warn, stats);',
    '  article.append(fields, openingSection(wall), stage, warn, restorePanelsButton(wall), stats);',
    'restore button',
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
    const points = outlineOf(panel.orientation)
      .map(([lx, ly]) => \`\${panel.x + lx},\${-(panel.y + ly)}\`)
      .join(' ');
    svgEl('polygon', {
      points,
      fill: '#f7f7f7',
      stroke: '#1a1a1a',
      'stroke-width': 1.15,
      'stroke-linejoin': 'miter',
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }`,
    '  drawFacade(svg, row);',
    'draw',
  );
  app = once(
    app,
    `function drawProfOpenings(svg, row) {
  const openings = (row.wall.openings || []).filter((opening) => opening.widthMm > 0 && opening.heightMm > 0);
  if (!openings.length) return;
  const issues = openingIssues(row.wall.openings || [], row.widthMm, row.heightMm);
  const mmPerPx = row.wall.view?.mmPerPx || 8;
  for (const opening of openings) {
    const invalid = issues.has(opening.id);
    svgEl('rect', {
      x: opening.xMm,
      y: -(opening.yMm + opening.heightMm),
      width: opening.widthMm,
      height: opening.heightMm,
      fill: invalid ? 'rgba(140, 90, 20, 0.08)' : 'rgba(90, 50, 150, 0.14)',
      stroke: invalid ? '#8a5a14' : '#5a3296',
      'stroke-width': 1.6,
      'stroke-dasharray': invalid ? '8 6' : 'none',
      'vector-effect': 'non-scaling-stroke',
    }, svg);
    const text = openingLabel(opening);
    const fontPx = 13;
    const width = text.length * fontPx * 0.62 * mmPerPx;
    const height = fontPx * 1.4 * mmPerPx;
    const cx = opening.xMm + opening.widthMm / 2;
    const cy = -(opening.yMm + opening.heightMm / 2);
    svgEl('rect', {
      x: cx - width / 2,
      y: cy - height / 2,
      width,
      height,
      rx: 3 * mmPerPx,
      fill: '#ffffff',
      stroke: 'none',
    }, svg);
    paintLines(svg, cx, cy, [text], fontPx, mmPerPx, '#3d2a6d', 650);
  }
}`,
    `function drawProfOpenings(svg, row) {
  const openings = (row.wall.openings || []).filter((opening) => opening.widthMm > 0 && opening.heightMm > 0);
  if (!openings.length) return;
  const issues = openingIssues(row.wall.openings || [], row.widthMm, row.heightMm);
  const mmPerPx = row.wall.view?.mmPerPx || 8;
  for (const opening of openings) {
    const invalid = issues.has(opening.id);
    svgEl('rect', {
      x: opening.xMm,
      y: -(opening.yMm + opening.heightMm),
      width: opening.widthMm,
      height: opening.heightMm,
      fill: invalid ? 'none' : '#efefef',
      stroke: invalid ? '#8a5a14' : '#5a3296',
      'stroke-width': 1.6,
      'stroke-dasharray': invalid ? '8 6' : 'none',
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }
  for (const opening of openings) {
    const fitted = fitOpeningLabel(opening, mmPerPx);
    const cx = opening.xMm + opening.widthMm / 2;
    const cy = -(opening.yMm + opening.heightMm / 2);
    svgEl('rect', {
      x: cx - fitted.w / 2,
      y: cy - fitted.h / 2,
      width: fitted.w,
      height: fitted.h,
      rx: 3 * mmPerPx,
      fill: '#ffffff',
      stroke: 'none',
    }, svg);
    paintLines(svg, cx, cy, fitted.lines, fitted.fontPx, mmPerPx, '#3d2a6d', 650);
  }
}`,
    'opening labels',
  );
  app = once(
    app,
    'size: `${formatMeters(row.wall.widthM)}×${formatMeters(row.wall.heightM)} м`,',
    'size: `${formatMeters(row.wall.widthM)}×${formatMeters(row.wall.heightM)} м, ${colorCaption()}${row.removedCount > 0 ? `, Убрано вручную: ${row.removedCount} шт.` : \'\'}`,',
    'pdf',
  );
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
  app = once(
    app,
    "const preset = kind === 'door' ? DOOR_PRESET : WINDOW_PRESET;",
    'const preset = WINDOW_PRESET;',
    'cut preset',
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
    throw new Error('color page still uses opening wording');
  }
  if (app.includes("thermopanel-calc-prof")) throw new Error('color page still uses the prof storage key');
  if (app.includes("thermopanel-calc-v2")) throw new Error('color page uses the root storage key');
  return `${app}\n${readFileSync(resolve(here, 'draw.js'), 'utf8')}`;
}

export function colorIndexSource() {
  return profIndexSource()
    .replace('<title>Проф версия</title>', '<title>Цвет фасада</title>')
    .replace('<h1>Проф версия</h1>', '<h1>Цвет фасада</h1>')
    .replace(
      'Окна и двери вычитаются из площади. Панель, которая целиком попала в проём, в заказ не входит. Подрезанная по краю проёма входит целиком.',
      'Вырезы вычитаются из площади. Панель, которая целиком попала в вырез, в заказ не входит. Подрезанная по краю выреза входит целиком.',
    );
}

export function colorOpeningsSource() {
  return profOpeningsSource()
    .replaceAll('Проём выходит за стену.', 'Вырез выходит за стену.')
    .replaceAll('Проём накладывается на другой.', 'Вырез накладывается на другой.')
    .replace("const name = opening.kind === 'door' ? 'Дверь' : 'Окно';", "const name = 'Вырез';");
}

export function colorStyleSource() {
  return `${profStyleSource()}
.color-board { display: flex; flex-direction: column; gap: 8px; margin: 0 0 12px; min-width: 0; }
.mode-row, .joint-row { display: flex; flex-wrap: wrap; gap: 6px; }
.swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; min-width: 0; }
.swatch, .joint-choice { min-width: 0; max-width: 100%; }
.swatch {
  display: flex; flex-direction: column; gap: 4px; align-items: stretch;
  width: 100%; justify-self: stretch; height: auto; min-height: 72px;
  padding: 6px; border: 1px solid var(--line); border-radius: 10px; background: #fff; text-align: center;
}
.swatch[aria-pressed="true"], .joint-choice[aria-pressed="true"], .mode-row [aria-pressed="true"] {
  border-color: #1a1a1a; box-shadow: inset 0 0 0 1px #1a1a1a;
}
.swatch-preview { display: block; width: 100%; height: 28px; border-radius: 4px; padding: 4px; box-sizing: border-box; }
.swatch-preview i { display: block; height: 100%; border-radius: 2px; }
.swatch b { font-size: 12px; font-weight: 650; line-height: 1.25; white-space: normal; overflow-wrap: anywhere; }
@media (max-width: 420px) {
  .swatches { grid-template-columns: 1fr 1fr; }
  .joint-row .text-btn, .mode-row .text-btn { flex: 1 1 auto; }
}
.bounds-toggle { display: flex; align-items: center; gap: 6px; font-size: 0.9rem; }
.delete-hint { margin: 0; color: var(--muted); font-size: 0.9rem; }
.restore-panels { align-self: start; margin: 8px 0 0; }
.drawing.delete-mode { cursor: pointer; }
.drawing.delete-mode.dragging { cursor: grabbing; }
`;
}

export function colorGestureSource() {
  return readFileSync(resolve(here, 'gesture.mjs'), 'utf8');
}

export function colorRemovedSource() {
  return readFileSync(resolve(here, 'removed.mjs'), 'utf8')
    .replaceAll("from '../v2/layout.js'", "from './layout.js'")
    .replaceAll("from './masonry.mjs'", "from './masonry.js'");
}

export function colorMasonrySource() {
  return readFileSync(resolve(here, 'masonry.mjs'), 'utf8')
    .replaceAll("from '../prof/openings.mjs'", "from './openings.js'")
    .replaceAll("from './palette.mjs'", "from './palette.js'");
}

export function colorPaletteSource() {
  return readFileSync(resolve(here, 'palette.mjs'), 'utf8');
}
