import {
  PANEL_H_MM,
  PANEL_W_MM,
  PERIOD_X_MM,
  PERIOD_Y_MM,
  layoutWall,
  metersToMm,
  offsetBounds,
  outlineOf,
  panelsWithMargin,
  sideTipLocalY,
} from './layout.js';
import { planAnnotations } from './labels.js';
import { SHIFT_STEPS, normalizeShiftStep } from './steps.js';

const ICON = {
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2-4.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M19 4v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v5M12 3l-2 2M12 3l2 2M12 21v-5M12 21l-2-2M12 21l2-2M3 12h5M3 12l2-2M3 12l2 2M21 12h-5M21 12l-2-2M21 12l-2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};

function svgFrom(markup) {
  const template = document.createElement('template');
  template.innerHTML = markup;
  return template.content.firstElementChild;
}

const STORAGE_KEY = 'thermopanel-calc-v2';
const SVG_NS = 'http://www.w3.org/2000/svg';
const DIM = '#1a4e89';
const WALL = '#d40000';

const areaFmt = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const intFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const metreFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

const summaryEl = document.querySelector('#summary');
const hintEl = document.querySelector('#hint');
const periodEl = document.querySelector('#period');
const wallsEl = document.querySelector('#walls');
const addButton = document.querySelector('#add');

const loaded = load();
const state = { walls: loaded.walls };
let saveTimer = 0;
if (loaded.repaired) saveNow();
let lastRows = [];

const pointers = new Map();
let gesture = null;

const xBounds = offsetBounds(PERIOD_X_MM);
const yBounds = offsetBounds(PERIOD_Y_MM);
hintEl.textContent =
  '1 палец или мышь — листы. 2 пальца — масштаб и сдвиг вида. Стрелки сдвигают на выбранный шаг.';
periodEl.textContent =
  `Смещение округляется до миллиметра и укладывается в период раскладки: по горизонтали ${xBounds.min}…${xBounds.max} мм ` +
  `(период ${PERIOD_X_MM} мм), по вертикали ${yBounds.min}…${yBounds.max} мм (период ${PERIOD_Y_MM} мм, два ряда). ` +
  `Та же картинка второй раз не показывается. Проёмы не вычитаются. Запас на заказ — 5%. На узком экране чертёж сразу открыт крупно, кнопка «Вся стена» показывает стену целиком.`;

addButton.addEventListener('click', () => {
  state.walls.push({
    id: crypto.randomUUID(),
    name: `Стена ${state.walls.length + 1}`,
    widthM: 4,
    heightM: 3,
    offsetX: 0,
    offsetY: 0,
    step: 10,
  });
  mount();
  saveNow();
  const fields = wallsEl.querySelectorAll('input[data-name]');
  const last = fields[fields.length - 1];
  if (last) last.focus();
});

window.addEventListener('resize', () => refresh());
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const open = document.querySelector('.wall.fullscreen');
  if (!open) return;
  const wall = state.walls.find((item) => item.id === open.dataset.id);
  if (wall) toggleFull(open, wall);
});

function mount() {
  wallsEl.replaceChildren();
  if (state.walls.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Стен пока нет. Добавьте стену — ширину и высоту указывают в метрах.';
    wallsEl.append(empty);
  }
  for (const wall of state.walls) wallsEl.append(wallCard(wall));
  refresh();
}

function refresh() {
  lastRows = state.walls.map(evaluate);
  fillSummary(lastRows);
  for (const row of lastRows) fillCard(row);
}

function evaluate(wall) {
  const widthMm = metersToMm(wall.widthM);
  const heightMm = metersToMm(wall.heightM);
  const layout = layoutWall(widthMm, heightMm, wall.offsetX, wall.offsetY);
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
  };
}

function fillSummary(rows) {
  const ready = rows.filter((row) => row.area > 0 && !row.layout.overflow);
  const area = ready.reduce((sum, row) => sum + row.area, 0);
  const panels = ready.reduce((sum, row) => sum + row.layout.total, 0);
  const whole = ready.reduce((sum, row) => sum + row.layout.whole, 0);
  const cut = ready.reduce((sum, row) => sum + row.layout.cut, 0);
  const order = ready.reduce((sum, row) => sum + row.order, 0);
  const items = [
    ['sum-area', 'Площадь стен', formatArea(area)],
    ['sum-panels', 'Всего панелей', intFmt.format(panels)],
    ['sum-whole', 'Целых', intFmt.format(whole)],
    ['sum-cut', 'С подрезкой', intFmt.format(cut)],
    ['sum-order', 'К заказу, запас 5%', `${intFmt.format(order)} шт.`],
  ];
  summaryEl.replaceChildren();
  const grid = document.createElement('div');
  grid.className = 'summary-grid';
  for (const [id, label, value] of items) {
    const box = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = label;
    const number = document.createElement('strong');
    number.id = id;
    number.textContent = value;
    box.append(name, number);
    grid.append(box);
  }
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'text-btn copy';
  copy.id = 'copy-result';
  copy.textContent = 'Скопировать итог';
  copy.addEventListener('click', () => copySummary(copy));
  const pdfButton = document.createElement('button');
  pdfButton.type = 'button';
  pdfButton.className = 'text-btn copy';
  pdfButton.id = 'download-pdf';
  pdfButton.textContent = 'Скачать PDF';
  pdfButton.addEventListener('click', () => downloadPdf(pdfButton));
  const actions = document.createElement('div');
  actions.className = 'summary-actions';
  actions.append(copy, pdfButton);
  summaryEl.append(grid, actions);
}

