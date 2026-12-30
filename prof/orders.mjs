/**
 * Saved /prof/ orders. Local storage is independent of the calculator walls
 * and never holds the GitHub token.
 */

export const ORDERS_KEY = 'thermopanel-calc-prof-orders';
export const SYNC_KEY = 'thermopanel-calc-prof-sync';
export const ACTIVE_KEY = 'thermopanel-calc-prof-active';
export const GIST_FILE = 'thermopanel-prof-orders.json';
export const GIST_DESCRIPTION = 'Термопанели /prof/ — заказы';
export const STORE_VERSION = 1;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T/;

export function emptyStore() {
  return { version: STORE_VERSION, orders: [], deleted: {} };
}

export function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export const MAX_ORDER_WALLS = 30;
export const MAX_ORDERS = 200;
export const MAX_IMPORT_CHARS = 1_000_000;

export function cloneWalls(walls) {
  return cloneJson((Array.isArray(walls) ? walls : []).slice(0, MAX_ORDER_WALLS).map((wall) => {
    if (!wall || typeof wall !== 'object') return wall;
    const { view, ...rest } = wall;
    return rest;
  }));
}

export function localDateISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateRu(value) {
  const raw = typeof value === 'string' ? value.slice(0, 10) : '';
  if (!DATE_RE.test(raw)) return '';
  const [year, month, day] = raw.split('-');
  return `${day}.${month}.${year}`;
}

export function exportFileName(date = new Date()) {
  return `thermopanel-orders-${localDateISO(date)}.json`;
}

export function statsFromRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const ready = list.filter((row) => row && row.area > 0 && !row.layout?.overflow);
  return {
    wallsCount: list.length,
    totalPanels: ready.reduce((sum, row) => sum + (Number(row.layout?.total) || 0), 0),
    orderPanels: ready.reduce((sum, row) => sum + (Number(row.order) || 0), 0),
    totalArea: ready.reduce((sum, row) => sum + (Number(row.area) || 0), 0),
  };
}

export function orderSummaryText(order) {
  const stats = order?.stats || {};
  const walls = Number(stats.wallsCount) || 0;
  const panels = Number(stats.totalPanels) || 0;
  const orderPanels = Number(stats.orderPanels) || 0;
  return `${walls} стен · ${panels} панелей · к заказу ${orderPanels}`;
}

function finiteNumber(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseStats(value) {
  const stats = value && typeof value === 'object' ? value : {};
  return {
    wallsCount: Math.max(0, Math.round(finiteNumber(stats.wallsCount))),
    totalPanels: Math.max(0, Math.round(finiteNumber(stats.totalPanels))),
    orderPanels: Math.max(0, Math.round(finiteNumber(stats.orderPanels))),
    totalArea: Math.max(0, finiteNumber(stats.totalArea)),
  };
}

export function parseOrder(value) {
  if (!value || typeof value !== 'object') return null;
  if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 80) return null;
  const name = typeof value.name === 'string' ? value.name.trim().slice(0, 120) : '';
  if (!name) return null;
  const date = typeof value.date === 'string' && DATE_RE.test(value.date) ? value.date : '';
  if (!date) return null;
  const updatedAt = typeof value.updatedAt === 'string' && ISO_RE.test(value.updatedAt) ? value.updatedAt : '';
  if (!updatedAt) return null;
  if (!Array.isArray(value.walls)) return null;
  return {
    id: value.id,
    name,
    date,
    updatedAt,
    walls: cloneWalls(value.walls),
    stats: parseStats(value.stats),
  };
}

function parseDeleted(value) {
  const deleted = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return deleted;
  for (const [id, stamp] of Object.entries(value)) {
    if (typeof id !== 'string' || id.length === 0 || id.length > 80) continue;
    if (typeof stamp !== 'string' || !ISO_RE.test(stamp)) continue;
    deleted[id] = stamp;
  }
  return deleted;
}

export function normalizeStore(value) {
  if (Array.isArray(value)) {
    return normalizeStore({ version: STORE_VERSION, orders: value, deleted: {} });
  }
  if (!value || typeof value !== 'object') return emptyStore();
  const orders = [];
  const seen = new Set();
  for (const item of Array.isArray(value.orders) ? value.orders : []) {
    if (orders.length >= MAX_ORDERS) break;
    const order = parseOrder(item);
    if (!order || seen.has(order.id)) continue;
    seen.add(order.id);
    orders.push(order);
  }
  orders.sort(compareOrders);
  return { version: STORE_VERSION, orders, deleted: parseDeleted(value.deleted) };
}

export function compareOrders(a, b) {
  if (a.updatedAt < b.updatedAt) return 1;
  if (a.updatedAt > b.updatedAt) return -1;
  return String(a.id).localeCompare(String(b.id));
}

export function parseStoreJson(text) {
  if (typeof text !== 'string' || text.length > MAX_IMPORT_CHARS) {
    throw new Error('Файл слишком большой.');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Файл повреждён или это не JSON.');
  }
  if (Array.isArray(parsed)) return normalizeStore(parsed);
  if (!parsed || typeof parsed !== 'object' || (!Array.isArray(parsed.orders) && parsed.deleted == null)) {
    throw new Error('В файле нет списка заказов.');
  }
  return normalizeStore(parsed);
}

