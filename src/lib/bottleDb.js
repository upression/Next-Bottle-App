export const DB_NAME = 'next-bottle-db';
export const DB_VERSION = 1;
export const BOTTLES_STORE = 'bottles';
export const CUSTOM_INGREDIENTS_STORE = 'customIngredients';
export const LEGACY_SCANNED_BOTTLES_KEY = 'next-bottle-scanned-bottles-v1';
export const MIGRATION_FLAG_KEY = 'next-bottle-db-migrated-v1';

const VALID_CATEGORIES = new Set(['spirit', 'modifier', 'mixer', 'pantry']);
const VALID_CONFIDENCE = new Set(['high', 'medium', 'low']);

// In-memory fallback stores used when IndexedDB is unavailable (e.g., Node tests or restricted privacy modes)
const memoryBottles = new Map();
const memoryCustomIngredients = new Map();
let memoryMigrated = false;

let dbPromise = null;
let migrationPromise = null;

function generateId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function slugify(value) {
  const normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return normalized || 'bottle';
}

function hasIndexedDb() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null && typeof indexedDB.open === 'function';
  } catch {
    return false;
  }
}

function requestToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

async function openDb() {
  if (!hasIndexedDb()) return null;
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BOTTLES_STORE)) {
          const store = db.createObjectStore(BOTTLES_STORE, { keyPath: 'id' });
          store.createIndex('scannedAt', 'scannedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(CUSTOM_INGREDIENTS_STORE)) {
          const store = db.createObjectStore(CUSTOM_INGREDIENTS_STORE, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

/**
 * Normalizes any bottle record (new or legacy) into the canonical BottleRecord shape.
 */
export function normalizeBottleRecord(record) {
  const src = record && typeof record === 'object' ? record : {};
  const now = new Date().toISOString();

  const rawCategory =
    typeof src.suggestedCategory === 'string' ? src.suggestedCategory.trim().toLowerCase() : '';
  const suggestedCategory = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'spirit';

  const rawConfidence =
    typeof src.confidence === 'string' ? src.confidence.trim().toLowerCase() : '';
  const confidence = VALID_CONFIDENCE.has(rawConfidence) ? rawConfidence : 'medium';

  let abv = '';
  if (typeof src.abv === 'string') {
    abv = src.abv.trim();
  } else if (typeof src.abv === 'number' && Number.isFinite(src.abv)) {
    abv = `${src.abv}%`;
  }

  const scannedAt =
    typeof src.scannedAt === 'string' && src.scannedAt.trim() ? src.scannedAt.trim() : now;
  const updatedAt =
    typeof src.updatedAt === 'string' && src.updatedAt.trim() ? src.updatedAt.trim() : now;

  return {
    id: typeof src.id === 'string' && src.id.trim() ? src.id.trim() : generateId('bottle'),
    scannedAt,
    updatedAt,
    brand: typeof src.brand === 'string' ? src.brand.trim() : '',
    productName: typeof src.productName === 'string' ? src.productName.trim() : '',
    style: typeof src.style === 'string' ? src.style.trim() : '',
    matchedIngredientId:
      typeof src.matchedIngredientId === 'string' && src.matchedIngredientId.trim()
        ? src.matchedIngredientId.trim()
        : null,
    suggestedCategory,
    isBottle:
      typeof src.isBottle === 'boolean'
        ? src.isBottle
        : suggestedCategory === 'spirit' || suggestedCategory === 'modifier',
    abv,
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
    labelText: typeof src.labelText === 'string' ? src.labelText.trim() : '',
    confidence,
    notes: typeof src.notes === 'string' ? src.notes.trim() : '',
    thumbnailDataUrl: typeof src.thumbnailDataUrl === 'string' ? src.thumbnailDataUrl : '',
    status: 'saved',
  };
}

/**
 * Normalizes a custom ingredient record into the canonical CustomIngredient shape.
 */
export function normalizeCustomIngredient(record, existingIds = null) {
  const src = record && typeof record === 'object' ? record : {};
  const now = new Date().toISOString();

  const rawName =
    typeof src.name === 'string' && src.name.trim()
      ? src.name.trim()
      : typeof src.productName === 'string' && src.productName.trim()
        ? src.productName.trim()
        : typeof src.brand === 'string' && src.brand.trim()
          ? src.brand.trim()
          : 'Custom Bottle';

  const rawCategory =
    typeof src.category === 'string'
      ? src.category.trim().toLowerCase()
      : typeof src.suggestedCategory === 'string'
        ? src.suggestedCategory.trim().toLowerCase()
        : '';
  const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'spirit';

  const isBottle =
    typeof src.isBottle === 'boolean'
      ? src.isBottle
      : category === 'spirit' || category === 'modifier';

  let id = typeof src.id === 'string' && src.id.trim() ? src.id.trim() : '';
  if (!id) {
    const baseId = `custom_${slugify(rawName)}`;
    if (existingIds instanceof Set && existingIds.has(baseId)) {
      let suffix = 2;
      while (existingIds.has(`${baseId}_${suffix}`)) {
        suffix += 1;
      }
      id = `${baseId}_${suffix}`;
    } else {
      id = baseId;
    }
  }

  return {
    id,
    name: rawName,
    category,
    isBottle,
    isCustom: true,
    createdAt:
      typeof src.createdAt === 'string' && src.createdAt.trim() ? src.createdAt.trim() : now,
  };
}

function sortBottlesNewestFirst(bottles) {
  return [...bottles].sort((a, b) => {
    const ta = Date.parse(a.scannedAt || '') || 0;
    const tb = Date.parse(b.scannedAt || '') || 0;
    if (tb !== ta) return tb - ta;
    return String(b.id).localeCompare(String(a.id));
  });
}

function sortCustomIngredients(items) {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

async function putRecordsInStore(storeName, records) {
  const db = await openDb();
  if (!db) {
    const map = storeName === BOTTLES_STORE ? memoryBottles : memoryCustomIngredients;
    for (const rec of records) {
      map.set(rec.id, rec);
    }
    return;
  }

  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const rec of records) {
    store.put(rec);
  }
  await transactionDone(tx);
}

async function readAllFromStore(storeName) {
  const db = await openDb();
  if (!db) {
    const map = storeName === BOTTLES_STORE ? memoryBottles : memoryCustomIngredients;
    return Array.from(map.values());
  }

  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  const items = await requestToPromise(store.getAll());
  return Array.isArray(items) ? items : [];
}

async function deleteFromStore(storeName, id) {
  const db = await openDb();
  if (!db) {
    const map = storeName === BOTTLES_STORE ? memoryBottles : memoryCustomIngredients;
    map.delete(id);
    return;
  }

  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(id);
  await transactionDone(tx);
}

async function clearStore(storeName) {
  const db = await openDb();
  if (!db) {
    const map = storeName === BOTTLES_STORE ? memoryBottles : memoryCustomIngredients;
    map.clear();
    return;
  }

  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).clear();
  await transactionDone(tx);
}

async function ensureLegacyMigration() {
  if (migrationPromise) return migrationPromise;

  migrationPromise = (async () => {
    try {
      if (typeof localStorage === 'undefined') {
        memoryMigrated = true;
        return;
      }
      if (memoryMigrated && localStorage.getItem(MIGRATION_FLAG_KEY) === '1') {
        return;
      }

      const rawLegacy = localStorage.getItem(LEGACY_SCANNED_BOTTLES_KEY);
      if (rawLegacy) {
        const parsed = JSON.parse(rawLegacy);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const existing = await readAllFromStore(BOTTLES_STORE);
          const existingIds = new Set(existing.map((b) => b.id));
          const toMigrate = parsed
            .map((entry) => normalizeBottleRecord(entry))
            .filter((entry) => !existingIds.has(entry.id));

          if (toMigrate.length > 0) {
            await putRecordsInStore(BOTTLES_STORE, toMigrate);
          }
        }
        localStorage.removeItem(LEGACY_SCANNED_BOTTLES_KEY);
      }

      localStorage.setItem(MIGRATION_FLAG_KEY, '1');
      memoryMigrated = true;
    } catch {
      // Ignore storage/migration errors and continue with DB
      memoryMigrated = true;
    }
  })();

  return migrationPromise;
}

/**
 * Returns all bottles from IndexedDB (migrating legacy localStorage queue on first load).
 * Sorted newest-first by scannedAt.
 */
export async function getAllBottles() {
  await ensureLegacyMigration();
  const rows = await readAllFromStore(BOTTLES_STORE);
  return sortBottlesNewestFirst(rows.map((r) => normalizeBottleRecord(r)));
}

/**
 * Saves (inserts or updates) a single bottle record and returns the normalized record.
 */
export async function saveBottle(record) {
  await ensureLegacyMigration();
  const normalized = normalizeBottleRecord({
    ...record,
    updatedAt: new Date().toISOString(),
  });
  await putRecordsInStore(BOTTLES_STORE, [normalized]);
  return normalized;
}

/**
 * Saves multiple bottle records in a single batch/transaction and returns the saved normalized records.
 */
export async function saveBottles(records) {
  await ensureLegacyMigration();
  const list = Array.isArray(records) ? records : records ? [records] : [];
  if (list.length === 0) return [];
  const now = new Date().toISOString();
  const normalized = list.map((record) =>
    normalizeBottleRecord({
      ...record,
      updatedAt: now,
    })
  );
  await putRecordsInStore(BOTTLES_STORE, normalized);
  return normalized;
}

/**
 * Deletes a bottle record by ID.
 */
export async function deleteBottle(id) {
  await ensureLegacyMigration();
  if (typeof id !== 'string' || !id.trim()) return;
  await deleteFromStore(BOTTLES_STORE, id.trim());
}

/**
 * Clears all saved bottle records from the bottles store.
 */
export async function clearBottles() {
  await ensureLegacyMigration();
  await clearStore(BOTTLES_STORE);
}

/**
 * Returns all custom ingredients from IndexedDB, sorted alphabetically by name.
 */
export async function getAllCustomIngredients() {
  await ensureLegacyMigration();
  const rows = await readAllFromStore(CUSTOM_INGREDIENTS_STORE);
  return sortCustomIngredients(rows.map((r) => normalizeCustomIngredient(r)));
}

/**
 * Creates and persists a custom ingredient with a collision-free `custom_<slug>` ID when id is omitted.
 */
export async function createCustomIngredient({ id, name, category, isBottle, brand, productName, createdAt } = {}) {
  await ensureLegacyMigration();
  const existing = await readAllFromStore(CUSTOM_INGREDIENTS_STORE);
  const existingIds = new Set(existing.map((item) => item.id));
  const normalized = normalizeCustomIngredient(
    { id, name, category, isBottle, brand, productName, createdAt },
    existingIds
  );
  await putRecordsInStore(CUSTOM_INGREDIENTS_STORE, [normalized]);
  return normalized;
}

/**
 * Deletes a custom ingredient by ID.
 */
export async function deleteCustomIngredient(id) {
  await ensureLegacyMigration();
  if (typeof id !== 'string' || !id.trim()) return;
  await deleteFromStore(CUSTOM_INGREDIENTS_STORE, id.trim());
}

/**
 * Exports all bottles and custom ingredients as a pretty JSON string.
 */
export async function exportBottleDatabase() {
  const [bottles, customIngredients] = await Promise.all([
    getAllBottles(),
    getAllCustomIngredients(),
  ]);

  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      bottles,
      customIngredients,
    },
    null,
    2
  );
}

