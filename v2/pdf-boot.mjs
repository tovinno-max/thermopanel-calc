import 'svg2pdf.js';
import { buildLayoutPdf } from './pdf-doc.mjs';
import { pdfFileName, shouldOfferShare } from './pdf-format.mjs';

const fontBase64 = __NOTO_SANS_BASE64__;

export { pdfFileName };

export async function createLayoutPdf(model) {
  return buildLayoutPdf({
    fontBase64,
    model,
    paintSvg: (doc, svg, box) => paintWall(doc, svg, box),
  });
}

async function paintWall(doc, svg, box) {
  normalizeSvg(svg, box.width);
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-16000px;top:0;pointer-events:none;';
  host.append(svg);
  document.body.append(host);
  try {
    await doc.svg(svg, box);
  } finally {
    host.remove();
  }
}

function normalizeSvg(svg, widthPt) {
  const parts = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const viewWidth = parts[2] || 1;
  const unit = widthPt / viewWidth;
  // Strokes were 1px on screen. In the PDF they have to survive the viewBox scale.
  const hair = 1.35 / unit;
  const edge = 2.6 / unit;
  svg.querySelectorAll('[vector-effect]').forEach((node) => {
    const current = Number(node.getAttribute('stroke-width')) || 1;
    node.setAttribute('stroke-width', String(current >= 2 ? edge : hair));
    node.removeAttribute('vector-effect');
  });
  svg.querySelectorAll('text').forEach((node) => {
    node.setAttribute('font-family', 'NotoSans');
    node.setAttribute('font-weight', '400');
    node.setAttribute('font-style', 'normal');
    // The on-screen halo is a thick pale stroke. svg2pdf paints that instead of
    // the glyph, so the labels disappear. Keep the fill only.
    node.removeAttribute('stroke');
    node.removeAttribute('stroke-width');
    node.removeAttribute('paint-order');
    node.removeAttribute('stroke-linejoin');
    const baseline = node.getAttribute('dominant-baseline');
    if (baseline) node.setAttribute('alignment-baseline', baseline);
    const size = Number(node.getAttribute('font-size'));
    if (size > 0) node.setAttribute('font-size', String(size * 1.15));
  });
}

export async function savePdfFile(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  if (shouldOfferShare()) {
    const shared = await sharePdfFile(blob, filename);
    if (shared) return;
  }
  downloadPdfBlob(blob, filename);
}

async function sharePdfFile(blob, filename) {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  const file = new File([blob], filename, { type: 'application/pdf' });
  let allowed = false;
  try {
    allowed = navigator.canShare({ files: [file] });
  } catch (error) {
    console.error(error);
    return false;
  }
  if (!allowed) return false;
  try {
    await navigator.share({ files: [file], title: filename });
    return true;
  } catch (error) {
    if (error && error.name === 'AbortError') return true;
    console.error(error);
    return false;
  }
}

function downloadPdfBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
