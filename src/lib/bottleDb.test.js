import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DB_NAME,
  DB_VERSION,
  LEGACY_SCANNED_BOTTLES_KEY,
  MIGRATION_FLAG_KEY,
  normalizeBottleRecord,
  normalizeCustomIngredient,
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
  __resetBottleDbForTests,
} from './bottleDb.js';
import { exportBarBackup, parseBarBackup } from './profileStore.js';

function createMockLocalStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

function createMockIndexedDB() {
  const stores = new Map();

  const makeStore = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const data = stores.get(name);
    return {
      createIndex: () => {},
      put: (val) => {
        data.set(val.id, structuredClone(val));
      },
      delete: (id) => {
        data.delete(id);
      },
      clear: () => {
        data.clear();
      },
      getAll: () => {
        const req = { result: null, error: null, onsuccess: null, onerror: null };
        queueMicrotask(() => {
          req.result = Array.from(data.values()).map((v) => structuredClone(v));
          req.onsuccess?.();
        });
        return req;
      },
    };
  };

  const db = {
    objectStoreNames: {
      contains: (name) => stores.has(name),
    },
    createObjectStore: (name) => makeStore(name),
    close: () => {},
    transaction: (storeName) => {
      const tx = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: (name) => makeStore(name || storeName),
      };
      queueMicrotask(() => {
        tx.oncomplete?.();
      });
      return tx;
    },
  };

  return {
    open: () => {
      const req = { result: db, error: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
    _stores: stores,
  };
}

describe('bottleDb', () => {
  let prevStorage;
  let prevIndexedDb;

  beforeEach(() => {
    prevStorage = globalThis.localStorage;
    prevIndexedDb = globalThis.indexedDB;
    globalThis.localStorage = createMockLocalStorage();
    globalThis.indexedDB = undefined;
    __resetBottleDbForTests();
  });

  afterEach(() => {
    globalThis.localStorage = prevStorage;
    globalThis.indexedDB = prevIndexedDb;
    __resetBottleDbForTests();
  });

  it('exports DB constants and normalizes bottle records cleanly', () => {
    assert.equal(DB_NAME, 'next-bottle-db');
    assert.equal(DB_VERSION, 1);

    const norm = normalizeBottleRecord({
      brand: '  Tanqueray  ',
      productName: 'London Dry Gin',
      style: 'London Dry',
      matchedIngredientId: 'gin',
      suggestedCategory: 'SPIRIT',
      abv: 47.3,
      volume: '750 mL',
      tastingNotes: ['juniper', 'citrus', 'juniper', ' '],
      labelText: 'DISTILLED FOUR TIMES',
      confidence: 'HIGH',
      notes: 'Crisp gin',
      status: 'pending_db',
    });

    assert.ok(norm.id.startsWith('bottle_'));
    assert.equal(norm.brand, 'Tanqueray');
    assert.equal(norm.style, 'London Dry');
    assert.equal(norm.suggestedCategory, 'spirit');
    assert.equal(norm.abv, '47.3%');
    assert.deepEqual(norm.tastingNotes, ['juniper', 'citrus']);
    assert.equal(norm.labelText, 'DISTILLED FOUR TIMES');
    assert.equal(norm.confidence, 'high');
    assert.equal(norm.status, 'saved');
  });

  it('supports bottle CRUD without a 50-item cap and sorts newest first', async () => {
    await saveBottle({
      id: 'b_old',
      brand: 'Campari',
      productName: 'Campari',
      matchedIngredientId: 'campari',
      scannedAt: '2026-01-01T10:00:00.000Z',
    });
    await saveBottle({
      id: 'b_new',
      brand: 'Tanqueray',
      productName: 'Tanqueray Gin',
      matchedIngredientId: 'gin',
      scannedAt: '2026-06-01T10:00:00.000Z',
    });

    let all = await getAllBottles();
    assert.deepEqual(
      all.map((b) => b.id),
      ['b_new', 'b_old']
    );

    await deleteBottle('b_old');
    all = await getAllBottles();
    assert.deepEqual(
      all.map((b) => b.id),
      ['b_new']
    );

    // Save 65 bottles at once to verify no 50-item cap
    const batch = Array.from({ length: 65 }, (_, i) => ({
      id: `bulk_${i}`,
      brand: `Distillery ${i}`,
      productName: `Bottle ${i}`,
    }));
    await saveBottles(batch);
    all = await getAllBottles();
    assert.equal(all.length, 66);

    await clearBottles();
    assert.deepEqual(await getAllBottles(), []);
  });

  it('creates collision-free custom_<slug> ingredients and supports deletion', async () => {
    const first = await createCustomIngredient({
      name: 'Crème de Pêche',
      category: 'modifier',
      isBottle: true,
    });
    assert.equal(first.id, 'custom_creme_de_peche');
    assert.equal(first.isCustom, true);
    assert.equal(first.category, 'modifier');
    assert.equal(first.isBottle, true);

    const second = await createCustomIngredient({
      name: 'Crème de Pêche',
      category: 'modifier',
    });
    assert.equal(second.id, 'custom_creme_de_peche_2');

    const third = await createCustomIngredient({
      name: 'Crème de Pêche',
      category: 'modifier',
    });
    assert.equal(third.id, 'custom_creme_de_peche_3');

    const all = await getAllCustomIngredients();
    assert.equal(all.length, 3);

    await deleteCustomIngredient('custom_creme_de_peche_2');
    const remaining = await getAllCustomIngredients();
    assert.deepEqual(
      remaining.map((c) => c.id),
      ['custom_creme_de_peche', 'custom_creme_de_peche_3']
    );
  });

  it('migrates legacy localStorage scanned bottles automatically on first load', async () => {
    const legacyEntries = [
      {
        id: 'scan_legacy_1',
        scannedAt: '2026-02-01T12:00:00.000Z',
        brand: "Hendrick's",
        productName: "Hendrick's Gin",
        matchedIngredientId: 'gin',
        suggestedCategory: 'spirit',
        abv: '44%',
        status: 'pending_db',
      },
      {
        id: 'scan_legacy_2',
        scannedAt: '2026-03-01T12:00:00.000Z',
        brand: 'Campari',
        productName: 'Campari Aperitivo',
        matchedIngredientId: 'campari',
        suggestedCategory: 'modifier',
        status: 'pending_db',
      },
    ];
    globalThis.localStorage.setItem(
      LEGACY_SCANNED_BOTTLES_KEY,
      JSON.stringify(legacyEntries)
    );

    const loaded = await getAllBottles();
    assert.equal(loaded.length, 2);
    assert.equal(loaded[0].id, 'scan_legacy_2');
    assert.equal(loaded[0].status, 'saved');
    assert.equal(loaded[1].id, 'scan_legacy_1');
    assert.equal(loaded[1].status, 'saved');

    // Legacy key cleared and migration flag set
    assert.equal(globalThis.localStorage.getItem(LEGACY_SCANNED_BOTTLES_KEY), null);
    assert.equal(globalThis.localStorage.getItem(MIGRATION_FLAG_KEY), '1');
  });

  it('exports and imports the bottle database with accurate added counts and error handling', async () => {
    await saveBottle({
      id: 'b1',
      brand: 'Tanqueray',
      productName: 'London Dry Gin',
      matchedIngredientId: 'gin',
    });
    const custom = await createCustomIngredient({
      name: 'Yuzu Liqueur',
      category: 'modifier',
      isBottle: true,
    });

    const exported = await exportBottleDatabase();
    const parsedExport = JSON.parse(exported);
    assert.equal(parsedExport.version, 1);
    assert.equal(parsedExport.bottles.length, 1);
    assert.equal(parsedExport.customIngredients.length, 1);

    // Import into clean DB
    __resetBottleDbForTests();
    const firstImport = await importBottleDatabase(exported);
    assert.equal(firstImport.addedBottles, 1);
    assert.equal(firstImport.addedIngredients, 1);
    assert.equal(firstImport.bottles.length, 1);
    assert.equal(firstImport.customIngredients.length, 1);
    assert.equal(firstImport.customIngredients[0].id, custom.id);

    // Re-importing same payload should add 0 duplicates
    const secondImport = await importBottleDatabase(exported);
    assert.equal(secondImport.addedBottles, 0);
    assert.equal(secondImport.addedIngredients, 0);
    assert.equal(secondImport.bottles.length, 1);

    // Error handling
    await assert.rejects(() => importBottleDatabase(''), /non-empty JSON/i);
    await assert.rejects(() => importBottleDatabase('{bad'), /Invalid database JSON/i);
    await assert.rejects(
      () => importBottleDatabase(JSON.stringify({ version: 9, bottles: [] })),
      /Unsupported database version/i
    );
    await assert.rejects(
      () => importBottleDatabase(JSON.stringify({ version: 1 })),
      /expected "bottles" or "customIngredients"/i
    );
  });

  it('works cleanly with the IndexedDB code path when indexedDB is available', async () => {
    const mockIdb = createMockIndexedDB();
    globalThis.indexedDB = mockIdb;
    __resetBottleDbForTests();

    const saved = await saveBottle({
      id: 'idb_1',
      brand: 'Carpano',
      productName: 'Antica Formula',
      matchedIngredientId: 'sweet_vermouth',
      suggestedCategory: 'modifier',
    });
    assert.equal(saved.status, 'saved');

    const custom = await createCustomIngredient({
      name: 'Umeshu Plum Wine',
      category: 'modifier',
    });
    assert.equal(custom.id, 'custom_umeshu_plum_wine');

    const bottles = await getAllBottles();
    const customs = await getAllCustomIngredients();
    assert.equal(bottles.length, 1);
    assert.equal(bottles[0].brand, 'Carpano');
    assert.equal(customs.length, 1);
    assert.equal(customs[0].name, 'Umeshu Plum Wine');
  });

  it('round-trips customIngredients and scannedBottles in profileStore bar backups', () => {
    const customIng = normalizeCustomIngredient({
      id: 'custom_japanese_whisky',
      name: 'Japanese Whisky',
      category: 'spirit',
      isBottle: true,
    });
    const bottle = normalizeBottleRecord({
      id: 'b_hibiki',
      brand: 'Suntory',
      productName: 'Hibiki Harmony',
      matchedIngredientId: 'custom_japanese_whisky',
      suggestedCategory: 'spirit',
      abv: '43%',
    });

    const json = exportBarBackup({
      profile: { displayName: 'Alex', barName: 'Tokyo Bar' },
      ownedIds: ['gin', 'custom_japanese_whisky', 'unknown_id'],
      inventoryMeta: {
        gin: { level: 'full', addedAt: '2026-06-01T00:00:00.000Z' },
        custom_japanese_whisky: { level: 'half', addedAt: '2026-06-02T00:00:00.000Z' },
      },
      customIngredients: [customIng],
      scannedBottles: [bottle],
    });

    const builtInValidIds = new Set(['gin', 'campari']);
    const restored = parseBarBackup(json, builtInValidIds);

    assert.deepEqual(restored.ownedIds, ['gin', 'custom_japanese_whisky']);
    assert.equal(restored.inventoryMeta.custom_japanese_whisky.level, 'half');
    assert.equal(restored.customIngredients.length, 1);
    assert.equal(restored.customIngredients[0].id, 'custom_japanese_whisky');
    assert.equal(restored.scannedBottles.length, 1);
    assert.equal(restored.scannedBottles[0].brand, 'Suntory');
  });
});