export function loadStore(storage) {
  try {
    const raw = storage?.getItem?.(ORDERS_KEY);
    if (!raw) return emptyStore();
    return parseStoreJson(raw);
  } catch {
    return emptyStore();
  }
}

export function saveStore(storage, store) {
  const next = normalizeStore(store);
  storage.setItem(ORDERS_KEY, JSON.stringify(next));
  return next;
}

export function loadActiveId(storage) {
  try {
    const raw = storage?.getItem?.(ACTIVE_KEY);
    return typeof raw === 'string' && raw.length > 0 && raw.length <= 80 ? raw : '';
  } catch {
    return '';
  }
}

export function saveActiveId(storage, id) {
  try {
    if (id) storage.setItem(ACTIVE_KEY, id);
    else storage.removeItem(ACTIVE_KEY);
  } catch {
    /* Private mode can reject storage. */
  }
}

export function loadSync(storage) {
  try {
    const raw = storage?.getItem?.(SYNC_KEY);
    if (!raw) return { token: '', gistId: '', lastSyncAt: '' };
    const parsed = JSON.parse(raw);
    return {
      token: typeof parsed?.token === 'string' ? parsed.token : '',
      gistId: typeof parsed?.gistId === 'string' ? parsed.gistId : '',
      lastSyncAt: typeof parsed?.lastSyncAt === 'string' ? parsed.lastSyncAt : '',
    };
  } catch {
    return { token: '', gistId: '', lastSyncAt: '' };
  }
}

export function saveSync(storage, sync) {
  const next = {
    token: typeof sync?.token === 'string' ? sync.token : '',
    gistId: typeof sync?.gistId === 'string' ? sync.gistId : '',
    lastSyncAt: typeof sync?.lastSyncAt === 'string' ? sync.lastSyncAt : '',
  };
  if (!next.token) {
    storage.removeItem(SYNC_KEY);
    return { token: '', gistId: '', lastSyncAt: '' };
  }
  storage.setItem(SYNC_KEY, JSON.stringify(next));
  return next;
}

export function findOrder(store, id) {
  return normalizeStore(store).orders.find((order) => order.id === id) || null;
}

export function createOrder({ id, name, date, walls, stats, now }) {
  const stamp = now || new Date().toISOString();
  return parseOrder({
    id,
    name,
    date,
    updatedAt: stamp,
    walls,
    stats,
  });
}

export function upsertOrder(store, order) {
  const next = normalizeStore(store);
  const parsed = parseOrder(order);
  if (!parsed) throw new Error('Нельзя сохранить заказ без имени, даты и стен.');
  next.orders = next.orders.filter((item) => item.id !== parsed.id);
  next.orders.push(parsed);
  delete next.deleted[parsed.id];
  next.orders.sort(compareOrders);
  return next;
}

export function removeOrder(store, id, deletedAt = new Date().toISOString()) {
  const next = normalizeStore(store);
  next.orders = next.orders.filter((order) => order.id !== id);
  if (typeof id === 'string' && id) next.deleted[id] = deletedAt;
  return next;
}

function pickNewer(left, right) {
  if (!left) return right || null;
  if (!right) return left;
  if (left.updatedAt > right.updatedAt) return left;
  if (right.updatedAt > left.updatedAt) return right;
  return JSON.stringify(left) >= JSON.stringify(right) ? left : right;
}

function laterStamp(left, right) {
  if (!left) return right || '';
  if (!right) return left;
  return left >= right ? left : right;
}

/** Deterministic last-write-wins merge. A tombstone wins when it is not older than the order. */
export function mergeOrders(localInput, remoteInput) {
  const local = normalizeStore(localInput);
  const remote = normalizeStore(remoteInput);
  const ids = new Set([
    ...local.orders.map((order) => order.id),
    ...remote.orders.map((order) => order.id),
    ...Object.keys(local.deleted),
    ...Object.keys(remote.deleted),
  ]);
  const localById = Object.fromEntries(local.orders.map((order) => [order.id, order]));
  const remoteById = Object.fromEntries(remote.orders.map((order) => [order.id, order]));
  const orders = [];
  const deleted = {};
  for (const id of [...ids].sort()) {
    const order = pickNewer(localById[id], remoteById[id]);
    const deletedAt = laterStamp(local.deleted[id], remote.deleted[id]);
    if (deletedAt && (!order || deletedAt >= order.updatedAt)) {
      deleted[id] = deletedAt;
      continue;
    }
    if (order) orders.push(order);
  }
  orders.sort(compareOrders);
  return { version: STORE_VERSION, orders, deleted };
}

export function searchOrders(orders, query) {
  const list = Array.isArray(orders) ? orders : [];
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return list.slice();
  return list.filter((order) => {
    const name = String(order?.name || '').toLowerCase();
    const date = String(order?.date || '').toLowerCase();
    const shown = formatDateRu(order?.date).toLowerCase();
    return name.includes(needle) || date.includes(needle) || shown.includes(needle);
  });
}

export function exportOrdersJson(store) {
  const next = normalizeStore(store);
  return `${JSON.stringify({ version: STORE_VERSION, orders: next.orders, deleted: next.deleted }, null, 2)}\n`;
}

export function importOrdersJson(text, currentStore) {
  const incoming = parseStoreJson(text);
  return mergeOrders(currentStore, incoming);
}

export function storesEqual(left, right) {
  return exportOrdersJson(left) === exportOrdersJson(right);
}

export function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}
