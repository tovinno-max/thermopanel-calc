import {
  PANEL_H_MM,
  PANEL_W_MM,
  PERIOD_X_MM,
  PERIOD_Y_MM,
  layoutWall,
  metersToMm,
  offsetBounds,
  panelsWithMargin,
} from './layout.js';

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
const wallsEl = document.querySelector('#walls');
const addButton = document.querySelector('#add');

const state = load();
let drag = null;
let saveTimer = 0;

const xBounds = offsetBounds(PERIOD_X_MM);
const yBounds = offsetBounds(PERIOD_Y_MM);
hintEl.textContent =
  `Тяните чертёж мышью или пальцем: листы едут, стена стоит на месте. ` +
  `Стрелки сдвигают на выбранный шаг. Смещение округляется до миллиметра и укладывается в период ` +
  `раскладки: по горизонтали ${xBounds.min}…${xBounds.max} мм (период ${PERIOD_X_MM} мм), ` +
  `по вертикали ${yBounds.min}…${yBounds.max} мм (период ${PERIOD_Y_MM} мм, два ряда). ` +
  `Та же картинка второй раз не показывается. Проёмы не вычитаются. Запас на заказ — 5%.`;

addButton.addEventListener('click', () => {
  state.walls.push({
    id: crypto.randomUUID(),
    name: `Стена ${state.walls.length + 1}`,
    widthM: 4,
    heightM: 3,
    offsetX: 0,
    offsetY: 0,
    step: 20,
  });
  mount();
  saveNow();
  const fields = wallsEl.querySelectorAll('input[data-name]');
  const last = fields[fields.length - 1];
  if (last) last.focus();
});

mount();
window.addEventListener('resize', () => refresh());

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
  const rows = state.walls.map(evaluate);
  fillSummary(rows);
  for (const row of rows) fillCard(row);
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
  for (const [id, label, value] of items) {
    const box = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = label;
    const number = document.createElement('strong');
    number.id = id;
    number.textContent = value;
    box.append(name, number);
    summaryEl.append(box);
  }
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
  tools.append(stepControl(wall), nudgeControl(wall));

  const wrap = document.createElement('div');
  wrap.className = 'canvas-wrap';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'drawing');
  svg.setAttribute('role', 'img');
  svg.tabIndex = 0;
  wrap.append(svg);
  bindDrag(svg, wall);

  const warn = document.createElement('p');
  warn.className = 'warn';
  warn.hidden = true;

  const stats = document.createElement('dl');
  stats.className = 'stats';

  article.append(fields, tools, wrap, warn, stats);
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
    input.inputMode = 'decimal';
    input.min = '0';
    input.max = '200';
    input.step = '0.01';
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
  for (const step of [10, 20]) {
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
    label.append(input, document.createTextNode(`${step} мм`));
    field.append(label);
  }
  return field;
}

function nudgeControl(wall) {
  const box = document.createElement('div');
  box.className = 'nudges';
  box.append(
    nudgeRow(wall, [
      ['left', '←', -1, 0],
      ['right', '→', 1, 0],
    ], 'ox', 'По горизонтали'),
    nudgeRow(wall, [
      ['down', '↓', 0, -1],
      ['up', '↑', 0, 1],
    ], 'oy', 'По вертикали'),
  );
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'text-btn';
  reset.dataset.reset = '1';
  reset.textContent = 'Сбросить';
  reset.addEventListener('click', () => {
    wall.offsetX = 0;
    wall.offsetY = 0;
    refresh();
    saveNow();
  });
  box.append(reset);
  return box;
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

function bindDrag(svg, wall) {
  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (drag) return;
    event.preventDefault();
    drag = {
      id: event.pointerId,
      svg,
      wall,
      clientX: event.clientX,
      clientY: event.clientY,
      ox: wall.offsetX,
      oy: wall.offsetY,
      mmPerPx: mmPerPxOf(svg),
    };
    svg.classList.add('dragging');
    if (event.pointerType === 'touch') document.documentElement.classList.add('drag-lock');
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      /* Synthetic events in tests have nothing to capture. */
    }
  }, { passive: false });

  svg.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    event.preventDefault();
    const dx = (event.clientX - drag.clientX) * drag.mmPerPx;
    const dy = -(event.clientY - drag.clientY) * drag.mmPerPx;
    drag.wall.offsetX = drag.ox + dx;
    drag.wall.offsetY = drag.oy + dy;
    refresh();
  }, { passive: false });

  const end = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    drag.svg.classList.remove('dragging');
    document.documentElement.classList.remove('drag-lock');
    drag = null;
    saveNow();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('lostpointercapture', end);
  svg.addEventListener('contextmenu', (event) => event.preventDefault());
  svg.addEventListener('keydown', (event) => {
    const step = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    }[event.key];
    if (!step) return;
    event.preventDefault();
    wall.offsetX += step[0] * wall.step;
    wall.offsetY += step[1] * wall.step;
    refresh();
    saveNow();
  });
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
  drawLayout(svg, row);
  fillStats(article, { area, layout, order, wall });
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

