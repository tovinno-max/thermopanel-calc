import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const rootFiles = ['index.html', 'styles.css', 'app.js', 'layout.js', 'labels.js', 'steps.js', 'favicon.svg'];

for (const file of rootFiles) {
  test(`published root ${file} matches v2/${file}`, () => {
    assert.deepEqual(readFileSync(`dist/${file}`), readFileSync(`v2/${file}`));
  });
}

test('the calculator uses relative paths and can be copied as a folder', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const app = readFileSync('dist/app.js', 'utf8');
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.match(html, /href="\.\/v1\/"/);
  assert.doesNotMatch(html, /\/thermopanel-calc\//);
  assert.doesNotMatch(app, /\/thermopanel-calc\//);
  assert.match(app, /import\('\.\/pdf\.js'\)/);
  assert.ok(statSync('dist/pdf.js').size > 20_000);
  assert.ok(existsSync('dist/OFL.txt'));
});

test('old /v2/ and /test/ addresses redirect to the folder root', () => {
  for (const folder of ['v2', 'test']) {
    const html = readFileSync(`dist/${folder}/index.html`, 'utf8');
    assert.match(html, /url=\.\.\//);
    assert.match(html, /href="\.\.\/"/);
    assert.doesNotMatch(html, /\/thermopanel-calc\//);
  }
});

test('the v1 archive build is still the previous calculator', () => {
  const html = readFileSync('dist/v1/index.html', 'utf8');
  assert.match(html, /Калькулятор термопанелей/);
  assert.match(html, /\/thermopanel-calc\/v1\/assets\//);
  assert.doesNotMatch(html, /Скачать PDF/);
});
