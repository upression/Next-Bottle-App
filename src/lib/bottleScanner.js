export const GEMINI_KEY_STORAGE = 'next-bottle-gemini-key-v1';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

const VALID_CATEGORIES = new Set(['spirit', 'modifier', 'mixer', 'pantry']);
const VALID_CONFIDENCE = new Set(['high', 'medium', 'low']);

function getEnvApiKey() {
  try {
    const envKey = import.meta?.env?.VITE_GEMINI_API_KEY;
    return typeof envKey === 'string' ? envKey.trim() : '';
  } catch {
    return '';
  }
}

/**
 * Safely checks whether VITE_GEMINI_API_KEY is configured in the environment.
 *
 * @returns {boolean}
 */
export function hasEnvApiKey() {
  return getEnvApiKey().length > 0;
}

/**
 * Returns the Gemini API key: environment variable first, else localStorage, else ''.
 *
 * @returns {string}
 */
export function getGeminiApiKey() {
  const envKey = getEnvApiKey();
  if (envKey) return envKey;

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(GEMINI_KEY_STORAGE);
      return typeof saved === 'string' ? saved.trim() : '';
    }
  } catch {
    // Ignore localStorage access errors
  }

  return '';
}

/**
 * Persists a user-provided Gemini API key in localStorage safely.
 *
 * @param {string} key
 */
export function saveGeminiApiKey(key) {
  try {
    if (typeof localStorage !== 'undefined') {
      const trimmed = typeof key === 'string' ? key.trim() : '';
      if (!trimmed) {
        localStorage.removeItem(GEMINI_KEY_STORAGE);
      } else {
        localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
      }
    }
  } catch {
    // Ignore localStorage quota or security errors
  }
}

/**
 * Clears any saved Gemini API key from localStorage safely.
 */
export function clearGeminiApiKey() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    // Ignore localStorage access errors
  }
}

/**
 * Builds a concise Gemini Vision prompt instructing strict JSON output
 * mapped against the provided normalized ingredients catalog.
 *
 * @param {Array<{ id: string, name: string, category: string }>} [ingredients]
 * @returns {string}
 */
export function buildBottleScanPrompt(ingredients = []) {
  const catalogList = (ingredients || [])
    .filter((ing) => ing && ing.id && ing.name)
    .map((ing) => `${ing.id} (${ing.name}, ${ing.category})`)
    .join('; ');

  return [
    'Identify the liquor, liqueur, mixer, syrup, or bar ingredient bottle shown in this photo.',
    'Return ONLY a valid JSON object (no markdown fences, no commentary) with these exact keys:',
    '{',
    '  "brand": string,',
    '  "productName": string,',
    '  "matchedIngredientId": string | null,',
    '  "suggestedCategory": "spirit" | "modifier" | "mixer" | "pantry",',
    '  "isBottle": boolean,',
    '  "abv": string,',
    '  "volume": string,',
    '  "tastingNotes": string[],',
    '  "confidence": "high" | "medium" | "low",',
    '  "notes": string',
    '}',
    'Rules:',
    '- Set "matchedIngredientId" to the single best matching ingredient ID from the catalog below, or null if none fits.',
    '- Use "" for "abv" or "volume" if not visible on the label.',
    '- Keep "tastingNotes" to 2-5 concise lowercase descriptors and "notes" to one short sentence.',
    `Catalog IDs: ${catalogList}`,
  ].join('\n');
}

function stripMarkdownFences(text) {
  let cleaned = text.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  return cleaned;
}

/**
 * Parses and sanitizes the JSON text returned by Gemini Vision.
 *
 * @param {string} rawText
 * @param {Array<{ id: string, category?: string, isBottle?: boolean }>} [ingredients]
 * @returns {{
 *   brand: string,
 *   productName: string,
 *   matchedIngredientId: string | null,
 *   suggestedCategory: 'spirit' | 'modifier' | 'mixer' | 'pantry',
 *   isBottle: boolean,
 *   abv: string,
 *   volume: string,
 *   tastingNotes: string[],
 *   confidence: 'high' | 'medium' | 'low',
 *   notes: string
 * }}
 */
