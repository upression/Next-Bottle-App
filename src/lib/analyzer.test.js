import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeBar, STARTER_PRESETS } from './analyzer.js';
import {
  STORAGE_KEY,
  loadOwnedIds,
  saveOwnedIds,
  buildShareUrl,
} from './urlState.js';
import {
  PROFILE_STORAGE_KEY,
  INVENTORY_META_KEY,
  DEFAULT_PROFILE,
  loadProfile,
  saveProfile,
  loadInventoryMeta,
  saveInventoryMeta,
  exportBarBackup,
  parseBarBackup,
} from './profileStore.js';
import {
  GEMINI_KEY_STORAGE,
  DEFAULT_GEMINI_MODEL,
  hasEnvApiKey,
  getGeminiApiKey,
  saveGeminiApiKey,
  clearGeminiApiKey,
  buildBottleScanPrompt,
  parseGeminiBottleResponse,
  scanBottleWithGemini,
  runMockBottleScan,
} from './bottleScanner.js';
import {
  SCANNED_BOTTLES_KEY,
  loadScannedBottles,
  saveScannedBottle,
  deleteScannedBottle,
  clearScannedBottles,
} from './scannedBottlesStore.js';

const MOCK_INGREDIENTS = [
  { id: 'gin', name: 'Gin', category: 'spirit', isBottle: true },
  { id: 'vodka', name: 'Vodka', category: 'spirit', isBottle: true },
  { id: 'bourbon', name: 'Bourbon', category: 'spirit', isBottle: true },
  { id: 'rye_whiskey', name: 'Rye Whiskey', category: 'spirit', isBottle: true },
  { id: 'sweet_vermouth', name: 'Sweet Vermouth', category: 'modifier', isBottle: true },
  { id: 'campari', name: 'Campari', category: 'modifier', isBottle: true },
  { id: 'angostura_bitters', name: 'Angostura Bitters', category: 'modifier', isBottle: true },
  { id: 'lime_juice', name: 'Lime Juice', category: 'mixer', isBottle: false },
  { id: 'lemon_juice', name: 'Lemon Juice', category: 'mixer', isBottle: false },
  { id: 'club_soda', name: 'Club Soda', category: 'mixer', isBottle: false },
  { id: 'tonic_water', name: 'Tonic Water', category: 'mixer', isBottle: false },
  { id: 'simple_syrup', name: 'Simple Syrup', category: 'pantry', isBottle: false },
  { id: 'honey_syrup', name: 'Honey Syrup', category: 'pantry', isBottle: false },
];

const MOCK_COCKTAILS = [
  {
    id: 'gin_tonic',
    name: 'Gin & Tonic',
    ingredients: [
      { id: 'gin', amount: '2 oz' },
      { id: 'tonic_water', amount: '4 oz' },
    ],
  },
  {
    id: 'negroni',
    name: 'Negroni',
    ingredients: [
      { id: 'gin', amount: '1 oz' },
      { id: 'sweet_vermouth', amount: '1 oz' },
      { id: 'campari', amount: '1 oz' },
    ],
  },
  {
    id: 'boulevardier',
    name: 'Boulevardier',
    ingredients: [
      { id: 'bourbon', amount: '1.5 oz', alternatives: ['rye_whiskey'] },
      { id: 'sweet_vermouth', amount: '1 oz' },
      { id: 'campari', amount: '1 oz' },
    ],
  },
  {
    id: 'whiskey_sour',
    name: 'Whiskey Sour',
    ingredients: [
      { id: 'bourbon', amount: '2 oz', alternatives: ['rye_whiskey'] },
      { id: 'lemon_juice', amount: '0.75 oz' },
      { id: 'simple_syrup', amount: '0.75 oz' },
    ],
  },
  {
    id: 'gimlet',
    name: 'Gimlet',
    ingredients: [
      { id: 'gin', amount: '2 oz' },
      { id: 'lime_juice', amount: '0.75 oz' },
      { id: 'simple_syrup', amount: '0.75 oz' },
    ],
  },
  {
    id: 'vodka_soda',
    name: 'Vodka Soda',
    ingredients: [
      { id: 'vodka', amount: '2 oz' },
      { id: 'club_soda', amount: '4 oz' },
    ],
  },
  {
    id: 'old_fashioned',
    name: 'Old Fashioned',
    ingredients: [
      { id: 'bourbon', amount: '2 oz', alternatives: ['rye_whiskey'] },
      { id: 'simple_syrup', amount: '0.25 oz' },
      { id: 'angostura_bitters', amount: '2 dashes' },
    ],
  },
  {
    id: 'gold_rush',
    name: 'Gold Rush',
    ingredients: [
      { id: 'bourbon', amount: '2 oz' },
      { id: 'lemon_juice', amount: '0.75 oz' },
      { id: 'honey_syrup', amount: '0.75 oz' },
    ],
  },
  {
    id: 'manhattan',
    name: 'Manhattan',
    ingredients: [
      { id: 'rye_whiskey', amount: '2 oz', alternatives: ['bourbon'] },
      { id: 'sweet_vermouth', amount: '1 oz' },
      { id: 'angostura_bitters', amount: '2 dashes' },
    ],
  },
];

