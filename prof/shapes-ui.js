function shapeField(label, value, kind, onInput) {
  return labeledInput(label, 'number', value, kind, onInput);
}

function shapeSwitcher(wall) {
  const box = document.createElement('div');
  box.className = 'shape-switch';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Форма стены');
  for (const shape of SHAPES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'shape-btn';
    button.dataset.shape = shape;
    button.textContent = SHAPE_LABELS[shape];
    button.setAttribute('aria-pressed', String(wall.shape === shape));
    button.addEventListener('click', () => {
      if (wall.shape === shape) return;
      switchWallShape(wall, shape);
      mount();
      saveNow();
    });
    box.append(button);
  }
  return box;
}

function rebuildShapeFields(article, wall) {
  const fields = article.querySelector('.fields');
  if (!fields) return;
  normalizeWallShape(wall);
  const name = fields.querySelector('.field.name');
  const remove = fields.querySelector('.remove');
  fields.replaceChildren();
  fields.classList.toggle('shape-extra', wall.shape !== 'rect');
  if (name) fields.append(name);
  fields.append(shapeSwitcher(wall));
  const commit = () => {
    normalizeWallShape(wall);
    refresh();
    scheduleSave();
  };
  const dims = document.createElement('div');
  dims.className = 'shape-dims';
  if (wall.shape === 'slope') {
    dims.append(
      shapeField('Ширина, м', wall.widthM, 'width', (value) => {
        wall.widthM = parseMeters(value);
        commit();
      }),
      shapeField('Высота слева, м', wall.hLeftM, 'h-left', (value) => {
        wall.hLeftM = parseMeters(value);
        commit();
      }),
      shapeField('Высота справа, м', wall.hRightM, 'h-right', (value) => {
        wall.hRightM = parseMeters(value);
        commit();
      }),
    );
  } else if (wall.shape === 'trapezoid') {
    dims.append(
      shapeField('Ширина низа, м', wall.wBottomM, 'w-bottom', (value) => {
        wall.wBottomM = parseMeters(value);
        if (!wall.topOffsetManual) wall.topOffsetM = centeredTopOffsetM(wall.wBottomM, wall.wTopM);
        commit();
      }),
      shapeField('Ширина верха, м', wall.wTopM, 'w-top', (value) => {
        wall.wTopM = parseMeters(value);
        if (!wall.topOffsetManual) wall.topOffsetM = centeredTopOffsetM(wall.wBottomM, wall.wTopM);
        commit();
      }),
      shapeField('Высота, м', wall.heightM, 'height', (value) => {
        wall.heightM = parseMeters(value);
        commit();
      }),
      shapeField('Смещение верха, м', wall.topOffsetM, 'top-offset', (value) => {
        wall.topOffsetM = parseSignedMeters(value);
        wall.topOffsetManual = true;
        commit();
      }),
    );
  } else if (wall.shape === 'gable') {
    dims.append(
      shapeField('Ширина, м', wall.widthM, 'width', (value) => {
        wall.widthM = parseMeters(value);
        if (!wall.peakOffsetManual) wall.peakOffsetM = centeredPeakOffsetM(wall.widthM);
        else wall.peakOffsetM = clampPeakOffsetM(wall.peakOffsetM, wall.widthM);
        commit();
      }),
      shapeField('Высота, м', wall.heightM, 'height', (value) => {
        wall.heightM = parseMeters(value);
        commit();
      }),
      shapeField('Сдвиг конька, м', wall.peakOffsetM, 'peak-offset', (value) => {
        wall.peakOffsetM = clampPeakOffsetM(parseMeters(value), wall.widthM);
        wall.peakOffsetManual = true;
        commit();
      }),
    );
  } else {
    fields.append(
      shapeField('Ширина, м', wall.widthM, 'width', (value) => {
        wall.widthM = parseMeters(value);
        commit();
      }),
      shapeField('Высота, м', wall.heightM, 'height', (value) => {
        wall.heightM = parseMeters(value);
        commit();
      }),
    );
    if (remove) fields.append(remove);
    return;
  }
  fields.append(dims);
  if (remove) fields.append(remove);
}

function parseSignedMeters(raw) {
  const text = String(raw).trim().replace(',', '.');
  if (text === '' || text === '.' || text === '-' || text === '-.') return 0;
  const value = Number(text);
  if (!Number.isFinite(value)) return 0;
  return Math.min(200, Math.max(-200, value));
}

const wallCardBuiltin = wallCard;
wallCard = function (wall) {
  normalizeWallShape(wall);
  const article = wallCardBuiltin(wall);
  rebuildShapeFields(article, wall);
  return article;
};

const parseWallBuiltin = parseWall;
parseWall = function (value, keepOffset) {
  const wall = parseWallBuiltin(value, keepOffset);
  if (!wall) return null;
  applyShapeFields(wall, value);
  wall.openings = Array.isArray(wall.openings) ? wall.openings : [];
  wall.removedPanels = Array.isArray(wall.removedPanels) ? wall.removedPanels : [];
  return wall;
};

