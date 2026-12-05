/* Appended to v2/app.js for /test/ only. The root bundle is not touched. */
import { planAnnotations } from './labels.js';
import { SHIFT_STEPS, normalizeShiftStep } from './steps.js';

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
    paintLines(
      svg,
      label.cx,
      -label.cy,
      label.lines,
      label.fontPx,
      mmPerPx,
      label.fill,
      label.weight,
    );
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

let stepFixed = false;
for (const wall of state.walls) {
  const next = normalizeShiftStep(wall.step);
  if (next === wall.step) continue;
  wall.step = next;
  stepFixed = true;
}

stepControl = function (wall) {
  wall.step = normalizeShiftStep(wall.step);
  const field = document.createElement('fieldset');
  field.className = 'step';
  const legend = document.createElement('legend');
  legend.textContent = 'Шаг';
  field.append(legend);
  for (const step of SHIFT_STEPS) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = `step-${wall.id}`;
    input.value = String(step);
    input.checked = wall.step === step;
    input.addEventListener('change', () => {
      if (!input.checked) return;
      wall.step = step;
      refresh();
      saveNow();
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
};

mount();
if (stepFixed) saveNow();

const summaryRoot = document.querySelector('#summary');
if (summaryRoot) {
  ensurePdfButton();
  const summaryObserver = new MutationObserver(() => ensurePdfButton());
  summaryObserver.observe(summaryRoot, { childList: true, subtree: true });
}

function ensurePdfButton() {
  const summary = document.querySelector('#summary');
  const copy = summary?.querySelector('#copy-result');
  if (!copy || summary.querySelector('#download-pdf')) return;
  const row = document.createElement('div');
  row.className = 'summary-actions';
  copy.replaceWith(row);
  row.append(copy);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn copy';
  button.id = 'download-pdf';
  button.textContent = 'Скачать PDF';
  button.addEventListener('click', () => downloadPdf(button));
  row.append(button);
}

let pdfLoader;

async function downloadPdf(button) {
  if (button.disabled) return;
  const previous = button.textContent;
  button.disabled = true;
  button.textContent = 'Готовим PDF…';
  try {
    pdfLoader ??= import('./pdf.js');
    const pdf = await pdfLoader;
    const model = pdfModel();
    const bytes = await pdf.createLayoutPdf(model);
    await pdf.savePdfFile(bytes, pdf.pdfFileName(model.date));
    button.textContent = 'PDF готов';
  } catch (error) {
    console.error(error);
    button.textContent = 'Не удалось';
  }
  window.setTimeout(() => {
    button.textContent = previous;
    button.disabled = false;
  }, 1600);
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
  const box = svg.viewBox.baseVal;
  if (box.width > 0 && box.height > 0) {
    const padX = box.width * 0.04;
    const padY = box.height * 0.06;
    svg.setAttribute('viewBox', `${box.x - padX} ${box.y - padY} ${box.width + padX * 2} ${box.height + padY * 2}`);
  }
  return svg;
}