function resultText() {
  const lines = [];
  const ready = lastRows.filter((row) => row.area > 0 && !row.layout.overflow);
  for (const row of ready) {
    lines.push(
      `${row.wall.name || 'Стена'}: ${formatMeters(row.wall.widthM)}×${formatMeters(row.wall.heightM)} м`,
    );
    lines.push(`Площадь: ${formatArea(row.area)}`);
    lines.push(`Панелей: ${row.layout.total} (целых ${row.layout.whole}, с подрезкой ${row.layout.cut})`);
    lines.push(`Смещение: ${formatOffset(row.wall.offsetX)} мм, ${formatOffset(row.wall.offsetY)} мм`);
    lines.push(`К заказу, запас 5%: ${row.order} шт.`);
    lines.push('');
  }
  const area = ready.reduce((sum, row) => sum + row.area, 0);
  const panels = ready.reduce((sum, row) => sum + row.layout.total, 0);
  const whole = ready.reduce((sum, row) => sum + row.layout.whole, 0);
  const cut = ready.reduce((sum, row) => sum + row.layout.cut, 0);
  const order = ready.reduce((sum, row) => sum + row.order, 0);
  lines.push('Итого');
  lines.push(`Площадь: ${formatArea(area)}`);
  lines.push(`Панелей: ${panels} (целых ${whole}, с подрезкой ${cut})`);
  lines.push(`К заказу, запас 5%: ${order} шт.`);
  return lines.join('\n');
}

async function copySummary(button) {
  const text = resultText();
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  const previous = button.textContent;
  button.textContent = 'Скопировано';
  window.setTimeout(() => {
    button.textContent = previous;
  }, 1600);
}

function wallCard(wall) {
  const article = document.createElement('article');
  article.className = 'wall';
  article.dataset.id = wall.id;

  const fields = document.createElement('div');
  fields.className = 'fields';
  fields.append(
    labeledInput('Название', 'text', wall.name, 'name', (value) => {
      wall.name = value.slice(0, 80);
      refresh();
      scheduleSave();
    }),
    labeledInput('Ширина, м', 'number', wall.widthM, 'width', (value) => {
      wall.widthM = parseMeters(value);
      refresh();
      scheduleSave();
    }),
    labeledInput('Высота, м', 'number', wall.heightM, 'height', (value) => {
      wall.heightM = parseMeters(value);
      refresh();
      scheduleSave();
    }),
  );
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove';
  remove.textContent = 'Удалить';
  remove.addEventListener('click', () => {
    state.walls = state.walls.filter((item) => item.id !== wall.id);
    mount();
    saveNow();
  });
  fields.append(remove);

  const tools = document.createElement('div');
  tools.className = 'tools';

  const wrap = document.createElement('div');
  wrap.className = 'canvas-wrap';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'drawing');
  svg.setAttribute('role', 'img');
  svg.tabIndex = 0;
  wrap.append(svg);
  const arrows = document.createElement('div');
  arrows.className = 'tool-row arrows-row';
  arrows.append(nudgeControl(wall));
  const actions = document.createElement('div');
  actions.className = 'tool-row actions-row';
  actions.append(stepControl(wall), resetButton(wall), viewControl(wall, article, svg));
  tools.append(arrows, actions);
  bindDrag(svg, wall);

  const warn = document.createElement('p');
  warn.className = 'warn';
  warn.hidden = true;

  const stats = document.createElement('dl');
  stats.className = 'stats';

  const stage = document.createElement('div');
  stage.className = 'stage';
  stage.append(wrap, tools);
  article.append(fields, stage, warn, stats);
  return article;
}

function labeledInput(label, type, value, kind, onInput) {
  const field = document.createElement('label');
  field.className = kind === 'name' ? 'field name' : 'field';
  const caption = document.createElement('span');
  caption.textContent = label;
  const input = document.createElement('input');
  input.type = type;
  input.value = String(value);
  input.autocomplete = 'off';
  if (kind === 'name') {
    input.maxLength = 80;
    input.dataset.name = '1';
  } else {
    input.type = 'text';
    input.inputMode = 'decimal';
    input.enterKeyHint = 'done';
    input.dataset.meters = kind;
    input.addEventListener('wheel', () => input.blur(), { passive: true });
  }
  input.addEventListener('input', () => onInput(input.value));
  field.append(caption, input);
  return field;
}

function stepControl(wall) {
  const field = document.createElement('fieldset');
  field.className = 'step';
  const legend = document.createElement('legend');
  legend.textContent = 'Шаг';
  field.append(legend);
  wall.step = normalizeShiftStep(wall.step);
  for (const step of SHIFT_STEPS) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = `step-${wall.id}`;
    input.value = String(step);
    input.checked = wall.step === step;
    input.addEventListener('change', () => {
      if (input.checked) {
        wall.step = step;
        refresh();
        saveNow();
      }
    });
    label.append(input, document.createTextNode(String(step)));
    label.setAttribute('aria-label', `Шаг ${step} мм`);
    field.append(label);
  }
  const unit = document.createElement('span');
  unit.className = 'step-unit';
  unit.textContent = 'мм';
  unit.setAttribute('aria-hidden', 'true');
  field.append(unit);
  return field;
}

function nudgeControl(wall) {
  const box = document.createElement('div');
  box.className = 'nudges';
  box.append(
    nudgeRow(wall, [
      ['left', '←', -1, 0],
      ['right', '→', 1, 0],
    ], 'ox', '↔'),
    nudgeRow(wall, [
      ['down', '↓', 0, -1],
      ['up', '↑', 0, 1],
    ], 'oy', '↕'),
  );
  return box;
}

function resetButton(wall) {
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'text-btn icon-btn';
  reset.dataset.reset = '1';
  reset.innerHTML = `${ICON.reset}<span class="btn-label">Сброс</span>`;
  reset.title = 'Сбросить сдвиг';
  reset.addEventListener('click', () => {
    wall.offsetX = 0;
    wall.offsetY = 0;
    refresh();
    saveNow();
  });
  return reset;
}

