import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AVAILABLE_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  GEMINI_KEY_STORAGE,
  GEMINI_MODEL_STORAGE,
  buildBottleScanPrompt,
  clearGeminiApiKey,
  getGeminiApiKey,
  getGeminiModel,
  hasEnvApiKey,
  matchCatalogIngredient,
  parseGeminiBottleResponse,
  runMockBottleScan,
  saveGeminiApiKey,
  saveGeminiModel,
  scanBottleWithGemini,
  verifyGeminiApiKey,
} from './bottleScanner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ingredients = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../data/ingredients.json'), 'utf8')
);
const scannerSource = fs.readFileSync(path.resolve(__dirname, './bottleScanner.js'), 'utf8');

function createMockStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

function makeJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

describe('bottleScanner constants & env/storage helpers', () => {
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    globalThis.localStorage = createMockStorage();
  });

  afterEach(() => {
    if (originalLocalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalLocalStorage;
    }
  });

  it('exports expected storage keys, default model, and available models', () => {
    assert.equal(GEMINI_KEY_STORAGE, 'next-bottle-gemini-key-v1');
    assert.equal(GEMINI_MODEL_STORAGE, 'next-bottle-gemini-model-v1');
    assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-3.5-flash');
    assert.deepEqual(
      AVAILABLE_GEMINI_MODELS.map((m) => m.id),
      ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest']
    );
  });

  it('uses static import.meta.env.VITE_GEMINI_API_KEY without optional chaining and works in Node', () => {
    assert.match(scannerSource, /import\.meta\.env\.VITE_GEMINI_API_KEY/);
    assert.doesNotMatch(scannerSource, /import\.meta\?\./);
    assert.equal(hasEnvApiKey(), false);
    assert.equal(getGeminiApiKey(), '');
  });

  it('persists, reads, and clears Gemini API key in localStorage', () => {
    saveGeminiApiKey('  test-key-123  ');
    assert.equal(getGeminiApiKey(), 'test-key-123');
    clearGeminiApiKey();
    assert.equal(getGeminiApiKey(), '');
  });

  it('defaults model to gemini-3.5-flash and migrates deprecated gemini-2.5-flash', () => {
    assert.equal(getGeminiModel(), 'gemini-3.5-flash');

    globalThis.localStorage.setItem(GEMINI_MODEL_STORAGE, 'gemini-2.5-flash');
    assert.equal(getGeminiModel(), 'gemini-3.5-flash');
    assert.equal(
      globalThis.localStorage.getItem(GEMINI_MODEL_STORAGE),
      'gemini-3.5-flash'
    );

    saveGeminiModel('gemini-3.5-flash-lite');
    assert.equal(getGeminiModel(), 'gemini-3.5-flash-lite');

    // Saving deprecated model migrates it cleanly
    saveGeminiModel('gemini-2.5-flash');
    assert.equal(getGeminiModel(), 'gemini-3.5-flash');
  });
});

