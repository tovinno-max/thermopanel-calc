/* Appended to v2/app.js for /test/ only. The root bundle is not touched. */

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
