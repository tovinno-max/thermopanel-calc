/**
 * Label placement for the /test/ drawing only. Whole-panel sizes sit in the
 * 750 mm band between the teeth. Narrow edge pieces put the cut size and the
 * remainder outside the outline, on a leader, so they don't land on the teeth,
 * the red wall line, or the next row.
 *
 * Boxes are in wall millimetres, y upward. SVG y is the negation of that.
 */

const PANEL_W = 1000;
const PANEL_H = 600;
const TOOTH = 125;
const ROW_MM = 75;
const PAD = 36;
const GAP = 64;
const COURSES = {
  A: [4, 3, 4, 3, 4, 3, 4, 3],
  B: [3, 4, 3, 4, 3, 4, 3, 4],
};

export function measureTextPx(line, fontPx) {
  return String(line).length * fontPx * 0.72;
}

/** Middle of a long course. Kept in step with v2's sideTipLocalY. */
export function sideTipLocalY(orientation, side) {
  const courses = COURSES[orientation].map((bricks, course) => {
    const x = bricks === 4 ? 0 : TOOTH;
    const w = bricks === 4 ? PANEL_W : PANEL_W - TOOTH * 2;
    return { x, w, y: course * ROW_MM, h: ROW_MM };
  });
  const longs = courses.filter((course) =>
    side === 'left' ? course.x === 0 : course.x + course.w === PANEL_W,
  );
  const course = longs[Math.floor((longs.length - 1) / 2)] ?? courses[0];
  return course.y + course.h / 2;
}

function formatMetres(mm) {
  const metres = mm / 1000;
  if (Math.abs(metres - Math.round(metres)) < 1e-6) return String(Math.round(metres));
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(metres);
}

function textWidth(line, fontPx, mmPerPx) {
  return measureTextPx(line, fontPx) * mmPerPx;
}

function textHeight(fontPx, lines, mmPerPx) {
  return fontPx * mmPerPx * 1.12 * lines;
}

function fitText(text, maxW, maxH, mmPerPx, preferred, minFont) {
  for (let font = preferred; font >= minFont; font -= 1) {
    const w = textWidth(text, font, mmPerPx);
    const h = textHeight(font, 1, mmPerPx);
    if (w <= maxW && h <= maxH) return { font, w, h, lines: [String(text)] };
  }
  const bits = String(text).split('×');
  if (bits.length !== 2) return null;
  const lines = [bits[0], `×${bits[1]}`];
  for (let font = preferred; font >= minFont; font -= 1) {
    const w = Math.max(...lines.map((line) => textWidth(line, font, mmPerPx)));
    const h = textHeight(font, lines.length, mmPerPx);
    if (w <= maxW && h <= maxH) return { font, w, h, lines };
  }
  return null;
}

function itemBox(item) {
  return {
    minX: item.cx - item.w / 2,
    maxX: item.cx + item.w / 2,
    minY: item.cy - item.h / 2,
    maxY: item.cy + item.h / 2,
  };
}

function overlapItem(item, box) {
  return boxesOverlap(itemBox(item), box);
}

function overlapAmount(item, box) {
  const mine = itemBox(item);
  return Math.max(0, Math.min(mine.maxX, box.maxX) - Math.max(mine.minX, box.minX));
}

function labelFrom(fields) {
  const { cx, cy, w, h } = fields;
  return {
    ...fields,
    box: {
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: cy - h / 2,
      maxY: cy + h / 2,
    },
  };
}

function innerSlot(panel, widthMm, heightMm) {
  const left = Math.max(panel.x + TOOTH, 0) + PAD;
  const right = Math.min(panel.x + PANEL_W - TOOTH, widthMm) - PAD;
  const bottom = Math.max(panel.y, 0) + PAD;
  const top = Math.min(panel.y + PANEL_H, heightMm) - PAD;
  return { left, right, bottom, top, width: right - left, height: top - bottom };
}

function inWallCenter(panel, widthMm) {
  const x0 = Math.max(panel.x, 0);
  const x1 = Math.min(panel.x + PANEL_W, widthMm);
  return (x0 + x1) / 2;
}

function dominantSide(panel) {
  const sides = [
    ['left', panel.cutLeft],
    ['right', panel.cutRight],
    ['up', panel.cutTop],
    ['down', panel.cutBottom],
  ].filter(([, amount]) => amount > 0);
  sides.sort((a, b) => b[1] - a[1]);
  return sides[0]?.[0] ?? 'left';
}