describe('verifyGeminiApiKey', () => {
  it('returns ok:false without network call when no key is available', async () => {
    let called = false;
    const res = await verifyGeminiApiKey({
      apiKey: '',
      fetchImpl: async () => {
        called = true;
        return makeJsonResponse({}, 200);
      },
    });
    assert.equal(called, false);
    assert.equal(res.ok, false);
    assert.equal(res.model, DEFAULT_GEMINI_MODEL);
    assert.equal(res.latencyMs, 0);
  });

  it('sends GET /v1beta/models/<model> with x-goog-api-key header and never ?key= in URL', async () => {
    let capturedUrl = '';
    let capturedOptions = null;

    const res = await verifyGeminiApiKey({
      apiKey: 'fake-key-abc',
      model: 'gemini-3.5-flash-lite',
      fetchImpl: async (url, options) => {
        capturedUrl = url;
        capturedOptions = options;
        return makeJsonResponse({ displayName: 'Gemini 3.5 Flash-Lite' }, 200);
      },
    });

    assert.equal(
      capturedUrl,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite'
    );
    assert.doesNotMatch(capturedUrl, /\?key=/);
    assert.equal(capturedOptions.method, 'GET');
    assert.equal(capturedOptions.headers['x-goog-api-key'], 'fake-key-abc');
    assert.equal(res.ok, true);
    assert.equal(res.model, 'gemini-3.5-flash-lite');
    assert.equal(typeof res.latencyMs, 'number');
    assert.match(res.message, /Gemini 3\.5 Flash-Lite/);
  });

  it('handles 401/403/404/429 and network errors cleanly without leaking the key', async () => {
    const unauthorized = await verifyGeminiApiKey({
      apiKey: 'secret-should-not-appear',
      fetchImpl: async () =>
        makeJsonResponse({ error: { message: 'API key not valid.' } }, 403),
    });
    assert.equal(unauthorized.ok, false);
    assert.match(unauthorized.message, /403/);
    assert.doesNotMatch(unauthorized.message, /secret-should-not-appear/);

    const missingModel = await verifyGeminiApiKey({
      apiKey: 'secret-should-not-appear',
      model: 'gemini-unknown',
      fetchImpl: async () =>
        makeJsonResponse({ error: { message: 'Not found' } }, 404),
    });
    assert.equal(missingModel.ok, false);
    assert.match(missingModel.message, /404/);

    const controller = new AbortController();
    controller.abort();
    const aborted = await verifyGeminiApiKey({
      apiKey: 'secret-should-not-appear',
      signal: controller.signal,
      fetchImpl: async () => makeJsonResponse({}, 200),
    });
    assert.equal(aborted.ok, false);
    assert.match(aborted.message, /cancelled/i);
  });
});

describe('buildBottleScanPrompt', () => {
  it('groups catalog ingredients by category and includes brand/style mapping guidance', () => {
    const customList = [
      ...ingredients,
      { id: 'custom_select_aperitivo', name: 'Select Aperitivo', category: 'modifier', isBottle: true },
    ];
    const prompt = buildBottleScanPrompt(customList);

    assert.match(prompt, /- spirit:.*gin \(Gin\)/);
    assert.match(prompt, /- modifier:.*sweet_vermouth \(Sweet Vermouth\)/);
    assert.match(prompt, /- modifier:.*custom_select_aperitivo \(Select Aperitivo\)/);
    assert.match(prompt, /- mixer:.*tonic_water \(Tonic Water\)/);
    assert.match(prompt, /- pantry:.*orgeat \(Orgeat\)/);
    assert.match(prompt, /Carpano Antica/);
    assert.match(prompt, /0 to 8/);
  });
});