describe('analyzeBar', () => {
  it('handles an empty bar and returns 2-bottle combos', () => {
    const result = analyzeBar([], MOCK_COCKTAILS, MOCK_INGREDIENTS);
    assert.deepEqual(result.canMake, []);
    assert.deepEqual(result.nextBottles, []);
    assert.equal(result.twoBottleCombos.length, 2);
    // Gin & Tonic (gin + tonic_water) and Vodka Soda (vodka + club_soda)
    const comboNames = result.twoBottleCombos.map(
      (c) => `${c.ingredients[0].name} + ${c.ingredients[1].name}`
    );
    assert.deepEqual(comboNames, ['Club Soda + Vodka', 'Gin + Tonic Water']);
    assert.equal(result.twoBottleCombos[0].unlockCount, 1);
  });

  it('matches exact canMake cocktails sorted alphabetically', () => {
    const owned = ['gin', 'tonic_water', 'vodka', 'club_soda'];
    const result = analyzeBar(owned, MOCK_COCKTAILS, MOCK_INGREDIENTS);
    assert.deepEqual(
      result.canMake.map((c) => c.id),
      ['gin_tonic', 'vodka_soda']
    );
  });

  it('ranks nextBottles descending by unlockCount with alphabetical tie-breaker', () => {
    // Owning gin, bourbon, sweet_vermouth, simple_syrup:
    // - campari unlocks Negroni & Boulevardier (2)
    // - angostura_bitters unlocks Old Fashioned & Manhattan (2)
    // - lime_juice unlocks Gimlet (1)
    // - lemon_juice unlocks Whiskey Sour (1)
    // - tonic_water unlocks Gin & Tonic (1)
    const owned = ['gin', 'bourbon', 'sweet_vermouth', 'simple_syrup'];
    const result = analyzeBar(owned, MOCK_COCKTAILS, MOCK_INGREDIENTS);

    assert.equal(result.nextBottles.length, 5);
    assert.equal(result.nextBottles[0].ingredient.id, 'angostura_bitters');
    assert.equal(result.nextBottles[0].unlockCount, 2);
    assert.equal(result.nextBottles[1].ingredient.id, 'campari');
    assert.equal(result.nextBottles[1].unlockCount, 2);
    // Tie-break for unlockCount === 1: Lemon Juice, Lime Juice, Tonic Water
    assert.deepEqual(
      result.nextBottles.slice(2).map((nb) => nb.ingredient.id),
      ['lemon_juice', 'lime_juice', 'tonic_water']
    );
  });

  it('filters out non-bottles when bottlesOnly is true', () => {
    const owned = ['gin', 'bourbon', 'sweet_vermouth', 'simple_syrup'];
    const result = analyzeBar(owned, MOCK_COCKTAILS, MOCK_INGREDIENTS, {
      bottlesOnly: true,
      assumePantry: false,
    });

    assert.deepEqual(
      result.nextBottles.map((nb) => nb.ingredient.id),
      ['angostura_bitters', 'campari']
    );
    // Also verify twoBottleCombos excludes pairs with non-bottles
    for (const combo of result.twoBottleCombos) {
      assert.equal(combo.ingredients[0].isBottle, true);
      assert.equal(combo.ingredients[1].isBottle, true);
    }
  });

  it('auto-includes pantry items plus lime_juice, lemon_juice, and club_soda when assumePantry is true', () => {
    const owned = ['bourbon', 'vodka'];
    const result = analyzeBar(owned, MOCK_COCKTAILS, MOCK_INGREDIENTS, {
      bottlesOnly: false,
      assumePantry: true,
    });

    // Should be able to make Gold Rush (bourbon + lemon_juice + honey_syrup),
    // Vodka Soda (vodka + club_soda), Whiskey Sour (bourbon + lemon_juice + simple_syrup)
    assert.deepEqual(
      result.canMake.map((c) => c.id),
      ['gold_rush', 'vodka_soda', 'whiskey_sour']
    );

    // Gin unlocks Gimlet (lime_juice + simple_syrup assumed)
    // Angostura Bitters unlocks Old Fashioned (simple_syrup assumed)
    const nextIds = result.nextBottles.map((nb) => nb.ingredient.id);
    assert.ok(nextIds.includes('gin'));
    assert.ok(nextIds.includes('angostura_bitters'));
  });

  it('supports ingredient alternatives/substitutions', () => {
    // Owning rye_whiskey instead of bourbon should satisfy Boulevardier, Whiskey Sour, Old Fashioned
    const owned = ['rye_whiskey', 'lemon_juice', 'simple_syrup'];
    const result = analyzeBar(owned, MOCK_COCKTAILS, MOCK_INGREDIENTS);

    assert.deepEqual(
      result.canMake.map((c) => c.id),
      ['whiskey_sour']
    );
    // Angostura bitters should unlock Old Fashioned
    const ango = result.nextBottles.find((nb) => nb.ingredient.id === 'angostura_bitters');
    assert.ok(ango);
    assert.deepEqual(
      ango.unlockedCocktails.map((c) => c.id),
      ['old_fashioned']
    );
  });

  it('computes twoBottleCombos sorted by unlockCount and capped at 6', () => {
    const manyIngredients = [
      { id: 'base', name: 'Base', category: 'spirit', isBottle: true },
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `b${i}`,
        name: `Bottle ${String.fromCharCode(65 + i)}`,
        category: 'modifier',
        isBottle: true,
      })),
    ];

    const manyCocktails = [];
    // Create 8 distinct 2-bottle pairs, with pair (b0, b1) unlocking 3 cocktails
    for (let k = 0; k < 3; k++) {
      manyCocktails.push({
        id: `top_${k}`,
        name: `Top Drink ${k}`,
        ingredients: [{ id: 'base' }, { id: 'b0' }, { id: 'b1' }],
      });
    }
    for (let i = 2; i < 9; i++) {
      manyCocktails.push({
        id: `other_${i}`,
        name: `Other Drink ${i}`,
        ingredients: [{ id: 'base' }, { id: 'b0' }, { id: `b${i}` }],
      });
    }

    const result = analyzeBar(['base'], manyCocktails, manyIngredients);
    assert.equal(result.twoBottleCombos.length, 6);
    assert.equal(result.twoBottleCombos[0].unlockCount, 3);
    assert.deepEqual(
      result.twoBottleCombos[0].ingredients.map((i) => i.id),
      ['b0', 'b1']
    );
  });
});