function dimAnchor(panel, side, widthMm) {
  if (side === 'left') {
    return { x: panel.tipLeft, y: panel.y + sideTipLocalY(panel.orientation, 'left'), escape: 'left' };
  }
  if (side === 'right') {
    return { x: panel.tipRight, y: panel.y + sideTipLocalY(panel.orientation, 'right'), escape: 'right' };
  }
  if (side === 'top' || side === 'up') {
    return { x: inWallCenter(panel, widthMm), y: panel.tipTop, escape: 'up' };
  }
  return { x: inWallCenter(panel, widthMm), y: panel.tipBottom, escape: 'down' };
}

/**
 * @returns {{ labels: Array, leaders: Array }}
 * labels carry world-mm boxes. leaders are world-mm segments.
 */
export function planAnnotations({ panels, widthMm, heightMm, mmPerPx }) {
  const labels = [];
  const pending = { left: [], right: [], up: [], down: [] };

  const queueOutside = (side, item) => {
    pending[side === 'top' ? 'up' : side === 'bottom' ? 'down' : side].push(item);
  };

  let wholePanels = 0;
  let wholeShown = 0;

  for (const panel of panels) {
    const text = `${panel.remainW}×${panel.remainH}`;
    const slot = innerSlot(panel, widthMm, heightMm);
    if (!panel.cut) {
      wholePanels += 1;
      const whole = fitWhole(slot, mmPerPx);
      if (whole) {
        wholeShown += 1;
        labels.push(labelFrom({
          kind: 'whole',
          text: '1000×600',
          lines: whole.lines,
          fontPx: whole.font,
          w: whole.w,
          h: whole.h,
          cx: (slot.left + slot.right) / 2,
          cy: (slot.bottom + slot.top) / 2,
          fill: '#8d8d8d',
          weight: 500,
          leaderFrom: null,
        }));
      }
      continue;
    }
    const fittedInside = slot.width >= 80 && slot.height >= 36
      ? fitText(text, slot.width, slot.height, mmPerPx, 13, 8)
      : null;
    const inside = fittedInside && fittedInside.w <= slot.width * 0.78 ? fittedInside : null;
    if (inside) {
      labels.push(labelFrom({
        kind: panel.cut ? 'remain' : 'whole',
        text,
        lines: inside.lines,
        fontPx: inside.font,
        w: inside.w,
        h: inside.h,
        cx: (slot.left + slot.right) / 2,
        cy: (slot.bottom + slot.top) / 2,
        fill: panel.cut ? '#1a4e89' : '#8d8d8d',
        weight: panel.cut ? 650 : 500,
        leaderFrom: null,
      }));
    } else if (panel.cut) {
      const side = dominantSide(panel);
      const fitted = fitText(text, 900, 260, mmPerPx, 12, 8);
      if (fitted) {
        queueOutside(side, {
          kind: 'remain',
          text,
          lines: fitted.lines,
          fontPx: fitted.font,
          w: fitted.w,
          h: fitted.h,
          cy: (Math.max(panel.y, 0) + Math.min(panel.y + PANEL_H, heightMm)) / 2,
          cx: inWallCenter(panel, widthMm),
          fill: '#1a4e89',
          weight: 650,
          anchor: dimAnchor(panel, side, widthMm),
        });
      }
    }

    for (const [side, amount] of [
      ['left', panel.cutLeft],
      ['right', panel.cutRight],
      ['up', panel.cutTop],
      ['down', panel.cutBottom],
    ]) {
      if (!(amount > 0)) continue;
      const dimText = String(amount);
      const fitted = fitText(dimText, 700, 220, mmPerPx, 12, 8);
      if (!fitted) continue;
      const anchor = dimAnchor(panel, side, widthMm);
      queueOutside(side, {
        kind: 'dim',
        text: dimText,
        lines: fitted.lines,
        fontPx: fitted.font,
        w: fitted.w,
        h: fitted.h,
        cy: anchor.y,
        cx: anchor.x,
        fill: '#1a4e89',
        weight: 650,
        anchor,
      });
    }
  }

  const leaders = [];
  placeSide(pending.left, 'left', panels, labels, leaders);
  placeSide(pending.right, 'right', panels, labels, leaders);
  placeSide(pending.up, 'up', panels, labels, leaders);
  placeSide(pending.down, 'down', panels, labels, leaders);
  placeAxes(labels, panels, widthMm, heightMm, mmPerPx);

  return {
    labels,
    leaders,
    wholeHidden: wholePanels > 0 && wholeShown < wholePanels,
  };
}

