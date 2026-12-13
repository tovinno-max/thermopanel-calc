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

function drawFacade(svg, row) {
  const { widthMm, heightMm, layout, wall } = row;
  if (appearance.mode !== 'color') {
    drawClippedPanels(svg, row, '#f7f7f7', '#1a1a1a', 1.15);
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
  for (const panel of layout.panels) {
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
  if (appearance.showBounds) drawClippedPanels(svg, row, 'none', '#1a1a1a', 1.15);
}

function drawClippedPanels(svg, row, fill, stroke, width) {
  const { widthMm, heightMm, layout } = row;
  for (const panel of layout.panels) {
    const points = clipPolygon(
      outlineOf(panel.orientation).map(([x, y]) => [panel.x + x, panel.y + y]),
      0,
      0,
      widthMm,
      heightMm,
    );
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

function colorBar() {
  const board = document.createElement('section');
  board.className = 'color-board';
  const mode = document.createElement('div');
  mode.className = 'mode-row';
  mode.append(
    modeButton('color', 'В цвете'),
    modeButton('scheme', 'Схема раскладки'),
  );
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
  board.append(mode, bounds, swatches, joints);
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
