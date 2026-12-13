import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { profAppSource, profIndexSource, profStyleSource } from '../prof/patch.mjs';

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
import { BRICK_COLORS, JOINT_CHOICES, findColor, jointHex } from './palette.js';`,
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
    'size: `${formatMeters(row.wall.widthM)}×${formatMeters(row.wall.heightM)} м, ${colorCaption()}`,',
    'pdf',
  );
  if (app.includes("thermopanel-calc-prof")) throw new Error('color page still uses the prof storage key');
  if (app.includes("thermopanel-calc-v2")) throw new Error('color page uses the root storage key');
  return `${app}\n${readFileSync(resolve(here, 'draw.js'), 'utf8')}`;
}

export function colorIndexSource() {
  return profIndexSource()
    .replace('<title>Проф версия</title>', '<title>Цвет фасада</title>')
    .replace('<h1>Проф версия</h1>', '<h1>Цвет фасада</h1>');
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
`;
}

export function colorMasonrySource() {
  return readFileSync(resolve(here, 'masonry.mjs'), 'utf8')
    .replaceAll("from '../prof/openings.mjs'", "from './openings.js'")
    .replaceAll("from './palette.mjs'", "from './palette.js'");
}

export function colorPaletteSource() {
  return readFileSync(resolve(here, 'palette.mjs'), 'utf8');
}