/**
 * Imports bottles and/or custom ingredients from a JSON string into IndexedDB,
 * merging with existing data and returning counts of newly added entries.
 */
export async function importBottleDatabase(jsonString) {
  await ensureLegacyMigration();

  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    throw new Error('Invalid database import: input must be a non-empty JSON string.');
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch (err) {
    throw new Error(`Invalid database JSON: ${err.message}`);
  }

  let rawBottles = [];
  let rawIngredients = [];

  if (Array.isArray(parsed)) {
    rawBottles = parsed;
  } else if (parsed && typeof parsed === 'object') {
    if (parsed.version !== undefined && parsed.version !== 1) {
      throw new Error(`Unsupported database version: ${parsed.version}`);
    }
    if (Array.isArray(parsed.bottles)) {
      rawBottles = parsed.bottles;
    } else if (Array.isArray(parsed.scannedBottles)) {
      rawBottles = parsed.scannedBottles;
    }
    if (Array.isArray(parsed.customIngredients)) {
      rawIngredients = parsed.customIngredients;
    }
    if (!Array.isArray(parsed.bottles) && !Array.isArray(parsed.scannedBottles) && !Array.isArray(parsed.customIngredients)) {
      throw new Error('Invalid database format: expected "bottles" or "customIngredients" array.');
    }
  } else {
    throw new Error('Invalid database format: expected a JSON object or array.');
  }

  const [existingBottles, existingIngredients] = await Promise.all([
    readAllFromStore(BOTTLES_STORE),
    readAllFromStore(CUSTOM_INGREDIENTS_STORE),
  ]);

  const existingBottleIds = new Set(existingBottles.map((b) => b.id));
  const existingIngredientIds = new Set(existingIngredients.map((i) => i.id));

  const seenImportBottleIds = new Set();
  const normalizedBottles = [];
  let addedBottles = 0;

  for (const raw of rawBottles) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = normalizeBottleRecord(raw);
    if (seenImportBottleIds.has(rec.id)) continue;
    seenImportBottleIds.add(rec.id);
    if (!existingBottleIds.has(rec.id)) {
      addedBottles += 1;
    }
    normalizedBottles.push(rec);
  }

  const seenImportIngIds = new Set();
  const normalizedIngredients = [];
  let addedIngredients = 0;

  for (const raw of rawIngredients) {
    if (!raw || typeof raw !== 'object') continue;
    const ing = normalizeCustomIngredient(raw, existingIngredientIds);
    if (seenImportIngIds.has(ing.id)) continue;
    seenImportIngIds.add(ing.id);
    if (!existingIngredientIds.has(ing.id)) {
      addedIngredients += 1;
      existingIngredientIds.add(ing.id);
    }
    normalizedIngredients.push(ing);
  }

  if (normalizedBottles.length > 0) {
    await putRecordsInStore(BOTTLES_STORE, normalizedBottles);
  }
  if (normalizedIngredients.length > 0) {
    await putRecordsInStore(CUSTOM_INGREDIENTS_STORE, normalizedIngredients);
  }

  const [bottles, customIngredients] = await Promise.all([
    getAllBottles(),
    getAllCustomIngredients(),
  ]);

  return {
    bottles,
    customIngredients,
    addedBottles,
    addedIngredients,
  };
}

/**
 * Resets in-memory state and cached handles (for unit tests).
 */
export function __resetBottleDbForTests() {
  memoryBottles.clear();
  memoryCustomIngredients.clear();
  memoryMigrated = false;
  dbPromise = null;
  migrationPromise = null;
}
