const areaFmt = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const intFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const metreFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

export function formatArea(value) {
  return `${areaFmt.format(value)} м²`;
}

export function formatMeters(value) {
  return metreFmt.format(value);
}

export function formatInt(value) {
  return intFmt.format(value);
}

export function formatOffset(value) {
  if (value > 0) return `+${value}`;
  return String(value);
}

export function formatPdfDate(date) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
}

/**
 * Share sheet only for a phone or tablet. Desktop Chrome and Edge on Windows
 * report file sharing too, and that sheet replaces the download.
 */
export function shouldOfferShare(env = shareEnvironment()) {
  if (env.userAgentDataMobile === true) return true;
  if (/iPad|iPhone|iPod|Android/i.test(env.userAgent || '')) return true;
  return env.pointerCoarse === true && env.hover === false;
}

export function shareEnvironment() {
  const nav = typeof navigator === 'undefined' ? {} : navigator;
  let pointerCoarse = false;
  let hover = true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    pointerCoarse = window.matchMedia('(pointer: coarse)').matches;
    hover = !window.matchMedia('(hover: none)').matches;
  }
  return {
    userAgentDataMobile: nav.userAgentData?.mobile === true,
    userAgent: nav.userAgent || '',
    pointerCoarse,
    hover,
  };
}

export function pdfFileName(date) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `raskladka-termopanelei-${date.getFullYear()}-${month}-${day}.pdf`;
}

const banned = ['клинкер', 'монтаж', 'установк', 'кварц', 'мрамор', 'утеплител', 'гаранти', 'союз кровл', 'цена', 'цены', 'цену'];

export function bannedWord(text) {
  const haystack = text.toLowerCase();
  return banned.find((word) => haystack.includes(word)) ?? null;
}
