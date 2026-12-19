function rememberAppearance(parsed) {
  const saved = parsed && parsed.appearance;
  if (!saved || typeof saved !== 'object') return;
  if (BRICK_COLORS.some((color) => color.id === saved.colorId)) appearance.colorId = saved.colorId;
  if (JOINT_CHOICES.some((choice) => choice.id === saved.jointId)) appearance.jointId = saved.jointId;
  if (saved.mode === 'color' || saved.mode === 'scheme') appearance.mode = saved.mode;
  if (typeof saved.showBounds === 'boolean') appearance.showBounds = saved.showBounds;
}

function colorCaption() {
  const color = findColor(appearance.colorId);
  const joint = JOINT_CHOICES.find((choice) => choice.id === appearance.jointId);
  if (appearance.mode === 'scheme') return 'Схема раскладки';
  const jointName = joint && joint.id !== 'sample' ? joint.name : 'шов как на образце';
  return `${color.name}, ${jointName}`;
}

function wallPanels(row) {
  return row.placedPanels || row.layout.panels;
}

function drawFacade(svg, row) {
  const { widthMm, heightMm, wall } = row;
  const panels = wallPanels(row);
  const kept = panels.filter((panel) => !isRemoved(wall, panel));
  const gone = panels.filter((panel) => isRemoved(wall, panel));
  const ghosts = appearance.deleteMode && svg.isConnected;
  if (appearance.mode !== 'color') {
    drawClippedPanels(svg, kept, widthMm, heightMm, '#f7f7f7', '#1a1a1a', 1.15);
    if (ghosts) drawGhostPanels(svg, gone, widthMm, heightMm);
    else drawClearedPanels(svg, gone, widthMm, heightMm);
    return;
  }
  const color = findColor(appearance.colorId);
  const joint = jointHex(color, appearance.jointId);
  svgEl('rect', {
    x: 0,
    y: -heightMm,
    width: widthMm,
    height: heightMm,
    fill: joint,
  }, svg);
  for (const panel of kept) {
    for (const face of brickFaces(panel, color, widthMm, heightMm, wall.openings || [])) {
      svgEl('rect', {
        x: face.x,
        y: -(face.y + face.h),
        width: face.w,
        height: face.h,
        fill: face.fill,
        stroke: 'none',
      }, svg);
    }
  }
  if (appearance.showBounds) drawClippedPanels(svg, kept, widthMm, heightMm, 'none', '#1a1a1a', 1.15);
  if (ghosts) drawGhostPanels(svg, gone, widthMm, heightMm);
  else drawClearedPanels(svg, gone, widthMm, heightMm);
}