function nudgeRow(wall, buttons, counterName, caption) {
  const row = document.createElement('div');
  row.className = 'nudge';
  for (const [dir, glyph, sx, sy] of buttons) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.dir = dir;
    button.textContent = glyph;
    button.addEventListener('click', () => {
      wall.offsetX += sx * wall.step;
      wall.offsetY += sy * wall.step;
      refresh();
      saveNow();
    });
    row.append(button);
  }
  const counter = document.createElement('span');
  counter.className = 'counter';
  counter.append(document.createTextNode(`${caption} `));
  const strong = document.createElement('strong');
  strong.dataset[counterName] = '1';
  strong.textContent = '0';
  counter.append(strong, document.createTextNode(' мм'));
  row.append(counter);
  return row;
}

function viewControl(wall, article, svg) {
  const box = document.createElement('div');
  box.className = 'view-controls';
  const buttons = [
    ['zoom-out', ICON.minus, '−', 'Мельче', () => zoomBy(wall, svg, 1.3)],
    ['zoom-in', ICON.plus, '+', 'Крупнее', () => zoomBy(wall, svg, 1 / 1.3)],
    ['fit', '', 'Вся', 'Показать стену целиком', () => fitWall(wall)],
    ['full', ICON.full, 'Экран', 'Открыть чертёж на весь экран', () => toggleFull(article, wall)],
  ];
  for (const [name, icon, text, label, action] of buttons) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = name === 'fit' ? 'text-btn icon-btn text-only' : 'text-btn icon-btn';
    button.dataset.view = name;
    button.innerHTML = `${icon}<span class="btn-label">${text}</span>`;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.addEventListener('click', action);
    box.append(button);
  }
  return box;
}

function zoomBy(wall, svg, factor) {
  ensureView(wall);
  const fit = wall.view.fit || wall.view.mmPerPx || 10;
  const next = clampMm(wall.view.mmPerPx * factor, fit);
  const box = svg.getBoundingClientRect();
  applyZoom(wall, svg, box.left + box.width / 2, box.top + box.height / 2, next, {
    x: wall.view.focusX,
    y: wall.view.focusY,
  });
  refresh();
}

function fitWall(wall) {
  ensureView(wall);
  wall.view.forceFit = true;
  wall.view.userZoom = true;
  refresh();
}

function toggleFull(article, wall) {
  const open = !article.classList.contains('fullscreen');
  for (const other of wallsEl.querySelectorAll('.wall.fullscreen')) {
    other.classList.remove('fullscreen');
  }
  article.classList.toggle('fullscreen', open);
  document.body.classList.toggle('fullscreen-open', open);
  const button = article.querySelector('[data-view="full"]');
  if (button) {
    const label = button.querySelector('.btn-label');
    if (label) label.textContent = open ? 'Закрыть' : 'Экран';
    const mark = svgFrom(open ? ICON.close : ICON.full);
    const current = button.querySelector('svg');
    if (current) current.replaceWith(mark);
    else button.prepend(mark);
    const tip = open ? 'Закрыть полный экран' : 'Открыть чертёж на весь экран';
    button.setAttribute('aria-label', tip);
    button.title = tip;
  }
  if (open) {
    ensureView(wall);
    wall.view.forceFit = true;
    wall.view.userZoom = true;
  }
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => refresh());
  });
}

function bindDrag(svg, wall) {
  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, svg, wall });
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      /* Synthetic events in tests have nothing to capture. */
    }
    document.documentElement.classList.add('drag-lock');
    svg.classList.add('dragging');
    gesture = null;
    beginGesture(svg, wall);
  }, { passive: false });

  svg.addEventListener('pointermove', (event) => {
    const point = pointers.get(event.pointerId);
    if (!point || point.svg !== svg) return;
    event.preventDefault();
    point.x = event.clientX;
    point.y = event.clientY;
    moveGesture(svg, wall);
  }, { passive: false });

  const end = (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    gesture = null;
    const left = [...pointers.values()].filter((point) => point.svg === svg);
    if (left.length === 0) {
      svg.classList.remove('dragging');
      if (pointers.size === 0) document.documentElement.classList.remove('drag-lock');
      saveNow();
      return;
    }
    beginGesture(svg, wall);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('contextmenu', (event) => event.preventDefault());
  svg.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const fit = wall.view?.fit || wall.view?.mmPerPx || 10;
    const next = clampMm((wall.view?.mmPerPx || fit) * (event.deltaY > 0 ? 1.12 : 1 / 1.12), fit);
    const world = clientToWorld(svg, wall, event.clientX, event.clientY);
    applyZoom(wall, svg, event.clientX, event.clientY, next, world);
    refresh();
  }, { passive: false });
  svg.addEventListener('keydown', (event) => {
    const step = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    }[event.key];
    if (event.key === 'Escape') {
      const article = svg.closest('.wall');
      if (article?.classList.contains('fullscreen')) toggleFull(article, wall);
      return;
    }
    if (!step) return;
    event.preventDefault();
    wall.offsetX += step[0] * wall.step;
    wall.offsetY += step[1] * wall.step;
    refresh();
    saveNow();
  });
}

function pointsOn(svg) {
  return [...pointers.values()].filter((point) => point.svg === svg);
}

function beginGesture(svg, wall) {
  const pts = pointsOn(svg);
  ensureView(wall);
  if (pts.length >= 2) {
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;
    gesture = {
      mode: 'view',
      dist,
      midX,
      midY,
      mm: wall.view.mmPerPx,
      world: clientToWorld(svg, wall, midX, midY),
    };
    return;
  }
  if (pts.length === 1) {
    gesture = {
      mode: 'sheets',
      x: pts[0].x,
      y: pts[0].y,
      ox: wall.offsetX,
      oy: wall.offsetY,
      mm: wall.view.mmPerPx || mmPerPxOf(svg),
    };
  }
}