evaluate = function (wall) {
  return evaluateShapedWall(wall);
};

const fillCardBuiltinShape = fillCard;
fillCard = function (row) {
  const spec = row.spec || wallSpec(row.wall);
  if (!spec.ready) {
    const article = wallsEl.querySelector(`[data-id="${cssEscape(row.wall.id)}"]`);
    if (article) {
      const warn = article.querySelector('.warn');
      const svg = article.querySelector('svg');
      if (warn) {
        warn.hidden = false;
        warn.textContent = 'Укажите размеры стены больше нуля.';
      }
      if (svg) svg.setAttribute('viewBox', '0 0 320 80');
      fillStats(article, null);
      return;
    }
  }
  fillCardBuiltinShape(row);
};

function ensureClip(svg, row) {
  const spec = row.spec || wallSpec(row.wall);
  if (!spec.clip || spec.polygon.length < 3) return null;
  const clipId = `wall-clip-${row.wall.id}`.replace(/[^a-zA-Z0-9_-]/g, '');
  let defs = svg.querySelector('defs');
  if (!defs) {
    defs = svgEl('defs', {}, svg);
    svg.insertBefore(defs, svg.firstChild);
  }
  let clip = defs.querySelector(`#${cssEscape(clipId)}`);
  if (!clip) {
    clip = svgEl('clipPath', { id: clipId }, defs);
    svgEl('polygon', { points: clipPathPoints(spec.polygon) }, clip);
  }
  return clipId;
}

function clipDrawnPanels(svg, clipId) {
  if (!clipId) return;
  for (const node of svg.querySelectorAll('polygon')) {
    const fill = node.getAttribute('fill') || '';
    const stroke = node.getAttribute('stroke') || '';
    const panel = fill === '#f7f7f7' || fill === '#efefef' || fill === 'rgba(255, 255, 255, 0.72)';
    const ghost = stroke === '#dc2626';
    if (panel || ghost) node.setAttribute('clip-path', `url(#${clipId})`);
  }
}

function replaceWallOutline(svg, row) {
  const spec = row.spec || wallSpec(row.wall);
  if (!spec.clip) return;
  for (const rect of [...svg.querySelectorAll('rect')]) {
    if (rect.getAttribute('stroke') === '#d40000' || rect.getAttribute('stroke') === WALL) rect.remove();
  }
  svgEl('polygon', {
    points: clipPathPoints(spec.polygon),
    fill: 'none',
    stroke: WALL,
    'stroke-width': 2.4,
    'vector-effect': 'non-scaling-stroke',
  }, svg);
}

function drawShapeDimensions(svg, row) {
  const spec = row.spec || wallSpec(row.wall);
  const mmPerPx = row.wall.view?.mmPerPx || 8;
  const fontPx = 12;
  for (const label of shapeDimensionLabels(row.wall)) {
    const text = svgEl('text', {
      x: label.x,
      y: -label.y,
      'text-anchor': label.anchor || 'middle',
      'dominant-baseline': 'middle',
      'font-size': fontPx * mmPerPx,
      fill: '#9f1239',
      stroke: '#efefef',
      'stroke-width': fontPx * mmPerPx * 0.35,
      'paint-order': 'stroke',
    }, svg);
    text.textContent = label.text;
  }
}

const drawLayoutBuiltinShape = drawLayout;
drawLayout = function (svg, row, cssWidth, cssHeight) {
  drawLayoutBuiltinShape(svg, row, cssWidth, cssHeight);
  const spec = row.spec || wallSpec(row.wall);
  if (!spec.ready) return;
  const clipId = ensureClip(svg, row);
  clipDrawnPanels(svg, clipId);
  replaceWallOutline(svg, row);
  if (spec.clip) drawShapeDimensions(svg, row);
};

const refreshOpeningHintsBuiltin = refreshOpeningHints;
refreshOpeningHints = function (article, wall, widthMm, heightMm) {
  const spec = wallSpec(wall);
  if (!spec.clip) {
    refreshOpeningHintsBuiltin(article, wall, widthMm, heightMm);
    return;
  }
  const issues = shapedOpeningIssues(wall.openings || [], wall);
  for (const card of article.querySelectorAll('[data-opening]')) {
    const hint = card.querySelector('.opening-hint');
    if (!hint) continue;
    const message = issues.get(card.dataset.opening) || '';
    hint.hidden = !message;
    hint.textContent = message;
  }
};

