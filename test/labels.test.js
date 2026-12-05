import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWall, metersToMm, outlineOf, sideTipLocalY } from '../v2/layout.js';
import { boxesOverlap, boxHitsSegment, planAnnotations, sideTipLocalY as plannedTip } from '../v2/labels.js';

test('side tip used for leaders matches the v2 outline', () => {
  for (const orientation of ['A', 'B']) {
    for (const side of ['left', 'right']) {
      assert.equal(plannedTip(orientation, side), sideTipLocalY(orientation, side));
    }
  }
});

test('label boxes stay apart and off the panel outline and the red line', () => {
  const walls = [
    [10, 3],
    [6, 3],
    [2, 1.2],
  ];
  const offsetsX = [0, 140, -300, 437];
  const offsetsY = [0, 300];
  const scales = [8, 12];
  const failures = [];

  for (const [widthM, heightM] of walls) {
    const widthMm = metersToMm(widthM);
    const heightMm = metersToMm(heightM);
    for (const offsetX of offsetsX) {
      for (const offsetY of offsetsY) {
        for (const mmPerPx of scales) {
          const layout = layoutWall(widthMm, heightMm, offsetX, offsetY);
          const plan = planAnnotations({
            panels: layout.panels,
            widthMm,
            heightMm,
            mmPerPx,
          });
          const where = `${widthM}×${heightM} offset ${offsetX},${offsetY} scale ${mmPerPx}`;
          const texts = plan.labels;
          for (let i = 0; i < texts.length; i += 1) {
            for (let j = i + 1; j < texts.length; j += 1) {
              if (boxesOverlap(texts[i].box, texts[j].box)) {
                failures.push(`${where}: "${texts[i].text}" hits "${texts[j].text}"`);
              }
            }
            if (crossesWall(texts[i].box, widthMm, heightMm)) {
              failures.push(`${where}: "${texts[i].text}" crosses the red line`);
            }
            for (const panel of layout.panels) {
              const outline = outlineOf(panel.orientation);
              for (let k = 0; k < outline.length; k += 1) {
                const [x1, y1] = outline[k];
                const [x2, y2] = outline[(k + 1) % outline.length];
                if (boxHitsSegment(
                  texts[i].box,
                  panel.x + x1,
                  panel.y + y1,
                  panel.x + x2,
                  panel.y + y2,
                )) {
                  failures.push(`${where}: "${texts[i].text}" crosses a panel outline`);
                  break;
                }
              }
            }
          }
          if (texts.some((label) => label.kind === 'whole' || label.text === '1000×600')) {
            failures.push(`${where}: a whole panel still has a size label`);
          }
          for (const panel of layout.panels.filter((item) => !item.cut)) {
            const inside = texts.some((label) => label.cx > panel.x && label.cx < panel.x + 1000
              && label.cy > panel.y && label.cy < panel.y + 600);
            if (inside) failures.push(`${where}: text sits inside a whole panel`);
          }
        }
      }
    }
  }

  assert.equal(failures.length, 0, failures.slice(0, 12).join('\n'));
});

test('a fitted 10×3 wall leaves every whole panel blank', () => {
  const widthMm = metersToMm(10);
  const heightMm = metersToMm(3);
  const layout = layoutWall(widthMm, heightMm, 140, 0);
  const whole = layout.panels.filter((panel) => !panel.cut);
  assert.ok(whole.length > 0);
  const screen = fitScale(widthMm, heightMm, 1184, 497);
  const pdf = fitScale(widthMm, heightMm, 1000, 350);
  for (const [name, mmPerPx] of [['screen', screen], ['pdf', pdf]]) {
    const plan = planAnnotations({ panels: layout.panels, widthMm, heightMm, mmPerPx });
    assert.equal(plan.labels.some((label) => label.kind === 'whole' || label.text === '1000×600'), false, name);
    for (const panel of whole) {
      const inside = plan.labels.some((label) => label.cx > panel.x && label.cx < panel.x + 1000
        && label.cy > panel.y && label.cy < panel.y + 600);
      assert.equal(inside, false, `${name} still has text inside a whole panel`);
    }
    for (const leader of plan.leaders) {
      if (leader.x1 < 0 && leader.x2 < 0) assert.equal(leader.y1, leader.y2);
    }
  }
});

function fitScale(widthMm, heightMm, cssW, cssH) {
  return Math.max((widthMm + 2000) / cssW, (heightMm + 1200) / cssH);
}

function crossesWall(box, widthMm, heightMm) {
  const vertical = (x) => box.minX < x && box.maxX > x && box.maxY > 0 && box.minY < heightMm;
  const horizontal = (y) => box.minY < y && box.maxY > y && box.maxX > 0 && box.minX < widthMm;
  return vertical(0) || vertical(widthMm) || horizontal(0) || horizontal(heightMm);
}