function drawClippedPanels(svg, panels, widthMm, heightMm, fill, stroke, width) {
  for (const panel of panels) {
    const points = panelOutline(panel, widthMm, heightMm);
    if (points.length < 3) continue;
    svgEl('polygon', {
      points: points.map(([x, y]) => `${x},${-y}`).join(' '),
      fill,
      stroke,
      'stroke-width': width,
      'stroke-linejoin': 'miter',
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }
}

/** Normal view and PDF: hide the joint fill where a panel was removed. */
function drawClearedPanels(svg, panels, widthMm, heightMm) {
  for (const points of clearedOutlines(panels, widthMm, heightMm)) {
    if (points.length < 3) continue;
    svgEl('polygon', {
      points: points.map(([x, y]) => `${x},${-y}`).join(' '),
      fill: '#efefef',
      stroke: 'none',
      'shape-rendering': 'geometricPrecision',
    }, svg);
  }
}

function drawGhostPanels(svg, panels, widthMm, heightMm) {
  for (const panel of panels) {
    const points = panelOutline(panel, widthMm, heightMm);
    if (points.length < 3) continue;
    svgEl('polygon', {
      points: points.map(([x, y]) => `${x},${-y}`).join(' '),
      fill: 'rgba(255, 255, 255, 0.72)',
      stroke: '#1a1a1a',
      'stroke-width': 1.7,
      'stroke-dasharray': '8 5',
      'stroke-linejoin': 'miter',
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }
}

function colorBar() {
  const board = document.createElement('section');
  board.className = 'color-board';
  const mode = document.createElement('div');
  mode.className = 'mode-row';
  mode.append(
    modeButton('color', 'В цвете'),
    modeButton('scheme', 'Схема раскладки'),
    deleteModeButton(),
  );
  const hint = document.createElement('p');
  hint.className = 'delete-hint';
  hint.hidden = !appearance.deleteMode;
  hint.textContent = 'Нажмите на панель, чтобы убрать её или вернуть обратно';
  const bounds = document.createElement('label');
  bounds.className = 'bounds-toggle';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = appearance.showBounds;
  box.addEventListener('change', () => {
    appearance.showBounds = box.checked;
    refresh();
    saveNow();
  });
  bounds.append(box, document.createTextNode(' Показать границы панелей'));
  bounds.hidden = appearance.mode !== 'color';
  const swatches = document.createElement('div');
  swatches.className = 'swatches';
  for (const color of BRICK_COLORS) swatches.append(colorSwatch(color));
  const joints = document.createElement('div');
  joints.className = 'joint-row';
  for (const choice of JOINT_CHOICES) joints.append(jointButton(choice));
  board.append(mode, hint, bounds, swatches, joints);
  return board;
}

function modeButton(mode, text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn';
  button.textContent = text;
  button.setAttribute('aria-pressed', String(appearance.mode === mode));
  button.addEventListener('click', () => {
    appearance.mode = mode;
    refresh();
    saveNow();
    mount();
  });
  return button;
}

function deleteModeButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn delete-toggle';
  button.textContent = 'Удалить панели';
  button.setAttribute('aria-pressed', String(Boolean(appearance.deleteMode)));
  button.title = 'Нажмите на панель, чтобы убрать её или вернуть обратно';
  button.addEventListener('click', () => {
    setDeleteMode(!appearance.deleteMode);
  });
  return button;
}

function colorSwatch(color) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'swatch';
  button.setAttribute('aria-pressed', String(appearance.colorId === color.id));
  button.setAttribute('aria-label', color.name);
  const preview = document.createElement('span');
  preview.className = 'swatch-preview';
  preview.style.background = jointHex(color, appearance.jointId === 'sample' ? 'sample' : appearance.jointId);
  const brick = document.createElement('i');
  brick.style.background = color.brick;
  preview.append(brick);
  const name = document.createElement('b');
  name.textContent = color.name;
  button.append(preview, name);
  button.addEventListener('click', () => {
    appearance.colorId = color.id;
    refresh();
    saveNow();
    mount();
  });
  return button;
}

function jointButton(choice) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn joint-choice';
  button.textContent = choice.name;
  button.setAttribute('aria-pressed', String(appearance.jointId === choice.id));
  button.addEventListener('click', () => {
    appearance.jointId = choice.id;
    refresh();
    saveNow();
    mount();
  });
  return button;
}

function restorePanelsButton(wall) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn restore-panels';
  button.dataset.restorePanels = '1';
  button.hidden = true;
  button.addEventListener('click', () => {
    wall.removedPanels = [];
    refresh();
    saveNow();
  });
  return button;
}

function syncRemovedUi(row) {
  const article = wallsEl.querySelector(`[data-id="${cssEscape(row.wall.id)}"]`);
  if (!article) return;
  const svg = article.querySelector('svg');
  if (svg) svg.classList.toggle('delete-mode', Boolean(appearance.deleteMode));
  const button = article.querySelector('[data-restore-panels]');
  if (!button) return;
  const count = row.removedCount || 0;
  button.hidden = count < 1;
  button.textContent = `Вернуть панели (${count})`;
}

const fillCardBuiltin = fillCard;
fillCard = function (row) {
  fillCardBuiltin(row);
  syncRemovedUi(row);
};

function keepScroll(run) {
  const x = window.scrollX;
  const y = window.scrollY;
  run();
  window.scrollTo({ top: y, left: x, behavior: 'instant' });
}

function setDeleteMode(on) {
  keepScroll(() => {
    appearance.deleteMode = Boolean(on);
    const button = document.querySelector('.delete-toggle');
    if (button) button.setAttribute('aria-pressed', String(appearance.deleteMode));
    const hint = document.querySelector('.delete-hint');
    if (hint) hint.hidden = !appearance.deleteMode;
    for (const svg of wallsEl.querySelectorAll('svg.drawing')) {
      svg.classList.toggle('delete-mode', appearance.deleteMode);
    }
    refresh();
  });
}

const mountBuiltin = mount;
mount = function () {
  keepScroll(() => mountBuiltin());
};

const deletePointers = new Map();
let deleteGesture = null;