function moveGesture(svg, wall) {
  const pts = pointsOn(svg);
  if (!gesture) beginGesture(svg, wall);
  if (!gesture) return;
  if (gesture.mode === 'view' && pts.length >= 2) {
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;
    const fit = wall.view.fit || gesture.mm;
    const next = clampMm(gesture.mm * (gesture.dist / dist), fit);
    applyZoom(wall, svg, midX, midY, next, gesture.world);
    refresh();
    return;
  }
  if (gesture.mode === 'sheets' && pts.length === 1) {
    const dx = (pts[0].x - gesture.x) * gesture.mm;
    const dy = -(pts[0].y - gesture.y) * gesture.mm;
    wall.offsetX = gesture.ox + dx;
    wall.offsetY = gesture.oy + dy;
    refresh();
  }
}

function applyZoom(wall, svg, clientX, clientY, mmPerPx, world) {
  ensureView(wall);
  wall.view.userZoom = true;
  wall.view.forceFit = false;
  wall.view.mmPerPx = mmPerPx;
  const box = svg.getBoundingClientRect();
  const px = clientX - (box.left + box.width / 2);
  const py = clientY - (box.top + box.height / 2);
  wall.view.focusX = world.x - px * mmPerPx;
  wall.view.focusY = world.y + py * mmPerPx;
}

function clientToWorld(svg, wall, clientX, clientY) {
  const box = svg.getBoundingClientRect();
  const px = clientX - (box.left + box.width / 2);
  const py = clientY - (box.top + box.height / 2);
  const mm = wall.view?.mmPerPx || mmPerPxOf(svg);
  return {
    x: (wall.view?.focusX ?? 0) + px * mm,
    y: (wall.view?.focusY ?? 0) - py * mm,
  };
}

function ensureView(wall) {
  if (!wall.view) wall.view = { mmPerPx: null, focusX: 0, focusY: 0, userZoom: false, forceFit: false, fit: 10 };
  return wall.view;
}

function clampMm(value, fit) {
  const coarsest = Math.max(2.4, fit * 1.15);
  return Math.min(Math.max(value, 2.4), coarsest);
}

function mmPerPxOf(svg) {
  const box = svg.getBoundingClientRect();
  const width = svg.viewBox.baseVal.width;
  if (box.width < 1 || !width) return 1;
  return width / box.width;
}

function fillCard(row) {
  const { wall, layout, area, order, widthMm, heightMm } = row;
  const article = wallsEl.querySelector(`[data-id="${cssEscape(wall.id)}"]`);
  if (!article) return;
  const svg = article.querySelector('svg');
  const warn = article.querySelector('.warn');
  const ox = article.querySelector('[data-ox]');
  const oy = article.querySelector('[data-oy]');
  ox.textContent = formatOffset(wall.offsetX);
  oy.textContent = formatOffset(wall.offsetY);
  for (const button of article.querySelectorAll('[data-dir]')) {
    const names = { left: 'влево', right: 'вправо', up: 'вверх', down: 'вниз' };
    button.setAttribute('aria-label', `Сдвинуть ${names[button.dataset.dir]} на ${wall.step} мм`);
  }
  article.querySelector('[data-reset]').setAttribute('aria-label', `Сбросить сдвиг стены ${wall.name || 'без названия'}`);

  const label = `Раскладка «${wall.name || 'стена'}», ${formatMeters(wall.widthM)} на ${formatMeters(wall.heightM)} м, смещение ${formatOffset(wall.offsetX)} на ${formatOffset(wall.offsetY)} мм`;
  svg.setAttribute('aria-label', label);
  svg.replaceChildren();
  const title = svgEl('title', {}, svg);
  title.textContent = label;

  if (!(widthMm > 0) || !(heightMm > 0)) {
    warn.hidden = false;
    warn.textContent = 'Укажите ширину и высоту больше нуля.';
    svg.setAttribute('viewBox', '0 0 320 80');
    fillStats(article, null);
    return;
  }
  if (layout.overflow) {
    warn.hidden = false;
    warn.textContent = 'Слишком большая стена для чертежа. Укажите сторону до 80 м.';
    svg.setAttribute('viewBox', '0 0 320 80');
    fillStats(article, null);
    return;
  }
  warn.hidden = true;
  const wrap = svg.parentElement;
  if (article.classList.contains('fullscreen')) wrap.style.height = '';
  else sizeCanvas(wrap);
  const cssW = Math.max(240, svg.getBoundingClientRect().width || wrap.clientWidth || 320);
  const cssH = Math.max(180, svg.getBoundingClientRect().height || wrap.clientHeight || 320);
  drawLayout(svg, row, cssW, cssH);
  fillStats(article, { area, layout, order, wall });
}

function sizeCanvas(wrap) {
  const narrow = window.innerWidth < 760;
  const width = wrap.clientWidth || 320;
  if (!narrow) {
    wrap.style.height = `${Math.round(Math.max(420, Math.min(width * 0.42, 560)))}px`;
    return;
  }
  const tools = wrap.parentElement?.querySelector('.tools');
  const toolsH = tools ? tools.offsetHeight : 96;
  const top = wrap.getBoundingClientRect().top;
  const available = window.innerHeight - Math.max(0, top) - toolsH - 12;
  wrap.style.height = `${Math.round(Math.max(200, available))}px`;
}

