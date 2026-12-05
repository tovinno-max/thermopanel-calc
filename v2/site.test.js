import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');

test('root page links to the v1 archive', () => {
  assert.match(html, /href="\.\/v1\/"/);
  assert.match(html, /Старая версия/);
  assert.doesNotMatch(html, /К версии 1/);
});

test('root page keeps relative asset paths', () => {
  assert.match(html, /href="\.\/favicon\.svg"/);
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.match(app, /from '\.\/layout\.js'/);
});

test('saved walls keep the v2 storage key', () => {
  assert.match(app, /const STORAGE_KEY = 'thermopanel-calc-v2'/);
});
