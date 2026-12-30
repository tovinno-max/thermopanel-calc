/**
 * Save-project and orders UI for /prof/. Talks to the calculator through a
 * small bridge so the published app can keep its own state object.
 */

import {
  cloneWalls,
  createOrder,
  exportFileName,
  exportOrdersJson,
  findOrder,
  formatDateRu,
  importOrdersJson,
  loadActiveId,
  loadStore,
  loadSync,
  localDateISO,
  removeOrder,
  saveActiveId,
  saveStore,
  saveSync,
  searchOrders,
  statsFromRows,
  upsertOrder,
} from './orders.mjs';
import { GithubSyncError, syncOrders } from './gist.mjs';

let bridge = null;
let syncing = false;
let lastStatus = '';
let lastError = '';
let ordersSearchGuard = 0;

function storage() {
  try {
    return window.localStorage;
  } catch {
    return {
      getItem() { return null; },
      setItem() {},
      removeItem() {},
    };
  }
}

function currentStore() {
  return loadStore(storage());
}

function persistStore(store) {
  return saveStore(storage(), store);
}

function currentSync() {
  return loadSync(storage());
}

function persistSync(sync) {
  return saveSync(storage(), sync);
}

function activeOrder() {
  const id = loadActiveId(storage());
  return id ? findOrder(currentStore(), id) : null;
}

function setActive(id) {
  saveActiveId(storage(), id || '');
  renderHeader();
}

function snapshotWalls() {
  return cloneWalls(bridge.getWalls());
}

function snapshotStats() {
  return statsFromRows(bridge.getRows());
}

function summaryLine(stats) {
  return `${stats.wallsCount} стен · ${stats.totalPanels} панелей · к заказу ${stats.orderPanels}`;
}

function closeOverlay(id) {
  if (id === 'orders-panel') resetOrdersSearch({ refresh: false });
  document.getElementById(id)?.remove();
}

function ordersSearchField() {
  return document.getElementById('orders-search');
}

function resetOrdersSearch({ refresh = true } = {}) {
  const search = ordersSearchField();
  if (!search) return;
  search.value = '';
  search.defaultValue = '';
  if (refresh) refreshOrdersList();
}

function unlockOrdersSearch(search) {
  search.readOnly = false;
}

function markOrdersSearchEdited(search) {
  search.dataset.edited = '1';
  unlockOrdersSearch(search);
}

function sweepOrdersSearchAutofill(search, guard) {
  if (guard !== ordersSearchGuard) return;
  if (!search.isConnected) return;
  if (search.dataset.edited === '1') return;
  if (document.activeElement === search) return;
  if (search.value === '') return;
  search.value = '';
  refreshOrdersList();
}

function armOrdersSearch(search) {
  const guard = ++ordersSearchGuard;
  search.value = '';
  search.defaultValue = '';
  search.readOnly = true;
  search.dataset.edited = '0';
  const unlock = () => unlockOrdersSearch(search);
  const markEdited = () => markOrdersSearchEdited(search);
  search.addEventListener('pointerdown', unlock);
  search.addEventListener('focus', unlock);
  search.addEventListener('keydown', markEdited);
  search.addEventListener('beforeinput', markEdited);
  search.addEventListener('paste', markEdited);
  search.addEventListener('compositionstart', markEdited);
  search.addEventListener('input', () => {
    if (search.dataset.edited !== '1' && search.value !== '') {
      search.value = '';
    }
    refreshOrdersList();
  });
  search.addEventListener('animationstart', (event) => {
    if (event.animationName === 'orders-search-autofill') {
      sweepOrdersSearchAutofill(search, guard);
    }
  });
  for (const delay of [0, 40, 120, 300, 700, 1400]) {
    window.setTimeout(() => sweepOrdersSearchAutofill(search, guard), delay);
  }
}

function hardenOrdersSearch(search) {
  search.id = 'orders-search';
  search.type = 'search';
  search.name = 'orders-search';
  search.placeholder = 'Поиск по названию или дате';
  search.autocomplete = 'off';
  search.setAttribute('autocomplete', 'off');
  search.setAttribute('autocapitalize', 'off');
  search.setAttribute('autocorrect', 'off');
  search.setAttribute('spellcheck', 'false');
  search.setAttribute('inputmode', 'search');
  search.setAttribute('enterkeyhint', 'search');
  search.setAttribute('data-lpignore', 'true');
  search.setAttribute('data-1p-ignore', 'true');
  search.setAttribute('data-form-type', 'other');
  search.value = '';
  armOrdersSearch(search);
}

