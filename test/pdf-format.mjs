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
