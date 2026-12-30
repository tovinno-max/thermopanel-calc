import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

function once(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`prof patch missing: ${label}`);
  return source.replace(from, to);
}

export function profAppSource(rootApp = readFileSync(resolve(here, '../v2/app.js'), 'utf8')) {
  let app = rootApp;
  app = once(
    app,
    "import { SHIFT_STEPS, normalizeShiftStep } from './steps.js';",
    "import { SHIFT_STEPS, normalizeShiftStep } from './steps.js';\nimport { applyOpenings, openingIssues, openingLabel, placeOpening, WINDOW_PRESET, DOOR_PRESET, clampOpeningMm, sanitizeOpening } from './openings.js';",
    'import',
  );
  app = once(app, "const STORAGE_KEY = 'thermopanel-calc-v2';", "const STORAGE_KEY = 'thermopanel-calc-prof';", 'storage');
  app = once(
    app,
    `    widthM: 4,
    heightM: 3,
    offsetX: DEFAULT_OFFSET_X,
    offsetY: DEFAULT_OFFSET_Y,
    step: 10,`,
    `    widthM: 4,
    heightM: 3,
    offsetX: DEFAULT_OFFSET_X,
    offsetY: DEFAULT_OFFSET_Y,
    step: 10,
    openings: [],`,
    'new wall',
  );
  app = once(
    app,
    `  const layout = layoutWall(widthMm, heightMm, wall.offsetX, wall.offsetY);
  wall.offsetX = layout.offsetX;
  wall.offsetY = layout.offsetY;
  const area = widthMm > 0 && heightMm > 0 ? (widthMm * heightMm) / 1_000_000 : 0;
  return {
    wall,
    widthMm,
    heightMm,
    area,
    layout,
    order: layout.overflow ? 0 : panelsWithMargin(layout.total),
  };`,
    `  const layout = layoutWall(widthMm, heightMm, wall.offsetX, wall.offsetY);
  wall.offsetX = layout.offsetX;
  wall.offsetY = layout.offsetY;
  const gross = widthMm > 0 && heightMm > 0 ? (widthMm * heightMm) / 1_000_000 : 0;
  const applied = applyOpenings(layout, widthMm, heightMm, wall.openings || []);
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
    'evaluate',
  );
  app = once(app, '  summaryEl.append(grid, actions);', `  const holes = ready.reduce((sum, row) => sum + (row.openingArea || 0), 0);
  const holeNote = document.createElement('p');
  holeNote.className = 'opening-total';
  holeNote.hidden = !(holes > 0);
  holeNote.textContent = holes > 0 ? \`Площадь проёмов: \${formatArea(holes)}. Площадь стен указана уже без них.\` : '';
  summaryEl.append(grid, holeNote, actions);`, 'summary');
  app = once(
    app,
    '    lines.push(`Площадь: ${formatArea(row.area)}`);',
    '    lines.push(`Площадь: ${formatArea(row.area)}`);\n    if (row.openingArea > 0) lines.push(`Проёмы: ${formatArea(row.openingArea)}`);',
    'copy',
  );
  app = once(
    app,
    '  article.append(fields, stage, warn, stats);',
    '  article.append(fields, openingSection(wall), stage, warn, stats);',
    'card',
  );
  app = once(
    app,
    '  const { wall, layout, area, order, widthMm, heightMm } = row;',
    '  const { wall, layout, area, openingArea, order, widthMm, heightMm } = row;',
    'card row',
  );
  app = once(
    app,
    '  const ox = article.querySelector(\'[data-ox]\');',
    '  refreshOpeningHints(article, wall, widthMm, heightMm);\n  const ox = article.querySelector(\'[data-ox]\');',
    'hints',
  );
  app = once(
    app,
    '  fillStats(article, { area, layout, order, wall });',
    '  fillStats(article, { area, openingArea, layout, order, wall });',
    'stats call',
  );
  app = once(
    app,
    `        ['Площадь стены', formatArea(data.area), 'area'],
        ['Всего панелей', intFmt.format(data.layout.total), 'total'],`,
    `        ['Площадь стены', formatArea(data.area), 'area'],
        ['Площадь проёмов', formatArea(data.openingArea || 0), 'openings'],
        ['Всего панелей', intFmt.format(data.layout.total), 'total'],`,
    'stats',
  );
  app = once(
    app,
    '    offsetY: keepOffset ? finiteOffset(value.offsetY, DEFAULT_OFFSET_Y) : DEFAULT_OFFSET_Y,\n    step: normalizeShiftStep(value.step),',
    '    offsetY: keepOffset ? finiteOffset(value.offsetY, DEFAULT_OFFSET_Y) : DEFAULT_OFFSET_Y,\n    step: normalizeShiftStep(value.step),\n    openings: parseProfOpenings(value.openings),',
    'parse',
  );
  app = once(
    app,
    '  if (fitted || !svg.isConnected) includeAnnotations(svg, plan);\n};',
    '  if (fitted || !svg.isConnected) includeAnnotations(svg, plan);\n  drawProfOpenings(svg, row);\n};',
    'draw',
  );
  app = once(
    app,
    '      area: formatArea(row.area),',
    '      area: row.openingArea > 0 ? `${formatArea(row.area)}, проёмы ${formatArea(row.openingArea)}` : formatArea(row.area),',
    'pdf',
  );
  if (app.includes("const STORAGE_KEY = 'thermopanel-calc-v2'")) throw new Error('prof patch left the root storage key');
  return `${app}\n${readFileSync(resolve(here, 'extra.js'), 'utf8')}`;
}

export function profIndexSource(html = readFileSync(resolve(here, '../v2/index.html'), 'utf8')) {
  return html
    .replace('<title>Раскладка термопанелей</title>', '<title>Проф версия</title>')
    .replace('<h1>Раскладка термопанелей</h1>', '<h1>Проф версия</h1>')
    .replace('href="./v1/"', 'href="../"')
    .replace('Старая версия', 'Обычная версия')
    .replace(
      'Панель 1000×600 мм целиком, красная линия — край стены. Шаг 875 мм, ряд 600 мм, нечётный\n          ряд сдвинут на 500 мм. Подрезанная панель входит в заказ целиком.',
      'Панель 1000×600 мм целиком, красная линия — край стены. Окна и двери вычитаются из площади. Панель, которая целиком попала в проём, в заказ не входит. Подрезанная по краю проёма входит целиком.',
    );
}

export function profStyleSource(css = readFileSync(resolve(here, '../v2/styles.css'), 'utf8')) {
  return `${css}
.openings {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
  min-width: 0;
}
.openings h2 { margin: 0; font-size: 1rem; }
.opening-actions, .opening { min-width: 0; }
.opening-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.opening {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
}
.opening-name { grid-column: 1 / -1; margin: 0; font-weight: 650; }
.opening-remove, .opening-hint, .opening-empty, .opening-total { grid-column: 1 / -1; }
.opening-hint, .opening-total { margin: 0; color: #8a3b00; font-size: 0.85rem; }
.opening-empty { margin: 0; color: var(--muted); }
@media (min-width: 800px) {
  .opening { grid-template-columns: 72px repeat(4, minmax(0, 1fr)) auto; align-items: end; }
  .opening-name { grid-column: auto; align-self: center; }
  .opening-remove { grid-column: auto; white-space: nowrap; }
  .opening-hint { grid-column: 1 / -1; }
}
`;
}

export function profOpeningsSource() {
  return readFileSync(resolve(here, 'openings.mjs'), 'utf8').replaceAll(
    "from '../v2/layout.js'",
    "from './layout.js'",
  );
}
