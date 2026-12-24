function wallPanels(row) {
  return row.placedPanels || row.layout.panels;
}

function deleteModeButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn delete-toggle';
  button.textContent = 'Удалить панели';
  button.setAttribute('aria-pressed', String(Boolean(deleteMode)));
  button.title = 'Нажмите на панель, чтобы убрать её или вернуть обратно';
  button.addEventListener('click', () => {
    setDeleteMode(!deleteMode);
  });
  return button;
}

function deleteHint() {
  const hint = document.createElement('p');
  hint.className = 'delete-hint';
  hint.dataset.on = deleteMode ? '1' : '0';
  hint.setAttribute('aria-hidden', String(!deleteMode));
  hint.textContent = 'Нажмите на панель, чтобы убрать её или вернуть обратно';
  return hint;
}

function restorePanelsButton(wall) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn restore-panels';
  button.dataset.restorePanels = '1';
  button.dataset.empty = '1';
  button.disabled = true;
  button.tabIndex = -1;
  button.setAttribute('aria-hidden', 'true');
  button.textContent = 'Вернуть панели (0)';
  button.addEventListener('click', () => {
    keepScroll(() => {
      wall.removedPanels = [];
      refresh();
      saveNow();
    });
  });
  return button;
}

function hatchPatternId(row) {
  return `excluded-hatch-${String(row?.wall?.id || 'wall').replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

function ensureHatchPattern(svg, row) {
  const id = hatchPatternId(row);
  let defs = svg.querySelector('defs');
  if (!defs) {
    defs = svgEl('defs', {}, svg);
    svg.insertBefore(defs, svg.firstChild);
  }
  if (!defs.querySelector(`#${cssEscape(id)}`)) {
    const pattern = svgEl('pattern', {
      id,
      patternUnits: 'userSpaceOnUse',
      width: 88,
      height: 88,
      patternTransform: 'rotate(45)',
    }, defs);
    svgEl('rect', {
      x: 0,
      y: 0,
      width: 88,
      height: 88,
      fill: '#fff7f7',
    }, pattern);
    svgEl('line', {
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 88,
      stroke: '#dc2626',
      'stroke-width': 16,
    }, pattern);
  }
  return id;
}

function excludedDrawPanels(row) {
  const swallowed = Array.isArray(row?.excludedPanels) ? row.excludedPanels : [];
  const removed = wallPanels(row).filter((panel) => isRemoved(row.wall, panel));
  return [...swallowed, ...removed];
}

function drawExcludedHatch(svg, row) {
  if (!row || row.layout?.overflow) return;
  const panels = excludedDrawPanels(row);
  if (!panels.length) return;
  const patternId = ensureHatchPattern(svg, row);
  for (const panel of panels) {
    const points = panelOutline(panel);
    if (points.length < 3) continue;
    svgEl('polygon', {
      points: points.map(([x, y]) => `${x},${-y}`).join(' '),
      fill: `url(#${patternId})`,
      stroke: '#dc2626',
      'stroke-width': 1.8,
      'stroke-linejoin': 'miter',
      'vector-effect': 'non-scaling-stroke',
      'data-excluded': '1',
    }, svg);
  }
}

function drawClearedPanels(svg, row) {
  if (!row || row.layout?.overflow) return;
}

function drawRemovedGhosts(svg, row) {
  drawExcludedHatch(svg, row);
}

function syncRemovedUi(row) {
  const article = wallsEl.querySelector(`[data-id="${cssEscape(row.wall.id)}"]`);
  if (!article) return;
  const svg = article.querySelector('svg');
  if (svg) svg.classList.toggle('delete-mode', Boolean(deleteMode));
  const button = article.querySelector('[data-restore-panels]');
  if (!button) return;
  const count = row.removedCount || 0;
  const empty = count < 1;
  button.dataset.empty = empty ? '1' : '0';
  button.disabled = empty;
  button.tabIndex = empty ? -1 : 0;
  button.setAttribute('aria-hidden', String(empty));
  button.textContent = `Вернуть панели (${count})`;
}

const fillCardBuiltin = fillCard;
fillCard = function (row) {
  fillCardBuiltin(row);
  syncRemovedUi(row);
};

let freezeCanvas = false;

const sizeCanvasBuiltin = sizeCanvas;
sizeCanvas = function (wrap) {
  if (freezeCanvas && wrap.style.height) return;
  if (window.innerWidth < 760 && !wrap.closest('.wall.fullscreen')) {
    const tools = wrap.parentElement?.querySelector('.tools');
    const toolsH = tools ? tools.offsetHeight : 96;
    const available = window.innerHeight - toolsH - 24;
    wrap.style.height = `${Math.round(Math.max(200, available))}px`;
    return;
  }
  sizeCanvasBuiltin(wrap);
};

function keepScroll(run) {
  const x = window.scrollX;
  const y = window.scrollY;
  freezeCanvas = true;
  run();
  freezeCanvas = false;
  window.scrollTo({ top: y, left: x, behavior: 'instant' });
  requestAnimationFrame(() => {
    window.scrollTo({ top: y, left: x, behavior: 'instant' });
  });
}

const deletePointers = new Map();
let deleteGesture = null;

function setDeleteMode(on) {
  keepScroll(() => {
    deleteMode = Boolean(on);
    if (!deleteMode) {
      deletePointers.clear();
      deleteGesture = null;
    }
    for (const button of document.querySelectorAll('.delete-toggle')) {
      button.setAttribute('aria-pressed', String(deleteMode));
    }
    for (const hint of document.querySelectorAll('.delete-hint')) {
      hint.dataset.on = deleteMode ? '1' : '0';
      hint.setAttribute('aria-hidden', String(!deleteMode));
    }
    for (const svg of wallsEl.querySelectorAll('svg.drawing')) {
      svg.classList.toggle('delete-mode', deleteMode);
    }
    refresh();
  });
}

const mountBuiltin = mount;
mount = function () {
  deletePointers.clear();
  deleteGesture = null;
  keepScroll(() => mountBuiltin());
};

function bindDeleteMode(svg, wall) {
  if (svg.dataset.deleteBound === '1') return;
  svg.dataset.deleteBound = '1';
  svg.setAttribute('draggable', 'false');
  svg.style.userSelect = 'none';
  svg.style.touchAction = 'none';
  svg.addEventListener('mousedown', (event) => {
    if (!deleteMode || event.button !== 0) return;
    event.preventDefault();
    if (document.activeElement === svg) svg.blur();
  });
  svg.addEventListener('pointerdown', (event) => {
    if (!deleteMode) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (document.activeElement === svg) svg.blur();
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
    if (event.pointerType !== 'mouse') document.documentElement.classList.add('drag-lock');
    beginDeleteGesture(svg, wall);
  }, { capture: true, passive: false });

  svg.addEventListener('pointermove', (event) => {
    if (!deleteMode) return;
    const point = deletePointers.get(event.pointerId);
    if (!point || point.svg !== svg) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    point.x = event.clientX;
    point.y = event.clientY;
    moveDeleteGesture(svg, wall);
  }, { capture: true, passive: false });

  const end = (event) => {
    if (!deleteMode && !deletePointers.has(event.pointerId)) return;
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
  keepScroll(() => {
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
  });
}

const bindDragBuiltin = bindDrag;
bindDrag = function (svg, wall) {
  bindDragBuiltin(svg, wall);
  bindDeleteMode(svg, wall);
};

mount();
