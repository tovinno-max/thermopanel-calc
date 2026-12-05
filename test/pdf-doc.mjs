import { jsPDF } from 'jspdf';
import { formatPdfDate } from './pdf-format.mjs';

const MM = 72 / 25.4;
const mm = (value) => value * MM;

/**
 * Specification on page 1, then one sheet per wall. `paintSvg(doc, svg, box)`
 * draws the wall in the box (jsPDF units, points). Without it the sheet still
 * carries the wall's numbers, which is what the node test checks.
 */
export async function buildLayoutPdf({ fontBase64, model, paintSvg }) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait', compress: true });
  doc.addFileToVFS('NotoSans-Regular.ttf', fontBase64);
  doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
  doc.setFont('NotoSans', 'normal');

  const dateText = formatPdfDate(model.date);
  drawSpecPage(doc, model, dateText);

  for (const wall of model.walls) {
    doc.addPage('a4', wall.wide ? 'landscape' : 'portrait');
    await drawWallPage(doc, wall, dateText, paintSvg);
  }

  return doc.output('arraybuffer');
}

function drawSpecPage(doc, model, dateText) {
  const pageW = doc.internal.pageSize.getWidth();
  const margin = mm(12);
  let y = drawHeader(doc, pageW, dateText);

  const columns = [
    { title: 'Название', width: mm(54), value: (wall) => wall.name },
    { title: 'Ш×В', width: mm(26), value: (wall) => wall.size },
    { title: 'Площадь', width: mm(30), value: (wall) => wall.area },
    { title: 'Всего', width: mm(22), value: (wall) => wall.total },
    { title: 'Целых', width: mm(22), value: (wall) => wall.whole },
    { title: 'С подрезкой', width: mm(32), value: (wall) => wall.cut },
  ];

  y = drawRow(doc, margin, y, columns.map((column) => column.title), columns, true);
  for (const wall of model.walls) {
    const cells = columns.map((column) => column.value(wall));
    if (y > doc.internal.pageSize.getHeight() - mm(28)) {
      doc.addPage('a4', 'portrait');
      y = drawHeader(doc, doc.internal.pageSize.getWidth(), dateText);
      y = drawRow(doc, margin, y, columns.map((column) => column.title), columns, true);
    }
    y = drawRow(doc, margin, y, cells, columns, false);
  }

  const totals = [
    'Итого',
    '',
    model.totals.area,
    model.totals.panels,
    model.totals.whole,
    model.totals.cut,
  ];
  y = drawRow(doc, margin, y, totals, columns, true);
  y += mm(8);
  doc.setFont('NotoSans', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(20, 20, 20);
  doc.text(`К заказу с запасом 5%: ${model.totals.order} шт.`, margin, y);
}

async function drawWallPage(doc, wall, dateText, paintSvg) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = mm(12);
  let y = drawHeader(doc, pageW, dateText);

  doc.setFont('NotoSans', 'normal');
  doc.setTextColor(20, 20, 20);
  doc.setFontSize(16);
  const nameLines = doc.splitTextToSize(wall.name || 'Стена', pageW - margin * 2);
  doc.text(nameLines, margin, y);
  y += nameLines.length * mm(6.2);

  doc.setFontSize(11);
  const lines = [
    `${wall.size}, площадь ${wall.area}`,
    `Целых: ${wall.whole}. С подрезкой: ${wall.cut}. Всего: ${wall.total}.`,
    `Сдвиг: ${wall.offsetX} мм по X, ${wall.offsetY} мм по Y`,
  ];
  for (const line of lines) {
    y += mm(5.4);
    doc.text(line, margin, y);
  }
  y += mm(4);

  const legend = wall.svg?.dataset?.wholeLegend === '1';
  const legendH = legend ? mm(8) : 0;
  if (!wall.svg || !paintSvg) {
    if (legend) drawWholeLegend(doc, margin, pageH - margin);
    return;
  }
  const box = {
    x: margin,
    y,
    width: pageW - margin * 2,
    height: Math.max(mm(40), pageH - margin - y - legendH),
  };
  await paintSvg(doc, wall.svg, box);
  if (legend) drawWholeLegend(doc, margin, pageH - margin);
}

function drawWholeLegend(doc, x, y) {
  doc.setFont('NotoSans', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 20);
  doc.text('Целая панель — 1000×600 мм', x, y);
}

function drawHeader(doc, pageW, dateText) {
  const margin = mm(12);
  doc.setFont('NotoSans', 'normal');
  doc.setFontSize(14);
  doc.setTextColor(20, 20, 20);
  doc.text('Пятигорский завод термопанелей', margin, mm(16));
  doc.setFontSize(11);
  const dateWidth = doc.getTextWidth(dateText);
  doc.text(dateText, pageW - margin - dateWidth, mm(16));
  doc.setDrawColor(190);
  doc.setLineWidth(0.6);
  doc.line(margin, mm(20), pageW - margin, mm(20));
  return mm(28);
}

function drawRow(doc, x, y, cells, columns, head) {
  const pad = mm(1.6);
  doc.setFont('NotoSans', 'normal');
  doc.setFontSize(head ? 9 : 10);
  const wrapped = cells.map((cell, index) =>
    doc.splitTextToSize(String(cell ?? ''), Math.max(8, columns[index].width - pad * 2)),
  );
  const lines = Math.max(1, ...wrapped.map((item) => item.length));
  const height = lines * mm(4.4) + pad * 2;
  let cursor = x;
  doc.setDrawColor(210);
  doc.setLineWidth(0.4);
  wrapped.forEach((text, index) => {
    const width = columns[index].width;
    if (head) {
      doc.setFillColor(244, 244, 244);
      doc.rect(cursor, y, width, height, 'FD');
    } else {
      doc.rect(cursor, y, width, height);
    }
    doc.setTextColor(20, 20, 20);
    doc.text(text, cursor + pad, y + pad + mm(3.2));
    cursor += width;
  });
  return y + height;
}