function fillStats(article, data) {
  const stats = article.querySelector('.stats');
  stats.replaceChildren();
  const items = data
    ? [
        ['Площадь стены', formatArea(data.area), 'area'],
        ['Всего панелей', intFmt.format(data.layout.total), 'total'],
        ['Целых', intFmt.format(data.layout.whole), 'whole'],
        ['С подрезкой', intFmt.format(data.layout.cut), 'cut'],
        ['Смещение', `${formatOffset(data.wall.offsetX)} мм, ${formatOffset(data.wall.offsetY)} мм`, 'shift'],
        ['К заказу, запас 5%', `${intFmt.format(data.order)} шт.`, 'order'],
      ]
    : [
        ['Площадь стены', '—', 'area'],
        ['Всего панелей', '—', 'total'],
        ['Целых', '—', 'whole'],
        ['С подрезкой', '—', 'cut'],
        ['Смещение', '—', 'shift'],
        ['К заказу, запас 5%', '—', 'order'],
      ];
  for (const [label, value, key] of items) {
    const box = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    const number = document.createElement('dd');
    number.dataset[key] = '1';
    number.textContent = value;
    box.append(term, number);
    stats.append(box);
  }
}

function drawLayout(svg, row, cssWidth, cssHeight) {
  const { widthMm, heightMm, layout, wall } = row;
  const narrow = cssWidth < 700;
  const mmPerPx = frameView(wall, widthMm, heightMm, cssWidth, cssHeight, narrow);
  const viewW = cssWidth * mmPerPx;
  const viewH = cssHeight * mmPerPx;
  const originX = wall.view.focusX - viewW / 2;
  const top = wall.view.focusY + viewH / 2;
  svg.setAttribute('viewBox', `${originX} ${-top} ${viewW} ${viewH}`);

  svgEl('rect', {
    x: originX,
    y: -top,
    width: viewW,
    height: viewH,
    fill: '#efefef',
  }, svg);

  const metreStep = 1000 / mmPerPx < 28 ? 2000 : 1000;
  for (let x = 0; x <= widthMm; x += 1000) {
    svgEl('line', {
      x1: x, y1: 0, x2: x, y2: -heightMm,
      stroke: '#e3e3e3', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke',
    }, svg);
  }
  for (let y = 0; y <= heightMm; y += 1000) {
    svgEl('line', {
      x1: 0, y1: -y, x2: widthMm, y2: -y,
      stroke: '#e3e3e3', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke',
    }, svg);
  }

  for (const panel of layout.panels) {
    const points = outlineOf(panel.orientation)
      .map(([lx, ly]) => `${panel.x + lx},${-(panel.y + ly)}`)
      .join(' ');
    svgEl('polygon', {
      points,
      fill: '#f7f7f7',
      stroke: '#1a1a1a',
      'stroke-width': 1.15,
      'stroke-linejoin': 'miter',
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }

  const taken = [];
  const reserve = (x, y, wPx, hPx) => {
    const box = {
      l: x / mmPerPx - wPx / 2,
      r: x / mmPerPx + wPx / 2,
      t: y / mmPerPx - hPx / 2,
      b: y / mmPerPx + hPx / 2,
    };
    for (const other of taken) {
      if (box.l < other.r && box.r > other.l && box.t < other.b && box.b > other.t) return false;
    }
    taken.push(box);
    return true;
  };

  const placeLabel = (panel, preferred, fill) => {
    const text = `${panel.remainW}×${panel.remainH}`;
    const boxW = (panel.cut ? panel.remainW : PANEL_W_MM) / mmPerPx - 16;
    const boxH = (panel.cut ? panel.remainH : PANEL_H_MM) / mmPerPx - 10;
    const fitted = fitInside(text, boxW, boxH, preferred);
    if (!fitted) return;
    const cx = (Math.max(panel.x, 0) + Math.min(panel.x + PANEL_W_MM, widthMm)) / 2;
    const cy = -((Math.max(panel.y, 0) + Math.min(panel.y + PANEL_H_MM, heightMm)) / 2);
    const wPx = Math.max(...fitted.lines.map((line) => measureText(line, fitted.font)));
    const hPx = fitted.lines.length * fitted.font * 1.15 + 2;
    if (!reserve(cx, cy, wPx, hPx)) return;
    paintLines(svg, cx, cy, fitted.lines, fitted.font, mmPerPx, fill, panel.cut ? 650 : 500);
  };

  for (const panel of layout.panels) {
    if (!panel.cut) placeLabel(panel, 12, '#8d8d8d');
  }
  for (const panel of layout.panels) {
    if (panel.cut) placeLabel(panel, narrow ? 12 : 14, DIM);
  }

  svgEl('rect', {
    x: 0,
    y: -heightMm,
    width: widthMm,
    height: heightMm,
    fill: 'none',
    stroke: WALL,
    'stroke-width': 2.4,
    'vector-effect': 'non-scaling-stroke',
  }, svg);

  drawAxes(svg, widthMm, heightMm, mmPerPx, metreStep, reserve, narrow);

  for (const panel of layout.panels) {
    const x0 = Math.max(panel.x, 0);
    const x1 = Math.min(panel.x + PANEL_W_MM, widthMm);
    const y0 = Math.max(panel.y, 0);
    const y1 = Math.min(panel.y + PANEL_H_MM, heightMm);
    const xMid = (x0 + x1) / 2;
    const yMid = -((y0 + y1) / 2);
    if (panel.cutLeft > 0) {
      const yTip = -(panel.y + sideTipLocalY(panel.orientation, 'left'));
      drawDim(svg, panel.tipLeft, yTip, 0, yTip, String(panel.cutLeft), mmPerPx, reserve, 'left', widthMm, heightMm);
    }
    if (panel.cutRight > 0) {
      const yTip = -(panel.y + sideTipLocalY(panel.orientation, 'right'));
      drawDim(svg, panel.tipRight, yTip, widthMm, yTip, String(panel.cutRight), mmPerPx, reserve, 'right', widthMm, heightMm);
    }
    if (panel.cutBottom > 0) {
      drawDim(svg, xMid, -panel.tipBottom, xMid, 0, String(panel.cutBottom), mmPerPx, reserve, 'bottom', widthMm, heightMm);
    }
    if (panel.cutTop > 0) {
      drawDim(svg, xMid, -panel.tipTop, xMid, -heightMm, String(panel.cutTop), mmPerPx, reserve, 'top', widthMm, heightMm);
    }
  }
}

function measureText(line, fontPx) {
  return line.length * fontPx * 0.72;
}

function frameView(wall, widthMm, heightMm, cssW, cssH, narrow) {
  const view = ensureView(wall);
  const contentW = widthMm + PANEL_W_MM * 2;
  const contentH = heightMm + PANEL_H_MM * 2;
  const fit = Math.max(contentW / cssW, contentH / cssH);
  view.fit = fit;
  if (view.forceFit) {
    view.mmPerPx = fit;
    view.focusX = widthMm / 2;
    view.focusY = heightMm / 2;
    view.forceFit = false;
    view.userZoom = true;
  } else if (!view.userZoom || view.mmPerPx == null) {
    const readable = 1000 / 92;
    if (narrow && fit > readable) {
      view.mmPerPx = readable;
      view.focusX = -380 + (cssW * readable) / 2;
      view.focusY = heightMm / 2;
    } else {
      view.mmPerPx = fit;
      view.focusX = widthMm / 2;
      view.focusY = heightMm / 2;
    }
  }
  view.mmPerPx = clampMm(view.mmPerPx, fit);
  const halfW = (cssW * view.mmPerPx) / 2;
  const halfH = (cssH * view.mmPerPx) / 2;
  const minX = -PANEL_W_MM - 200;
  const maxX = widthMm + PANEL_W_MM + 200;
  const minY = -PANEL_H_MM - 160;
  const maxY = heightMm + PANEL_H_MM + 160;
  if (halfW * 2 < maxX - minX) {
    view.focusX = Math.min(Math.max(view.focusX, minX + halfW), maxX - halfW);
  } else {
    view.focusX = widthMm / 2;
  }
  if (halfH * 2 < maxY - minY) {
    view.focusY = Math.min(Math.max(view.focusY, minY + halfH), maxY - halfH);
  } else {
    view.focusY = heightMm / 2;
  }
  return view.mmPerPx;
}

function fitInside(text, maxW, maxH, preferred) {
  if (maxW < 18 || maxH < 12) return null;
  for (let font = preferred; font >= 11; font -= 1) {
    if (measureText(text, font) <= maxW && font <= maxH - 4) return { font, lines: [text] };
  }
  const bits = text.split('×');
  if (bits.length !== 2) return null;
  const lines = [bits[0], `×${bits[1]}`];
  for (let font = preferred; font >= 11; font -= 1) {
    const widest = Math.max(...lines.map((line) => measureText(line, font)));
    if (widest <= maxW && font * 2.35 <= maxH) return { font, lines };
  }
  return null;
}

function paintLines(svg, x, y, lines, fontPx, mmPerPx, fill, weight) {
  const node = svgEl('text', {
    x,
    y,
    'text-anchor': 'middle',
    'dominant-baseline': 'middle',
    'font-size': fontPx * mmPerPx,
    'font-weight': weight,
    fill,
    stroke: '#f3f3f3',
    'stroke-width': fontPx * mmPerPx * 0.45,
    'paint-order': 'stroke',
    'stroke-linejoin': 'round',
  }, svg);
  if (lines.length === 1) {
    node.textContent = lines[0];
    return;
  }
  const lineMm = fontPx * mmPerPx * 1.12;
  lines.forEach((line, index) => {
    const span = svgEl('tspan', { x, dy: index === 0 ? String(-lineMm / 2) : String(lineMm) }, node);
    span.textContent = line;
  });
}

function drawDim(svg, x1, y1, x2, y2, label, mmPerPx, reserve, side, widthMm, heightMm) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const lenPx = len / mmPerPx;
  const fontPx = lenPx < 52 ? 11 : 13;
  const textW = measureText(label, fontPx);
  const off = fontPx * 0.72 * mmPerPx;
  let tx = (x1 + x2) / 2 - px * off;
  let ty = (y1 + y2) / 2 - py * off;
  const halfW = (textW / 2) * mmPerPx;
  const halfH = (fontPx / 2) * mmPerPx;
  const gap = 4 * mmPerPx;
  if (side === 'left' && tx + halfW > -gap) tx = -gap - halfW;
  if (side === 'right' && tx - halfW < widthMm + gap) tx = widthMm + gap + halfW;
  if (side === 'bottom' && -ty + halfH > -gap) ty = gap + halfH;
  if (side === 'top' && -ty - halfH < heightMm + gap) ty = -(heightMm + gap + halfH);
  svgEl('line', {
    x1, y1, x2, y2,
    stroke: DIM,
    'stroke-width': 1.15,
    'vector-effect': 'non-scaling-stroke',
  }, svg);
  const tick = 6 * mmPerPx;
  for (const [x, y] of [[x1, y1], [x2, y2]]) {
    svgEl('line', {
      x1: x - px * tick,
      y1: y - py * tick,
      x2: x + px * tick,
      y2: y + py * tick,
      stroke: DIM,
      'stroke-width': 1.15,
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }
  const arrowPx = Math.max(3.5, Math.min(8, lenPx * 0.36));
  addArrow(svg, x2, y2, Math.atan2(dy, dx), arrowPx, mmPerPx);
  addArrow(svg, x1, y1, Math.atan2(-dy, -dx), arrowPx, mmPerPx);
  const shifts = side === 'top' || side === 'bottom' ? [0, 16, -16, 28, -28] : [0];
  let placedX = null;
  for (const shift of shifts) {
    const x = tx + shift * mmPerPx;
    if (reserve(x, ty, textW + 4, fontPx + 2)) {
      placedX = x;
      break;
    }
  }
  if (placedX == null) return;
  const text = svgEl('text', {
    x: placedX,
    y: ty,
    'text-anchor': 'middle',
    'dominant-baseline': 'middle',
    'font-size': fontPx * mmPerPx,
    'font-weight': 650,
    fill: DIM,
    stroke: '#efefef',
    'stroke-width': fontPx * mmPerPx * 0.45,
    'paint-order': 'stroke',
    'stroke-linejoin': 'round',
  }, svg);
  text.textContent = label;
}

function addArrow(svg, x, y, angle, sizePx, mmPerPx) {
  const len = sizePx * mmPerPx;
  const half = len * 0.42;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const bx = x - cos * len;
  const by = y - sin * len;
  const ox = -sin * half;
  const oy = cos * half;
  svgEl('polygon', {
    points: `${x},${y} ${bx + ox},${by + oy} ${bx - ox},${by - oy}`,
    fill: DIM,
  }, svg);
}

function drawAxes(svg, widthMm, heightMm, mmPerPx, step, reserve, narrow) {
  const fontPx = 12;
  const font = fontPx * mmPerPx;
  const marks = (length) => {
    const list = [];
    for (let value = 0; value <= length; value += step) list.push(value);
    if (list[list.length - 1] !== length) list.push(length);
    return list;
  };
  const below = 14 * mmPerPx;
  for (const x of marks(widthMm)) {
    svgEl('line', {
      x1: x,
      y1: 0,
      x2: x,
      y2: Math.min(below, 8 * mmPerPx),
      stroke: '#444',
      'stroke-width': 1,
      'vector-effect': 'non-scaling-stroke',
    }, svg);
    const content = formatMetres(x);
    const wPx = measureText(content, fontPx) + 6;
    reserve(x, below, wPx, fontPx + 4);
    const text = svgEl('text', {
      x,
      y: below,
      'text-anchor': 'middle',
      'dominant-baseline': 'hanging',
      'font-size': font,
      fill: '#333',
      stroke: '#efefef',
      'stroke-width': font * 0.35,
      'paint-order': 'stroke',
    }, svg);
    text.textContent = content;
  }
  const farLeft = -PANEL_W_MM - (narrow ? 12 : 8) * mmPerPx;
  for (const y of marks(heightMm)) {
    svgEl('line', {
      x1: 0,
      y1: -y,
      x2: -8 * mmPerPx,
      y2: -y,
      stroke: '#444',
      'stroke-width': 1,
      'vector-effect': 'non-scaling-stroke',
    }, svg);
    const content = formatMetres(y);
    const wPx = measureText(content, fontPx) + 6;
    const spots = [farLeft];
    for (const spot of spots) {
      const centerX = spot - (wPx / 2) * mmPerPx;
      if (!reserve(centerX, -y, wPx, fontPx + 4)) continue;
      const text = svgEl('text', {
        x: spot,
        y: -y,
        'text-anchor': 'end',
        'dominant-baseline': 'middle',
        'font-size': font,
        fill: '#333',
        stroke: '#efefef',
        'stroke-width': font * 0.35,
        'paint-order': 'stroke',
      }, svg);
      text.textContent = content;
      break;
    }
  }
}

function svgEl(name, attrs, parent) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  parent.append(node);
  return node;
}

function formatArea(value) {
  return `${areaFmt.format(value)} м²`;
}

function formatMetres(mm) {
  const metres = mm / 1000;
  if (Math.abs(metres - Math.round(metres)) < 1e-6) return String(Math.round(metres));
  return metreFmt.format(metres);
}

function formatMeters(value) {
  return metreFmt.format(value);
}

function formatOffset(value) {
  if (value > 0) return `+${value}`;
  return String(value);
}

function parseMeters(raw) {
  const text = String(raw).trim().replace(',', '.');
  if (text === '' || text === '.' || text === '-' || text === '-.') return 0;
  const value = Number(text);
  if (!Number.isFinite(value)) return 0;
  return Math.min(200, Math.max(0, value));
}

function cssEscape(value) {
  return window.CSS && CSS.escape ? CSS.escape(value) : String(value).replace(/"/g, '');
}

function scheduleSave() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 150);
}

function saveNow() {
  window.clearTimeout(saveTimer);
  try {
    const walls = state.walls.map(({ view, ...wall }) => wall);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ walls }));
  } catch {
    /* Private mode can reject storage; the page still works. */
  }
}