/** Two lines, «1000» / «×600», down to 8 px. Below that the label is omitted. */
function fitWhole(slot, mmPerPx) {
  if (slot.width < 48 || slot.height < 28) return null;
  const lines = ['1000', '×600'];
  for (let font = 12; font >= 8; font -= 1) {
    const w = Math.max(...lines.map((line) => textWidth(line, font, mmPerPx)));
    const h = textHeight(font, lines.length, mmPerPx);
    if (w <= slot.width && h <= slot.height) return { font, w, h, lines };
  }
  return null;
}

function placeSide(items, side, panels, labels, leaders) {
  if (items.length === 0) return;
  const horizontal = side === 'left' || side === 'right';
  const groups = new Map();
  for (const item of items) {
    const key = horizontal ? Math.round(item.anchor.y / 40) : Math.round(item.anchor.x / 40);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const grouped = [...groups.values()].sort((a, b) => {
    const av = horizontal ? a[0].anchor.y : a[0].anchor.x;
    const bv = horizontal ? b[0].anchor.y : b[0].anchor.x;
    return av - bv;
  });
  for (const group of grouped) {
    group.sort((a, b) => (a.kind === 'dim' ? -1 : 1));
    if (horizontal) {
      const y = (group.find((item) => item.kind === 'dim') ?? group[0]).anchor.y;
      for (const item of group) item.cy = y;
    } else {
      const total = group.reduce((sum, item) => sum + item.w, 0) + GAP * (group.length - 1);
      const center = group[0].anchor.x;
      let cursor = center - total / 2;
      for (const item of group) {
        item.cx = cursor + item.w / 2;
        cursor += item.w + GAP;
      }
    }
  }
  if (!horizontal) {
    for (let iter = 0; iter < 6; iter += 1) {
      let moved = false;
      for (let index = 1; index < grouped.length; index += 1) {
        const previous = grouped[index - 1];
        const current = grouped[index];
        const previousMax = Math.max(...previous.map((item) => item.cx + item.w / 2));
        const currentMin = Math.min(...current.map((item) => item.cx - item.w / 2));
        if (currentMin < previousMax + GAP) {
          const shift = previousMax + GAP - currentMin;
          for (const item of current) item.cx += shift;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  let edge;
  if (side === 'left') edge = Math.min(...panels.map((panel) => panel.tipLeft)) - PAD;
  else if (side === 'right') edge = Math.max(...panels.map((panel) => panel.tipRight)) + PAD;
  else if (side === 'up') edge = Math.max(...panels.map((panel) => panel.tipTop)) + PAD;
  else edge = Math.min(...panels.map((panel) => panel.tipBottom)) - PAD;

  for (const group of grouped) {
    if (side === 'left' || side === 'right') {
      let cursor = edge;
      for (const item of group) {
        item.cx = side === 'left' ? cursor - item.w / 2 : cursor + item.w / 2;
        cursor = side === 'left' ? cursor - item.w - GAP : cursor + item.w + GAP;
      }
    }
  }

  if (side === 'left' || side === 'right') {
    for (let iter = 0; iter < 12; iter += 1) {
      let moved = false;
      for (const item of items) {
        for (const other of labels) {
          if (!overlapItem(item, other.box)) continue;
          const shift = overlapAmount(item, other.box) + GAP;
          item.cx += side === 'left' ? -shift : shift;
          moved = true;
        }
        for (const other of items) {
          if (other === item || !overlapItem(item, itemBox(other))) continue;
          const closer = side === 'left' ? item.cx > other.cx + 0.1 : item.cx < other.cx - 0.1;
          if (closer) continue;
          if (Math.abs(item.cx - other.cx) <= 0.1 && items.indexOf(item) < items.indexOf(other)) continue;
          const shift = overlapAmount(item, itemBox(other)) + GAP;
          item.cx += side === 'left' ? -shift : shift;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  const nearest = new Set();
  for (const group of grouped) {
    if (side === 'left') nearest.add(group.reduce((a, b) => (a.cx > b.cx ? a : b)));
    else if (side === 'right') nearest.add(group.reduce((a, b) => (a.cx < b.cx ? a : b)));
    else nearest.add(group[0]);
  }

  for (const item of items) {
    if (side === 'up') item.cy = edge + item.h / 2;
    else if (side === 'down') item.cy = edge - item.h / 2;
    const placed = labelFrom(item);
    labels.push(placed);
    if ((side === 'left' || side === 'right') && !nearest.has(item)) continue;
    const from = item.anchor;
    if (side === 'left' || side === 'right') {
      const endX = side === 'left' ? placed.box.maxX : placed.box.minX;
      if (Math.abs(endX - from.x) > 6) {
        leaders.push({ x1: from.x, y1: placed.cy, x2: endX, y2: placed.cy });
      }
    } else {
      const endY = side === 'up' ? placed.box.minY : placed.box.maxY;
      if (Math.abs(endY - from.y) > 6) {
        leaders.push({ x1: placed.cx, y1: from.y, x2: placed.cx, y2: endY });
      }
    }
  }
}

function leaderEnd(box, from) {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const dx = cx - from.x;
  const dy = cy - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: dx >= 0 ? box.minX : box.maxX, y: clamp(from.y, box.minY, box.maxY) };
  }
  return { x: clamp(from.x, box.minX, box.maxX), y: dy >= 0 ? box.minY : box.maxY };
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function placeAxes(labels, panels, widthMm, heightMm, mmPerPx) {
  const fontPx = 12;
  const step = 1000 / mmPerPx < 28 ? 2000 : 1000;
  const marks = (length) => {
    const list = [];
    for (let value = 0; value <= length; value += step) list.push(value);
    if (list[list.length - 1] !== length) list.push(length);
    return list;
  };
  const sample = textHeight(fontPx, 1, mmPerPx);
  let floor = 0;
  for (const panel of panels) floor = Math.min(floor, panel.tipBottom);
  for (const label of labels) {
    if (label.box.maxY <= PAD) floor = Math.min(floor, label.box.minY);
  }
  const xAxisCy = floor - GAP - sample / 2;
  for (const x of marks(widthMm)) {
    const text = formatMetres(x);
    const w = textWidth(text, fontPx, mmPerPx) + 6 * mmPerPx;
    const h = textHeight(fontPx, 1, mmPerPx);
    labels.push(labelFrom({
      kind: 'axis',
      text,
      lines: [text],
      fontPx,
      w,
      h,
      cx: x,
      cy: xAxisCy,
      fill: '#333',
      weight: 500,
      anchor: 'middle',
    }));
  }

  let rightLimit = -PANEL_W;
  for (const panel of panels) rightLimit = Math.min(rightLimit, panel.tipLeft);
  for (const label of labels) {
    if (label.kind === 'axis') continue;
    if (label.box.maxX < widthMm * 0.5) rightLimit = Math.min(rightLimit, label.box.minX);
  }
  rightLimit -= GAP;
  for (const y of marks(heightMm)) {
    const text = formatMetres(y);
    const w = textWidth(text, fontPx, mmPerPx) + 6 * mmPerPx;
    const h = textHeight(fontPx, 1, mmPerPx);
    labels.push(labelFrom({
      kind: 'axis',
      text,
      lines: [text],
      fontPx,
      w,
      h,
      cx: rightLimit - w / 2,
      cy: y,
      fill: '#333',
      weight: 500,
      anchor: 'end',
    }));
  }
}

export function boxesOverlap(a, b, gap = 0.5) {
  return a.maxX > b.minX + gap
    && a.minX < b.maxX - gap
    && a.maxY > b.minY + gap
    && a.minY < b.maxY - gap;
}

export function boxHitsSegment(box, x1, y1, x2, y2) {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  if (box.maxX < minX || box.minX > maxX || box.maxY < minY || box.minY > maxY) {
    if (x1 === x2) return box.minX < x1 && box.maxX > x1 && box.maxY > minY && box.minY < maxY;
    if (y1 === y2) return box.minY < y1 && box.maxY > y1 && box.maxX > minX && box.minX < maxX;
  }
  const steps = 8;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (x > box.minX && x < box.maxX && y > box.minY && y < box.maxY) return true;
  }
  return false;
}
