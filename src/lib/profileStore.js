import { normalizeBottleRecord, normalizeCustomIngredient } from './bottleDb.js';

export const PROFILE_STORAGE_KEY = 'next-bottle-profile-v1';
export const INVENTORY_META_KEY = 'next-bottle-inventory-meta-v1';

export const DEFAULT_PROFILE = {
  displayName: 'Home Bartender',
  barName: 'My Home Bar',
  avatarColor: 'amber',
  favoriteTags: [],
};

const VALID_LEVELS = new Set(['full', 'half', 'low']);

function sanitizeProfile(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PROFILE, favoriteTags: [...DEFAULT_PROFILE.favoriteTags] };
  }

  const displayName =
    typeof raw.displayName === 'string' && raw.displayName.trim()
      ? raw.displayName.trim()
      : DEFAULT_PROFILE.displayName;

  const barName =
    typeof raw.barName === 'string' && raw.barName.trim()
      ? raw.barName.trim()
      : DEFAULT_PROFILE.barName;

  const avatarColor =
    typeof raw.avatarColor === 'string' && raw.avatarColor.trim()
      ? raw.avatarColor.trim()
      : DEFAULT_PROFILE.avatarColor;

  const favoriteTags = Array.isArray(raw.favoriteTags)
    ? Array.from(
        new Set(
          raw.favoriteTags
            .filter((t) => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean)
        )
      )
    : [];

  return {
    displayName,
    barName,
    avatarColor,
    favoriteTags,
  };
}

function sanitizeInventoryMeta(raw, validIdsSet = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const validSet =
    validIdsSet instanceof Set
      ? validIdsSet
      : Array.isArray(validIdsSet)
        ? new Set(validIdsSet)
        : null;

  const result = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (!id || (validSet && !validSet.has(id))) continue;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;

    const level = VALID_LEVELS.has(entry.level) ? entry.level : 'full';
    const addedAt = typeof entry.addedAt === 'string' ? entry.addedAt : '';
    result[id] = { level, addedAt };
  }

  return result;
}

/**
 * Load user profile from localStorage safely, merged with DEFAULT_PROFILE.
 *
 * @returns {{ displayName: string, barName: string, avatarColor: string, favoriteTags: string[] }}
 */
export function loadProfile() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (saved) {
        return sanitizeProfile(JSON.parse(saved));
      }
    }
  } catch {
    // Ignore localStorage access or JSON parse errors
  }
  return sanitizeProfile(null);
}

/**
 * Save user profile to localStorage safely.
 *
 * @param {object} profile
 */
export function saveProfile(profile) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(sanitizeProfile(profile)));
    }
  } catch {
    // Ignore localStorage quota or security errors
  }
}

/**
 * Load inventory metadata map `{ [ingredientId]: { level, addedAt } }` safely.
 *
 * @returns {Record<string, { level: 'full' | 'half' | 'low', addedAt: string }>}
 */
export function loadInventoryMeta() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(INVENTORY_META_KEY);
      if (saved) {
        return sanitizeInventoryMeta(JSON.parse(saved));
      }
    }
  } catch {
    // Ignore localStorage access or JSON parse errors
  }
  return {};
}

/**
 * Save inventory metadata map to localStorage safely.
 *
 * @param {Record<string, { level: 'full' | 'half' | 'low', addedAt: string }>} meta
 */
export function saveInventoryMeta(meta) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        INVENTORY_META_KEY,
        JSON.stringify(sanitizeInventoryMeta(meta))
      );
    }
  } catch {
    // Ignore localStorage quota or security errors
  }
}

/**
 * Export user profile, owned ingredient IDs, inventory metadata, custom ingredients,
 * and scanned bottles as a pretty JSON backup string.
 *
 * @param {{
 *   profile?: object,
 *   ownedIds?: Iterable<string>,
 *   inventoryMeta?: object,
 *   customIngredients?: Array<object>,
 *   scannedBottles?: Array<object>
 * }} data
 * @returns {string}
 */