export function parseGeminiBottleResponse(rawText, ingredients = []) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Gemini returned an empty response. Please try scanning again.');
  }

  const cleaned = stripMarkdownFences(rawText);
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Could not parse Gemini response as JSON: ${err.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid Gemini response format: expected a JSON object.');
  }

  const ingredientById = new Map();
  for (const ing of ingredients || []) {
    if (ing && ing.id) {
      ingredientById.set(ing.id, ing);
    }
  }

  const rawMatch =
    typeof parsed.matchedIngredientId === 'string'
      ? parsed.matchedIngredientId.trim()
      : null;
  const matchedIngredient = rawMatch && ingredientById.has(rawMatch)
    ? ingredientById.get(rawMatch)
    : null;
  const matchedIngredientId = matchedIngredient ? matchedIngredient.id : null;

  const rawCategory =
    typeof parsed.suggestedCategory === 'string'
      ? parsed.suggestedCategory.trim().toLowerCase()
      : '';
  const suggestedCategory = VALID_CATEGORIES.has(rawCategory)
    ? rawCategory
    : matchedIngredient && VALID_CATEGORIES.has(matchedIngredient.category)
      ? matchedIngredient.category
      : 'spirit';

  const isBottle =
    typeof parsed.isBottle === 'boolean'
      ? parsed.isBottle
      : matchedIngredient && typeof matchedIngredient.isBottle === 'boolean'
        ? matchedIngredient.isBottle
        : suggestedCategory === 'spirit' || suggestedCategory === 'modifier';

  const brand = typeof parsed.brand === 'string' ? parsed.brand.trim() : '';
  const productName = typeof parsed.productName === 'string' ? parsed.productName.trim() : '';

  let abv = '';
  if (typeof parsed.abv === 'string') {
    abv = parsed.abv.trim();
  } else if (typeof parsed.abv === 'number' && Number.isFinite(parsed.abv)) {
    abv = `${parsed.abv}%`;
  }

  const volume = typeof parsed.volume === 'string' ? parsed.volume.trim() : '';

  const tastingNotes = Array.isArray(parsed.tastingNotes)
    ? Array.from(
        new Set(
          parsed.tastingNotes
            .filter((n) => typeof n === 'string')
            .map((n) => n.trim().toLowerCase())
            .filter(Boolean)
        )
      )
    : [];

  const rawConfidence =
    typeof parsed.confidence === 'string'
      ? parsed.confidence.trim().toLowerCase()
      : '';
  const confidence = VALID_CONFIDENCE.has(rawConfidence) ? rawConfidence : 'medium';

  const notes = typeof parsed.notes === 'string' ? parsed.notes.trim() : '';

  return {
    brand,
    productName,
    matchedIngredientId,
    suggestedCategory,
    isBottle,
    abv,
    volume,
    tastingNotes,
    confidence,
    notes,
  };
}

/**
 * Scans a base64-encoded bottle image using the Gemini Vision API.
 *
 * @param {{
 *   base64Data: string,
 *   mimeType?: string,
 *   ingredients?: Array<object>,
 *   apiKey?: string,
 *   model?: string,
 *   fetchImpl?: typeof fetch
 * }} params
 */
