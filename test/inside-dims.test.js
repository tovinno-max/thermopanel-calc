import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWall, metersToMm, panelsWithMargin } from '../v2/layout.js';
import { boxesOverlap, planAnnotations } from './labels.mjs';

test('10×3 at +140 mm and 6×3 still total 103 panels and 109 to order', () => {
  const wide = layoutWall(metersToMm(10), metersToMm(3), 140, 0);
  const narrow = layoutWall(metersToMm(6), metersToMm(3), 0, 0);
  assert.equal(wide.total + narrow.total, 103);
  assert.equal(panelsWithMargin(wide.total) + panelsWithMargin(narrow.total), 109);
});

test('each edge piece has one dimension to the joint line, on screen and in the PDF', () => {
  const cases = [
    [10, 3, -114, 496],
    [10, 3, 140, 0],
    [6, 3, 0, 0],
  ];
  const failures = [];
  for (const [widthM, heightM, offsetX, offsetY] of cases) {
    const widthMm = metersToMm(widthM);
    const heightMm = metersToMm(heightM);
    const scales = [
      ['screen-390', 1000 / 92],
      ['screen-1440', Math.max((widthMm + 2000) / 1184, (heightMm + 1200) / 497)],
      ['pdf', pdfScale(widthMm, heightMm)],
    ];
    for (const [name, mmPerPx] of scales) {
      const layout = layoutWall(widthMm, heightMm, offsetX, offsetY);
      const plan = planAnnotations({ panels: layout.panels, widthMm, heightMm, mmPerPx });
      const where = `${widthM}×${heightM} ${offsetX},${offsetY} ${name}`;
      failures.push(...checkPlan(plan, layout.panels, widthMm, heightMm, where));
    }
  }
  assert.equal(failures.length, 0, [...new Set(failures)].slice(0, 24).join('\n'));
});

function checkPlan(plan, panels, widthMm, heightMm, where) {
  const failures = [];
  const dims = plan.dimensions;
  const rows = new Map();
  for (const panel of panels) {
    const key = Math.round(panel.y);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(panel);
  }
  for (const row of rows.values()) {
    const tall = rowHeight(row, heightMm) >= 200;
    const left = dims.filter((dim) => dim.side === 'left' && dim.rowY === row[0].y);
    const right = dims.filter((dim) => dim.side === 'right' && dim.rowY === row[0].y);
    if (tall) {
      if (left.length !== (hasLeft(row, widthMm) ? 1 : 0)) {
        failures.push(`${where}: row ${row[0].y} has ${left.length} left dimensions`);
      }
      if (right.length !== (hasRight(row, widthMm) ? 1 : 0)) {
        failures.push(`${where}: row ${row[0].y} has ${right.length} right dimensions`);
      }
    } else if (left.length || right.length) {
      failures.push(`${where}: thin row ${row[0].y} still has a horizontal dimension`);
    }
  }
  const stray = dims.filter((dim) => dim.value === 11 || dim.value === 29);
  if (stray.length) failures.push(`${where}: stray dimension ${stray.map((dim) => dim.value).join(',')}`);

  for (const dim of dims) {
    if (dim.side === 'left' && dim.value !== Math.round(dim.joint)) {
      failures.push(`${where}: left ${dim.value} is not the joint distance ${dim.joint}`);
    }
    if (dim.side === 'right' && dim.value !== Math.round(widthMm - dim.joint)) {
      failures.push(`${where}: right ${dim.value} is not the joint distance`);
    }
    if (dim.side === 'top' && dim.value !== Math.round(heightMm - dim.joint)) {
      failures.push(`${where}: top height ${dim.value} is not ${heightMm - dim.joint}`);
    }
    if (dim.side === 'bottom' && dim.value !== Math.round(dim.joint)) {
      failures.push(`${where}: bottom height ${dim.value} is not ${dim.joint}`);
    }
    if (dim.side === 'left' && !(dim.label.cx > dim.joint)) {
      failures.push(`${where}: ${dim.value} is not beyond the joint`);
    }
    if (dim.side === 'right' && !(dim.label.cx < dim.joint)) {
      failures.push(`${where}: ${dim.value} is not before the joint`);
    }
    if (dim.side === 'top' && !(dim.label.cy < dim.joint)) {
      failures.push(`${where}: height ${dim.value} is not below the joint`);
    }
    if (dim.side === 'bottom' && !(dim.label.cy > dim.joint)) {
      failures.push(`${where}: height ${dim.value} is not above the joint`);
    }
    if (dim.axis === 'x' && Math.abs(dim.label.cy - dim.y1) > 1) {
      failures.push(`${where}: ${dim.value} is not on the extension of its line`);
    }
    if (dim.axis === 'y' && Math.abs(dim.label.cx - dim.x1) > 1) {
      failures.push(`${where}: height ${dim.value} is not on the extension of its line`);
    }
    for (const tip of dim.arrowTips || []) {
      if (tip.x <= 1.5 || tip.y <= 1.5 || tip.x >= widthMm - 1.5 || tip.y >= heightMm - 1.5) {
        failures.push(`${where}: arrow of ${dim.value} lies on the wall outline`);
      }
    }
  }
  const labels = dims.map((dim) => dim.label);
  for (let i = 0; i < labels.length; i += 1) {
    for (let j = i + 1; j < labels.length; j += 1) {
      if (boxesOverlap(labels[i].box, labels[j].box)) {
        failures.push(`${where}: "${labels[i].text}" overlaps "${labels[j].text}"`);
      }
    }
  }
  if (labels.some((label) => label.text.includes('×'))) {
    failures.push(`${where}: a size label is still drawn`);
  }
  return failures;
}

function hasLeft(row, widthMm) {
  return row.some((panel) => panel.x < 0 && panel.x + 1000 > 125 && panel.x + 1000 < widthMm);
}

function hasRight(row, widthMm) {
  return row.some((panel) => panel.x + 1000 > widthMm && widthMm - (panel.x + 125) > 125 && panel.x + 125 > 0);
}

function rowHeight(row, heightMm) {
  let span = 0;
  for (const panel of row) {
    span = Math.max(span, Math.min(panel.y + 600, heightMm) - Math.max(panel.y, 0));
  }
  return span;
}

function pdfScale(widthMm, heightMm) {
  const contentW = widthMm + 2000;
  const contentH = heightMm + 1200;
  const cssW = 1000;
  const cssH = Math.max(280, Math.round((cssW * contentH) / Math.max(contentW, 1)));
  return Math.max(contentW / cssW, contentH / cssH);
}