describe('urlState', () => {
  it('exports STORAGE_KEY and runs safely without window/localStorage', () => {
    assert.equal(STORAGE_KEY, 'next-bottle-owned-v1');
    assert.deepEqual(loadOwnedIds(new Set(['gin'])), []);
    assert.doesNotThrow(() => saveOwnedIds(['gin', 'vodka']));
    assert.equal(buildShareUrl(['gin', 'vodka']), '?bar=gin,vodka');
  });

  it('parses ?bar= query param, falls back to localStorage, filters valid IDs, and builds share URL', () => {
    const prevWindow = globalThis.window;
    const prevStorage = globalThis.localStorage;
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    };

    try {
      const validIds = new Set(['gin', 'vodka', 'campari']);

      globalThis.window = {
        location: {
          origin: 'https://example.com',
          pathname: '/next-bottle/',
          search: '?bar=gin,unknown_id,campari,gin',
        },
      };
      assert.deepEqual(loadOwnedIds(validIds), ['gin', 'campari']);
      assert.equal(
        buildShareUrl(['gin', 'campari']),
        'https://example.com/next-bottle/?bar=gin,campari'
      );

      saveOwnedIds(['vodka', 'campari']);
      globalThis.window.location.search = '';
      assert.deepEqual(loadOwnedIds(validIds), ['vodka', 'campari']);
    } finally {
      globalThis.window = prevWindow;
      globalThis.localStorage = prevStorage;
    }
  });
});