describe('matchCatalogIngredient', () => {
  it('maps vermouth, liqueur, bitters, gin, whiskey, rum, and tequila brands deterministically', () => {
    const cases = [
      [{ brand: 'Carpano', productName: 'Antica Formula', style: 'Vermouth' }, 'sweet_vermouth'],
      [{ brand: 'Cocchi', productName: 'Storico Vermouth di Torino', style: '' }, 'sweet_vermouth'],
      [{ brand: 'Dolin', productName: 'Vermouth de Chambéry Dry', style: '' }, 'dry_vermouth'],
      [{ brand: 'Dolin', productName: 'Vermouth de Chambéry Rouge', style: '' }, 'sweet_vermouth'],
      [{ brand: 'Noilly Prat', productName: 'Original Dry', style: 'Vermouth' }, 'dry_vermouth'],
      [{ brand: 'Luxardo', productName: 'Maraschino Originale', style: 'Liqueur' }, 'maraschino_liqueur'],
      [{ brand: 'Tanqueray', productName: 'London Dry Gin', style: '' }, 'gin'],
      [{ brand: "Hendrick's", productName: 'Gin', style: 'Botanical' }, 'gin'],
      [{ brand: 'Beefeater', productName: 'London Dry', style: '' }, 'gin'],
      [{ brand: 'Bombay Sapphire', productName: 'Dry Gin', style: '' }, 'gin'],
      [{ brand: 'Pierre Ferrand', productName: 'Dry Curaçao', style: 'Orange Liqueur' }, 'dry_curacao'],
      [{ brand: 'Pierre Ferrand', productName: '1840 Original Formula', style: 'Cognac' }, 'cognac'],
      [{ brand: 'Cointreau', productName: 'Liqueur', style: 'Triple Sec' }, 'cointreau'],
      [{ brand: "Maker's Mark", productName: 'Kentucky Straight Bourbon', style: '' }, 'bourbon'],
      [{ brand: 'Buffalo Trace', productName: 'Bourbon Whiskey', style: '' }, 'bourbon'],
      [{ brand: 'Woodford Reserve', productName: 'Distiller Select', style: 'Bourbon' }, 'bourbon'],
      [{ brand: 'Rittenhouse', productName: 'Bottled-in-Bond', style: 'Rye' }, 'rye_whiskey'],
      [{ brand: 'Bulleit', productName: '95 Rye', style: 'Frontier Whiskey' }, 'rye_whiskey'],
      [{ brand: 'Bulleit', productName: 'Bourbon Frontier Whiskey', style: '' }, 'bourbon'],
      [{ brand: 'Appleton Estate', productName: 'Signature', style: 'Jamaica Rum' }, 'aged_rum'],
      [{ brand: 'Plantation', productName: '3 Stars', style: 'Rum' }, 'white_rum'],
      [{ brand: 'Plantation', productName: 'Original Dark', style: 'Rum' }, 'dark_rum'],
      [{ brand: 'Havana Club', productName: 'Añejo 3 Años', style: 'Rum' }, 'white_rum'],
      [{ brand: 'Havana Club', productName: 'Añejo 7 Años', style: 'Rum' }, 'aged_rum'],
      [{ brand: 'Bacardi', productName: 'Superior', style: 'Carta Blanca Rum' }, 'white_rum'],
      [{ brand: 'Bacardi', productName: 'Reserva Ocho', style: 'Rum' }, 'aged_rum'],
      [{ brand: 'Bacardi', productName: 'Carta Negra', style: 'Rum' }, 'dark_rum'],
      [{ brand: 'Patrón', productName: 'Silver', style: '100% de Agave Tequila' }, 'tequila_blanco'],
      [{ brand: 'El Tesoro', productName: 'Tequila', style: '100% Agave Reposado' }, 'tequila_reposado'],
      [{ brand: 'Angostura', productName: 'Orange Bitters', style: '' }, 'orange_bitters'],
      [{ brand: 'Angostura', productName: 'Aromatic Bitters', style: '' }, 'angostura_bitters'],
    ];

    for (const [input, expectedId] of cases) {
      const result = matchCatalogIngredient(input, ingredients);
      assert.equal(
        result.matchedIngredientId,
        expectedId,
        `Expected ${JSON.stringify(input)} -> ${expectedId}, got ${result.matchedIngredientId}`
      );
      assert.ok(result.alternativeIngredientIds.length <= 3);
      assert.ok(!result.alternativeIngredientIds.includes(expectedId));
    }
  });

  it('normalizes near-match rawMatchId strings and matches custom ingredients', () => {
    const customCatalog = [
      ...ingredients,
      { id: 'custom_select_aperitivo', name: 'Select Aperitivo', category: 'modifier', isBottle: true },
      { id: 'custom_midori', name: 'Midori Melon Liqueur', category: 'modifier', isBottle: true },
    ];

    assert.equal(
      matchCatalogIngredient({ rawMatchId: 'Sweet Vermouth' }, customCatalog).matchedIngredientId,
      'sweet_vermouth'
    );
    assert.equal(
      matchCatalogIngredient({ rawMatchId: 'Cachaça' }, customCatalog).matchedIngredientId,
      'cachaca'
    );
    assert.equal(
      matchCatalogIngredient(
        { brand: 'Select', productName: 'Select Aperitivo Veneziano', style: 'Bitter Aperitivo' },
        customCatalog
      ).matchedIngredientId,
      'custom_select_aperitivo'
    );
    assert.equal(
      matchCatalogIngredient(
        { brand: 'Midori', productName: 'Midori Melon Liqueur', style: 'Melon Liqueur' },
        customCatalog
      ).matchedIngredientId,
      'custom_midori'
    );
  });

  it('returns null matchedIngredientId for distinct bottles absent from catalog', () => {
    const midori = matchCatalogIngredient(
      { rawMatchId: null, brand: 'Midori', productName: 'Midori Melon Liqueur', style: 'Melon Liqueur' },
      ingredients
    );
    assert.equal(midori.matchedIngredientId, null);

    const sake = matchCatalogIngredient(
      { rawMatchId: null, brand: 'Dassai', productName: 'Dassai 45 Junmai Daiginjo', style: 'Sake' },
      ingredients
    );
    assert.equal(sake.matchedIngredientId, null);

    // Generic descriptor words like "dry" in "London Dry Gin" must not pollute alternatives
    const londonDry = matchCatalogIngredient(
      { rawMatchId: 'gin', brand: 'Tanqueray', productName: 'London Dry Gin', style: 'London Dry Gin' },
      ingredients
    );
    assert.equal(londonDry.matchedIngredientId, 'gin');
    assert.ok(!londonDry.alternativeIngredientIds.includes('dry_vermouth'));
    assert.ok(!londonDry.alternativeIngredientIds.includes('dry_curacao'));
  });
});

