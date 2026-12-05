import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const rootFiles = ['index.html', 'styles.css', 'app.js', 'layout.js', 'favicon.svg'];

for (const file of rootFiles) {
  test(`published root ${file} matches v2/${file}`, () => {
    assert.deepEqual(readFileSync(`dist/${file}`), readFileSync(`v2/${file}`));
  });
}

test('dist/test is built from the trial page and does not leak into the root', () => {
  const source = readFileSync('v2/app.js', 'utf8');
  const trial = readFileSync('dist/test/app.js', 'utf8');
  assert.ok(trial.startsWith(source));
  assert.match(trial.slice(source.length), /Скачать PDF/);
  assert.doesNotMatch(readFileSync('dist/app.js', 'utf8'), /Скачать PDF/);
  assert.deepEqual(readFileSync('dist/test/layout.js'), readFileSync('v2/layout.js'));
  const html = readFileSync('dist/test/index.html', 'utf8');
  assert.match(html, /href="\.\.\/v1\/"/);
  assert.ok(html.indexOf('id="summary"') < html.indexOf('id="walls"'));
  assert.match(readFileSync('dist/test/test.css', 'utf8'), /\.stage > \.tools \{ order: 2; \}/);
  assert.ok(existsSync('dist/test/labels.js'));
  assert.ok(existsSync('dist/test/pdf.js'));
  assert.ok(statSync('dist/test/pdf.js').size > 20_000);
  assert.ok(existsSync('dist/test/OFL.txt'));
});