describe('profileStore', () => {
  it('loads defaults safely when localStorage is unavailable', () => {
    assert.equal(PROFILE_STORAGE_KEY, 'next-bottle-profile-v1');
    assert.equal(INVENTORY_META_KEY, 'next-bottle-inventory-meta-v1');
    assert.deepEqual(loadProfile(), DEFAULT_PROFILE);
    assert.deepEqual(loadInventoryMeta(), {});
    assert.doesNotThrow(() => saveProfile({ displayName: 'Alex' }));
    assert.doesNotThrow(() => saveInventoryMeta({ gin: { level: 'half', addedAt: '2026-01-01' } }));
  });

  it('saves and loads profile and inventoryMeta via localStorage, merging defaults and sanitizing', () => {
    const prevStorage = globalThis.localStorage;
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    };

    try {
      saveProfile({
        displayName: '  Maya  ',
        avatarColor: 'sage',
        favoriteTags: ['bitter', 'refreshing', 'bitter'],
      });
      const loadedProfile = loadProfile();
      assert.deepEqual(loadedProfile, {
        displayName: 'Maya',
        barName: DEFAULT_PROFILE.barName,
        avatarColor: 'sage',
        favoriteTags: ['bitter', 'refreshing'],
      });

      saveInventoryMeta({
        gin: { level: 'half', addedAt: '2026-05-01T10:00:00.000Z' },
        campari: { level: 'invalid_level', addedAt: '2026-05-02T10:00:00.000Z' },
      });
      assert.deepEqual(loadInventoryMeta(), {
        gin: { level: 'half', addedAt: '2026-05-01T10:00:00.000Z' },
        campari: { level: 'full', addedAt: '2026-05-02T10:00:00.000Z' },
      });

      // Corrupt JSON falls back safely
      store.set(PROFILE_STORAGE_KEY, '{bad json');
      store.set(INVENTORY_META_KEY, '{bad json');
      assert.deepEqual(loadProfile(), DEFAULT_PROFILE);
      assert.deepEqual(loadInventoryMeta(), {});
    } finally {
      globalThis.localStorage = prevStorage;
    }
  });

  it('round-trips exportBarBackup and parseBarBackup with validIdsSet filtering', () => {
    const backupJson = exportBarBackup({
      profile: {
        displayName: 'Sam',
        barName: 'Linen Lounge',
        avatarColor: 'terracotta',
        favoriteTags: ['classic', 'boozy'],
      },
      ownedIds: ['gin', 'campari', 'nonexistent_bottle', 'gin'],
      inventoryMeta: {
        gin: { level: 'low', addedAt: '2026-06-01T00:00:00.000Z' },
        nonexistent_bottle: { level: 'full', addedAt: '2026-06-01T00:00:00.000Z' },
      },
    });

    const validIds = new Set(['gin', 'campari', 'sweet_vermouth']);
    const parsed = parseBarBackup(backupJson, validIds);

    assert.equal(parsed.version, 1);
    assert.ok(parsed.exportedAt.length > 0);
    assert.deepEqual(parsed.profile, {
      displayName: 'Sam',
      barName: 'Linen Lounge',
      avatarColor: 'terracotta',
      favoriteTags: ['classic', 'boozy'],
    });
    assert.deepEqual(parsed.ownedIds, ['gin', 'campari']);
    assert.deepEqual(parsed.inventoryMeta, {
      gin: { level: 'low', addedAt: '2026-06-01T00:00:00.000Z' },
    });
  });

  it('throws clear errors on invalid backup JSON or schema', () => {
    assert.throws(() => parseBarBackup(''), /non-empty JSON string/i);
    assert.throws(() => parseBarBackup('{not-valid-json'), /Invalid backup JSON/i);
    assert.throws(() => parseBarBackup('[]'), /expected a JSON object/i);
    assert.throws(() => parseBarBackup(JSON.stringify({ version: 99, ownedIds: [] })), /Unsupported backup version/i);
    assert.throws(() => parseBarBackup(JSON.stringify({ version: 1 })), /missing "ownedIds" array/i);
  });
});