export async function scanBottleWithGemini({
  base64Data,
  mimeType = 'image/jpeg',
  ingredients = [],
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  fetchImpl = fetch,
} = {}) {
  const resolvedKey =
    typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : getGeminiApiKey();

  if (!resolvedKey) {
    throw new Error(
      'Gemini API key is not set. Add VITE_GEMINI_API_KEY to .env.local or paste your key in the API Key settings.'
    );
  }

  if (typeof base64Data !== 'string' || !base64Data.trim()) {
    throw new Error('No image data provided to scan.');
  }

  // Strip optional data URL prefix if caller passed a full data URI
  const cleanBase64 = base64Data.includes(',')
    ? base64Data.slice(base64Data.indexOf(',') + 1).trim()
    : base64Data.trim();

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(resolvedKey)}`;

  const requestBody = {
    contents: [
      {
        parts: [
          { text: buildBottleScanPrompt(ingredients) },
          {
            inline_data: {
              mime_type: mimeType,
              data: cleanBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };

  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
  } catch (err) {
    throw new Error(`Network error while contacting Gemini API: ${err.message}`);
  }

  if (!response.ok) {
    let apiMessage = '';
    try {
      const errData = await response.json();
      apiMessage = errData?.error?.message || '';
    } catch {
      // Ignore non-JSON error bodies
    }

    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error(
        apiMessage
          ? `Gemini API authentication/request error (${response.status}): ${apiMessage}`
          : `Gemini API rejected the request (${response.status}). Please double-check your API key.`
      );
    }
    if (response.status === 429) {
      throw new Error(
        apiMessage
          ? `Gemini API rate limit reached (429): ${apiMessage}`
          : 'Gemini API rate limit reached. Please wait a moment and try again.'
      );
    }
    throw new Error(
      apiMessage
        ? `Gemini API error (${response.status}): ${apiMessage}`
        : `Gemini API request failed with status ${response.status}.`
    );
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const rawText = parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n');

  if (!rawText) {
    throw new Error('Gemini API returned no text content for this image.');
  }

  return parseGeminiBottleResponse(rawText, ingredients);
}

const MOCK_BOTTLES = [
  {
    brand: "Hendrick's",
    productName: "Hendrick's Gin",
    matchedIngredientId: 'gin',
    suggestedCategory: 'spirit',
    isBottle: true,
    abv: '44%',
    volume: '750 ml',
    tastingNotes: ['juniper', 'cucumber', 'rose', 'floral'],
    confidence: 'high',
    notes: 'Scottish botanical gin infused with cucumber and rose petals.',
  },
  {
    brand: 'Campari',
    productName: 'Campari Bitter Aperitivo',
    matchedIngredientId: 'campari',
    suggestedCategory: 'modifier',
    isBottle: true,
    abv: '24%',
    volume: '750 ml',
    tastingNotes: ['bitter', 'orange peel', 'herbal', 'spiced'],
    confidence: 'high',
    notes: 'Classic crimson Italian bitter aperitif essential for Negronis and Spritzes.',
  },
  {
    brand: "Maker's Mark",
    productName: "Maker's Mark Kentucky Straight Bourbon",
    matchedIngredientId: 'bourbon',
    suggestedCategory: 'spirit',
    isBottle: true,
    abv: '45%',
    volume: '750 ml',
    tastingNotes: ['caramel', 'vanilla', 'oak', 'warm spice'],
    confidence: 'high',
    notes: 'Wheated Kentucky bourbon with a soft, sweet finish.',
  },
  {
    brand: 'Cointreau',
    productName: 'Cointreau Orange Liqueur',
    matchedIngredientId: 'cointreau',
    suggestedCategory: 'modifier',
    isBottle: true,
    abv: '40%',
    volume: '750 ml',
    tastingNotes: ['sweet orange', 'bitter orange', 'citrus', 'crisp'],
    confidence: 'high',
    notes: 'French triple sec crafted from sweet and bitter orange peels.',
  },
];

let mockScanCursor = 0;

/**
 * Async demo helper (~400ms) that cycles through realistic sample bottle scans
 * so users can test the full scan & review flow before configuring an API key.
 *
 * @param {Array<{ id: string }>} [ingredients]
 */
export async function runMockBottleScan(ingredients = []) {
  await new Promise((resolve) => setTimeout(resolve, 400));

  const sample = MOCK_BOTTLES[mockScanCursor % MOCK_BOTTLES.length];
  mockScanCursor += 1;

  const validIds = new Set((ingredients || []).map((i) => i && i.id).filter(Boolean));
  const matchedIngredientId =
    validIds.size === 0
      ? sample.matchedIngredientId
      : validIds.has(sample.matchedIngredientId)
        ? sample.matchedIngredientId
        : null;

  return {
    ...sample,
    matchedIngredientId,
    tastingNotes: [...sample.tastingNotes],
  };
}
