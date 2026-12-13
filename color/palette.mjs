/** Measured sample colours. Brick tones are the dark, median and light bricks. */

export const BRICK_COLORS = [
  { id: 'belyy', name: 'Белый', brick: '#DFE1E6', dark: '#DDDFE4', light: '#E0E3E8', joint: '#5B5B5F' },
  { id: 'bezhevyy', name: 'Бежевый', brick: '#E7D8AD', dark: '#E4D6AB', light: '#E9D9AF', joint: '#2B2A29' },
  { id: 'seryy', name: 'Серый', brick: '#86878C', dark: '#7F8185', light: '#8D8E92', joint: '#28292C' },
  { id: 'temno-korichnevyy', name: 'Тёмно-коричневый', brick: '#43343B', dark: '#3F3138', light: '#47383F', joint: '#463F49' },
  { id: 'krasno-korichnevyy', name: 'Красно-коричневый', brick: '#604140', dark: '#5B3F3E', light: '#654644', joint: '#3B3740' },
  { id: 'krasnyy', name: 'Красный', brick: '#A3443A', dark: '#993F36', light: '#AD493E', joint: '#372C34' },
  { id: 'oranzhevyy', name: 'Оранжевый', brick: '#BD753F', dark: '#B7713D', light: '#C47941', joint: '#7C7171' },
  { id: 'zheltyy', name: 'Жёлтый', brick: '#BC9753', dark: '#B89452', light: '#BF9955', joint: '#5E5C5D' },
  { id: 'grafit', name: 'Графит', brick: '#313139', dark: '#2F2F37', light: '#34333A', joint: '#87868E' },
  { id: 'persikovyy', name: 'Персиковый', brick: '#EDB47A', dark: '#EBAC73', light: '#EFBA82', joint: '#563016' },
];

export const JOINT_CHOICES = [
  { id: 'sample', name: 'Как на образце' },
  { id: 'white', name: 'Белый', hex: '#FDFDFD' },
  { id: 'light', name: 'Светло-серый', hex: '#87868E' },
  { id: 'dark', name: 'Тёмный', hex: '#2B2A29' },
];

export const DEFAULT_COLOR_ID = 'persikovyy';

export function findColor(id) {
  return BRICK_COLORS.find((color) => color.id === id) || BRICK_COLORS.find((color) => color.id === DEFAULT_COLOR_ID);
}

export function jointHex(color, jointId) {
  const choice = JOINT_CHOICES.find((item) => item.id === jointId);
  if (!choice || choice.id === 'sample') return color.joint;
  return choice.hex;
}

/** Stable across redraws. Same brick always gets the same tone. */
export function brickTone(color, x, y) {
  let n = Math.imul(Math.round(x) | 0, 374761393) ^ Math.imul(Math.round(y) | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  const pick = (n >>> 0) % 3;
  if (pick === 0) return color.dark;
  if (pick === 1) return color.brick;
  return color.light;
}
