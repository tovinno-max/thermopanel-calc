function parseProfOpenings(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 40).map((item) => {
    if (!item || typeof item !== 'object') return null;
    if (item.kind !== 'window' && item.kind !== 'door') return null;
    if (typeof item.id !== 'string' || item.id.length === 0 || item.id.length > 80) return null;
    return {
      id: item.id,
      kind: item.kind,
      widthMm: clampOpeningMm(item.widthMm),
      heightMm: clampOpeningMm(item.heightMm),
      xMm: clampOpeningMm(item.xMm, { signed: true }),
      yMm: clampOpeningMm(item.yMm, { signed: true }),
    };
  }).filter(Boolean);
}

function openingSection(wall) {
  if (!Array.isArray(wall.openings)) wall.openings = [];
  const box = document.createElement('section');
  box.className = 'openings';
  const title = document.createElement('h2');
  title.textContent = 'Проёмы';
  const buttons = document.createElement('div');
  buttons.className = 'opening-actions';
  buttons.append(
    openingAddButton(wall, 'window', '+ Окно'),
    openingAddButton(wall, 'door', '+ Дверь'),
  );
  const list = document.createElement('div');
  list.className = 'opening-list';
  box.append(title, buttons, list);
  renderOpeningList(wall, list);
  return box;
}

function openingAddButton(wall, kind, text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn';
  button.textContent = text;
  button.addEventListener('click', () => {
    const preset = kind === 'door' ? DOOR_PRESET : WINDOW_PRESET;
    const placed = placeOpening(
      preset,
      wall.openings || [],
      metersToMm(wall.widthM),
      metersToMm(wall.heightM),
    );
    wall.openings = [...(wall.openings || []), { id: crypto.randomUUID(), ...placed }];
    mount();
    saveNow();
  });
  return button;
}

function renderOpeningList(wall, list) {
  list.replaceChildren();
  if (!wall.openings.length) {
    const empty = document.createElement('p');
    empty.className = 'opening-empty';
    empty.textContent = 'Проёмов нет.';
    list.append(empty);
    return;
  }
  for (const opening of wall.openings) list.append(openingCard(wall, opening));
}

function openingCard(wall, opening) {
  const card = document.createElement('div');
  card.className = 'opening';
  card.dataset.opening = opening.id;
  const name = document.createElement('p');
  name.className = 'opening-name';
  name.textContent = opening.kind === 'door' ? 'Дверь' : 'Окно';
  const fields = [
    ['Ширина, мм', 'widthMm'],
    ['Высота, мм', 'heightMm'],
    ['От левого края, мм', 'xMm'],
    ['От низа, мм', 'yMm'],
  ];
  card.append(name);
  for (const [label, key] of fields) {
    card.append(openingField(wall, opening, label, key));
  }
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'text-btn opening-remove';
  remove.textContent = 'Удалить проём';
  remove.addEventListener('click', () => {
    wall.openings = wall.openings.filter((item) => item.id !== opening.id);
    mount();
    saveNow();
  });
  const hint = document.createElement('p');
  hint.className = 'opening-hint';
  hint.hidden = true;
  card.append(remove, hint);
  return card;
}

function openingField(wall, opening, label, key) {
  const field = document.createElement('label');
  field.className = 'field';
  const caption = document.createElement('span');
  caption.textContent = label;
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.enterKeyHint = 'done';
  input.autocomplete = 'off';
  input.value = String(opening[key]);
  input.addEventListener('input', () => {
    const parsed = parseMm(input.value);
    opening[key] = key === 'widthMm' || key === 'heightMm'
      ? clampOpeningMm(parsed)
      : clampOpeningMm(parsed, { signed: true });
    refresh();
    scheduleSave();
  });
  input.addEventListener('wheel', () => input.blur(), { passive: true });
  field.append(caption, input);
  return field;
}

function parseMm(raw) {
  const text = String(raw).trim().replace(',', '.');
  if (text === '' || text === '-' || text === '.' || text === '-.') return 0;
  const value = Number(text);
  if (!Number.isFinite(value)) return 0;
  return Math.round(value);
}

function refreshOpeningHints(article, wall, widthMm, heightMm) {
  const issues = openingIssues(wall.openings || [], widthMm, heightMm);
  for (const card of article.querySelectorAll('[data-opening]')) {
    const hint = card.querySelector('.opening-hint');
    if (!hint) continue;
    const message = issues.get(card.dataset.opening) || '';
    hint.hidden = !message;
    hint.textContent = message;
  }
}

function drawProfOpenings(svg, row) {
  const openings = (row.wall.openings || []).map(sanitizeOpening).filter((opening) => opening.widthMm > 0 && opening.heightMm > 0);
  if (!openings.length) return;
  const issues = openingIssues(row.wall.openings || [], row.widthMm, row.heightMm);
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
}
