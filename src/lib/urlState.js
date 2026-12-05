export const STORAGE_KEY = 'next-bottle-owned-v1';

function filterValidIds(ids, validIdsSet) {
  if (!Array.isArray(ids)) return [];
  const validSet =
    validIdsSet instanceof Set
      ? validIdsSet
      : Array.isArray(validIdsSet)
        ? new Set(validIdsSet)
        : null;

  const seen = new Set();
  const result = [];
  for (const rawId of ids) {
    if (typeof rawId !== 'string') continue;
    const id = rawId.trim();
    if (!id || seen.has(id)) continue;
    if (validSet && !validSet.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

/**
 * Load owned ingredient IDs from URL `?bar=id1,id2` query string,
 * falling back to localStorage, filtered to validIdsSet.
 *
 * @param {Set<string>|Array<string>} [validIdsSet]
 * @returns {string[]}
 */
export function loadOwnedIds(validIdsSet) {
  try {
    if (typeof window !== 'undefined' && window.location && typeof window.location.search === 'string') {
      const params = new URLSearchParams(window.location.search);
      if (params.has('bar')) {
        const raw = params.get('bar') || '';
        const parsed = raw ? raw.split(',') : [];
        return filterValidIds(parsed, validIdsSet);
      }
    }
  } catch {
    // Ignore URL parsing errors in restricted environments
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return filterValidIds(parsed, validIdsSet);
      }
    }
  } catch {
    // Ignore localStorage access or JSON parse errors
  }

  return [];
}

/**
 * Persist owned ingredient IDs to localStorage safely.
 *
 * @param {Iterable<string>} ownedIds
 */
export function saveOwnedIds(ownedIds) {
  try {
    if (typeof localStorage !== 'undefined') {
      const uniqueIds = Array.from(new Set(ownedIds || []));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(uniqueIds));
    }
  } catch {
    // Ignore localStorage quota or security errors
  }
}

/**
 * Build a shareable URL containing the current origin + pathname and `?bar=...`.
 *
 * @param {Iterable<string>} ownedIds
 * @returns {string}
 */
export function buildShareUrl(ownedIds) {
  const uniqueIds = Array.from(new Set(ownedIds || [])).filter(Boolean);
  let base = '';
  try {
    if (typeof window !== 'undefined' && window.location) {
      const origin = window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '';
      base = `${origin}${window.location.pathname || ''}`;
    }
  } catch {
    base = '';
  }

  const query = uniqueIds.map((id) => encodeURIComponent(id)).join(',');
  return `${base}?bar=${query}`;
}
