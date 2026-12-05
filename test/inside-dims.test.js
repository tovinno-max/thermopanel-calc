import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWall, metersToMm, panelsWithMargin } from '../v2/layout.js';
import { boxHitsSegment, boxesOverlap, planAnnotations } from './labels.mjs';

test('10×3 at +140 mm and 6×3 still total 103 panels and 109 to order', () => {
  const wide = layoutWall(metersToMm(10), metersToMm(3), 140, 0);
  const narrow = layoutWall(metersToMm(6), metersToMm(3), 0, 0);
  assert.equal(wide.total + narrow.total, 103);
  assert.equal(panelsWithMargin(wide.total) + panelsWithMargin(narrow.total), 109);
});

test('edge pieces are dimensioned inside the wall from the whole-side end to the cut', () => {
  const widthMm = metersToMm(10);
  const heightMm = metersToMm(3);
  const layout = layoutWall(widthMm, heightMm, -114, 496);
  const plan = planAnnotations({ panels: layout.panels, widthMm, heightMm, mmPerPx: 1000 / 92 });
  const failures = [];
  let horizontal = 0;
  let vertical = 0;

  for (const panel of layout.panels) {
    if (!panel.cut) continue;
    if (panel.cutLeft > 0 || panel.cutRight > 0) {
      const dim = plan.dimensions.find((item) => item.axis === 'x' && item.value === panel.remainW
        && item.x1 >= -0.5 && item.x2 <= widthMm + 0.5);
      if (!dim) failures.push(`missing inside width ${panel.remainW} for panel x=${panel.x}`);
      else horizontal += 1;
    }
    if (panel.cutTop > 0 || panel.cutBottom > 0) {
      const dim = plan.dimensions.find((item) => item.axis === 'y' && item.value === panel.remainH);
      if (!dim) failures.push(`missing inside height ${panel.remainH} for panel y=${panel.y}`);
      else vertical += 1;
    }
  }

  for (const dim of plan.dimensions) {
    for (const line of dim.lines) {
      for (const [x, y] of [[line.x1, line.y1], [line.x2, line.y2]]) {
        if (x < -1 || x > widthMm + 1 || y < -1 || y > heightMm + 1) {
          failures.push(`dimension ${dim.value} leaves the wall at ${x},${y}`);
        }
      }
    }
    if (dim.reference !== 'tooth-tip' && dim.reference !== 'course-end' && dim.reference !== 'end-face') {
      failures.push(`unexpected reference ${dim.reference}`);
    }
  }

  const visible = plan.labels.filter((label) => label.kind !== 'axis' && label.kind !== 'remain' || label.keep);
  for (const label of plan.labels) {
    if (label.kind === 'axis') continue;
    if (label.kind === 'remain' && !label.keep) continue;
    if (label.box.minX < -1 || label.box.maxX > widthMm + 1 || label.box.minY < -1 || label.box.maxY > heightMm + 1) {
      failures.push(`"${label.text}" sits outside the wall`);
    }
  }

  assert.ok(horizontal > 0 && vertical > 0, `expected both cuts, got h=${horizontal} v=${vertical}`);
  assert.equal(failures.length, 0, failures.slice(0, 16).join('\n'));
  assert.ok(visible.some((label) => label.kind === 'dim'));
});

test('trial labels stay apart, inside the wall, and off the tooth outline', () => {
  const cases = [
    [10, 3, -114, 496],
    [10, 3, 140, 0],
    [10, 2.8, 0, 200],
    [6, 3, 0, 0],
  ];
  const scales = [1000 / 92, 8, 12];
  const failures = [];

  for (const [widthM, heightM, offsetX, offsetY] of cases) {
    const widthMm = metersToMm(widthM);
    const heightMm = metersToMm(heightM);
    for (const mmPerPx of scales) {
      const layout = layoutWall(widthMm, heightMm, offsetX, offsetY);
      const plan = planAnnotations({ panels: layout.panels, widthMm, heightMm, mmPerPx });
      const where = `${widthM}×${heightM} ${offsetX},${offsetY} @${mmPerPx.toFixed(2)}`;
      const texts = plan.labels.filter((label) => label.kind !== 'axis' && (label.kind !== 'remain' || label.keep));
      for (let i = 0; i < texts.length; i += 1) {
        for (let j = i + 1; j < texts.length; j += 1) {
          if (boxesOverlap(texts[i].box, texts[j].box)) {
            failures.push(`${where}: "${texts[i].text}" hits "${texts[j].text}"`);
          }
        }
        if (texts[i].kind !== 'axis' && crossesWall(texts[i].box, widthMm, heightMm)) {
          failures.push(`${where}: "${texts[i].text}" crosses the red line`);
        }
      }
      for (const dim of plan.dimensions) {
        for (const line of dim.lines) {
          for (const label of texts) {
            if (boxHitsSegment(label.box, line.x1, line.y1, line.x2, line.y2)) {
              failures.push(`${where}: "${label.text}" covers a dimension line`);
            }
          }
        }
      }
      if (texts.some((label) => label.text === '1000×600' || label.kind === 'whole')) {
        failures.push(`${where}: a whole panel is labelled`);
      }
    }
  }

  assert.equal(failures.length, 0, [...new Set(failures)].slice(0, 20).join('\n'));
});

function crossesWall(box, widthMm, heightMm) {
  const vertical = (x) => box.minX < x - 0.5 && box.maxX > x + 0.5 && box.maxY > 0 && box.minY < heightMm;
  const horizontal = (y) => box.minY < y - 0.5 && box.maxY > y + 0.5 && box.maxX > 0 && box.minX < widthMm;
  return vertical(0) || vertical(widthMm) || horizontal(0) || horizontal(heightMm);
}