function load() {
  const fallback = {
    walls: [
      { id: 'wall-1', name: 'Стена 1', widthM: 10, heightM: 3, offsetX: 0, offsetY: 0, step: 10 },
      { id: 'wall-2', name: 'Стена 2', widthM: 6, heightM: 3, offsetX: 0, offsetY: 0, step: 10 },
    ],
    repaired: false,
  };
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!parsed || !Array.isArray(parsed.walls)) return fallback;
    let repaired = false;
    const walls = parsed.walls.slice(0, 30).map((value) => {
      const wall = parseWall(value);
      if (wall && value.step !== wall.step) repaired = true;
      return wall;
    }).filter(Boolean);
    return walls.length > 0 ? { walls, repaired } : fallback;
  } catch {
    return fallback;
  }
}

function parseWall(value) {
  if (!value || typeof value !== 'object') return null;
  if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 80) return null;
  const name = typeof value.name === 'string' ? value.name.trim().slice(0, 80) : '';
  const widthM = typeof value.widthM === 'number' && value.widthM >= 0 && value.widthM <= 200 ? value.widthM : null;
  const heightM = typeof value.heightM === 'number' && value.heightM >= 0 && value.heightM <= 200 ? value.heightM : null;
  if (widthM === null || heightM === null) return null;
  const offsetX = typeof value.offsetX === 'number' && Number.isFinite(value.offsetX) ? value.offsetX : 0;
  const offsetY = typeof value.offsetY === 'number' && Number.isFinite(value.offsetY) ? value.offsetY : 0;
  const step = normalizeShiftStep(value.step);
  return {
    id: value.id,
    name: name || 'Стена',
    widthM,
    heightM,
    offsetX,
    offsetY,
    step,
  };
}

