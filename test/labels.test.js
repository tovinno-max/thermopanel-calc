import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the root labels are the approved joint-line dimensions', () => {
  const trial = readFileSync(new URL('./labels.mjs', import.meta.url), 'utf8')
    .replaceAll("from '../v2/layout.js'", "from './layout.js'");
  const root = readFileSync(new URL('../v2/labels.js', import.meta.url), 'utf8');
  assert.equal(root, trial);
});

test('the root drawing measures to the joint line and does not draw scrap sizes', () => {
  const app = readFileSync(new URL('../v2/app.js', import.meta.url), 'utf8');
  assert.match(app, /for \(const dim of plan\.dimensions \?\? \[\]\) drawInsideDimension/);
  assert.match(app, /function drawInsideDimension/);
  assert.match(app, /import\('\.\/pdf\.js'\)/);
  assert.doesNotMatch(app, /String\(panel\.cutLeft\)/);
  assert.doesNotMatch(app, /function drawDim/);
});
