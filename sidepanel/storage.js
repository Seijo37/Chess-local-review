// Catxé local i historial LRU de revisions amb chrome.storage.local
// Inclou fallback en memòria per a entorns de test fora del navegador (Node.js).

const HISTORY_INDEX_KEY = 'clr_history_index_v1';
const REVIEW_KEY_PREFIX = 'clr_review_';
const MAX_HISTORY_ENTRIES = 15;

const memoryStore = new Map();

function getStorageArea() {
  if (typeof globalThis !== 'undefined' && globalThis.chrome?.storage?.local) {
    return globalThis.chrome.storage.local;
  }
  return null;
}

function cloneValue(val) {
  if (val === undefined) return undefined;
  if (typeof structuredClone === 'function') {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

async function storageGet(keys) {
  const area = getStorageArea();
  if (!area) {
    if (keys === null) {
      const all = {};
      for (const [k, v] of memoryStore.entries()) {
        all[k] = cloneValue(v);
      }
      return all;
    }
    const list = Array.isArray(keys) ? keys : [keys];
    const out = {};
    for (const k of list) {
      if (memoryStore.has(k)) {
        out[k] = cloneValue(memoryStore.get(k));
      }
    }
    return out;
  }
  return (await area.get(keys)) || {};
}

async function storageSet(items) {
  const area = getStorageArea();
  if (!area) {
    for (const [k, v] of Object.entries(items)) {
      memoryStore.set(k, cloneValue(v));
    }
    return;
  }
  await area.set(items);
}

async function storageRemove(keys) {
  const list = Array.isArray(keys) ? keys : [keys];
  if (!list.length) return;
  const area = getStorageArea();
  if (!area) {
    for (const k of list) {
      memoryStore.delete(k);
    }
    return;
  }
  await area.remove(list);
}

/**
 * Calcula un hash determinista de 64 bits (FNV-1a doble) del PGN normalitzat + profunditat.
 */
export function hashPgnKey(pgn, depth) {
  const normalized = String(pgn || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const safeDepth = Number.isFinite(Number(depth)) ? Number(depth) : 12;

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}_d${safeDepth}`;
}

/**
 * Desa una revisió al catxé i actualitza l'índex LRU (màxim 15 entrades).
 */
export async function saveReviewToCache(pgn, review) {
  const depth = review?.depth ?? 12;
  const key = hashPgnKey(pgn, depth);

  const entry = {
    key,
    savedAt: Date.now(),
    depth,
    white: review?.summary?.white?.name || review?.headers?.White || 'Blanques',
    black: review?.summary?.black?.name || review?.headers?.Black || 'Negres',
    whiteElo: review?.summary?.white?.elo || review?.headers?.WhiteElo || '',
    blackElo: review?.summary?.black?.elo || review?.headers?.BlackElo || '',
    whiteAcc: review?.summary?.white?.accuracy ?? 0,
    blackAcc: review?.summary?.black?.accuracy ?? 0,
    whitePerf: review?.summary?.white?.performanceRating ?? null,
    blackPerf: review?.summary?.black?.performanceRating ?? null,
    result: review?.summary?.result || review?.headers?.Result || '*',
    openingName: review?.openingName || null,
    moveCount: Array.isArray(review?.moves) ? review.moves.length : 0
  };

  const indexData = await storageGet(HISTORY_INDEX_KEY);
  const currentIndex = Array.isArray(indexData[HISTORY_INDEX_KEY]) ? indexData[HISTORY_INDEX_KEY] : [];

  const deduped = currentIndex.filter((item) => item && item.key !== key);
  const updated = [entry, ...deduped];
  const kept = updated.slice(0, MAX_HISTORY_ENTRIES);
  const evicted = updated.slice(MAX_HISTORY_ENTRIES);

  if (evicted.length) {
    await storageRemove(evicted.map((item) => `${REVIEW_KEY_PREFIX}${item.key}`));
  }

  await storageSet({
    [`${REVIEW_KEY_PREFIX}${key}`]: { pgn, review },
    [HISTORY_INDEX_KEY]: kept
  });

  return key;
}

/**
 * Recupera una revisió guardada pel seu PGN i profunditat (o null si no hi és).
 */
export async function getCachedReview(pgn, depth) {
  const key = hashPgnKey(pgn, depth);
  const storageKey = `${REVIEW_KEY_PREFIX}${key}`;
  const data = await storageGet([storageKey, HISTORY_INDEX_KEY]);
  const record = data[storageKey];
  if (!record?.review) return null;

  const currentIndex = Array.isArray(data[HISTORY_INDEX_KEY]) ? data[HISTORY_INDEX_KEY] : [];
  const idx = currentIndex.findIndex((item) => item && item.key === key);
  if (idx > 0) {
    const touched = { ...currentIndex[idx], savedAt: Date.now() };
    const reordered = [touched, ...currentIndex.slice(0, idx), ...currentIndex.slice(idx + 1)];
    await storageSet({ [HISTORY_INDEX_KEY]: reordered });
  }

  return record.review;
}

/**
 * Retorna l'índex lleuger de revisions ordenat de més recent a més antic.
 */
export async function listReviewHistory() {
  const data = await storageGet(HISTORY_INDEX_KEY);
  return Array.isArray(data[HISTORY_INDEX_KEY]) ? data[HISTORY_INDEX_KEY] : [];
}

/**
 * Recupera { pgn, review } a partir de la clau de l'índex.
 */
export async function getHistoryReviewByKey(key) {
  if (!key) return null;
  const storageKey = `${REVIEW_KEY_PREFIX}${key}`;
  const data = await storageGet(storageKey);
  const record = data[storageKey];
  if (!record || !record.review) return null;
  return { pgn: record.pgn || '', review: record.review };
}

/**
 * Elimina una entrada concreta de l'índex i el seu contingut.
 */
export async function deleteHistoryEntry(key) {
  if (!key) return;
  const data = await storageGet(HISTORY_INDEX_KEY);
  const currentIndex = Array.isArray(data[HISTORY_INDEX_KEY]) ? data[HISTORY_INDEX_KEY] : [];
  const nextIndex = currentIndex.filter((item) => item && item.key !== key);
  await storageSet({ [HISTORY_INDEX_KEY]: nextIndex });
  await storageRemove(`${REVIEW_KEY_PREFIX}${key}`);
}

/**
 * Elimina totes les revisions emmagatzemades (`clr_review_*`) i l'índex.
 */
export async function clearReviewHistory() {
  const all = await storageGet(null);
  const keysToRemove = Object.keys(all).filter(
    (k) => k === HISTORY_INDEX_KEY || k.startsWith(REVIEW_KEY_PREFIX)
  );
  if (!keysToRemove.includes(HISTORY_INDEX_KEY)) {
    keysToRemove.push(HISTORY_INDEX_KEY);
  }
  await storageRemove(keysToRemove);
}