describe('bottleScanner', () => {
  it('manages Gemini API key safely via localStorage', () => {
    assert.equal(GEMINI_KEY_STORAGE, 'next-bottle-gemini-key-v1');
    assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-2.5-flash');
    assert.equal(hasEnvApiKey(), false);

    const prevStorage = globalThis.localStorage;
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };

    try {
      assert.equal(getGeminiApiKey(), '');
      saveGeminiApiKey('  test-key-123  ');
      assert.equal(getGeminiApiKey(), 'test-key-123');
      clearGeminiApiKey();
      assert.equal(getGeminiApiKey(), '');
    } finally {
      globalThis.localStorage = prevStorage;
    }
  });

  it('builds a prompt with catalog IDs and parses fenced Gemini JSON cleanly', () => {
    const prompt = buildBottleScanPrompt(MOCK_INGREDIENTS);
    assert.ok(prompt.includes('matchedIngredientId'));
    assert.ok(prompt.includes('gin (Gin, spirit)'));

    const fenced = [
      '```json',
      JSON.stringify({
        brand: 'Tanqueray',
        productName: 'London Dry Gin',
        matchedIngredientId: 'gin',
        suggestedCategory: 'spirit',
        isBottle: true,
        abv: 47.3,
        volume: '750 ml',
        tastingNotes: ['Juniper', 'Citrus', 'juniper'],
        confidence: 'high',
        notes: 'Classic dry gin.',
      }),
      '```',
    ].join('\n');

    const parsed = parseGeminiBottleResponse(fenced, MOCK_INGREDIENTS);
    assert.deepEqual(parsed, {
      brand: 'Tanqueray',
      productName: 'London Dry Gin',
      matchedIngredientId: 'gin',
      suggestedCategory: 'spirit',
      isBottle: true,
      abv: '47.3%',
      volume: '750 ml',
      tastingNotes: ['juniper', 'citrus'],
      confidence: 'high',
      notes: 'Classic dry gin.',
    });
  });

  it('sanitizes invalid matchedIngredientId to null and throws on unparseable JSON', () => {
    const result = parseGeminiBottleResponse(
      JSON.stringify({
        brand: 'Mystery Co',
        productName: 'Rare Elixir',
        matchedIngredientId: 'not_in_catalog',
        suggestedCategory: 'unknown_cat',
        confidence: 'super_high',
      }),
      MOCK_INGREDIENTS
    );
    assert.equal(result.matchedIngredientId, null);
    assert.equal(result.suggestedCategory, 'spirit');
    assert.equal(result.confidence, 'medium');

    assert.throws(() => parseGeminiBottleResponse('not json at all', MOCK_INGREDIENTS), /Could not parse Gemini response/i);
    assert.throws(() => parseGeminiBottleResponse('', MOCK_INGREDIENTS), /empty response/i);
  });

  it('throws clear error when API key is missing and calls fetchImpl properly when present', async () => {
    await assert.rejects(
      () => scanBottleWithGemini({ base64Data: 'abc123', ingredients: MOCK_INGREDIENTS }),
      /Gemini API key is not set/i
    );

    let capturedUrl = '';
    let capturedBody = null;
    const mockFetch = async (url, init) => {
      capturedUrl = url;
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      brand: 'Campari',
                      productName: 'Campari Bitter',
                      matchedIngredientId: 'campari',
                      suggestedCategory: 'modifier',
                      isBottle: true,
                      abv: '24%',
                      volume: '750 ml',
                      tastingNotes: ['bitter', 'orange'],
                      confidence: 'high',
                      notes: 'Italian bitter aperitif.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    };

    const scanResult = await scanBottleWithGemini({
      base64Data: 'data:image/jpeg;base64,QUJDMTIz',
      mimeType: 'image/jpeg',
      ingredients: MOCK_INGREDIENTS,
      apiKey: 'secret-test-key',
      fetchImpl: mockFetch,
    });

    assert.ok(capturedUrl.includes(`${DEFAULT_GEMINI_MODEL}:generateContent?key=secret-test-key`));
    assert.equal(capturedBody.generationConfig.responseMimeType, 'application/json');
    assert.equal(capturedBody.contents[0].parts[1].inline_data.data, 'QUJDMTIz');
    assert.equal(scanResult.matchedIngredientId, 'campari');
    assert.equal(scanResult.brand, 'Campari');

    // Error status handling
    await assert.rejects(
      () =>
        scanBottleWithGemini({
          base64Data: 'QUJD',
          apiKey: 'bad-key',
          ingredients: MOCK_INGREDIENTS,
          fetchImpl: async () => ({
            ok: false,
            status: 403,
            json: async () => ({ error: { message: 'API key not valid' } }),
          }),
        }),
      /API key not valid/i
    );
  });

  it('cycles through realistic mock bottle scans matching catalog ingredients', async () => {
    const first = await runMockBottleScan(MOCK_INGREDIENTS);
    const second = await runMockBottleScan(MOCK_INGREDIENTS);
    assert.ok(first.brand.length > 0);
    assert.ok(first.productName.length > 0);
    assert.notEqual(first.productName, second.productName);
    assert.equal(first.matchedIngredientId, 'gin');
    assert.equal(second.matchedIngredientId, 'campari');
  });
});

