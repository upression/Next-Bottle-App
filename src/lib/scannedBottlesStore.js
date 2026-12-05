export {
  DB_NAME,
  DB_VERSION,
  getAllBottles,
  saveBottle,
  saveBottles,
  deleteBottle,
  clearBottles,
  getAllCustomIngredients,
  createCustomIngredient,
  deleteCustomIngredient,
  exportBottleDatabase,
  importBottleDatabase,
} from './bottleDb.js';

export const SCANNED_BOTTLES_KEY = 'next-bottle-scanned-bottles-v1';

const MAX_SCANNED_BOTTLES = 50;
const VALID_CATEGORIES = new Set(['spirit', 'modifier', 'mixer', 'pantry']);

function generateScanId() {
  return `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeScannedRecord(record) {
  const src = record && typeof record === 'object' ? record : {};
  const suggestedCategory = VALID_CATEGORIES.has(src.suggestedCategory)
    ? src.suggestedCategory
    : 'spirit';

  return {
    id: typeof src.id === 'string' && src.id.trim() ? src.id.trim() : generateScanId(),
    scannedAt:
      typeof src.scannedAt === 'string' && src.scannedAt.trim()
        ? src.scannedAt.trim()
        : new Date().toISOString(),
    brand: typeof src.brand === 'string' ? src.brand.trim() : '',
    productName: typeof src.productName === 'string' ? src.productName.trim() : '',
    matchedIngredientId:
      typeof src.matchedIngredientId === 'string' && src.matchedIngredientId.trim()
        ? src.matchedIngredientId.trim()
        : null,
    suggestedCategory,
    isBottle: typeof src.isBottle === 'boolean' ? src.isBottle : true,
    abv: typeof src.abv === 'string' ? src.abv.trim() : '',
    volume: typeof src.volume === 'string' ? src.volume.trim() : '',
    tastingNotes: Array.isArray(src.tastingNotes)
      ? Array.from(
          new Set(
            src.tastingNotes
              .filter((t) => typeof t === 'string')
              .map((t) => t.trim())
              .filter(Boolean)
          )
        )
      : [],
    notes: typeof src.notes === 'string' ? src.notes.trim() : '',
    thumbnailDataUrl:
      typeof src.thumbnailDataUrl === 'string' ? src.thumbnailDataUrl : '',
    status: 'pending_db',
  };
}

function persistScannedBottles(records) {
  // TODO: Replace localStorage calls with database API
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SCANNED_BOTTLES_KEY, JSON.stringify(records));
    }
  } catch {
    // Ignore localStorage quota or security errors
  }
}

/**
 * Safely loads the list of scanned bottle records staged for database sync.
 *
 * @returns {Array<object>}
 */
export function loadScannedBottles() {
  // TODO: Replace localStorage calls with database API
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(SCANNED_BOTTLES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.slice(0, MAX_SCANNED_BOTTLES).map(normalizeScannedRecord);
        }
      }
    }
  } catch {
    // Ignore localStorage access or JSON parse errors
  }
  return [];
}

/**
 * Prepends a normalized scanned bottle record (capped at 50 entries), persists,
 * and returns the updated array.
 *
 * @param {object} record
 * @returns {Array<object>}
 */
export function saveScannedBottle(record) {
  // TODO: Replace localStorage calls with database API
  const existing = loadScannedBottles();
  const normalized = normalizeScannedRecord(record);
  const updated = [
    normalized,
    ...existing.filter((item) => item.id !== normalized.id),
  ].slice(0, MAX_SCANNED_BOTTLES);
  persistScannedBottles(updated);
  return updated;
}

/**
 * Deletes a scanned bottle record by id, persists, and returns the updated array.
 *
 * @param {string} scanId
 * @returns {Array<object>}
 */
export function deleteScannedBottle(scanId) {
  // TODO: Replace localStorage calls with database API
  const existing = loadScannedBottles();
  const updated = existing.filter((item) => item.id !== scanId);
  persistScannedBottles(updated);
  return updated;
}

/**
 * Clears all staged scanned bottles from storage and returns [].
 *
 * @returns {Array<object>}
 */
export function clearScannedBottles() {
  // TODO: Replace localStorage calls with database API
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SCANNED_BOTTLES_KEY);
    }
  } catch {
    // Ignore localStorage access errors
  }
  return [];
}
