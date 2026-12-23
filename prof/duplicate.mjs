/** Deep copy of one /prof/ wall. Opening ids are new so cards and issues stay independent. */

/** Function declaration so the first mount() can read the cap before this file is evaluated. */
export function wallLimit() {
  return 30;
}

export const WALL_LIMIT = wallLimit();

export function duplicateWallName(name) {
  const base = typeof name === 'string' && name.trim() ? name.trim() : 'Стена';
  return `${base} (копия)`.slice(0, 80);
}

export function cloneOpenings(openings, nextId = () => crypto.randomUUID()) {
  return (Array.isArray(openings) ? openings : []).map((opening) => ({
    ...opening,
    id: nextId(),
  }));
}

export function copyWall(wall, nextId = () => crypto.randomUUID()) {
  const source = wall && typeof wall === 'object' ? wall : {};
  return {
    id: nextId(),
    name: duplicateWallName(source.name),
    widthM: source.widthM,
    heightM: source.heightM,
    offsetX: source.offsetX,
    offsetY: source.offsetY,
    step: source.step,
    openings: cloneOpenings(source.openings, nextId),
    removedPanels: [...(source.removedPanels || [])],
    shape: source.shape || 'rect',
    hLeftM: source.hLeftM,
    hRightM: source.hRightM,
    wBottomM: source.wBottomM,
    wTopM: source.wTopM,
    topOffsetM: source.topOffsetM,
    topOffsetManual: source.topOffsetManual === true,
    peakOffsetM: source.peakOffsetM,
    peakOffsetManual: source.peakOffsetManual === true,
  };
}

export function canDuplicateWall(count) {
  return Number(count) < wallLimit();
}

/** Insert a copy immediately after the source wall. Leaves the list unchanged at the 30-wall cap. */
export function insertWallCopy(walls, wall, nextId = () => crypto.randomUUID()) {
  if (!Array.isArray(walls) || !canDuplicateWall(walls.length)) return null;
  const index = walls.findIndex((item) => item && wall && item.id === wall.id);
  if (index < 0) return null;
  const copy = copyWall(wall, nextId);
  walls.splice(index + 1, 0, copy);
  return copy;
}