function drawLayout(svg, row) {
  const { widthMm, heightMm, layout } = row;
  const cssWidth = Math.max(280, svg.getBoundingClientRect().width || svg.parentElement.clientWidth || 320);
  const narrow = cssWidth < 640;
  const padL = narrow ? 72 : 76;
  const padR = narrow ? 76 : 92;
  const padT = narrow ? 20 : 26;
  const padB = narrow ? 36 : 46;
  const contentW = widthMm + PANEL_W_MM * 2;
  const contentH = heightMm + PANEL_H_MM * 2;
  const inner = Math.max(120, cssWidth - padL - padR);
  const mmPerPx = contentW / inner;
  const viewW = contentW + (padL + padR) * mmPerPx;
  const viewH = contentH + (padT + padB) * mmPerPx;
  const originX = -PANEL_W_MM - padL * mmPerPx;
  const top = heightMm + PANEL_H_MM + padT * mmPerPx;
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
    svgEl('rect', {
      x: panel.x,
      y: -(panel.y + PANEL_H_MM),
      width: PANEL_W_MM,
      height: PANEL_H_MM,
      fill: '#fbfbfb',
      stroke: '#1a1a1a',
      'stroke-width': 1.15,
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

  for (const panel of layout.panels) {
    const x0 = Math.max(panel.x, 0);
    const x1 = Math.min(panel.x + PANEL_W_MM, widthMm);
    const y0 = Math.max(panel.y, 0);
    const y1 = Math.min(panel.y + PANEL_H_MM, heightMm);
    const xMid = (x0 + x1) / 2;
    const yMid = -((y0 + y1) / 2);
    if (panel.cutLeft > 0) {
      drawDim(svg, panel.x, yMid, 0, yMid, String(panel.cutLeft), mmPerPx, reserve, 'left', widthMm, heightMm);
    }
    if (panel.cutRight > 0) {
      drawDim(svg, panel.x + PANEL_W_MM, yMid, widthMm, yMid, String(panel.cutRight), mmPerPx, reserve, 'right', widthMm, heightMm);
    }
    if (panel.cutBottom > 0) {
      drawDim(svg, xMid, -panel.y, xMid, 0, String(panel.cutBottom), mmPerPx, reserve, 'bottom', widthMm, heightMm);
    }
    if (panel.cutTop > 0) {
      drawDim(svg, xMid, -(panel.y + PANEL_H_MM), xMid, -heightMm, String(panel.cutTop), mmPerPx, reserve, 'top', widthMm, heightMm);
    }
  }

  drawAxes(svg, widthMm, heightMm, mmPerPx, metreStep, reserve, narrow);
}

function measureText(line, fontPx) {
  return line.length * fontPx * 0.72;
}

function fitInside(text, maxW, maxH, preferred) {
  if (maxW < 18 || maxH < 12) return null;
  for (let font = preferred; font >= 10; font -= 1) {
    if (measureText(text, font) <= maxW && font <= maxH - 4) return { font, lines: [text] };
  }
  const bits = text.split('×');
  if (bits.length !== 2) return null;
  const lines = [bits[0], `×${bits[1]}`];
  for (let font = preferred; font >= 10; font -= 1) {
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
  if (!reserve(tx, ty, textW + 4, fontPx + 2)) return;
  const text = svgEl('text', {
    x: tx,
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
    const ySpot = reserve(x, below, wPx, fontPx + 4) ? below : below + 18 * mmPerPx;
    if (ySpot !== below && !reserve(x, ySpot, wPx, fontPx + 4)) continue;
    const text = svgEl('text', {
      x,
      y: ySpot,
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ walls: state.walls }));
  } catch {
    /* Private mode can reject storage; the page still works. */
  }
}

function load() {
  const fallback = {
    walls: [
      { id: 'wall-1', name: 'Стена 1', widthM: 10, heightM: 3, offsetX: 0, offsetY: 0, step: 20 },
      { id: 'wall-2', name: 'Стена 2', widthM: 6, heightM: 3, offsetX: 0, offsetY: 0, step: 20 },
    ],
  };
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!parsed || !Array.isArray(parsed.walls)) return fallback;
    const walls = parsed.walls.slice(0, 30).map(parseWall).filter(Boolean);
    return walls.length > 0 ? { walls } : fallback;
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
  const step = value.step === 10 ? 10 : 20;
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
