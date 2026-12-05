import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const v2Html = readFileSync(new URL('../v2/index.html', import.meta.url), 'utf8');
const v2Css = readFileSync(new URL('../v2/styles.css', import.meta.url), 'utf8');
const v2App = readFileSync(new URL('../v2/app.js', import.meta.url), 'utf8');
const testHtml = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const testCss = readFileSync(new URL('./test.css', import.meta.url), 'utf8');

test('the published root still keeps the summary above the walls', () => {
  assert.ok(v2Html.indexOf('id="summary"') < v2Html.indexOf('id="walls"'));
  assert.match(v2Html, /href="\.\/v1\/"/);
  assert.match(v2Css, /\.tools \{ order: -1; \}/);
  assert.doesNotMatch(v2App, /Скачать PDF/);
});

test('the trial page keeps that summary and points at the v1 archive', () => {
  assert.ok(testHtml.indexOf('id="summary"') < testHtml.indexOf('id="walls"'));
  assert.match(testHtml, /href="\.\.\/v1\/"/);
  assert.match(testHtml, /href="\.\.\/styles\.css"/);
  assert.match(testHtml, /src="\.\/app\.js"/);
  assert.doesNotMatch(testHtml, /К версии 1/);
});

test('trial controls sit under the drawing at desktop and in full screen', () => {
  assert.match(testCss, /\.stage > \.canvas-wrap \{ order: 1; \}/);
  assert.match(testCss, /\.stage > \.tools \{ order: 2; \}/);
  assert.match(testCss, /\.wall\.fullscreen \.stage > \.tools \{ order: 2; \}/);
});