const openingAddButtonBuiltin = openingAddButton;
openingAddButton = function (wall, kind, text, list) {
  const button = openingAddButtonBuiltin(wall, kind, text, list);
  const clone = button.cloneNode(true);
  clone.addEventListener('click', () => {
    const preset = { ...WINDOW_PRESET, kind: 'cut' };
    const placed = placeOpeningInWall(preset, wall.openings || [], wall);
    wall.openings = [...(wall.openings || []), { id: crypto.randomUUID(), ...placed }];
    renderOpeningList(wall, list || wallOpeningList(wall));
    refresh();
    saveNow();
  });
  return clone;
};

const drawProfOpeningsBuiltin = drawProfOpenings;
drawProfOpenings = function (svg, row) {
  const spec = row.spec || wallSpec(row.wall);
  if (!spec.clip) {
    drawProfOpeningsBuiltin(svg, row);
    return;
  }
  const openings = (row.wall.openings || []).filter((opening) => opening.widthMm > 0 && opening.heightMm > 0);
  if (!openings.length) return;
  const issues = shapedOpeningIssues(row.wall.openings || [], row.wall);
  const mmPerPx = row.wall.view?.mmPerPx || 8;
  for (const opening of openings) {
    const invalid = issues.has(opening.id);
    svgEl('rect', {
      x: opening.xMm,
      y: -(opening.yMm + opening.heightMm),
      width: opening.widthMm,
      height: opening.heightMm,
      fill: invalid ? 'rgba(140, 90, 20, 0.08)' : 'rgba(90, 50, 150, 0.14)',
      stroke: invalid ? '#8a5a14' : '#5a3296',
      'stroke-width': 1.6,
      'stroke-dasharray': invalid ? '8 6' : 'none',
      'vector-effect': 'non-scaling-stroke',
    }, svg);
    const text = openingLabel(opening);
    const fontPx = 13;
    const width = text.length * fontPx * 0.62 * mmPerPx;
    const height = fontPx * 1.4 * mmPerPx;
    const cx = opening.xMm + opening.widthMm / 2;
    const cy = -(opening.yMm + opening.heightMm / 2);
    svgEl('rect', {
      x: cx - width / 2,
      y: cy - height / 2,
      width,
      height,
      rx: 3 * mmPerPx,
      fill: '#ffffff',
      stroke: 'none',
    }, svg);
    paintLines(svg, cx, cy, [text], fontPx, mmPerPx, '#3d2a6d', 650);
  }
};

const togglePanelAtBuiltin = togglePanelAt;
togglePanelAt = function (svg, wall, clientX, clientY) {
  const spec = wallSpec(wall);
  if (spec.clip) {
    const world = clientToWorld(svg, wall, clientX, clientY);
    if (!pointInOrOnPolygon(world.x, world.y, spec.polygon)) return;
  }
  togglePanelAtBuiltin(svg, wall, clientX, clientY);
};

const pdfModelBuiltin = pdfModel;
pdfModel = function () {
  const model = pdfModelBuiltin();
  const ready = lastRows.filter((row) => row.area > 0 && !row.layout.overflow);
  model.walls = model.walls.map((item, index) => {
    const row = ready[index];
    if (!row) return item;
    return {
      ...item,
      size: shapeSizeLabel(row.wall, formatMeters),
      wide: row.widthMm >= row.heightMm,
    };
  });
  return model;
};

const resultTextBuiltin = resultText;
resultText = function () {
  const lines = [];
  const ready = lastRows.filter((row) => row.area > 0 && !row.layout.overflow);
  for (const row of ready) {
    lines.push(`${row.wall.name || 'Стена'}: ${shapeSizeLabel(row.wall, formatMeters)}`);
    lines.push(`Площадь: ${formatArea(row.area)}`);
    if (row.openingArea > 0) lines.push(`Вырезы: ${formatArea(row.openingArea)}`);
    lines.push(`Панелей: ${row.layout.total} (целых ${row.layout.whole}, с подрезкой ${row.layout.cut})`);
    if (row.removedCount > 0) lines.push(`Убрано вручную: ${row.removedCount} шт.`);
    lines.push(`Смещение: ${formatOffset(row.wall.offsetX)} мм, ${formatOffset(row.wall.offsetY)} мм`);
    lines.push(`К заказу, запас 5%: ${row.order} шт.`);
    lines.push('');
  }
  const area = ready.reduce((sum, row) => sum + row.area, 0);
  const panels = ready.reduce((sum, row) => sum + row.layout.total, 0);
  const whole = ready.reduce((sum, row) => sum + row.layout.whole, 0);
  const cut = ready.reduce((sum, row) => sum + row.layout.cut, 0);
  const order = ready.reduce((sum, row) => sum + row.order, 0);
  lines.push('Итого');
  lines.push(`Площадь: ${formatArea(area)}`);
  lines.push(`Панелей: ${panels} (целых ${whole}, с подрезкой ${cut})`);
  lines.push(`К заказу, запас 5%: ${order} шт.`);
  return lines.join('\n');
};

const loadedShapes = load();
state.walls = loadedShapes.walls;
for (const wall of state.walls) normalizeWallShape(wall);
mount();
