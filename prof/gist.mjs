/**
 * Private GitHub Gist sync for /prof/ orders.
 * The token stays in localStorage and is never written into the gist file.
 */

import {
  GIST_DESCRIPTION,
  GIST_FILE,
  exportOrdersJson,
  mergeOrders,
  parseStoreJson,
  storesEqual,
} from './orders.mjs';

export const GITHUB_API = 'https://api.github.com';

export function githubErrorMessage(status, fallback = '') {
  if (status === 401) return 'Неверный ключ GitHub. Проверьте токен и подключите снова.';
  if (status === 403) return 'Нет права gist или доступ запрещён. Создайте ключ с правом gist.';
  if (status === 404) return 'Gist не найден или удалён.';
  if (status === 0 || status == null) return 'Нет сети или GitHub недоступен.';
  return fallback || `Ошибка GitHub (${status}).`;
}

export class GithubSyncError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'GithubSyncError';
    this.status = status;
  }
}

function authHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function readBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function githubRequest(path, { token, method = 'GET', body, fetchImpl = fetch } = {}) {
  let response;
  try {
    response = await fetchImpl(`${GITHUB_API}${path}`, {
      method,
      headers: {
        ...authHeaders(token),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new GithubSyncError(githubErrorMessage(0), 0);
  }
  const payload = await readBody(response);
  if (!response.ok) {
    throw new GithubSyncError(githubErrorMessage(response.status), response.status);
  }
  return payload;
}

export function gistHasOrdersFile(gist) {
  return Boolean(gist && gist.files && gist.files[GIST_FILE]);
}

export async function findOrdersGist(token, fetchImpl = fetch) {
  const list = await githubRequest('/gists?per_page=100', { token, fetchImpl });
  if (!Array.isArray(list)) return null;
  return list.find((gist) => gistHasOrdersFile(gist)) || null;
}

export function isGithubRawUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl));
    return url.protocol === 'https:'
      && (url.hostname === 'gist.githubusercontent.com' || url.hostname === 'gist.github.com');
  } catch {
    return false;
  }
}

export function safeGistId(gistId) {
  return typeof gistId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(gistId) ? gistId : '';
}

async function readRawFile(rawUrl, token, fetchImpl) {
  if (!isGithubRawUrl(rawUrl)) {
    throw new GithubSyncError('Не удалось прочитать файл заказов из Gist.', 0);
  }
  let response;
  try {
    response = await fetchImpl(rawUrl, { headers: authHeaders(token) });
  } catch {
    throw new GithubSyncError(githubErrorMessage(0), 0);
  }
  if (!response.ok) {
    throw new GithubSyncError(githubErrorMessage(response.status), response.status);
  }
  return response.text();
}

export async function readOrdersGistContent(gist, token, fetchImpl = fetch) {
  let current = gist;
  if (!current?.files?.[GIST_FILE] || current.files[GIST_FILE].truncated || current.files[GIST_FILE].content == null) {
    const id = safeGistId(current?.id);
    if (!id) throw new GithubSyncError('Gist не найден или удалён.', 404);
    current = await githubRequest(`/gists/${id}`, { token, fetchImpl });
  }
  const file = current?.files?.[GIST_FILE];
  if (!file) throw new GithubSyncError('В Gist нет файла заказов.', 404);
  if (file.truncated && file.raw_url) return readRawFile(file.raw_url, token, fetchImpl);
  if (typeof file.content === 'string') return file.content;
  if (file.raw_url) return readRawFile(file.raw_url, token, fetchImpl);
  throw new GithubSyncError('Не удалось прочитать файл заказов из Gist.', 0);
}

export async function createOrdersGist(token, content, fetchImpl = fetch) {
  return githubRequest('/gists', {
    token,
    method: 'POST',
    fetchImpl,
    body: {
      description: GIST_DESCRIPTION,
      public: false,
      files: {
        [GIST_FILE]: { content },
      },
    },
  });
}

export async function updateOrdersGist(token, gistId, content, fetchImpl = fetch) {
  const id = safeGistId(gistId);
  if (!id) throw new GithubSyncError('Gist не найден или удалён.', 404);
  return githubRequest(`/gists/${id}`, {
    token,
    method: 'PATCH',
    fetchImpl,
    body: {
      description: GIST_DESCRIPTION,
      files: {
        [GIST_FILE]: { content },
      },
    },
  });
}

export async function loadRemoteStore(token, gistId, fetchImpl = fetch) {
  let gist = null;
  const storedId = safeGistId(gistId);
  if (storedId) {
    try {
      gist = await githubRequest(`/gists/${storedId}`, { token, fetchImpl });
    } catch (error) {
      if (!(error instanceof GithubSyncError) || error.status !== 404) throw error;
    }
  }
  if (!gist || !gistHasOrdersFile(gist)) gist = await findOrdersGist(token, fetchImpl);
  if (!gist) return { gist: null, store: null };
  const content = await readOrdersGistContent(gist, token, fetchImpl);
  return { gist, store: parseStoreJson(content) };
}

/**
 * Pull, merge with tombstones, then push when the cloud copy is missing or stale.
 */
export async function syncOrders({ token, gistId = '', localStore, fetchImpl = fetch, now = () => new Date().toISOString() }) {
  if (!token) throw new GithubSyncError('Сначала подключите ключ GitHub.', 401);
  const remote = await loadRemoteStore(token, gistId, fetchImpl);
  const merged = remote.store ? mergeOrders(localStore, remote.store) : mergeOrders(localStore, { orders: [], deleted: {} });
  const content = exportOrdersJson(merged);
  let nextGistId = remote.gist?.id || '';
  if (!remote.gist) {
    const created = await createOrdersGist(token, content, fetchImpl);
    nextGistId = created?.id || '';
    if (!nextGistId) throw new GithubSyncError('GitHub не вернул номер нового Gist.', 0);
  } else if (!remote.store || !storesEqual(merged, remote.store)) {
    await updateOrdersGist(token, nextGistId, content, fetchImpl);
  }
  return {
    store: merged,
    gistId: nextGistId,
    lastSyncAt: now(),
  };
}
