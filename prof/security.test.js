import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWall } from '../v2/layout.js';
import { evaluateShapedWall } from './shapes.mjs';
import { profPageAppSource, profOrdersUiSource, profPublishedFiles } from './page.mjs';
import {
  exportOrdersJson,
  importOrdersJson,
  parseOrder,
  parseStoreJson,
} from './orders.mjs';
import { isGithubRawUrl, readOrdersGistContent, safeGistId } from './gist.mjs';

const XSS = [
  '<img src=x onerror=alert(1)>',
  '<script>alert(1)</script>',
  '"><svg onload=alert(1)>',
  'javascript:alert(1)',
];

function xssOrder(payload) {
  return {
    id: 'xss-1',
    name: payload,
    date: '2026-12-21',
    updatedAt: '2026-12-21T10:00:00.000Z',
    walls: [{
      id: 'wall-1',
      name: payload,
      widthM: 10,
      heightM: 3,
      offsetX: -125,
      offsetY: 0,
      step: 10,
      openings: [{ id: 'cut-1', kind: 'cut', widthMm: 1200, heightMm: 1400, xMm: 200, yMm: 900 }],
    }],
    stats: { wallsCount: 1, totalPanels: 60, orderPanels: 63, totalArea: 30 },
  };
}

test('order names keep XSS payloads as plain text and export never includes a token', () => {
  for (const payload of XSS) {
    const order = parseOrder(xssOrder(payload));
    assert.equal(order.name, payload);
    assert.equal(order.walls[0].name, payload);
    const exported = exportOrdersJson({ orders: [order], deleted: {} });
    assert.equal(exported.includes(payload), true);
    assert.equal(exported.includes('ghp_'), false);
    assert.equal(exported.includes('token'), false);
  }
  const ui = profOrdersUiSource();
  assert.match(ui, /title\.textContent = order\.name/);
  assert.match(ui, /mark\.textContent = `Открыт: \$\{active\.name\}`/);
  assert.doesNotMatch(ui, /innerHTML/);
  assert.doesNotMatch(profPageAppSource(), /innerHTML = .*wall\.name/);
});

test('imported JSON with XSS and broken numbers does not throw or keep a token', () => {
  const payload = {
    version: 1,
    token: 'ghp_secret_token_value',
    orders: [
      xssOrder('<img src=x onerror=alert(1)>'),
      {
        id: 'bad-nums',
        name: 'Кривые числа',
        date: '2026-12-22',
        updatedAt: '2026-12-22T10:00:00.000Z',
        walls: [{
          id: 'wall-bad',
          name: '"><svg onload=alert(1)>',
          widthM: -8,
          heightM: Number.NaN,
          openings: [{ id: 'cut-x', kind: 'cut', widthMm: -50, heightMm: 1e20, xMm: -1e20, yMm: 'nope' }],
        }],
      },
    ],
    deleted: {},
  };
  const imported = importOrdersJson(JSON.stringify(payload), { orders: [], deleted: {} });
  assert.equal(imported.orders.length, 2);
  assert.equal(imported.orders.some((order) => order.name.includes('<img')), true);
  const exported = exportOrdersJson(imported);
  assert.equal(exported.includes('ghp_secret_token_value'), false);
  assert.equal(exported.includes('"token"'), false);
  assert.throws(() => parseStoreJson('x'.repeat(1_000_001)), /слишком большой/);
});

test('shaped walls with minus, zero, NaN, infinity and huge sizes stay non-negative', () => {
  const cases = [
    { shape: 'rect', widthM: -4, heightM: 3 },
    { shape: 'rect', widthM: 0, heightM: 0 },
    { shape: 'rect', widthM: Number.NaN, heightM: 3 },
    { shape: 'rect', widthM: Number.POSITIVE_INFINITY, heightM: 3 },
    { shape: 'rect', widthM: 1e9, heightM: 1e9 },
    { shape: 'slope', widthM: 10, heightM: 3, hLeftM: -2, hRightM: Number.NaN },
    { shape: 'trapezoid', widthM: 10, heightM: -3, wBottomM: 1e9, wTopM: -1, topOffsetM: Number.POSITIVE_INFINITY },
    { shape: 'gable', widthM: -10, heightM: 4, peakOffsetM: -3 },
  ];
  for (const fields of cases) {
    const row = evaluateShapedWall({
      id: 'w',
      name: '<script>alert(1)</script>',
      offsetX: -125,
      offsetY: 0,
      openings: [{ id: 'cut-1', kind: 'cut', widthMm: -20, heightMm: 1e12, xMm: 0, yMm: 0 }],
      removedPanels: [],
      ...fields,
    });
    assert.ok(row.area >= 0);
    assert.ok((row.layout?.total || 0) >= 0);
    assert.ok((row.order || 0) >= 0);
    if (row.layout?.overflow) assert.equal(row.layout.total, 0);
  }
  const huge = layoutWall(1_000_000, 1_000_000, 0, 0);
  assert.equal(huge.overflow, true);
  assert.equal(huge.total, 0);
});

test('gist raw URLs outside GitHub are rejected before the token is sent', async () => {
  assert.equal(isGithubRawUrl('https://gist.githubusercontent.com/user/id/raw/file.json'), true);
  assert.equal(isGithubRawUrl('https://evil.example/steal'), false);
  assert.equal(isGithubRawUrl('http://gist.githubusercontent.com/x'), false);
  assert.equal(safeGistId('abc123'), 'abc123');
  assert.equal(safeGistId('../token'), '');
  const fetched = [];
  await assert.rejects(
    () => readOrdersGistContent(
      {
        id: 'gist-9',
        files: {
          'thermopanel-prof-orders.json': {
            truncated: true,
            raw_url: 'https://evil.example/steal',
          },
        },
      },
      'secret-token',
      async (url, options = {}) => {
        fetched.push({ url: String(url), headers: options.headers || {} });
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            id: 'gist-9',
            files: {
              'thermopanel-prof-orders.json': {
                truncated: true,
                raw_url: 'https://evil.example/steal',
              },
            },
          }),
        };
      },
    ),
    /Не удалось прочитать/,
  );
  assert.equal(fetched.some((call) => call.url.includes('evil.example')), false);
  assert.equal(fetched.some((call) => String(call.headers.Authorization || '').includes('secret-token') && call.url.includes('evil.example')), false);
});

test('published prof scripts render names as text and clamp cutout millimetres', () => {
  const published = profPublishedFiles('', '');
  assert.match(published['app.js'], /clampOpeningMm/);
  assert.match(published['app.js'], /sanitizeOpening/);
  assert.doesNotMatch(published['orders-ui.js'], /innerHTML/);
  assert.match(published['gist.js'], /isGithubRawUrl/);
  assert.doesNotMatch(published['gist.js'], /console\.log/);
});
