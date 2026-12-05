import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const html = readFileSync(new URL('../v2/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../v2/styles.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../v2/app.js', import.meta.url), 'utf8');
const archiveApp = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const archiveHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the site root is the layout page and links to the v1 archive', () => {
  assert.ok(html.indexOf('id="summary"') < html.indexOf('id="walls"'));
  assert.match(html, /href="\.\/v1\/"/);
  assert.match(html, /Старая версия/);
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.doesNotMatch(html, /\/thermopanel-calc\//);
  assert.match(css, /\.stage > \.canvas-wrap \{ order: 1; \}/);
  assert.match(css, /\.stage > \.tools \{ order: 2; \}/);
  assert.match(css, /\.wall\.fullscreen \.tools \{\s*position: static;\s*order: 2;/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /\.actions-row \.step label \{\s*min-width: 0;\s*width: 30px;/);
  assert.match(app, /Скачать PDF/);
  assert.match(app, /id = 'pdf-error'/);
  assert.match(app, /console\.error\(error\)/);
  assert.match(css, /\.pdf-error \{/);
  assert.match(app, /from '\.\/labels\.js'/);
  assert.match(app, /import\('\.\/pdf\.js'\)/);
  assert.match(app, /normalizeShiftStep\(value\.step\)/);
  assert.match(app, /thermopanel-calc-v2/);
  assert.doesNotMatch(app, /1000×600/);
});

test('the v1 archive source is not the layout tool', () => {
  assert.match(archiveApp, /Калькулятор термопанелей/);
  assert.match(archiveApp, /Новая версия/);
  assert.doesNotMatch(archiveApp, /Скачать PDF/);
  assert.doesNotMatch(archiveApp, /planAnnotations/);
  assert.doesNotMatch(archiveHtml, /Скачать PDF/);
});
