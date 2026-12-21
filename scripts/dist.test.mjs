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

test('old /v2/ still redirects to the folder root', () => {
  const html = readFileSync('dist/v2/index.html', 'utf8');
  assert.match(html, /url=\.\.\//);
  assert.match(html, /href="\.\.\/"/);
  assert.doesNotMatch(html, /\/thermopanel-calc\//);
});

test('the root is the joint-line calculator and still downloads the PDF on desktop', () => {
  const app = readFileSync('dist/app.js', 'utf8');
  const pdf = readFileSync('dist/pdf.js', 'utf8');
  assert.match(app, /drawInsideDimension/);
  assert.doesNotMatch(app, /String\(panel\.cutLeft\)/);
  assert.match(app, /import\('\.\/pdf\.js'\)/);
  assert.match(pdf, /\.download=/);
  assert.match(pdf, /AbortError/);
  assert.match(pdf, /navigator\.share/);
  const gate = pdf.indexOf('shouldOfferShare');
  const share = pdf.indexOf('navigator.share');
  assert.ok(share > 0);
  if (gate !== -1) assert.ok(gate < share);
});

test('the trial page matches the root, including the tooth-outside default', () => {
  const html = readFileSync('dist/test/index.html', 'utf8');
  const rootHtml = readFileSync('dist/index.html', 'utf8');
  const app = readFileSync('dist/test/app.js', 'utf8');
  const rootApp = readFileSync('dist/app.js', 'utf8');
  assert.equal(html, rootHtml.replace('href="./v1/"', 'href="../v1/"'));
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.match(html, /href="\.\.\/v1\/"/);
  assert.doesNotMatch(html, /url=\.\.\//);
  assert.equal(app, rootApp);
  assert.match(rootApp, /const DEFAULT_OFFSET_X = -125;/);
  assert.match(rootApp, /const STORAGE_VERSION = 2;/);
  assert.match(rootApp, /import\('\.\/pdf\.js'\)/);
  assert.match(rootApp, /drawInsideDimension/);
  assert.doesNotMatch(rootApp, /offsetX: 0/);
  assert.deepEqual(readFileSync('dist/test/labels.js'), readFileSync('dist/labels.js'));
  assert.deepEqual(readFileSync('dist/test/pdf.js'), readFileSync('dist/pdf.js'));
  assert.match(readFileSync('dist/test/labels.js', 'utf8'), /tooth tip/);
  assert.ok(statSync('dist/test/pdf.js').size > 20_000);
});

test('the prof page is a separate copy and the root app is unchanged', () => {
  const root = readFileSync('dist/app.js', 'utf8');
  const prof = readFileSync('dist/prof/app.js', 'utf8');
  const html = readFileSync('dist/prof/index.html', 'utf8');
  assert.equal(root, readFileSync('v2/app.js', 'utf8'));
  assert.match(html, /<title>Проф версия<\/title>/);
  assert.match(html, /<h1>Проф версия<\/h1>/);
  assert.match(html, /href="\.\.\/"/);
  assert.doesNotMatch(html, /href="\.\/v1\/"/);
  assert.match(prof, /thermopanel-calc-prof/);
  assert.doesNotMatch(prof, /thermopanel-calc-v2/);
  assert.match(prof, /applyOpenings/);
  assert.match(prof, /Сохранить проект/);
  assert.match(prof, /orders-ui\.js/);
  assert.doesNotMatch(prof, /Скопировать итог/);
  assert.match(html, /id="orders-bar"/);
  assert.match(html, /href="\.\/styles\.css\?v=[0-9a-f]{8}"/);
  assert.match(html, /src="\.\/app\.js\?v=[0-9a-f]{8}"/);
  assert.match(readFileSync('dist/prof/openings.js', 'utf8'), /from '\.\/layout\.js(\?v=[0-9a-f]{8})?'/);
  assert.match(readFileSync('dist/prof/orders-ui.js', 'utf8'), /from '\.\/orders\.js\?v=[0-9a-f]{8}'/);
  assert.match(readFileSync('dist/prof/gist.js', 'utf8'), /from '\.\/orders\.js\?v=[0-9a-f]{8}'/);
  const ordersUi = readFileSync('dist/prof/orders-ui.js', 'utf8');
  assert.match(ordersUi, /textButton\('Экспорт'\)/);
  assert.match(ordersUi, /textButton\('Импорт'\)/);
  assert.doesNotMatch(ordersUi, /Экспорт \.json/);
  assert.doesNotMatch(ordersUi, /Импорт \.json/);
  assert.match(ordersUi, /body\.append\(field\('Поиск', search\), listWrap, syncBlock\(\), backup, close\)/);
  assert.match(ordersUi, /meta\.textContent = formatDateRu\(order\.date\)/);
  assert.doesNotMatch(ordersUi, /orderSummaryText/);
  assert.match(readFileSync('dist/prof/styles.css', 'utf8'), /\.orders-list-wrap \{[\s\S]*overflow-y: auto;/);
  assert.match(readFileSync('dist/prof/styles.css', 'utf8'), /height: 260px;/);
  assert.match(readFileSync('dist/prof/styles.css', 'utf8'), /max-height: 260px;/);
  assert.match(readFileSync('dist/prof/styles.css', 'utf8'), /height: 200px;/);
  assert.doesNotMatch(root, /thermopanel-calc-prof/);
  assert.ok(statSync('dist/prof/pdf.js').size > 20_000);
});

test('the colour page is separate and the other copies stay put', () => {
  const root = readFileSync('dist/app.js', 'utf8');
  const prof = readFileSync('dist/prof/app.js', 'utf8');
  const color = readFileSync('dist/color/app.js', 'utf8');
  assert.equal(root, readFileSync('v2/app.js', 'utf8'));
  assert.equal(readFileSync('dist/test/app.js', 'utf8'), root);
  assert.match(prof, /thermopanel-calc-prof/);
  assert.doesNotMatch(prof, /thermopanel-calc-color/);
  assert.match(color, /thermopanel-calc-color/);
  assert.doesNotMatch(color, /thermopanel-calc-prof/);
  assert.doesNotMatch(color, /thermopanel-calc-v2/);
  assert.match(readFileSync('dist/color/index.html', 'utf8'), /<title>Цвет фасада<\/title>/);
  assert.match(readFileSync('dist/prof/index.html', 'utf8'), /<title>Проф версия<\/title>/);
  assert.ok(statSync('dist/color/pdf.js').size > 20_000);
});

test('the v1 archive build is still the previous calculator', () => {
  const html = readFileSync('dist/v1/index.html', 'utf8');
  assert.match(html, /Калькулятор термопанелей/);
  assert.match(html, /\/thermopanel-calc\/v1\/assets\//);
  assert.doesNotMatch(html, /Скачать PDF/);
});