function autofillDecoy(kind) {
  const input = document.createElement('input');
  input.type = kind === 'password' ? 'password' : 'text';
  input.name = kind === 'password' ? 'password' : 'username';
  input.autocomplete = kind === 'password' ? 'current-password' : 'username';
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  input.setAttribute('data-lpignore', 'true');
  input.value = '';
  return input;
}

function overlay(id, title, body) {
  closeOverlay(id);
  const wrap = document.createElement('div');
  wrap.id = id;
  wrap.className = 'prof-overlay';
  wrap.addEventListener('click', (event) => {
    if (event.target === wrap) closeOverlay(id);
  });
  const dialog = document.createElement('div');
  dialog.className = 'prof-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  const heading = document.createElement('h2');
  heading.id = `${id}-title`;
  heading.textContent = title;
  dialog.append(heading, body);
  wrap.append(dialog);
  document.body.append(wrap);
  return wrap;
}

function field(labelText, input) {
  const label = document.createElement('label');
  label.className = 'prof-field';
  const caption = document.createElement('span');
  caption.textContent = labelText;
  label.append(caption, input);
  return label;
}

function textButton(text, className = 'text-btn') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  return button;
}

function note(text, kind = '') {
  const p = document.createElement('p');
  p.className = `prof-note${kind ? ` ${kind}` : ''}`;
  p.textContent = text;
  return p;
}