export function exportBarBackup({
  profile,
  ownedIds,
  inventoryMeta,
  customIngredients = [],
  scannedBottles = [],
} = {}) {
  const normalizedCustom = Array.isArray(customIngredients)
    ? customIngredients
        .filter((c) => c && typeof c === 'object')
        .map((c) => normalizeCustomIngredient(c))
    : [];

  const normalizedBottles = Array.isArray(scannedBottles)
    ? scannedBottles
        .filter((b) => b && typeof b === 'object')
        .map((b) => normalizeBottleRecord(b))
    : [];

  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: sanitizeProfile(profile),
    ownedIds: Array.from(
      new Set(
        Array.from(ownedIds || []).filter((id) => typeof id === 'string' && id.trim())
      )
    ),
    inventoryMeta: sanitizeInventoryMeta(inventoryMeta),
    customIngredients: normalizedCustom,
    scannedBottles: normalizedBottles,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parse and validate a bar backup JSON string.
 * Filters ownedIds (and inventoryMeta keys) to validIdsSet (plus any customIngredients
 * included in the backup) if provided, and sanitizes profile/meta/customIngredients/scannedBottles.
 * Throws a clear Error if invalid.
 *
 * @param {string} jsonString
 * @param {Set<string>|Array<string>} [validIdsSet]
 * @returns {{
 *   version: number,
 *   exportedAt: string,
 *   profile: { displayName: string, barName: string, avatarColor: string, favoriteTags: string[] },
 *   ownedIds: string[],
 *   inventoryMeta: Record<string, { level: 'full' | 'half' | 'low', addedAt: string }>,
 *   customIngredients: Array<object>,
 *   scannedBottles: Array<object>
 * }}
 */
export function parseBarBackup(jsonString, validIdsSet) {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    throw new Error('Invalid backup: input must be a non-empty JSON string.');
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch (err) {
    throw new Error(`Invalid backup JSON: ${err.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup format: expected a JSON object.');
  }

  if (parsed.version !== undefined && parsed.version !== 1) {
    throw new Error(`Unsupported backup version: ${parsed.version}`);
  }

  if (!Array.isArray(parsed.ownedIds)) {
    throw new Error('Invalid backup format: missing "ownedIds" array.');
  }

  const customIngredients = Array.isArray(parsed.customIngredients)
    ? Array.from(
        new Map(
          parsed.customIngredients
            .filter((c) => c && typeof c === 'object')
            .map((c) => {
              const norm = normalizeCustomIngredient(c);
              return [norm.id, norm];
            })
        ).values()
      )
    : [];

  const scannedBottles = Array.isArray(parsed.scannedBottles)
    ? Array.from(
        new Map(
          parsed.scannedBottles
            .filter((b) => b && typeof b === 'object')
            .map((b) => {
              const norm = normalizeBottleRecord(b);
              return [norm.id, norm];
            })
        ).values()
      )
    : [];

  const baseValidSet =
    validIdsSet instanceof Set
      ? validIdsSet
      : Array.isArray(validIdsSet)
        ? new Set(validIdsSet)
        : null;

  const validSet = baseValidSet
    ? new Set([...baseValidSet, ...customIngredients.map((c) => c.id)])
    : null;

  const seen = new Set();
  const ownedIds = [];
  for (const rawId of parsed.ownedIds) {
    if (typeof rawId !== 'string') continue;
    const id = rawId.trim();
    if (!id || seen.has(id)) continue;
    if (validSet && !validSet.has(id)) continue;
    seen.add(id);
    ownedIds.push(id);
  }

  return {
    version: 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    profile: sanitizeProfile(parsed.profile),
    ownedIds,
    inventoryMeta: sanitizeInventoryMeta(parsed.inventoryMeta, validSet),
    customIngredients,
    scannedBottles,
  };
}