function bindDeleteMode(svg, wall) {
  if (svg.dataset.deleteBound === '1') return;
  svg.dataset.deleteBound = '1';
  svg.addEventListener('mousedown', (event) => {
    if (!appearance.deleteMode || event.button !== 0) return;
    event.preventDefault();
  });
  svg.addEventListener('pointerdown', (event) => {
    if (!appearance.deleteMode) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    deletePointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      pointerType: event.pointerType,
      svg,
      wall,
    });
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      /* Synthetic events in tests have nothing to capture. */
    }
    document.documentElement.classList.add('drag-lock');
    beginDeleteGesture(svg, wall);
  }, { capture: true, passive: false });

  svg.addEventListener('pointermove', (event) => {
    if (!appearance.deleteMode) return;
    const point = deletePointers.get(event.pointerId);
    if (!point || point.svg !== svg) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    point.x = event.clientX;
    point.y = event.clientY;
    moveDeleteGesture(svg, wall);
  }, { capture: true, passive: false });

  const end = (event) => {
    if (!appearance.deleteMode && !deletePointers.has(event.pointerId)) return;
    const point = deletePointers.get(event.pointerId);
    if (!point || point.svg !== svg) return;
    event.stopImmediatePropagation();
    const tap = deleteGesture && deleteGesture.mode === 'tap' && deletePointers.size === 1;
    const tapX = point.startX;
    const tapY = point.startY;
    deletePointers.delete(event.pointerId);
    const left = [...deletePointers.values()].filter((item) => item.svg === svg);
    if (left.length === 0) {
      svg.classList.remove('dragging');
      if (deletePointers.size === 0) document.documentElement.classList.remove('drag-lock');
      deleteGesture = null;
      if (tap) togglePanelAt(svg, wall, tapX, tapY);
      else saveNow();
      return;
    }
    beginDeleteGesture(svg, wall);
  };
  svg.addEventListener('pointerup', end, { capture: true });
  svg.addEventListener('pointercancel', end, { capture: true });
}

function deletePointsOn(svg) {
  return [...deletePointers.values()].filter((point) => point.svg === svg);
}

function beginDeleteGesture(svg, wall) {
  const pts = deletePointsOn(svg);
  ensureView(wall);
  if (pts.length >= 2) {
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;
    deleteGesture = {
      mode: 'view',
      dist,
      midX,
      midY,
      mm: wall.view.mmPerPx,
      world: clientToWorld(svg, wall, midX, midY),
    };
    svg.classList.add('dragging');
    return;
  }
  if (pts.length === 1) {
    deleteGesture = {
      mode: 'tap',
      x: pts[0].x,
      y: pts[0].y,
      ox: wall.offsetX,
      oy: wall.offsetY,
      mm: wall.view.mmPerPx || mmPerPxOf(svg),
    };
  }
}

function moveDeleteGesture(svg, wall) {
  const pts = deletePointsOn(svg);
  if (!deleteGesture) beginDeleteGesture(svg, wall);
  if (!deleteGesture) return;
  if (deleteGesture.mode === 'view' && pts.length >= 2) {
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;
    const fit = wall.view.fit || deleteGesture.mm;
    const next = clampMm(deleteGesture.mm * (deleteGesture.dist / dist), fit);
    applyZoom(wall, svg, midX, midY, next, deleteGesture.world);
    refresh();
    return;
  }
  if (pts.length !== 1) return;
  const moved = Math.hypot(pts[0].x - pts[0].startX, pts[0].y - pts[0].startY);
  if (deleteGesture.mode === 'tap' && shouldToggleDeletedPanel(pts[0].pointerType, moved)) return;
  deleteGesture.mode = 'cancel';
}

function togglePanelAt(svg, wall, clientX, clientY) {
  const row = lastRows.find((item) => item.wall === wall);
  if (!row || row.layout.overflow) return;
  const world = clientToWorld(svg, wall, clientX, clientY);
  const panel = hitPanel(
    wallPanels(row),
    world.x,
    world.y,
    row.widthMm,
    row.heightMm,
    wall.openings || [],
  );
  if (!panel) return;
  wall.removedPanels = toggleRemovedPanel(wall.removedPanels, panelKey(panel));
  refresh();
  saveNow();
}

const bindDragBuiltin = bindDrag;
bindDrag = function (svg, wall) {
  bindDragBuiltin(svg, wall);
  bindDeleteMode(svg, wall);
};

for (const wall of state.walls) {
  const article = wallsEl.querySelector(`[data-id="${cssEscape(wall.id)}"]`);
  const svg = article && article.querySelector('svg');
  if (svg) bindDeleteMode(svg, wall);
}
refresh();