const drawLayoutBuiltin = drawLayout;
drawLayout = function (svg, row, cssWidth, cssHeight) {
  drawLayoutBuiltin(svg, row, cssWidth, cssHeight);
  for (const node of svg.querySelectorAll('text')) node.remove();
  const mmPerPx = row.wall.view?.mmPerPx;
  if (!mmPerPx || row.layout?.overflow) return;
  const plan = planAnnotations({
    panels: row.layout.panels,
    widthMm: row.widthMm,
    heightMm: row.heightMm,
    mmPerPx,
  });
  for (const leader of plan.leaders) {
    svgEl('line', {
      x1: leader.x1,
      y1: -leader.y1,
      x2: leader.x2,
      y2: -leader.y2,
      stroke: DIM,
      'stroke-width': 1.05,
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }
  for (const label of plan.labels) {
    paintLines(svg, label.cx, -label.cy, label.lines, label.fontPx, mmPerPx, label.fill, label.weight);
  }
  const fitted = row.wall.view.fit && mmPerPx >= row.wall.view.fit * 0.98;
  if (fitted || !svg.isConnected) includeAnnotations(svg, plan);
};

function includeAnnotations(svg, plan) {
  const box = svg.viewBox.baseVal;
  if (!(box.width > 0) || !(box.height > 0)) return;
  let minX = box.x;
  let minY = box.y;
  let maxX = box.x + box.width;
  let maxY = box.y + box.height;
  const pad = 18;
  for (const label of plan.labels) {
    minX = Math.min(minX, label.box.minX - pad);
    maxX = Math.max(maxX, label.box.maxX + pad);
    minY = Math.min(minY, -label.box.maxY - pad);
    maxY = Math.max(maxY, -label.box.minY + pad);
  }
  for (const leader of plan.leaders) {
    minX = Math.min(minX, leader.x1, leader.x2);
    maxX = Math.max(maxX, leader.x1, leader.x2);
    minY = Math.min(minY, -leader.y1, -leader.y2);
    maxY = Math.max(maxY, -leader.y1, -leader.y2);
  }
  svg.setAttribute('viewBox', `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);
}

let pdfModulePromise = null;

function loadPdfModule() {
  if (!pdfModulePromise) {
    pdfModulePromise = import('./pdf.js').catch((error) => {
      pdfModulePromise = null;
      throw error;
    });
  }
  return pdfModulePromise;
}

async function downloadPdf(button) {
  if (button.disabled) return;
  document.getElementById('pdf-error')?.remove();
  const previous = button.textContent;
  button.disabled = true;
  button.textContent = 'Готовим PDF…';
  try {
    const pdf = await loadPdfModule();
    const bytes = await pdf.createLayoutPdf(pdfModel());
    await pdf.savePdfFile(bytes, pdf.pdfFileName(new Date()));
    button.textContent = 'PDF готов';
    window.setTimeout(() => {
      button.textContent = previous;
      button.disabled = false;
    }, 1600);
  } catch (error) {
    console.error(error);
    button.textContent = previous;
    button.disabled = false;
    showPdfError(error);
  }
}

function showPdfError(error) {
  const actions = document.querySelector('.summary-actions');
  if (!actions) return;
  const note = document.createElement('p');
  note.id = 'pdf-error';
  note.className = 'pdf-error';
  note.setAttribute('role', 'alert');
  const message = error instanceof Error ? error.message.trim() : '';
  const detail = message && message.length <= 160 && !message.includes('\n') ? message : '';
  note.textContent = detail
    ? `Не удалось создать PDF: ${detail}`
    : 'Не удалось создать PDF. Нажмите «Скачать PDF» ещё раз.';
  actions.append(note);
}

function pdfModel() {
  const ready = lastRows.filter((row) => row.area > 0 && !row.layout.overflow);
  const sum = (pick) => ready.reduce((total, row) => total + pick(row), 0);
  return {
    date: new Date(),
    walls: ready.map((row) => ({
      name: row.wall.name || 'Стена',
      size: `${formatMeters(row.wall.widthM)}×${formatMeters(row.wall.heightM)} м`,
      area: formatArea(row.area),
      total: intFmt.format(row.layout.total),
      whole: intFmt.format(row.layout.whole),
      cut: intFmt.format(row.layout.cut),
      offsetX: formatOffset(row.wall.offsetX),
      offsetY: formatOffset(row.wall.offsetY),
      wide: row.widthMm >= row.heightMm,
      svg: renderPrintSvg(row),
    })),
    totals: {
      area: formatArea(sum((row) => row.area)),
      panels: intFmt.format(sum((row) => row.layout.total)),
      whole: intFmt.format(sum((row) => row.layout.whole)),
      cut: intFmt.format(sum((row) => row.layout.cut)),
      order: intFmt.format(sum((row) => row.order)),
    },
  };
}

function renderPrintSvg(row) {
  const contentW = row.widthMm + PANEL_W_MM * 2;
  const contentH = row.heightMm + PANEL_H_MM * 2;
  const cssW = 1000;
  const cssH = Math.max(280, Math.round((cssW * contentH) / Math.max(contentW, 1)));
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('width', String(cssW));
  svg.setAttribute('height', String(cssH));
  const wall = {
    ...row.wall,
    view: { mmPerPx: null, focusX: 0, focusY: 0, userZoom: false, forceFit: true, fit: 10 },
  };
  drawLayout(svg, { ...row, wall }, cssW, cssH);
  return svg;
}

mount();