describe('scannedBottlesStore', () => {
  it('handles CRUD operations, pending_db status, and 50-item cap safely', () => {
    assert.equal(SCANNED_BOTTLES_KEY, 'next-bottle-scanned-bottles-v1');
    assert.deepEqual(loadScannedBottles(), []);

    const prevStorage = globalThis.localStorage;
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };

    try {
      const afterFirst = saveScannedBottle({
        id: 'scan_1',
        brand: "Hendrick's",
        productName: "Hendrick's Gin",
        matchedIngredientId: 'gin',
        suggestedCategory: 'spirit',
        isBottle: true,
        abv: '44%',
        volume: '750 ml',
        tastingNotes: ['cucumber', 'rose'],
        notes: 'Test note',
        thumbnailDataUrl: 'data:image/jpeg;base64,thumb1',
      });
      assert.equal(afterFirst.length, 1);
      assert.equal(afterFirst[0].status, 'pending_db');

      const afterSecond = saveScannedBottle({
        id: 'scan_2',
        brand: 'Campari',
        productName: 'Campari',
        matchedIngredientId: 'campari',
        suggestedCategory: 'modifier',
      });
      assert.equal(afterSecond.length, 2);
      assert.equal(afterSecond[0].id, 'scan_2'); // prepended

      const afterDelete = deleteScannedBottle('scan_1');
      assert.deepEqual(
        afterDelete.map((r) => r.id),
        ['scan_2']
      );

      // Verify 50-item cap
      for (let i = 0; i < 55; i++) {
        saveScannedBottle({ id: `bulk_${i}`, brand: `Brand ${i}`, productName: `Bottle ${i}` });
      }
      assert.equal(loadScannedBottles().length, 50);

      assert.deepEqual(clearScannedBottles(), []);
      assert.deepEqual(loadScannedBottles(), []);
    } finally {
      globalThis.localStorage = prevStorage;
    }
  });
});

describe('real dataset integration', () => {
  const ingredientsUrl = new URL('../data/ingredients.json', import.meta.url);
  const cocktailsUrl = new URL('../data/cocktails.json', import.meta.url);

  it('verifies all STARTER_PRESETS IDs exist in src/data/ingredients.json and runs analyzeBar cleanly', () => {
    const ingredients = JSON.parse(readFileSync(ingredientsUrl, 'utf8'));
    const cocktails = JSON.parse(readFileSync(cocktailsUrl, 'utf8'));
    const validIds = new Set(ingredients.map((i) => i.id));

    assert.ok(ingredients.length >= 40, 'expected a rich ingredients dataset');
    assert.ok(cocktails.length >= 50, 'expected a rich cocktails dataset');

    for (const preset of STARTER_PRESETS) {
      for (const id of preset.ingredients) {
        assert.ok(
          validIds.has(id),
          `Preset "${preset.id}" references unknown ingredient ID "${id}"`
        );
      }
    }

    const emptyResult = analyzeBar([], cocktails, ingredients);
    assert.equal(emptyResult.canMake.length, 0);
    assert.ok(emptyResult.twoBottleCombos.length > 0, 'empty bar should suggest 2-bottle combos');

    const starter = STARTER_PRESETS.find((p) => p.id === 'starter');
    const starterResult = analyzeBar(starter.ingredients, cocktails, ingredients, {
      bottlesOnly: true,
      assumePantry: false,
    });
    assert.ok(starterResult.canMake.length > 0, 'starter bar should make multiple cocktails');
    assert.ok(starterResult.nextBottles.length > 0, 'starter bar should have next bottle recommendations');
  });
});
