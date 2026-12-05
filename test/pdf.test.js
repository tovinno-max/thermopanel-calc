import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { layoutWall, metersToMm, panelsWithMargin } from '../v2/layout.js';
import { buildLayoutPdf } from '../v2/pdf-doc.mjs';
import {
  bannedWord,
  formatArea,
  formatInt,
  formatMeters,
  formatOffset,
  formatPdfDate,
  pdfFileName,
  shouldOfferShare,
} from '../v2/pdf-format.mjs';

const fontBase64 = readFileSync(new URL('../v2/fonts/NotoSans-Regular.ttf', import.meta.url)).toString('base64');
const fixedDate = new Date(2026, 11, 5);

function wall(name, widthM, heightM, offsetX, offsetY) {
  const widthMm = metersToMm(widthM);
  const heightMm = metersToMm(heightM);
  const layout = layoutWall(widthMm, heightMm, offsetX, offsetY);
  const area = widthMm > 0 && heightMm > 0 ? (widthMm * heightMm) / 1_000_000 : 0;
  return {
    layout,
    area,
    order: panelsWithMargin(layout.total),
    sheet: {
      name,
      size: `${formatMeters(widthM)}×${formatMeters(heightM)} м`,
      area: formatArea(area),
      total: formatInt(layout.total),
      whole: formatInt(layout.whole),
      cut: formatInt(layout.cut),
      offsetX: formatOffset(layout.offsetX),
      offsetY: formatOffset(layout.offsetY),
      wide: widthMm >= heightMm,
    },
  };
}

function modelFrom(walls) {
  const sum = (pick) => walls.reduce((total, item) => total + pick(item), 0);
  return {
    date: fixedDate,
    walls: walls.map((item) => item.sheet),
    totals: {
      area: formatArea(sum((item) => item.area)),
      panels: formatInt(sum((item) => item.layout.total)),
      whole: formatInt(sum((item) => item.layout.whole)),
      cut: formatInt(sum((item) => item.layout.cut)),
      order: formatInt(sum((item) => item.order)),
    },
  };
}

test('desktop download does not go through the share sheet', () => {
  const boot = readFileSync(new URL('../v2/pdf-boot.mjs', import.meta.url), 'utf8');
  assert.match(boot, /if \(shouldOfferShare\(\)\)/);
  assert.match(boot, /error\.name === 'AbortError'/);
  assert.match(boot, /60_000/);
  const shareAt = boot.indexOf('navigator.share');
  const gateAt = boot.indexOf('shouldOfferShare()');
  assert.ok(gateAt !== -1 && gateAt < shareAt);
});

test('the share sheet is only offered on a phone or tablet', () => {
  const desktop = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    userAgentDataMobile: false,
    pointerCoarse: false,
    hover: true,
  };
  assert.equal(shouldOfferShare(desktop), false);
  assert.equal(shouldOfferShare({ ...desktop, pointerCoarse: true, hover: true }), false);
  assert.equal(shouldOfferShare({ ...desktop, userAgentDataMobile: true }), true);
  assert.equal(shouldOfferShare({ ...desktop, pointerCoarse: true, hover: false }), true);
  assert.equal(
    shouldOfferShare({
      ...desktop,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    }),
    true,
  );
  assert.equal(
    shouldOfferShare({
      ...desktop,
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    }),
    true,
  );
});

test('pdf file name and date use the calendar day', () => {
  assert.equal(pdfFileName(fixedDate), 'raskladka-termopanelei-2026-12-05.pdf');
  assert.equal(formatPdfDate(fixedDate), '05.12.2026');
});

test('zero offset specification says 103 panels and 109 to order', async () => {
  const walls = [wall('Стена 1', 10, 3, 0, 0), wall('Стена 2', 6, 3, 0, 0)];
  assert.equal(walls[0].layout.whole, 53);
  assert.equal(walls[0].layout.cut, 10);
  assert.equal(walls[0].layout.total, 63);
  assert.equal(walls[1].layout.total, 40);
  assert.equal(walls[0].order + walls[1].order, 109);

  const text = await pdfText(modelFrom(walls));
  assert.match(text, /Пятигорский завод термопанелей/);
  assert.match(text, /05\.12\.2026/);
  assert.match(text, /К заказу с запасом 5%: 109 шт\./);
  assert.match(text, /103/);
  assert.equal(bannedWord(text), null);
  const pages = text.split('\f').filter((page) => page.trim().length > 0);
  assert.equal(pages.length, 3);
  assert.match(pages[1], /Стена 1/);
  assert.match(pages[1], /Сдвиг: 0 мм по X, 0 мм по Y/);
  assert.match(pages[2], /Стена 2/);
});

test('a +140 mm shift stays on that wall sheet and keeps the same totals', async () => {
  const walls = [wall('Стена 1', 10, 3, 140, 0), wall('Стена 2', 6, 3, 0, 0)];
  assert.equal(walls[0].layout.offsetX, 140);
  assert.equal(walls[0].layout.total, 63);
  assert.equal(walls[1].layout.total, 40);
  assert.equal(walls[0].order + walls[1].order, 109);

  const text = await pdfText(modelFrom(walls));
  assert.match(text, /К заказу с запасом 5%: 109 шт\./);
  const pages = text.split('\f').filter((page) => page.trim().length > 0);
  assert.match(pages[1], /Сдвиг: \+140 мм по X, 0 мм по Y/);
  assert.match(pages[2], /Сдвиг: 0 мм по X, 0 мм по Y/);
  assert.equal(bannedWord(text), null);
});

async function pdfText(model) {
  const bytes = await buildLayoutPdf({ fontBase64, model });
  const path = join(tmpdir(), `thermo-${Date.now()}-${Math.random().toString(16).slice(2)}.pdf`);
  writeFileSync(path, Buffer.from(bytes));
  return execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' });
}