describe('parseGeminiBottleResponse', () => {
  it('parses multi-bottle ScanResult envelope and enriches alias matches & alternatives', () => {
    const raw = JSON.stringify({
      imageQuality: 'good',
      retakeHint: '',
      bottles: [
        {
          brand: 'Carpano',
          productName: 'Antica Formula',
          style: 'Sweet Vermouth',
          matchedIngredientId: null,
          alternativeIngredientIds: ['dry_vermouth', 'invalid_id_ignored'],
          suggestedCategory: 'modifier',
          isBottle: true,
          abv: 16.5,
          volume: '1 L',
          tastingNotes: ['Vanilla', 'vanilla', 'Dried Fruit'],
          labelText: 'CARPANO ANTICA FORMULA',
          confidence: 'high',
          notes: 'Classic Italian sweet vermouth.',
        },
        {
          brand: 'Rittenhouse',
          productName: 'Rittenhouse Straight Rye Whisky',
          style: 'Bottled-in-Bond Rye',
          matchedIngredientId: 'rye_whiskey',
          alternativeIngredientIds: ['bourbon'],
          suggestedCategory: 'spirit',
          isBottle: true,
          abv: '50%',
          volume: '750 ml',
          tastingNotes: ['spicy', 'oak'],
          labelText: 'RITTENHOUSE RYE 100 PROOF',
          confidence: 'high',
          notes: '100-proof Pennsylvania-style rye.',
        },
      ],
    });

    const parsed = parseGeminiBottleResponse(raw, ingredients);
    assert.equal(parsed.imageQuality, 'good');
    assert.equal(parsed.retakeHint, '');
    assert.equal(parsed.bottles.length, 2);

    assert.equal(parsed.bottles[0].matchedIngredientId, 'sweet_vermouth');
    assert.equal(parsed.bottles[0].abv, '16.5%');
    assert.deepEqual(parsed.bottles[0].tastingNotes, ['vanilla', 'dried fruit']);
    assert.ok(parsed.bottles[0].alternativeIngredientIds.includes('dry_vermouth'));
    assert.ok(!parsed.bottles[0].alternativeIngredientIds.includes('invalid_id_ignored'));

    assert.equal(parsed.bottles[1].matchedIngredientId, 'rye_whiskey');
    assert.equal(parsed.bottles[1].labelText, 'RITTENHOUSE RYE 100 PROOF');
  });

  it('gracefully normalizes legacy single-bottle JSON and markdown fences', () => {
    const fenced = [
      '```json',
      JSON.stringify({
        brand: 'Tanqueray',
        productName: 'Tanqueray London Dry Gin',
        matchedIngredientId: 'gin',
        suggestedCategory: 'spirit',
        isBottle: true,
        abv: '47.3%',
        volume: '750 ml',
        tastingNotes: ['juniper', 'citrus'],
        confidence: 'high',
        notes: 'Classic London Dry gin.',
      }),
      '```',
    ].join('\n');

    const parsed = parseGeminiBottleResponse(fenced, ingredients);
    assert.equal(parsed.imageQuality, 'good');
    assert.equal(parsed.bottles.length, 1);
    assert.equal(parsed.bottles[0].brand, 'Tanqueray');
    assert.equal(parsed.bottles[0].matchedIngredientId, 'gin');
  });

  it('returns poor imageQuality and actionable retakeHint when no bottles are detected', () => {
    const parsed = parseGeminiBottleResponse(
      JSON.stringify({ imageQuality: 'good', retakeHint: '', bottles: [] }),
      ingredients
    );
    assert.equal(parsed.imageQuality, 'poor');
    assert.equal(parsed.bottles.length, 0);
    assert.ok(parsed.retakeHint.length > 10);
  });

  it('caps parsed bottles at 8 per scan and throws on empty/invalid JSON', () => {
    const tenBottles = Array.from({ length: 10 }, (_, idx) => ({
      brand: `Brand ${idx}`,
      productName: `Gin ${idx}`,
      matchedIngredientId: 'gin',
    }));
    const parsed = parseGeminiBottleResponse(
      JSON.stringify({ imageQuality: 'good', retakeHint: '', bottles: tenBottles }),
      ingredients
    );
    assert.equal(parsed.bottles.length, 8);

    assert.throws(() => parseGeminiBottleResponse('', ingredients), /empty response/i);
    assert.throws(() => parseGeminiBottleResponse('not json', ingredients), /parse Gemini/i);
  });
});