function downloadJson(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function statusText() {
  const sync = currentSync();
  if (syncing) return 'Синхронизация…';
  if (lastError) return lastError;
  if (!sync.token) return 'Не подключено';
  if (sync.lastSyncAt) {
    const when = new Date(sync.lastSyncAt);
    const shown = Number.isNaN(when.getTime()) ? sync.lastSyncAt : when.toLocaleString('ru-RU');
    return `Подключено · последняя синхронизация: ${shown}`;
  }
  return 'Подключено';
}

function renderHeader() {
  const bar = document.getElementById('orders-bar');
  if (!bar) return;
  const store = currentStore();
  const active = activeOrder();
  bar.replaceChildren();
  const open = textButton(`Заказы (${store.orders.length})`, 'text-btn orders-open');
  open.id = 'orders-open';
  open.addEventListener('click', () => openOrdersPanel());
  bar.append(open);
  if (active) {
    const mark = document.createElement('p');
    mark.className = 'orders-active';
    mark.id = 'orders-active';
    mark.textContent = `Открыт: ${active.name}`;
    bar.append(mark);
  }
}

function setStatus(message, isError = false) {
  lastStatus = message;
  lastError = isError ? message : '';
  const el = document.getElementById('orders-sync-status');
  if (el) {
    el.textContent = message;
    el.dataset.error = isError ? '1' : '0';
  }
}

async function runSync({ quiet = false, afterLocalSave = false } = {}) {
  const sync = currentSync();
  if (!sync.token) return { ok: false, skipped: true };
  if (syncing) return { ok: false, skipped: true };
  syncing = true;
  if (!quiet) setStatus('Синхронизация…');
  else setStatus('Синхронизация…');
  try {
    const result = await syncOrders({
      token: sync.token,
      gistId: sync.gistId,
      localStore: currentStore(),
    });
    persistStore(result.store);
    persistSync({ token: sync.token, gistId: result.gistId, lastSyncAt: result.lastSyncAt });
    lastError = '';
    setStatus(statusText());
    renderHeader();
    refreshOrdersList();
    return { ok: true };
  } catch (error) {
    const message = error instanceof GithubSyncError || error instanceof Error
      ? error.message
      : 'Ошибка синхронизации';
    const shown = afterLocalSave ? `Сохранено локально, ошибка синхронизации: ${message}` : message;
    setStatus(shown, true);
    return { ok: false, error: shown };
  } finally {
    syncing = false;
    const el = document.getElementById('orders-sync-status');
    if (el && !lastError) el.textContent = statusText();
  }
}

function applyWalls(walls) {
  const parsed = [];
  const list = Array.isArray(walls) ? walls.slice(0, 30) : [];
  for (const wall of list) {
    const next = bridge.parseWall(wall, true);
    if (next) parsed.push(next);
  }
  if (parsed.length === 0) throw new Error('В заказе нет стен, которые можно открыть.');
  bridge.setWalls(parsed);
  bridge.mount();
  bridge.saveNow();
}

export function openSaveProject() {
  if (!bridge) return;
  const active = activeOrder();
  const stats = snapshotStats();
  const form = document.createElement('form');
  form.className = 'prof-form';
  form.addEventListener('submit', (event) => event.preventDefault());

  const nameInput = document.createElement('input');
  nameInput.id = 'save-order-name';
  nameInput.type = 'text';
  nameInput.required = true;
  nameInput.maxLength = 120;
  nameInput.autocomplete = 'off';
  nameInput.value = active?.name || '';

  const dateInput = document.createElement('input');
  dateInput.id = 'save-order-date';
  dateInput.type = 'date';
  dateInput.required = true;
  dateInput.value = active?.date || localDateISO();

  const summary = note(summaryLine(stats), 'prof-summary');
  const error = note('', 'prof-error');
  error.hidden = true;

  const actions = document.createElement('div');
  actions.className = 'prof-dialog-actions';
  const cancel = textButton('Отмена');
  cancel.addEventListener('click', () => closeOverlay('save-project-modal'));

  async function commit(mode) {
    const name = nameInput.value.trim();
    const date = dateInput.value;
    if (!name) {
      error.hidden = false;
      error.textContent = 'Укажите имя клиента или объект.';
      nameInput.focus();
      return;
    }
    if (!date) {
      error.hidden = false;
      error.textContent = 'Укажите дату.';
      return;
    }
    const now = new Date().toISOString();
    const walls = snapshotWalls();
    const nextStats = snapshotStats();
    let store = currentStore();
    let order;
    if (mode === 'update' && active) {
      order = createOrder({
        id: active.id,
        name,
        date,
        walls,
        stats: nextStats,
        now,
      });
    } else {
      order = createOrder({
        id: crypto.randomUUID(),
        name,
        date,
        walls,
        stats: nextStats,
        now,
      });
    }
    if (!order) {
      error.hidden = false;
      error.textContent = 'Не удалось сохранить заказ.';
      return;
    }
    store = upsertOrder(store, order);
    persistStore(store);
    setActive(order.id);
    closeOverlay('save-project-modal');
    renderHeader();
    if (currentSync().token) await runSync({ afterLocalSave: true });
  }

  if (active) {
    const update = textButton('Обновить текущий', 'text-btn prof-primary');
    update.id = 'save-order-update';
    update.addEventListener('click', () => commit('update'));
    const asNew = textButton('Сохранить как новый');
    asNew.id = 'save-order-new';
    asNew.addEventListener('click', () => commit('new'));
    actions.append(update, asNew, cancel);
  } else {
    const save = textButton('Сохранить', 'text-btn prof-primary');
    save.id = 'save-order-save';
    save.addEventListener('click', () => commit('new'));
    actions.append(save, cancel);
  }

  form.append(
    field('Имя клиента / объект', nameInput),
    field('Дата', dateInput),
    summary,
    error,
    actions,
  );
  overlay('save-project-modal', 'Сохранить проект', form);
  nameInput.focus();
}

function refreshOrdersList() {
  const list = document.getElementById('orders-list');
  const search = document.getElementById('orders-search');
  if (!list) return;
  const query = search ? search.value : '';
  const store = currentStore();
  const activeId = loadActiveId(storage());
  const rows = searchOrders(store.orders, query);
  list.replaceChildren();
  if (store.orders.length === 0) {
    list.append(note('Сохранённых заказов пока нет.'));
    return;
  }
  if (rows.length === 0) {
    list.append(note('Ничего не найдено.'));
    return;
  }
  for (const order of rows) {
    const card = document.createElement('article');
    card.className = 'order-card';
    card.dataset.id = order.id;
    const head = document.createElement('div');
    head.className = 'order-card-head';
    const title = document.createElement('h3');
    title.textContent = order.name;
    const meta = document.createElement('p');
    meta.className = 'order-meta';
    meta.textContent = formatDateRu(order.date);
    head.append(title, meta);
    card.append(head);
    if (order.id === activeId) {
      const mark = document.createElement('p');
      mark.className = 'order-active-mark';
      mark.textContent = 'Открыт сейчас';
      card.append(mark);
    }
    const actions = document.createElement('div');
    actions.className = 'order-card-actions';
    const open = textButton('Открыть');
    open.addEventListener('click', () => openSavedOrder(order.id));
    const update = textButton('Обновить');
    update.addEventListener('click', () => updateSavedOrder(order.id));
    const remove = textButton('Удалить');
    remove.addEventListener('click', () => deleteSavedOrder(order.id));
    actions.append(open, update, remove);
    card.append(actions);
    list.append(card);
  }
}

async function openSavedOrder(id) {
  const order = findOrder(currentStore(), id);
  if (!order) return;
  try {
    applyWalls(order.walls);
    setActive(order.id);
    resetOrdersSearch({ refresh: false });
    closeOverlay('orders-panel');
  } catch (error) {
    window.alert(error instanceof Error ? error.message : 'Не удалось открыть заказ.');
  }
}

async function updateSavedOrder(id) {
  const order = findOrder(currentStore(), id);
  if (!order) return;
  const activeId = loadActiveId(storage());
  const question = id === activeId
    ? `Перезаписать заказ «${order.name}» текущим расчётом?`
    : `Заказ «${order.name}» сейчас не открыт. Перезаписать его текущим расчётом с экрана?`;
  if (!window.confirm(question)) return;
  const next = createOrder({
    id: order.id,
    name: order.name,
    date: order.date,
    walls: snapshotWalls(),
    stats: snapshotStats(),
    now: new Date().toISOString(),
  });
  persistStore(upsertOrder(currentStore(), next));
  if (id === activeId) setActive(id);
  renderHeader();
  refreshOrdersList();
  if (currentSync().token) await runSync({ afterLocalSave: true });
}

async function deleteSavedOrder(id) {
  const order = findOrder(currentStore(), id);
  if (!order) return;
  if (!window.confirm(`Удалить заказ «${order.name}»?`)) return;
  persistStore(removeOrder(currentStore(), id));
  if (loadActiveId(storage()) === id) setActive('');
  renderHeader();
  refreshOrdersList();
  if (currentSync().token) await runSync({ afterLocalSave: true });
}

function syncBlock() {
  const box = document.createElement('section');
  box.className = 'orders-sync';
  const title = document.createElement('h3');
  title.textContent = 'Облачная синхронизация (GitHub)';
  const status = document.createElement('p');
  status.id = 'orders-sync-status';
  status.className = 'orders-sync-status';
  status.textContent = statusText();
  status.dataset.error = lastError ? '1' : '0';

  const keyRow = document.createElement('div');
  keyRow.className = 'orders-key-row';
  const decoy = document.createElement('div');
  decoy.className = 'orders-sync-decoy';
  decoy.setAttribute('aria-hidden', 'true');
  decoy.append(autofillDecoy('username'), autofillDecoy('password'));
  const keyInput = document.createElement('input');
  keyInput.id = 'orders-sync-token';
  keyInput.type = 'password';
  keyInput.name = 'prof-sync-token';
  keyInput.autocomplete = 'new-password';
  keyInput.setAttribute('autocomplete', 'new-password');
  keyInput.setAttribute('data-lpignore', 'true');
  keyInput.setAttribute('data-1p-ignore', 'true');
  keyInput.setAttribute('data-form-type', 'other');
  keyInput.placeholder = 'Ключ GitHub';
  keyInput.value = currentSync().token;
  const toggle = textButton('Показать');
  toggle.id = 'orders-sync-toggle';
  toggle.addEventListener('click', () => {
    const hidden = keyInput.type === 'password';
    keyInput.type = hidden ? 'text' : 'password';
    toggle.textContent = hidden ? 'Скрыть' : 'Показать';
  });
  keyRow.append(decoy, keyInput, toggle);

  const buttons = document.createElement('div');
  buttons.className = 'orders-sync-actions';
  const connect = textButton('Подключить', 'text-btn prof-primary');
  connect.id = 'orders-sync-connect';
  connect.addEventListener('click', async () => {
    const token = keyInput.value.trim();
    if (!token) {
      setStatus('Вставьте ключ GitHub.', true);
      return;
    }
    const previous = currentSync();
    persistSync({ token, gistId: previous.gistId, lastSyncAt: previous.lastSyncAt });
    const result = await runSync();
    if (!result.ok) {
      persistSync(previous);
      keyInput.value = token;
      setStatus(result.error || 'Неверный ключ GitHub. Проверьте токен и подключите снова.', true);
      return;
    }
    keyInput.value = currentSync().token;
  });
  const syncNow = textButton('Синхронизировать');
  syncNow.id = 'orders-sync-now';
  syncNow.addEventListener('click', () => runSync());
  const disconnect = textButton('Отключить');
  disconnect.id = 'orders-sync-off';
  disconnect.addEventListener('click', () => {
    persistSync({ token: '', gistId: '', lastSyncAt: '' });
    keyInput.value = '';
    lastError = '';
    setStatus('Не подключено');
  });
  buttons.append(connect, syncNow, disconnect);

  const hint = document.createElement('p');
  hint.className = 'orders-sync-hint';
  hint.append('Создайте ключ: ');
  const link = document.createElement('a');
  link.href = 'https://github.com/settings/tokens/new?scopes=gist&description=thermopanel-prof';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'https://github.com/settings/tokens/new?scopes=gist&description=thermopanel-prof';
  hint.append(link);
  hint.append('. Выберите No expiration, оставьте право gist, нажмите Generate token и вставьте ключ здесь на ПК и на телефоне.');

  box.append(title, status, field('Ключ', keyRow), buttons, hint);
  return box;
}

export function openOrdersPanel() {
  const body = document.createElement('form');
  body.className = 'orders-panel';
  body.autocomplete = 'off';
  body.setAttribute('autocomplete', 'off');
  body.addEventListener('submit', (event) => event.preventDefault());

  const search = document.createElement('input');
  hardenOrdersSearch(search);

  const backup = document.createElement('div');
  backup.className = 'orders-backup';
  const exportBtn = textButton('Экспорт');
  exportBtn.id = 'orders-export';
  exportBtn.addEventListener('click', () => {
    downloadJson(exportFileName(), exportOrdersJson(currentStore()));
  });
  const importBtn = textButton('Импорт');
  importBtn.id = 'orders-import';
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = 'application/json,.json';
  file.hidden = true;
  file.addEventListener('change', async () => {
    const chosen = file.files && file.files[0];
    file.value = '';
    if (!chosen) return;
    try {
      if (chosen.size > 1_000_000) throw new Error('Файл слишком большой.');
      const text = await chosen.text();
      persistStore(importOrdersJson(text, currentStore()));
      renderHeader();
      refreshOrdersList();
      setStatus('Импорт завершён. Существующие заказы сохранены.');
      if (currentSync().token) await runSync({ afterLocalSave: true });
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Не удалось прочитать файл.');
    }
  });
  importBtn.addEventListener('click', () => file.click());
  backup.append(exportBtn, importBtn, file);

  const listWrap = document.createElement('div');
  listWrap.id = 'orders-list-wrap';
  listWrap.className = 'orders-list-wrap';
  const list = document.createElement('div');
  list.id = 'orders-list';
  list.className = 'orders-list';
  listWrap.append(list);

  const close = textButton('Закрыть');
  close.addEventListener('click', () => closeOverlay('orders-panel'));

  body.append(field('Поиск', search), listWrap, syncBlock(), backup, close);
  const wrap = overlay('orders-panel', 'Заказы', body);
  wrap.querySelector('.prof-dialog')?.classList.add('orders-dialog');
  if (!currentSync().token) {
    lastError = '';
    setStatus('Не подключено');
  }
  resetOrdersSearch();
}

function ensureHeaderSlot() {
  if (document.getElementById('orders-bar')) return;
  const header = document.querySelector('header.top');
  const heading = header?.querySelector('h1');
  if (!header || !heading) return;
  const wrap = document.createElement('div');
  wrap.className = 'top-heading';
  heading.replaceWith(wrap);
  wrap.append(heading);
  const bar = document.createElement('div');
  bar.id = 'orders-bar';
  bar.className = 'orders-bar';
  wrap.append(bar);
}

export function initOrdersUi(nextBridge) {
  bridge = nextBridge;
  ensureHeaderSlot();
  renderHeader();
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (document.getElementById('save-project-modal')) closeOverlay('save-project-modal');
    else if (document.getElementById('orders-panel')) closeOverlay('orders-panel');
  });
  if (currentSync().token) runSync({ quiet: true });
}

export { lastStatus };
