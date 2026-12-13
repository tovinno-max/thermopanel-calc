import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { layoutWall, outlineOf, panelsWithMargin } from '../v2/layout.js';
import { applyOpenings } from '../prof/openings.mjs';
import { BRICK_COLORS, JOINT_CHOICES, brickTone, findColor, jointHex } from './palette.mjs';
import { brickFaces, clipPolygon, fitOpeningLabel } from './masonry.mjs';

const expected = [
  ['Белый', '#DFE1E6', '#5B5B5F'],
  ['Бежевый', '#E7D8AD', '#2B2A29'],
  ['Серый', '#86878C', '#28292C'],
  ['Тёмно-коричневый', '#43343B', '#463F49'],
  ['Красно-коричневый', '#604140', '#3B3740'],
  ['Красный', '#A3443A', '#372C34'],
  ['Оранжевый', '#BD753F', '#7C7171'],
  ['Жёлтый', '#BC9753', '#5E5C5D'],
  ['Графит', '#313139', '#87868E'],
  ['Персиковый', '#EDB47A', '#563016'],
];

test('the palette is the ten measured sample colours', () => {
  assert.deepEqual(BRICK_COLORS.map((color) => [color.name, color.brick, color.joint]), expected);
  assert.deepEqual(JOINT_CHOICES.map((choice) => choice.hex).filter(Boolean), ['#FDFDFD', '#87868E', '#2B2A29']);
  const peach = findColor('persikovyy');
  assert.equal(jointHex(peach, 'sample'), '#563016');
  assert.equal(jointHex(peach, 'white'), '#FDFDFD');
  assert.equal(brickTone(peach, 130, 5), brickTone(peach, 130, 5));
  assert.ok([peach.dark, peach.brick, peach.light].includes(brickTone(peach, 130, 5)));
});

test('bricks stay inside the wall and out of an opening, and the panel count does not change', () => {
  const layout = layoutWall(10_000, 3000, -125, 0);
  const before = layout.total;
  const opening = { id: 'w', kind: 'window', widthMm: 1200, heightMm: 1400, xMm: 2000, yMm: 900 };
  const applied = applyOpenings(layout, 10_000, 3000, [opening]);
  assert.equal(applied.layout.total, 60);
  assert.equal(panelsWithMargin(before), 63);
  const color = findColor('persikovyy');
  for (const panel of layout.panels) {
    for (const face of brickFaces(panel, color, 10_000, 3000, [opening])) {
      assert.ok(face.x >= -0.1 && face.y >= -0.1);
      assert.ok(face.x + face.w <= 10_000.1 && face.y + face.h <= 3000.1);
      const overlap = Math.min(face.x + face.w, 3200) - Math.max(face.x, 2000);
      const overlapY = Math.min(face.y + face.h, 2300) - Math.max(face.y, 900);
      assert.ok(!(overlap > 0.5 && overlapY > 0.5), `${face.x},${face.y}`);
    }
    const clipped = clipPolygon(
      outlineOf(panel.orientation).map(([x, y]) => [panel.x + x, panel.y + y]),
      0,
      0,
      10_000,
      3000,
    );
    for (const [x, y] of clipped) {
      assert.ok(x >= -0.1 && x <= 10_000.1 && y >= -0.1 && y <= 3000.1);
    }
  }
});

test('an opening label stays inside its own opening when the next one is flush against it', () => {
  const windowOpening = { kind: 'window', widthMm: 1200, heightMm: 1400, xMm: 200, yMm: 900 };
  const door = { kind: 'door', widthMm: 900, heightMm: 2100, xMm: 1400, yMm: 0 };
  for (const mmPerPx of [8, 12, 16]) {
    for (const opening of [windowOpening, door]) {
      const fitted = fitOpeningLabel(opening, mmPerPx);
      assert.ok(fitted.w <= opening.widthMm, `${opening.kind} width ${fitted.w}`);
      assert.ok(fitted.h <= opening.heightMm, `${opening.kind} height ${fitted.h}`);
      const left = opening.xMm + opening.widthMm / 2 - fitted.w / 2;
      const right = left + fitted.w;
      assert.ok(left >= opening.xMm - 0.1 && right <= opening.xMm + opening.widthMm + 0.1);
    }
  }
  const tight = fitOpeningLabel(windowOpening, 16);
  assert.deepEqual(tight.lines, ['Окно', '1200×1400']);
});

test('the colour page does not replace the root, trial, or prof storage keys', () => {
  const root = readFileSync(new URL('../v2/app.js', import.meta.url), 'utf8');
  const prof = readFileSync(new URL('../prof/patch.mjs', import.meta.url), 'utf8');
  assert.match(root, /thermopanel-calc-v2/);
  assert.doesNotMatch(root, /thermopanel-calc-color/);
  assert.match(prof, /thermopanel-calc-prof/);
  assert.doesNotMatch(prof, /thermopanel-calc-color/);
});