describe('scanBottleWithGemini', () => {
  it('sends x-goog-api-key header, systemInstruction, responseSchema, temperature 0.15, and filters thought parts', async () => {
    let capturedUrl = '';
    let capturedOptions = null;

    const result = await scanBottleWithGemini({
      base64Data: 'data:image/jpeg;base64,ZmFrZWltYWdl',
      mimeType: 'image/jpeg',
      ingredients,
      apiKey: 'test-api-key-xyz',
      model: 'gemini-3.5-flash',
      fetchImpl: async (url, options) => {
        capturedUrl = url;
        capturedOptions = options;
        return makeJsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    thought: true,
                    text: 'Let me examine this bottle carefully... {invalid json in thought}',
                  },
                  {
                    text: JSON.stringify({
                      imageQuality: 'good',
                      retakeHint: '',
                      bottles: [
                        {
                          brand: 'Tanqueray',
                          productName: 'Tanqueray London Dry Gin',
                          style: 'London Dry Gin',
                          matchedIngredientId: 'gin',
                          alternativeIngredientIds: [],
                          suggestedCategory: 'spirit',
                          isBottle: true,
                          abv: '47.3%',
                          volume: '750 ml',
                          tastingNotes: ['juniper', 'coriander', 'citrus'],
                          labelText: 'TANQUERAY LONDON DRY GIN 47.3%',
                          confidence: 'high',
                          notes: 'Crisp juniper-forward London Dry gin.',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        });
      },
    });

    assert.equal(
      capturedUrl,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent'
    );
    assert.doesNotMatch(capturedUrl, /\?key=/);
    assert.equal(capturedOptions.headers['x-goog-api-key'], 'test-api-key-xyz');

    const body = JSON.parse(capturedOptions.body);
    assert.ok(body.systemInstruction?.parts?.[0]?.text);
    assert.equal(body.generationConfig.temperature, 0.15);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.responseSchema.type, 'OBJECT');
    assert.equal(body.contents[0].parts[1].inline_data.data, 'ZmFrZWltYWdl');

    assert.equal(result.modelUsed, 'gemini-3.5-flash');
    assert.equal(typeof result.latencyMs, 'number');
    assert.equal(result.imageQuality, 'good');
    assert.equal(result.bottles.length, 1);
    assert.equal(result.bottles[0].matchedIngredientId, 'gin');
    assert.equal(result.bottles[0].labelText, 'TANQUERAY LONDON DRY GIN 47.3%');
  });

  it('retries once with fallback model on HTTP 404 for deprecated/unavailable models', async () => {
    const calledUrls = [];

    const result = await scanBottleWithGemini({
      base64Data: 'ZmFrZWltYWdl',
      ingredients,
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
      fetchImpl: async (url) => {
        calledUrls.push(url);
        if (calledUrls.length === 1) {
          return makeJsonResponse(
            { error: { message: 'Model gemini-2.5-flash is deprecated.' } },
            404
          );
        }
        return makeJsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      imageQuality: 'good',
                      retakeHint: '',
                      bottles: [
                        {
                          brand: 'Campari',
                          productName: 'Campari',
                          style: 'Bitter Aperitivo',
                          matchedIngredientId: 'campari',
                          alternativeIngredientIds: ['aperol'],
                          suggestedCategory: 'modifier',
                          isBottle: true,
                          abv: '24%',
                          volume: '750 ml',
                          tastingNotes: ['bitter', 'orange'],
                          labelText: 'CAMPARI',
                          confidence: 'high',
                          notes: 'Italian bitter aperitivo.',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        });
      },
    });

    assert.equal(calledUrls.length, 2);
    assert.match(calledUrls[0], /gemini-2\.5-flash:generateContent$/);
    assert.match(calledUrls[1], /gemini-3\.5-flash:generateContent$/);
    assert.equal(result.modelUsed, 'gemini-3.5-flash');
    assert.equal(result.bottles[0].matchedIngredientId, 'campari');
  });

  it('falls back from gemini-3.5-flash to gemini-3.5-flash-lite on HTTP 404', async () => {
    const calledUrls = [];

    const result = await scanBottleWithGemini({
      base64Data: 'ZmFrZWltYWdl',
      ingredients,
      apiKey: 'test-key',
      model: 'gemini-3.5-flash',
      fetchImpl: async (url) => {
        calledUrls.push(url);
        if (calledUrls.length === 1) {
          return makeJsonResponse({ error: { message: 'Not found' } }, 404);
        }
        return makeJsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      imageQuality: 'good',
                      retakeHint: '',
                      bottles: [
                        {
                          brand: 'Cointreau',
                          productName: 'Cointreau',
                          style: 'Triple Sec',
                          matchedIngredientId: 'cointreau',
                          alternativeIngredientIds: [],
                          suggestedCategory: 'modifier',
                          isBottle: true,
                          abv: '40%',
                          volume: '750 ml',
                          tastingNotes: ['orange'],
                          labelText: 'COINTREAU',
                          confidence: 'high',
                          notes: 'Orange liqueur.',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        });
      },
    });

    assert.equal(calledUrls.length, 2);
    assert.match(calledUrls[1], /gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(result.modelUsed, 'gemini-3.5-flash-lite');
  });

  it('supports caller AbortSignal cancellation and timeoutMs', async () => {
    const controller = new AbortController();
    controller.abort();

    await assert.rejects(
      () =>
        scanBottleWithGemini({
          base64Data: 'ZmFrZWltYWdl',
          apiKey: 'test-key',
          signal: controller.signal,
          fetchImpl: async () => makeJsonResponse({}, 200),
        }),
      (err) => err.name === 'AbortError'
    );

    await assert.rejects(
      () =>
        scanBottleWithGemini({
          base64Data: 'ZmFrZWltYWdl',
          apiKey: 'test-key',
          timeoutMs: 25,
          fetchImpl: (_url, options) =>
            new Promise((_resolve, reject) => {
              options.signal.addEventListener('abort', () => {
                const e = new Error('Aborted');
                e.name = 'AbortError';
                reject(e);
              });
            }),
        }),
      /timed out/i
    );
  });
});

describe('runMockBottleScan', () => {
  it('returns the new ScanResult shape including both single- and multi-bottle demos', async () => {
    const first = await runMockBottleScan(ingredients);
    assert.equal(first.imageQuality, 'good');
    assert.equal(first.modelUsed, 'demo-mode');
    assert.equal(typeof first.latencyMs, 'number');
    assert.equal(first.bottles.length, 1);
    assert.equal(first.bottles[0].matchedIngredientId, 'gin');
    assert.ok(first.bottles[0].labelText.length > 0);

    const second = await runMockBottleScan(ingredients);
    assert.equal(second.bottles.length, 2);
    assert.equal(second.bottles[0].matchedIngredientId, 'campari');
    assert.equal(second.bottles[1].matchedIngredientId, 'sweet_vermouth');
  });
});
