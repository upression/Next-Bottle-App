export const GEMINI_KEY_STORAGE = 'next-bottle-gemini-key-v1';
export const GEMINI_MODEL_STORAGE = 'next-bottle-gemini-model-v1';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';

export const AVAILABLE_GEMINI_MODELS = [
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (Best accuracy)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fastest)' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash Latest' },
];

const DEPRECATED_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro-vision',
]);

const VALID_CATEGORIES = new Set(['spirit', 'modifier', 'mixer', 'pantry']);
const VALID_CONFIDENCE = new Set(['high', 'medium', 'low']);
const VALID_IMAGE_QUALITY = new Set(['good', 'fair', 'poor']);
const MAX_BOTTLES_PER_SCAN = 8;
const DEFAULT_TIMEOUT_MS = 30000;
const VERIFY_TIMEOUT_MS = 15000;

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function getEnvApiKey() {
  try {
    // Must be a static property access (no optional chaining on import.meta)
    // so Vite injects import.meta.env.VITE_GEMINI_API_KEY in browser builds.
    const envKey = import.meta.env.VITE_GEMINI_API_KEY;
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

function normalizeModelId(model) {
  const trimmed = typeof model === 'string' ? model.trim() : '';
  if (!trimmed || DEPRECATED_MODELS.has(trimmed)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return trimmed;
}

/**
 * Returns the persisted Gemini model ID, falling back to DEFAULT_GEMINI_MODEL
 * and automatically migrating away from deprecated models like gemini-2.5-flash.
 *
 * @returns {string}
 */
export function getGeminiModel() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(GEMINI_MODEL_STORAGE);
      if (typeof saved === 'string' && saved.trim()) {
        const trimmed = saved.trim();
        if (DEPRECATED_MODELS.has(trimmed)) {
          try {
            localStorage.setItem(GEMINI_MODEL_STORAGE, DEFAULT_GEMINI_MODEL);
          } catch {
            // Ignore write failures
          }
          return DEFAULT_GEMINI_MODEL;
        }
        return trimmed;
      }
    }
  } catch {
    // Ignore localStorage access errors
  }

  return DEFAULT_GEMINI_MODEL;
}

/**
 * Persists the selected Gemini model ID safely in localStorage.
 *
 * @param {string} model
 * @returns {string} The normalized model ID saved
 */
export function saveGeminiModel(model) {
  const normalized = normalizeModelId(model);
  try {
    if (typeof localStorage !== 'undefined') {
      if (typeof model === 'string' && model.trim()) {
        localStorage.setItem(GEMINI_MODEL_STORAGE, normalized);
      } else {
        localStorage.removeItem(GEMINI_MODEL_STORAGE);
      }
    }
  } catch {
    // Ignore localStorage quota or security errors
  }
  return normalized;
}

function getFallbackModel(failedModel) {
  if (failedModel === 'gemini-3.5-flash') {
    return 'gemini-3.5-flash-lite';
  }
  return 'gemini-3.5-flash';
}

function createAbortError(message = 'Request was cancelled.') {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

async function fetchWithTimeoutAndSignal(
  fetchImpl,
  url,
  options,
  { signal, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  if (signal?.aborted) {
    throw createAbortError('Request was cancelled.');
  }

  const controller = new AbortController();
  let timedOut = false;
  let callerAborted = false;

  const onCallerAbort = () => {
    callerAborted = true;
    controller.abort();
  };

  if (signal) {
    signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  let timeoutId = null;
  if (typeof timeoutMs === 'number' && timeoutMs > 0) {
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  try {
    return await fetchImpl(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (callerAborted || signal?.aborted) {
      throw createAbortError('Bottle scan was cancelled.');
    }
    if (timedOut) {
      const timeoutErr = new Error(
        `Gemini API request timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`
      );
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    }
    if (err?.name === 'AbortError') {
      throw createAbortError('Bottle scan was cancelled.');
    }
    throw new Error(`Network error while contacting Gemini API: ${err?.message || 'Unknown error'}`);
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    if (signal) signal.removeEventListener('abort', onCallerAbort);
  }
}

/**
 * Verifies a Gemini API key and model using a lightweight GET metadata call
 * with the API key passed strictly via the x-goog-api-key header.
 *
 * @param {{
 *   apiKey?: string,
 *   model?: string,
 *   signal?: AbortSignal,
 *   timeoutMs?: number,
 *   fetchImpl?: typeof fetch
 * }} [params]
 * @returns {Promise<{ ok: boolean, model: string, latencyMs: number, message: string }>}
 */
export async function verifyGeminiApiKey({
  apiKey,
  model,
  signal,
  timeoutMs = VERIFY_TIMEOUT_MS,
  fetchImpl = fetch,
} = {}) {
  const resolvedModel = model ? normalizeModelId(model) : getGeminiModel();
  const resolvedKey =
    typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : getGeminiApiKey();

  if (!resolvedKey) {
    return {
      ok: false,
      model: resolvedModel,
      latencyMs: 0,
      message: 'No Gemini API key configured. Add VITE_GEMINI_API_KEY or paste your key above.',
    };
  }

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(resolvedModel)}`;
  const start = Date.now();

  let response;
  try {
    response = await fetchWithTimeoutAndSignal(
      fetchImpl,
      endpoint,
      {
        method: 'GET',
        headers: {
          'x-goog-api-key': resolvedKey,
        },
      },
      { signal, timeoutMs }
    );
  } catch (err) {
    return {
      ok: false,
      model: resolvedModel,
      latencyMs: Math.max(0, Date.now() - start),
      message: err?.message || 'Could not reach Gemini API.',
    };
  }

  const latencyMs = Math.max(0, Date.now() - start);

  if (!response.ok) {
    let apiMessage = '';
    try {
      const errData = await response.json();
      apiMessage = errData?.error?.message || '';
    } catch {
      // Ignore non-JSON error bodies
    }

    if (response.status === 400 || response.status === 401 || response.status === 403) {
      return {
        ok: false,
        model: resolvedModel,
        latencyMs,
        message: apiMessage
          ? `API key rejected (${response.status}): ${apiMessage}`
          : `API key rejected (${response.status}). Double-check your Gemini API key.`,
      };
    }
    if (response.status === 404) {
      return {
        ok: false,
        model: resolvedModel,
        latencyMs,
        message: apiMessage
          ? `Model "${resolvedModel}" unavailable (404): ${apiMessage}`
          : `Model "${resolvedModel}" was not found (404). Try switching models.`,
      };
    }
    if (response.status === 429) {
      return {
        ok: false,
        model: resolvedModel,
        latencyMs,
        message: apiMessage
          ? `Rate limit reached (429): ${apiMessage}`
          : 'Gemini API rate limit reached (429). Please wait a moment and try again.',
      };
    }
    return {
      ok: false,
      model: resolvedModel,
      latencyMs,
      message: apiMessage
        ? `Gemini API error (${response.status}): ${apiMessage}`
        : `Gemini API returned status ${response.status}.`,
    };
  }

  let displayName = resolvedModel;
  try {
    const data = await response.json();
    if (typeof data?.displayName === 'string' && data.displayName.trim()) {
      displayName = data.displayName.trim();
    }
  } catch {
    // Keep resolvedModel as label
  }

  return {
    ok: true,
    model: resolvedModel,
    latencyMs,
    message: `Connected to ${displayName} (${latencyMs} ms).`,
  };
}

// ---------------------------------------------------------------------------
// Deterministic brand / style alias dictionary + fuzzy matching
// ---------------------------------------------------------------------------

function normalizeText(value) {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'of',
  'for',
  'with',
  'from',
  'de',
  'la',
  'le',
  'du',
  'di',
  'del',
  'el',
  'los',
  'las',
  'bottle',
  'spirit',
  'spirits',
  'liqueur',
  'liquor',
  'brand',
  'original',
  'classic',
  'reserve',
  'special',
  'premium',
  'select',
  'small',
  'batch',
  'estate',
  'single',
  'extra',
  'old',
  'new',
  'finest',
  'rare',
  'distillery',
  'distilled',
  'imported',
  'authentic',
  'artisanal',
  'craft',
  'handcrafted',
  'proof',
  'abv',
  'vol',
  'ml',
  'cl',
  'liter',
  'litre',
  'edition',
  'limited',
  'no',
  'est',
]);

const GENERIC_DESCRIPTOR_TOKENS = new Set([
  'dry',
  'sweet',
  'white',
  'dark',
  'aged',
  'gold',
  'silver',
  'light',
  'red',
  'black',
  'green',
  'yellow',
  'fresh',
  'bitter',
  'bitters',
  'cream',
  'heavy',
  'simple',
  'syrup',
  'juice',
  'water',
  'soda',
  'wine',
  'sparkling',
  'irish',
  'blanco',
  'reposado',
  'anejo',
]);

function tokenize(value) {
  const norm = normalizeText(value);
  if (!norm) return [];
  return norm.split(' ').filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/**
 * Alias rules: [normalizedPhrase, ingredientId, weight]
 * Higher weights represent brand-specific or style-exact matches so specific
 * expressions (e.g. "bulleit rye" -> rye_whiskey, "angostura orange" -> orange_bitters)
 * always beat broader brand rules ("bulleit" -> bourbon, "angostura" -> angostura_bitters).
 */
const ALIAS_RULES = [
  // Bitters (put specific expressions before generic)
  ['angostura orange', 'orange_bitters', 100],
  ['regans orange', 'orange_bitters', 98],
  ['regan orange', 'orange_bitters', 98],
  ['fee brothers orange', 'orange_bitters', 98],
  ['bitter truth orange', 'orange_bitters', 98],
  ['orange bitters', 'orange_bitters', 92],
  ['angostura aromatic', 'angostura_bitters', 100],
  ['angostura bitters', 'angostura_bitters', 96],
  ['angostura', 'angostura_bitters', 84],
  ['aromatic bitters', 'angostura_bitters', 78],
  ['peychauds bitters', 'peychauds_bitters', 100],
  ['peychauds', 'peychauds_bitters', 96],
  ['peychaud', 'peychauds_bitters', 94],

  // Vermouth & aromatized wine
  ['carpano antica', 'sweet_vermouth', 100],
  ['antica formula', 'sweet_vermouth', 100],
  ['cocchi vermouth di torino', 'sweet_vermouth', 100],
  ['cocchi torino', 'sweet_vermouth', 100],
  ['cocchi dopo teatro', 'sweet_vermouth', 96],
  ['punt e mes', 'sweet_vermouth', 96],
  ['dolin rouge', 'sweet_vermouth', 100],
  ['dolin sweet', 'sweet_vermouth', 98],
  ['martini rosso', 'sweet_vermouth', 98],
  ['martini rossi rosso', 'sweet_vermouth', 98],
  ['cinzano rosso', 'sweet_vermouth', 98],
  ['noilly prat rouge', 'sweet_vermouth', 98],
  ['vermouth di torino', 'sweet_vermouth', 94],
  ['vermouth rosso', 'sweet_vermouth', 94],
  ['vermouth rouge', 'sweet_vermouth', 94],
  ['vermouth de chambery rouge', 'sweet_vermouth', 98],
  ['rosso vermouth', 'sweet_vermouth', 94],
  ['sweet vermouth', 'sweet_vermouth', 94],
  ['red vermouth', 'sweet_vermouth', 90],
  ['italian vermouth', 'sweet_vermouth', 88],

  ['dolin dry', 'dry_vermouth', 100],
  ['dolin vermouth de chambery dry', 'dry_vermouth', 100],
  ['noilly prat', 'dry_vermouth', 95],
  ['martini extra dry', 'dry_vermouth', 98],
  ['cinzano extra dry', 'dry_vermouth', 98],
  ['extra dry vermouth', 'dry_vermouth', 96],
  ['dry vermouth', 'dry_vermouth', 94],
  ['french vermouth', 'dry_vermouth', 86],
  ['dolin', 'dry_vermouth', 76],

  ['lillet blanc', 'lillet_blanc', 100],
  ['lillet', 'lillet_blanc', 92],
  ['cocchi americano', 'lillet_blanc', 90],
  ['kina lillet', 'lillet_blanc', 94],

  // Bitter aperitivo & amari
  ['campari', 'campari', 100],
  ['aperol', 'aperol', 100],
  ['amaro nonino', 'amaro_nonino', 100],
  ['nonino quintessentia', 'amaro_nonino', 100],
  ['nonino', 'amaro_nonino', 88],
  ['amaro montenegro', 'amaro_montenegro', 100],
  ['montenegro', 'amaro_montenegro', 86],
  ['fernet branca', 'fernet_branca', 100],
  ['fernet', 'fernet_branca', 88],

  // Orange liqueurs (specific expressions before brand)
  ['pierre ferrand dry curacao', 'dry_curacao', 100],
  ['ferrand dry curacao', 'dry_curacao', 100],
  ['pierre ferrand curacao', 'dry_curacao', 98],
  ['pierre ferrand cognac', 'cognac', 100],
  ['pierre ferrand 1840', 'cognac', 100],
  ['pierre ferrand ambre', 'cognac', 100],
  ['pierre ferrand', 'dry_curacao', 84],
  ['dry curacao', 'dry_curacao', 96],
  ['orange curacao', 'dry_curacao', 90],
  ['senior curacao', 'dry_curacao', 92],
  ['grand marnier', 'dry_curacao', 88],

  ['cointreau', 'cointreau', 100],
  ['combier', 'cointreau', 92],
  ['triple sec', 'cointreau', 90],
  ['de kuyper triple sec', 'cointreau', 92],
  ['bols triple sec', 'cointreau', 92],
  ['patron citronge', 'cointreau', 88],

  // Maraschino, Amaretto & specialty liqueurs
  ['luxardo amaretto', 'amaretto', 100],
  ['luxardo maraschino', 'maraschino_liqueur', 100],
  ['maraschino originale', 'maraschino_liqueur', 98],
  ['maraschino liqueur', 'maraschino_liqueur', 96],
  ['maraska maraschino', 'maraschino_liqueur', 96],
  ['luxardo', 'maraschino_liqueur', 86],

  ['disaronno', 'amaretto', 100],
  ['lazzaroni amaretto', 'amaretto', 98],
  ['adriatico amaretto', 'amaretto', 98],
  ['amaretto', 'amaretto', 94],

  ['green chartreuse', 'green_chartreuse', 100],
  ['chartreuse verte', 'green_chartreuse', 100],
  ['chartreuse green', 'green_chartreuse', 100],
  ['yellow chartreuse', 'yellow_chartreuse', 100],
  ['chartreuse jaune', 'yellow_chartreuse', 100],
  ['chartreuse yellow', 'yellow_chartreuse', 100],

  ['kahlua', 'coffee_liqueur', 98],
  ['mr black', 'coffee_liqueur', 98],
  ['tia maria', 'coffee_liqueur', 96],
  ['borghetti', 'coffee_liqueur', 96],
  ['patron xo cafe', 'coffee_liqueur', 96],
  ['coffee liqueur', 'coffee_liqueur', 94],
  ['espresso liqueur', 'coffee_liqueur', 90],

  ['st germain', 'st_germain', 100],
  ['saint germain', 'st_germain', 98],
  ['elderflower liqueur', 'st_germain', 94],
  ['elderflower', 'st_germain', 82],

  ['creme de violette', 'creme_de_violette', 100],
  ['rothman winter violette', 'creme_de_violette', 98],
  ['giffard violette', 'creme_de_violette', 98],
  ['bitter truth violet', 'creme_de_violette', 96],
  ['creme yvette', 'creme_de_violette', 90],

  ['creme de cassis', 'creme_de_cassis', 100],
  ['giffard cassis', 'creme_de_cassis', 98],
  ['lejay cassis', 'creme_de_cassis', 98],
  ['blackcurrant liqueur', 'creme_de_cassis', 92],

  ['creme de cacao', 'creme_de_cacao', 100],
  ['tempus fugit cacao', 'creme_de_cacao', 98],
  ['giffard cacao', 'creme_de_cacao', 98],
  ['cacao liqueur', 'creme_de_cacao', 92],
  ['chocolate liqueur', 'creme_de_cacao', 84],

  ['dom benedictine', 'benedictine', 100],
  ['benedictine dom', 'benedictine', 100],
  ['benedictine', 'benedictine', 96],

  ['absinthe', 'absinthe', 96],
  ['st george absinthe', 'absinthe', 100],
  ['pernod absinthe', 'absinthe', 100],
  ['lucid absinthe', 'absinthe', 100],
  ['kubler absinthe', 'absinthe', 100],

  // Gin
  ['tanqueray', 'gin', 98],
  ['hendricks', 'gin', 98],
  ['beefeater', 'gin', 98],
  ['bombay sapphire', 'gin', 100],
  ['bombay', 'gin', 94],
  ['monkey 47', 'gin', 98],
  ['the botanist', 'gin', 98],
  ['botanist gin', 'gin', 98],
  ['plymouth gin', 'gin', 98],
  ['sipsmith', 'gin', 96],
  ['roku gin', 'gin', 98],
  ['aviation gin', 'gin', 98],
  ['fords gin', 'gin', 98],
  ['gordons gin', 'gin', 98],
  ['empress 1908', 'gin', 98],
  ['bar hill gin', 'gin', 96],
  ['barr hill', 'gin', 96],
  ['london dry gin', 'gin', 96],
  ['london dry', 'gin', 90],
  ['old tom gin', 'gin', 94],
  ['dry gin', 'gin', 92],
  ['gin', 'gin', 80],

  // Vodka
  ['titos', 'vodka', 98],
  ['grey goose', 'vodka', 98],
  ['belvedere', 'vodka', 96],
  ['ketel one', 'vodka', 98],
  ['absolut', 'vodka', 96],
  ['smirnoff', 'vodka', 96],
  ['stolichnaya', 'vodka', 98],
  ['stoli', 'vodka', 94],
  ['chopin vodka', 'vodka', 98],
  ['haku vodka', 'vodka', 98],
  ['ciroc', 'vodka', 94],
  ['sky vodka', 'vodka', 94],
  ['skyy', 'vodka', 94],
  ['vodka', 'vodka', 88],

  // Whiskey: Rye (put rye expressions before bourbon!)
  ['rittenhouse', 'rye_whiskey', 100],
  ['bulleit rye', 'rye_whiskey', 100],
  ['bulleit 95 rye', 'rye_whiskey', 100],
  ['sazerac rye', 'rye_whiskey', 100],
  ['whistlepig', 'rye_whiskey', 98],
  ['old overholt', 'rye_whiskey', 98],
  ['pikesville rye', 'rye_whiskey', 100],
  ['pikesville', 'rye_whiskey', 94],
  ['high west double rye', 'rye_whiskey', 100],
  ['michters rye', 'rye_whiskey', 100],
  ['michters us1 rye', 'rye_whiskey', 100],
  ['woodford reserve rye', 'rye_whiskey', 100],
  ['woodford rye', 'rye_whiskey', 100],
  ['knob creek rye', 'rye_whiskey', 100],
  ['wild turkey 101 rye', 'rye_whiskey', 100],
  ['wild turkey rye', 'rye_whiskey', 100],
  ['templeton rye', 'rye_whiskey', 100],
  ['straight rye whiskey', 'rye_whiskey', 98],
  ['rye whiskey', 'rye_whiskey', 96],
  ['rye whisky', 'rye_whiskey', 96],

  // Whiskey: Bourbon
  ['makers mark', 'bourbon', 100],
  ['buffalo trace', 'bourbon', 100],
  ['woodford reserve', 'bourbon', 96],
  ['woodford', 'bourbon', 88],
  ['bulleit bourbon', 'bourbon', 100],
  ['bulleit', 'bourbon', 86],
  ['wild turkey', 'bourbon', 94],
  ['four roses', 'bourbon', 98],
  ['knob creek', 'bourbon', 94],
  ['elijah craig', 'bourbon', 98],
  ['old forester', 'bourbon', 96],
  ['jim beam', 'bourbon', 96],
  ['evan williams', 'bourbon', 96],
  ['eagle rare', 'bourbon', 98],
  ['blantons', 'bourbon', 98],
  ['basil hayden', 'bourbon', 96],
  ['angels envy', 'bourbon', 94],
  ['michters bourbon', 'bourbon', 98],
  ['kentucky straight bourbon', 'bourbon', 98],
  ['straight bourbon', 'bourbon', 96],
  ['bourbon whiskey', 'bourbon', 96],
  ['bourbon', 'bourbon', 92],

  // Whiskey: Scotch
  ['johnnie walker', 'scotch', 98],
  ['monkey shoulder', 'scotch', 98],
  ['glenfiddich', 'scotch', 98],
  ['glenlivet', 'scotch', 98],
  ['macallan', 'scotch', 98],
  ['laphroaig', 'scotch', 98],
  ['lagavulin', 'scotch', 98],
  ['ardbeg', 'scotch', 98],
  ['talisker', 'scotch', 98],
  ['balvenie', 'scotch', 98],
  ['highland park', 'scotch', 96],
  ['dewars', 'scotch', 96],
  ['chivas regal', 'scotch', 98],
  ['famous grouse', 'scotch', 96],
  ['oban', 'scotch', 94],
  ['islay single malt', 'scotch', 98],
  ['single malt scotch', 'scotch', 98],
  ['blended scotch', 'scotch', 98],
  ['scotch whisky', 'scotch', 96],
  ['scotch', 'scotch', 92],

  // Whiskey: Irish
  ['jameson', 'irish_whiskey', 98],
  ['redbreast', 'irish_whiskey', 98],
  ['bushmills', 'irish_whiskey', 98],
  ['tullamore dew', 'irish_whiskey', 98],
  ['tullamore', 'irish_whiskey', 94],
  ['green spot', 'irish_whiskey', 96],
  ['yellow spot', 'irish_whiskey', 96],
  ['teeling', 'irish_whiskey', 94],
  ['powers irish', 'irish_whiskey', 98],
  ['irish whiskey', 'irish_whiskey', 96],

  // Rum (specific brand expressions first!)
  ['bacardi superior', 'white_rum', 100],
  ['bacardi carta blanca', 'white_rum', 100],
  ['bacardi silver', 'white_rum', 100],
  ['bacardi white', 'white_rum', 100],
  ['bacardi black', 'dark_rum', 100],
  ['bacardi carta negra', 'dark_rum', 100],
  ['bacardi ocho', 'aged_rum', 100],
  ['bacardi reserva ocho', 'aged_rum', 100],
  ['bacardi 8', 'aged_rum', 100],
  ['bacardi anejo', 'aged_rum', 98],
  ['bacardi gold', 'aged_rum', 96],
  ['bacardi', 'white_rum', 84],

  ['havana club 3', 'white_rum', 100],
  ['havana club blanco', 'white_rum', 100],
  ['havana club anejo 3', 'white_rum', 100],
  ['havana club 7', 'aged_rum', 100],
  ['havana club anejo 7', 'aged_rum', 100],
  ['havana club seleccion', 'aged_rum', 98],
  ['havana club', 'aged_rum', 84],

  ['plantation 3 stars', 'white_rum', 100],
  ['planteray 3 stars', 'white_rum', 100],
  ['plantation original dark', 'dark_rum', 100],
  ['planteray original dark', 'dark_rum', 100],
  ['plantation oftd', 'dark_rum', 100],
  ['planteray oftd', 'dark_rum', 100],
  ['plantation 5', 'aged_rum', 98],
  ['planteray 5', 'aged_rum', 98],
  ['plantation xo', 'aged_rum', 98],
  ['planteray xo', 'aged_rum', 98],
  ['plantation barbados', 'aged_rum', 96],
  ['plantation', 'aged_rum', 84],
  ['planteray', 'aged_rum', 84],

  ['appleton estate', 'aged_rum', 98],
  ['appleton', 'aged_rum', 92],
  ['mount gay', 'aged_rum', 96],
  ['el dorado', 'aged_rum', 96],
  ['diplomatico', 'aged_rum', 96],
  ['ron zacapa', 'aged_rum', 98],
  ['zacapa', 'aged_rum', 94],
  ['flor de cana 4 extra seco', 'white_rum', 100],
  ['flor de cana', 'aged_rum', 92],
  ['smith cross', 'aged_rum', 96],
  ['doorlys', 'aged_rum', 96],
  ['foursquare', 'aged_rum', 94],
  ['santa teresa 1796', 'aged_rum', 98],
  ['aged rum', 'aged_rum', 94],
  ['gold rum', 'aged_rum', 90],
  ['amber rum', 'aged_rum', 90],
  ['anejo rum', 'aged_rum', 92],

  ['goslings black seal', 'dark_rum', 100],
  ['goslings', 'dark_rum', 92],
  ['myerss rum', 'dark_rum', 100],
  ['myers rum', 'dark_rum', 100],
  ['myerss', 'dark_rum', 96],
  ['coruba', 'dark_rum', 98],
  ['kraken', 'dark_rum', 94],
  ['hamilton 86', 'dark_rum', 96],
  ['hamilton demerara', 'dark_rum', 96],
  ['blackstrap rum', 'dark_rum', 96],
  ['black rum', 'dark_rum', 94],
  ['dark rum', 'dark_rum', 94],

  ['probitas', 'white_rum', 96],
  ['don q cristal', 'white_rum', 98],
  ['wray nephew', 'white_rum', 94],
  ['real mccoy 3', 'white_rum', 98],
  ['white rum', 'white_rum', 94],
  ['silver rum', 'white_rum', 94],
  ['light rum', 'white_rum', 92],
  ['blanco rum', 'white_rum', 94],
  ['carta blanca', 'white_rum', 94],

  // Tequila & Mezcal
  ['blanco tequila', 'tequila_blanco', 98],
  ['tequila blanco', 'tequila_blanco', 98],
  ['silver tequila', 'tequila_blanco', 98],
  ['tequila silver', 'tequila_blanco', 98],
  ['plata tequila', 'tequila_blanco', 98],
  ['tequila plata', 'tequila_blanco', 98],
  ['patron silver', 'tequila_blanco', 100],
  ['casamigos blanco', 'tequila_blanco', 100],
  ['don julio blanco', 'tequila_blanco', 100],
  ['espolon blanco', 'tequila_blanco', 100],
  ['olmeca altos plata', 'tequila_blanco', 100],
  ['fortaleza blanco', 'tequila_blanco', 100],
  ['g4 blanco', 'tequila_blanco', 100],
  ['tequila ocho plata', 'tequila_blanco', 100],
  ['siete leguas blanco', 'tequila_blanco', 100],
  ['cimarron blanco', 'tequila_blanco', 100],
  ['el tesoro blanco', 'tequila_blanco', 100],

  ['reposado tequila', 'tequila_reposado', 98],
  ['tequila reposado', 'tequila_reposado', 98],
  ['anejo tequila', 'tequila_reposado', 92],
  ['tequila anejo', 'tequila_reposado', 92],
  ['patron reposado', 'tequila_reposado', 100],
  ['casamigos reposado', 'tequila_reposado', 100],
  ['don julio reposado', 'tequila_reposado', 100],
  ['espolon reposado', 'tequila_reposado', 100],
  ['olmeca altos reposado', 'tequila_reposado', 100],
  ['fortaleza reposado', 'tequila_reposado', 100],
  ['g4 reposado', 'tequila_reposado', 100],
  ['cimarron reposado', 'tequila_reposado', 100],
  ['el tesoro reposado', 'tequila_reposado', 100],
  ['herradura reposado', 'tequila_reposado', 100],
  ['jose cuervo reposado', 'tequila_reposado', 98],

  ['del maguey', 'mezcal', 98],
  ['banhez', 'mezcal', 96],
  ['ilegal mezcal', 'mezcal', 100],
  ['montelobos', 'mezcal', 98],
  ['sombra mezcal', 'mezcal', 100],
  ['bozal mezcal', 'mezcal', 100],
  ['mezcal vago', 'mezcal', 100],
  ['mezcal', 'mezcal', 94],
  ['espadin', 'mezcal', 84],

  // Cognac & Cachaça
  ['hennessy', 'cognac', 98],
  ['remy martin', 'cognac', 98],
  ['courvoisier', 'cognac', 98],
  ['martell', 'cognac', 96],
  ['hine cognac', 'cognac', 98],
  ['cognac', 'cognac', 94],

  ['leblon', 'cachaca', 98],
  ['avua', 'cachaca', 96],
  ['novo fogo', 'cachaca', 98],
  ['ypioca', 'cachaca', 98],
  ['pitu', 'cachaca', 94],
  ['velho barreiro', 'cachaca', 98],
  ['cachaca', 'cachaca', 96],

  // Mixers & Sparkling
  ['fever tree tonic', 'tonic_water', 100],
  ['schweppes tonic', 'tonic_water', 100],
  ['q tonic', 'tonic_water', 98],
  ['tonic water', 'tonic_water', 96],
  ['indian tonic', 'tonic_water', 94],

  ['fever tree ginger beer', 'ginger_beer', 100],
  ['goslings ginger beer', 'ginger_beer', 100],
  ['bundaberg ginger beer', 'ginger_beer', 100],
  ['reeds ginger beer', 'ginger_beer', 100],
  ['ginger beer', 'ginger_beer', 96],

  ['canada dry', 'ginger_ale', 96],
  ['schweppes ginger ale', 'ginger_ale', 100],
  ['vernors', 'ginger_ale', 96],
  ['ginger ale', 'ginger_ale', 96],

  ['club soda', 'club_soda', 96],
  ['soda water', 'club_soda', 94],
  ['topo chico', 'club_soda', 94],
  ['perrier', 'club_soda', 92],
  ['san pellegrino', 'club_soda', 92],
  ['seltzer', 'club_soda', 88],

  ['coca cola', 'cola', 98],
  ['mexican coke', 'cola', 98],
  ['pepsi', 'cola', 94],
  ['cola', 'cola', 86],

  ['la marca prosecco', 'prosecco', 100],
  ['mionetto prosecco', 'prosecco', 100],
  ['prosecco', 'prosecco', 96],
  ['champagne', 'prosecco', 84],
  ['cava', 'prosecco', 82],
  ['sparkling wine', 'prosecco', 82],

  ['lime juice', 'lime_juice', 96],
  ['lemon juice', 'lemon_juice', 96],
  ['orange juice', 'orange_juice', 96],
  ['grapefruit juice', 'grapefruit_juice', 96],
  ['pineapple juice', 'pineapple_juice', 96],
  ['cranberry juice', 'cranberry_juice', 96],
  ['espresso', 'espresso', 92],

  // Pantry & Syrups
  ['orgeat', 'orgeat', 98],
  ['almond syrup', 'orgeat', 92],
  ['grenadine', 'grenadine', 98],
  ['pomegranate syrup', 'grenadine', 90],
  ['demerara syrup', 'demerara_syrup', 98],
  ['rich demerara', 'demerara_syrup', 96],
  ['simple syrup', 'simple_syrup', 96],
  ['cane sugar syrup', 'simple_syrup', 92],
  ['honey syrup', 'honey_syrup', 96],
  ['agave syrup', 'agave_syrup', 96],
  ['agave nectar', 'agave_syrup', 96],
  ['coco lopez', 'coconut_cream', 100],
  ['cream of coconut', 'coconut_cream', 98],
  ['coconut cream', 'coconut_cream', 96],
  ['dirty sue', 'olive_brine', 98],
  ['olive brine', 'olive_brine', 98],
  ['olive juice', 'olive_brine', 94],
];

// Related catalog neighbors used to fill helpful runner-up alternatives when close
const RELATED_INGREDIENT_ALTERNATIVES = {
  bourbon: ['rye_whiskey', 'scotch', 'irish_whiskey'],
  rye_whiskey: ['bourbon', 'irish_whiskey', 'scotch'],
  scotch: ['irish_whiskey', 'bourbon', 'rye_whiskey'],
  irish_whiskey: ['scotch', 'bourbon', 'rye_whiskey'],
  white_rum: ['aged_rum', 'dark_rum', 'cachaca'],
  aged_rum: ['dark_rum', 'white_rum', 'cognac'],
  dark_rum: ['aged_rum', 'white_rum'],
  tequila_blanco: ['tequila_reposado', 'mezcal'],
  tequila_reposado: ['tequila_blanco', 'mezcal'],
  mezcal: ['tequila_blanco', 'tequila_reposado'],
  cointreau: ['dry_curacao'],
  dry_curacao: ['cointreau', 'cognac'],
  sweet_vermouth: ['dry_vermouth', 'lillet_blanc'],
  dry_vermouth: ['lillet_blanc', 'sweet_vermouth'],
  lillet_blanc: ['dry_vermouth', 'sweet_vermouth'],
  campari: ['aperol', 'amaro_montenegro'],
  aperol: ['campari', 'amaro_nonino'],
  amaro_nonino: ['amaro_montenegro', 'fernet_branca'],
  amaro_montenegro: ['amaro_nonino', 'fernet_branca'],
  fernet_branca: ['amaro_montenegro', 'amaro_nonino'],
  green_chartreuse: ['yellow_chartreuse', 'benedictine'],
  yellow_chartreuse: ['green_chartreuse', 'benedictine'],
  angostura_bitters: ['peychauds_bitters', 'orange_bitters'],
  orange_bitters: ['angostura_bitters', 'peychauds_bitters'],
  peychauds_bitters: ['angostura_bitters', 'orange_bitters'],
  ginger_beer: ['ginger_ale', 'club_soda'],
  ginger_ale: ['ginger_beer', 'club_soda'],
  simple_syrup: ['demerara_syrup', 'agave_syrup'],
  demerara_syrup: ['simple_syrup', 'honey_syrup'],
};

function matchesPhrase(haystack, phrase) {
  if (!haystack || !phrase) return false;
  if (haystack === phrase) return true;
  // Match on whole-word boundaries in normalized space-delimited strings
  return ` ${haystack} `.includes(` ${phrase} `);
}

/**
 * Deterministically maps a scanned bottle's raw match ID and label metadata
 * against the provided catalog (both built-in and custom ingredients), returning
 * the best matchedIngredientId and up to 3 alternativeIngredientIds.
 *
 * @param {{
 *   rawMatchId?: string | null,
 *   rawAlternativeIds?: string[],
 *   alternativeIngredientIds?: string[],
 *   brand?: string,
 *   productName?: string,
 *   style?: string,
 *   notes?: string,
 *   labelText?: string
 * }} candidate
 * @param {Array<{ id: string, name?: string, category?: string, isBottle?: boolean }>} [ingredients]
 * @returns {{ matchedIngredientId: string | null, alternativeIngredientIds: string[] }}
 */
export function matchCatalogIngredient(
  {
    rawMatchId = null,
    rawAlternativeIds,
    alternativeIngredientIds: inputAltIds,
    brand = '',
    productName = '',
    style = '',
    notes = '',
    labelText = '',
  } = {},
  ingredients = []
) {
  const validIngredients = (ingredients || []).filter((ing) => ing && ing.id);
  if (validIngredients.length === 0) {
    return { matchedIngredientId: null, alternativeIngredientIds: [] };
  }

  const ingredientById = new Map();
  const normalizedIdLookup = new Map();
  const normalizedNameLookup = new Map();

  for (const ing of validIngredients) {
    ingredientById.set(ing.id, ing);
    const normId = normalizeText(ing.id);
    if (normId) normalizedIdLookup.set(normId, ing.id);
    const normName = normalizeText(ing.name || '');
    if (normName) normalizedNameLookup.set(normName, ing.id);
  }

  const scores = new Map();
  const addScore = (id, score) => {
    if (!id || !ingredientById.has(id)) return;
    const prev = scores.get(id) || 0;
    if (score > prev) scores.set(id, score);
  };

  // 1. Direct & normalized rawMatchId check
  const trimmedRawId =
    typeof rawMatchId === 'string' ? rawMatchId.trim() : '';
  let exactRawMatchId = null;

  if (trimmedRawId) {
    if (ingredientById.has(trimmedRawId)) {
      exactRawMatchId = trimmedRawId;
      addScore(trimmedRawId, 110);
    } else {
      const normRaw = normalizeText(trimmedRawId);
      if (normalizedIdLookup.has(normRaw)) {
        exactRawMatchId = normalizedIdLookup.get(normRaw);
        addScore(exactRawMatchId, 108);
      } else if (normalizedNameLookup.has(normRaw)) {
        exactRawMatchId = normalizedNameLookup.get(normRaw);
        addScore(exactRawMatchId, 105);
      }
    }
  }

  // 2. Deterministic alias dictionary across brand, productName, style, labelText, rawMatchId, notes
  const primaryText = normalizeText([brand, productName, style].filter(Boolean).join(' '));
  const secondaryText = normalizeText([labelText, trimmedRawId, notes].filter(Boolean).join(' '));

  for (const [phrase, targetId, weight] of ALIAS_RULES) {
    if (!ingredientById.has(targetId)) continue;
    if (matchesPhrase(primaryText, phrase)) {
      addScore(targetId, weight);
    } else if (matchesPhrase(secondaryText, phrase)) {
      addScore(targetId, Math.max(40, weight - 15));
    }
  }

  // 2b. Non-adjacent token-combination rules for multi-word spirit/modifier styles
  const primaryWordSet = new Set(primaryText ? primaryText.split(' ') : []);
  const hasWord = (...words) => words.some((w) => primaryWordSet.has(w));

  if (hasWord('tequila')) {
    if (hasWord('blanco', 'silver', 'plata')) addScore('tequila_blanco', 96);
    if (hasWord('reposado', 'anejo')) addScore('tequila_reposado', 96);
  }
  if (hasWord('vermouth')) {
    if (hasWord('rouge', 'rosso', 'sweet', 'torino')) addScore('sweet_vermouth', 96);
    if (hasWord('dry')) addScore('dry_vermouth', 96);
  }
  if (hasWord('rum', 'rhum', 'ron')) {
    if (hasWord('white', 'silver', 'light', 'blanca', 'blanco', 'cristal')) {
      addScore('white_rum', 94);
    }
    if (hasWord('dark', 'black', 'blackstrap', 'negra')) {
      addScore('dark_rum', 94);
    }
    if (hasWord('aged', 'anejo', 'gold', 'amber', 'xo', 'vsop', 'vieux')) {
      addScore('aged_rum', 94);
    }
  }
  if (hasWord('chartreuse')) {
    if (hasWord('green', 'verte')) addScore('green_chartreuse', 100);
    if (hasWord('yellow', 'jaune')) addScore('yellow_chartreuse', 100);
  }
  if (hasWord('bitters') && hasWord('orange')) {
    addScore('orange_bitters', 96);
  }
  if (hasWord('rye') && hasWord('whiskey', 'whisky')) {
    addScore('rye_whiskey', 96);
  }
  if (hasWord('irish') && hasWord('whiskey', 'whisky')) {
    addScore('irish_whiskey', 96);
  }

  // 3. Normalized token / fuzzy matching across ALL ingredients (including custom ingredients!)
  const primaryTokens = new Set(tokenize([brand, productName, style].filter(Boolean).join(' ')));
  const allTokens = new Set([
    ...primaryTokens,
    ...tokenize([labelText, trimmedRawId].filter(Boolean).join(' ')),
  ]);

  for (const ing of validIngredients) {
    const ingNormName = normalizeText(ing.name || '');
    const ingNormId = normalizeText(ing.id.replace(/^custom_/, ''));

    // Exact phrase containment of an ingredient's name (great for custom ingredients!)
    if (ingNormName.length >= 3 && matchesPhrase(primaryText, ingNormName)) {
      addScore(ing.id, 98);
      continue;
    }
    if (ingNormId.length >= 3 && matchesPhrase(primaryText, ingNormId)) {
      addScore(ing.id, 94);
      continue;
    }

    const ingTokens = Array.from(
      new Set([...tokenize(ing.name || ''), ...tokenize(ing.id.replace(/^custom_/, ''))])
    );
    if (ingTokens.length === 0) continue;

    let primaryHits = 0;
    let totalHits = 0;
    let specificHits = 0;
    for (const tok of ingTokens) {
      if (primaryTokens.has(tok)) {
        primaryHits += 1;
        totalHits += 1;
        if (!GENERIC_DESCRIPTOR_TOKENS.has(tok)) specificHits += 1;
      } else if (allTokens.has(tok)) {
        totalHits += 1;
        if (!GENERIC_DESCRIPTOR_TOKENS.has(tok)) specificHits += 1;
      }
    }

    if (totalHits === 0) continue;

    const coverage = totalHits / ingTokens.length;
    const primaryCoverage = primaryHits / ingTokens.length;

    if (ingTokens.length === 1) {
      // Single-token ingredient (e.g. "gin", "vodka", "campari", "mezcal", "cognac")
      if (primaryHits === 1) {
        addScore(ing.id, 86);
      } else if (totalHits === 1) {
        addScore(ing.id, 66);
      }
    } else if (primaryCoverage === 1) {
      addScore(ing.id, 93);
    } else if (coverage === 1) {
      addScore(ing.id, 84);
    } else if (primaryHits >= 2 && specificHits >= 1) {
      addScore(ing.id, 78 + Math.round(coverage * 10));
    } else if (primaryHits === 1 && primaryCoverage >= 0.5 && specificHits >= 1) {
      // Partial overlap on a specific noun (e.g. "vermouth" or "rum" or "tequila")
      addScore(ing.id, 55);
    } else if (totalHits >= 1 && coverage >= 0.5 && specificHits >= 1) {
      addScore(ing.id, 45);
    }
  }

  // 4. Rank candidates
  const ranked = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);

  // Require >= 70 for an automatic primary match so unrelated niche bottles stay null
  // (allowing users to create a custom ingredient instead of a wrong forced match).
  const PRIMARY_MATCH_THRESHOLD = 70;
  let matchedIngredientId = null;

  if (ranked.length > 0 && ranked[0][1] >= PRIMARY_MATCH_THRESHOLD) {
    matchedIngredientId = ranked[0][0];
  } else if (exactRawMatchId) {
    matchedIngredientId = exactRawMatchId;
  }

  // 5. Collect up to 3 distinct valid alternativeIngredientIds
  const alternatives = [];
  const pushAlt = (id) => {
    if (!id || id === matchedIngredientId) return;
    if (!ingredientById.has(id)) return;
    if (alternatives.includes(id)) return;
    if (alternatives.length < 3) {
      alternatives.push(id);
    }
  };

  // First, honor valid runner-ups passed in from Gemini
  const providedAlts = Array.isArray(rawAlternativeIds)
    ? rawAlternativeIds
    : Array.isArray(inputAltIds)
      ? inputAltIds
      : [];
  for (const rawAlt of providedAlts) {
    if (typeof rawAlt !== 'string') continue;
    const trimmed = rawAlt.trim();
    if (ingredientById.has(trimmed)) {
      pushAlt(trimmed);
    } else {
      const norm = normalizeText(trimmed);
      if (normalizedIdLookup.has(norm)) pushAlt(normalizedIdLookup.get(norm));
      else if (normalizedNameLookup.has(norm)) pushAlt(normalizedNameLookup.get(norm));
    }
  }

  // Next, include strong scored runner-ups
  for (const [id, score] of ranked) {
    if (score >= 45) {
      pushAlt(id);
    }
  }

  // Finally, fill from curated related neighbors of the primary match (if any)
  if (matchedIngredientId && RELATED_INGREDIENT_ALTERNATIVES[matchedIngredientId]) {
    for (const neighborId of RELATED_INGREDIENT_ALTERNATIVES[matchedIngredientId]) {
      pushAlt(neighborId);
    }
  }

  return {
    matchedIngredientId,
    alternativeIngredientIds: alternatives,
  };
}

// ---------------------------------------------------------------------------
// Prompt, System Instruction, and Strict Response Schema
// ---------------------------------------------------------------------------

const SYSTEM_INSTRUCTION = [
  'You are an expert sommelier, master bartender, and optical bottle-label analyst.',
  'Inspect the provided image carefully, read all visible front-label text accurately, and identify every distinct liquor, liqueur, vermouth, bitters, mixer, or bar syrup bottle clearly visible (0 to 8 bottles, ordered left to right).',
  'Rules:',
  '- Prioritize reading actual label text over guessing. Record key visible label words in "labelText".',
  '- Map each bottle to the single best catalog ID in "matchedIngredientId" using the provided ingredient catalog, or null if no catalog entry is an accurate fit. NEVER invent an ID that is not in the catalog.',
  '- Provide up to 3 plausible alternative catalog IDs in "alternativeIngredientIds" (excluding matchedIngredientId) when a bottle could fit closely related categories (e.g. aged_rum vs dark_rum, cointreau vs dry_curacao).',
  '- If no bottle is visible or the image is too blurry, dark, cropped, or glared to identify any bottle reliably, return "bottles": [], set "imageQuality": "poor", and give a brief actionable "retakeHint".',
  '- Ignore tiny unreadable background bottles.',
  '- Return strictly valid JSON matching the required schema.',
].join('\n');

const BOTTLE_SCAN_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    imageQuality: {
      type: 'STRING',
      enum: ['good', 'fair', 'poor'],
    },
    retakeHint: {
      type: 'STRING',
    },
    bottles: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          brand: { type: 'STRING' },
          productName: { type: 'STRING' },
          style: { type: 'STRING' },
          matchedIngredientId: { type: 'STRING', nullable: true },
          alternativeIngredientIds: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          suggestedCategory: {
            type: 'STRING',
            enum: ['spirit', 'modifier', 'mixer', 'pantry'],
          },
          isBottle: { type: 'BOOLEAN' },
          abv: { type: 'STRING' },
          volume: { type: 'STRING' },
          tastingNotes: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          labelText: { type: 'STRING' },
          confidence: {
            type: 'STRING',
            enum: ['high', 'medium', 'low'],
          },
          notes: { type: 'STRING' },
        },
        required: [
          'brand',
          'productName',
          'style',
          'matchedIngredientId',
          'alternativeIngredientIds',
          'suggestedCategory',
          'isBottle',
          'abv',
          'volume',
          'tastingNotes',
          'labelText',
          'confidence',
          'notes',
        ],
      },
    },
  },
  required: ['imageQuality', 'retakeHint', 'bottles'],
};

/**
 * Builds a structured Gemini Vision prompt with category-grouped catalog IDs
 * and clear spirits/liqueurs/vermouth/amaro/rum/tequila/whiskey mapping rules.
 *
 * @param {Array<{ id: string, name: string, category: string }>} [ingredients]
 * @returns {string}
 */
export function buildBottleScanPrompt(ingredients = []) {
  const groups = {
    spirit: [],
    modifier: [],
    mixer: [],
    pantry: [],
  };

  for (const ing of ingredients || []) {
    if (!ing || !ing.id || !ing.name) continue;
    const cat = VALID_CATEGORIES.has(ing.category) ? ing.category : 'spirit';
    groups[cat].push(`${ing.id} (${ing.name})`);
  }

  const formatGroup = (label, list) =>
    list.length > 0 ? `- ${label}: ${list.join(', ')}` : `- ${label}: (none)`;

  return [
    'Identify all clearly visible bar bottles (0 to 8, left to right) in this photo and map each to the ingredient catalog below.',
    '',
    'Brand & Style Mapping Rules:',
    '- Gin (Tanqueray, Hendrick\'s, Beefeater, Bombay, Plymouth, Monkey 47, Roku, London Dry, Old Tom) -> gin',
    '- Whiskey: Bourbon (Maker\'s Mark, Buffalo Trace, Woodford, Wild Turkey, Bulleit Bourbon) -> bourbon; Rye (Rittenhouse, Bulleit Rye, Sazerac Rye, WhistlePig) -> rye_whiskey; Scotch (Single Malt / Blended Scotch) -> scotch; Irish (Jameson, Redbreast, Bushmills) -> irish_whiskey',
    '- Rum: Clear/Silver/Carta Blanca (Bacardi Superior, Plantation 3 Stars, Havana Club 3) -> white_rum; Gold/Amber/Aged (Appleton Estate, Mount Gay, El Dorado, Diplomatico, Havana Club 7, Plantation 5/XO) -> aged_rum; Dark/Black/Blackstrap (Goslings, Myers\'s, Coruba, Kraken) -> dark_rum',
    '- Agave: Blanco/Silver/Plata tequila -> tequila_blanco; Reposado/Añejo tequila -> tequila_reposado; Mezcal (Del Maguey, Banhez, Espadín) -> mezcal',
    '- Vermouth & Aromatized Wine: Sweet/Rosso/Torino (Carpano Antica, Cocchi Torino, Dolin Rouge, Punt e Mes, Martini Rosso) -> sweet_vermouth; Dry/Extra Dry (Dolin Dry, Noilly Prat, Martini Extra Dry) -> dry_vermouth; Lillet Blanc / Cocchi Americano -> lillet_blanc',
    '- Orange Liqueurs: Cointreau / Triple Sec / Combier -> cointreau; Pierre Ferrand Dry Curaçao / cognac-based Curaçao / Grand Marnier -> dry_curacao',
    '- Liqueurs, Amari & Bitters: Luxardo Maraschino -> maraschino_liqueur; Disaronno -> amaretto; Kahlúa / Mr Black -> coffee_liqueur; St-Germain -> st_germain; Campari -> campari; Aperol -> aperol; Fernet-Branca -> fernet_branca; Amaro Nonino -> amaro_nonino; Amaro Montenegro -> amaro_montenegro; Green/Yellow Chartreuse -> green_chartreuse / yellow_chartreuse; Angostura Aromatic -> angostura_bitters; Angostura/Regan\'s Orange -> orange_bitters; Peychaud\'s -> peychauds_bitters',
    '- If a bottle is a distinct spirit/liqueur not represented in the catalog (e.g. Pisco, Sake, Midori, Cynar, Malört), set matchedIngredientId to null.',
    '',
    'Field Guidance:',
    '- "imageQuality": "good" (sharp, clear label), "fair" (readable with minor blur/glare/angle), or "poor" (unreadable or no bottle).',
    '- "retakeHint": "" if imageQuality is "good" and bottles were found; otherwise one concise tip to improve the photo.',
    '- "style": specific spirit/liqueur style (e.g. "London Dry Gin", "Sweet Vermouth", "Kentucky Straight Bourbon").',
    '- "abv" & "volume": read from label (e.g. "47.3%", "750 ml"), or "" if not visible.',
    '- "tastingNotes": 2-5 concise lowercase descriptors.',
    '- "labelText": key visible text transcribed from the front label.',
    '- "notes": one short helpful sentence.',
    '',
    'Ingredient Catalog (use ONLY these exact IDs or null):',
    formatGroup('spirit', groups.spirit),
    formatGroup('modifier', groups.modifier),
    formatGroup('mixer', groups.mixer),
    formatGroup('pantry', groups.pantry),
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Response Parsing & Normalization
// ---------------------------------------------------------------------------

function stripMarkdownFences(text) {
  let cleaned = text.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  return cleaned;
}

function extractJsonText(rawText) {
  const cleaned = stripMarkdownFences(rawText);
  if (
    (cleaned.startsWith('{') && cleaned.endsWith('}')) ||
    (cleaned.startsWith('[') && cleaned.endsWith(']'))
  ) {
    return cleaned;
  }
  const firstObj = cleaned.indexOf('{');
  const lastObj = cleaned.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    return cleaned.slice(firstObj, lastObj + 1);
  }
  return cleaned;
}

function normalizeBottleObject(rawBottle, ingredients, ingredientById) {
  if (!rawBottle || typeof rawBottle !== 'object' || Array.isArray(rawBottle)) {
    return null;
  }

  const brand = typeof rawBottle.brand === 'string' ? rawBottle.brand.trim() : '';
  const productName =
    typeof rawBottle.productName === 'string' ? rawBottle.productName.trim() : '';
  const style = typeof rawBottle.style === 'string' ? rawBottle.style.trim() : '';
  const labelText =
    typeof rawBottle.labelText === 'string' ? rawBottle.labelText.trim() : '';
  const notes = typeof rawBottle.notes === 'string' ? rawBottle.notes.trim() : '';

  const rawMatchId =
    typeof rawBottle.matchedIngredientId === 'string'
      ? rawBottle.matchedIngredientId.trim()
      : null;

  const rawAlternativeIds = Array.isArray(rawBottle.alternativeIngredientIds)
    ? rawBottle.alternativeIngredientIds
    : [];

  // Skip completely empty placeholder items
  if (!brand && !productName && !style && !labelText && !rawMatchId) {
    return null;
  }

  const { matchedIngredientId, alternativeIngredientIds } = matchCatalogIngredient(
    {
      rawMatchId,
      rawAlternativeIds,
      brand,
      productName,
      style,
      notes,
      labelText,
    },
    ingredients
  );

  const matchedIngredient = matchedIngredientId
    ? ingredientById.get(matchedIngredientId) || null
    : null;

  const rawCategory =
    typeof rawBottle.suggestedCategory === 'string'
      ? rawBottle.suggestedCategory.trim().toLowerCase()
      : '';
  const suggestedCategory = VALID_CATEGORIES.has(rawCategory)
    ? rawCategory
    : matchedIngredient && VALID_CATEGORIES.has(matchedIngredient.category)
      ? matchedIngredient.category
      : 'spirit';

  const isBottle =
    typeof rawBottle.isBottle === 'boolean'
      ? rawBottle.isBottle
      : matchedIngredient && typeof matchedIngredient.isBottle === 'boolean'
        ? matchedIngredient.isBottle
        : suggestedCategory === 'spirit' || suggestedCategory === 'modifier';

  let abv = '';
  if (typeof rawBottle.abv === 'string') {
    abv = rawBottle.abv.trim();
  } else if (typeof rawBottle.abv === 'number' && Number.isFinite(rawBottle.abv)) {
    abv = `${rawBottle.abv}%`;
  }

  const volume = typeof rawBottle.volume === 'string' ? rawBottle.volume.trim() : '';

  const tastingNotes = Array.isArray(rawBottle.tastingNotes)
    ? Array.from(
        new Set(
          rawBottle.tastingNotes
            .filter((n) => typeof n === 'string')
            .map((n) => n.trim().toLowerCase())
            .filter(Boolean)
        )
      ).slice(0, 8)
    : [];

  const rawConfidence =
    typeof rawBottle.confidence === 'string'
      ? rawBottle.confidence.trim().toLowerCase()
      : '';
  const confidence = VALID_CONFIDENCE.has(rawConfidence) ? rawConfidence : 'medium';

  return {
    brand,
    productName,
    style,
    matchedIngredientId,
    alternativeIngredientIds,
    suggestedCategory,
    isBottle,
    abv,
    volume,
    tastingNotes,
    labelText,
    confidence,
    notes,
  };
}

/**
 * Parses and sanitizes the JSON text returned by Gemini Vision.
 * Supports the multi-bottle `{ imageQuality, retakeHint, bottles }` envelope
 * as well as graceful fallback for legacy single-bottle objects or arrays.
 *
 * @param {string} rawText
 * @param {Array<{ id: string, name?: string, category?: string, isBottle?: boolean }>} [ingredients]
 * @returns {{
 *   imageQuality: 'good' | 'fair' | 'poor',
 *   retakeHint: string,
 *   bottles: Array<{
 *     brand: string,
 *     productName: string,
 *     style: string,
 *     matchedIngredientId: string | null,
 *     alternativeIngredientIds: string[],
 *     suggestedCategory: 'spirit' | 'modifier' | 'mixer' | 'pantry',
 *     isBottle: boolean,
 *     abv: string,
 *     volume: string,
 *     tastingNotes: string[],
 *     labelText: string,
 *     confidence: 'high' | 'medium' | 'low',
 *     notes: string
 *   }>
 * }}
 */
export function parseGeminiBottleResponse(rawText, ingredients = []) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Gemini returned an empty response. Please try scanning again.');
  }

  const cleaned = extractJsonText(rawText);
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Could not parse Gemini response as JSON: ${err.message}`);
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid Gemini response format: expected a JSON object.');
  }

  const ingredientById = new Map();
  for (const ing of ingredients || []) {
    if (ing && ing.id) {
      ingredientById.set(ing.id, ing);
    }
  }

  let rawBottles;
  let rawQuality = '';
  let retakeHint = '';

  if (Array.isArray(parsed)) {
    rawBottles = parsed;
    rawQuality = parsed.length > 0 ? 'good' : 'poor';
  } else if (Array.isArray(parsed.bottles)) {
    rawBottles = parsed.bottles;
    rawQuality =
      typeof parsed.imageQuality === 'string'
        ? parsed.imageQuality.trim().toLowerCase()
        : '';
    retakeHint =
      typeof parsed.retakeHint === 'string' ? parsed.retakeHint.trim() : '';
  } else {
    // Gracefully normalize a legacy single-bottle object
    rawBottles = [parsed];
    rawQuality =
      typeof parsed.imageQuality === 'string'
        ? parsed.imageQuality.trim().toLowerCase()
        : '';
    retakeHint =
      typeof parsed.retakeHint === 'string' ? parsed.retakeHint.trim() : '';
  }

  const bottles = [];
  for (const item of rawBottles.slice(0, MAX_BOTTLES_PER_SCAN)) {
    const normalized = normalizeBottleObject(item, ingredients, ingredientById);
    if (normalized) {
      bottles.push(normalized);
    }
  }

  let imageQuality = VALID_IMAGE_QUALITY.has(rawQuality)
    ? rawQuality
    : bottles.length > 0
      ? 'good'
      : 'poor';

  if (bottles.length === 0 && imageQuality === 'good') {
    imageQuality = 'poor';
  }

  if (!retakeHint) {
    if (bottles.length === 0) {
      retakeHint =
        'No bottle label could be read clearly. Frame the front label straight-on in good lighting and try again.';
    } else if (imageQuality === 'poor') {
      retakeHint =
        'Image quality is low — move closer to the label and reduce glare for better accuracy.';
    }
  }

  return {
    imageQuality,
    retakeHint,
    bottles,
  };
}

// ---------------------------------------------------------------------------
// Main Gemini Vision API Call
// ---------------------------------------------------------------------------

async function executeGenerateContentRequest({
  model,
  resolvedKey,
  requestBody,
  signal,
  timeoutMs,
  fetchImpl,
}) {
  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
  return fetchWithTimeoutAndSignal(
    fetchImpl,
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': resolvedKey,
      },
      body: JSON.stringify(requestBody),
    },
    { signal, timeoutMs }
  );
}

/**
 * Scans a base64-encoded bottle image using the Gemini Vision API.
 * Supports single or multi-bottle shelf photos, strict responseSchema,
 * thinking-part filtering, x-goog-api-key header auth, AbortSignal + timeout,
 * and automatic 404 model fallback.
 *
 * @param {{
 *   base64Data: string,
 *   mimeType?: string,
 *   ingredients?: Array<object>,
 *   apiKey?: string,
 *   model?: string,
 *   signal?: AbortSignal,
 *   timeoutMs?: number,
 *   fetchImpl?: typeof fetch
 * }} [params]
 */
export async function scanBottleWithGemini({
  base64Data,
  mimeType = 'image/jpeg',
  ingredients = [],
  apiKey,
  model,
  signal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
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

  let activeModel =
    typeof model === 'string' && model.trim() ? model.trim() : getGeminiModel();

  const requestBody = {
    systemInstruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        role: 'user',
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
      temperature: 0.15,
      responseMimeType: 'application/json',
      responseSchema: BOTTLE_SCAN_RESPONSE_SCHEMA,
    },
  };

  const start = Date.now();
  let response = await executeGenerateContentRequest({
    model: activeModel,
    resolvedKey,
    requestBody,
    signal,
    timeoutMs,
    fetchImpl,
  });

  // Automatic single retry on 404 (deprecated or unavailable model)
  if (response.status === 404) {
    const fallbackModel = getFallbackModel(activeModel);
    if (fallbackModel !== activeModel) {
      activeModel = fallbackModel;
      response = await executeGenerateContentRequest({
        model: activeModel,
        resolvedKey,
        requestBody,
        signal,
        timeoutMs,
        fetchImpl,
      });
    }
  }

  const latencyMs = Math.max(0, Date.now() - start);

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
    if (response.status === 404) {
      throw new Error(
        apiMessage
          ? `Gemini model "${activeModel}" is unavailable (404): ${apiMessage}`
          : `Gemini model "${activeModel}" was not found (404). Please select a different model in settings.`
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

  // Filter out thinking parts (p.thought === true) so reasoning tokens never break JSON parsing
  const rawText = parts
    .filter((p) => p && p.thought !== true && typeof p.text === 'string')
    .map((p) => p.text)
    .filter(Boolean)
    .join('\n');

  if (!rawText) {
    throw new Error('Gemini API returned no text content for this image.');
  }

  const parsed = parseGeminiBottleResponse(rawText, ingredients);

  return {
    ...parsed,
    modelUsed: activeModel,
    latencyMs,
  };
}

// ---------------------------------------------------------------------------
// Demo / Mock Scanner
// ---------------------------------------------------------------------------

const MOCK_SCAN_SCENARIOS = [
  {
    imageQuality: 'good',
    retakeHint: '',
    bottles: [
      {
        brand: "Hendrick's",
        productName: "Hendrick's Gin",
        style: 'Scottish Botanical Gin',
        matchedIngredientId: 'gin',
        alternativeIngredientIds: [],
        suggestedCategory: 'spirit',
        isBottle: true,
        abv: '44%',
        volume: '750 ml',
        tastingNotes: ['juniper', 'cucumber', 'rose', 'floral'],
        labelText: "HENDRICK'S GIN · DISTILLED AND BOTTLED IN SCOTLAND · 44% ALC./VOL.",
        confidence: 'high',
        notes: 'Scottish botanical gin infused with cucumber and rose petals.',
      },
    ],
  },
  {
    imageQuality: 'good',
    retakeHint: '',
    bottles: [
      {
        brand: 'Campari',
        productName: 'Campari Bitter Aperitivo',
        style: 'Italian Bitter Aperitivo',
        matchedIngredientId: 'campari',
        alternativeIngredientIds: ['aperol'],
        suggestedCategory: 'modifier',
        isBottle: true,
        abv: '24%',
        volume: '750 ml',
        tastingNotes: ['bitter', 'orange peel', 'herbal', 'spiced'],
        labelText: 'CAMPARI · MILANO · BITTER APERITIVO · 24% ALC./VOL.',
        confidence: 'high',
        notes: 'Classic crimson Italian bitter aperitif essential for Negronis and Spritzes.',
      },
      {
        brand: 'Carpano',
        productName: 'Carpano Antica Formula',
        style: 'Sweet Vermouth di Torino',
        matchedIngredientId: 'sweet_vermouth',
        alternativeIngredientIds: ['dry_vermouth'],
        suggestedCategory: 'modifier',
        isBottle: true,
        abv: '16.5%',
        volume: '1 L',
        tastingNotes: ['vanilla', 'dried fruit', 'wormwood', 'baking spice'],
        labelText: 'CARPANO · ANTICA FORMULA · VERMOUTH · 16.5% ALC./VOL.',
        confidence: 'high',
        notes: 'Rich vanilla-forward Italian sweet vermouth ideal for Manhattans and Negronis.',
      },
    ],
  },
  {
    imageQuality: 'good',
    retakeHint: '',
    bottles: [
      {
        brand: "Maker's Mark",
        productName: "Maker's Mark Kentucky Straight Bourbon",
        style: 'Kentucky Straight Bourbon Whisky',
        matchedIngredientId: 'bourbon',
        alternativeIngredientIds: ['rye_whiskey'],
        suggestedCategory: 'spirit',
        isBottle: true,
        abv: '45%',
        volume: '750 ml',
        tastingNotes: ['caramel', 'vanilla', 'oak', 'warm spice'],
        labelText: "MAKER'S MARK · KENTUCKY STRAIGHT BOURBON WHISKY · 45% ALC./VOL.",
        confidence: 'high',
        notes: 'Wheated Kentucky bourbon with a soft, sweet finish.',
      },
    ],
  },
  {
    imageQuality: 'good',
    retakeHint: '',
    bottles: [
      {
        brand: 'Cointreau',
        productName: 'Cointreau Orange Liqueur',
        style: 'Triple Sec Orange Liqueur',
        matchedIngredientId: 'cointreau',
        alternativeIngredientIds: ['dry_curacao'],
        suggestedCategory: 'modifier',
        isBottle: true,
        abv: '40%',
        volume: '750 ml',
        tastingNotes: ['sweet orange', 'bitter orange', 'citrus', 'crisp'],
        labelText: 'COINTREAU · LIQUEUR · ANGERS FRANCE · 40% ALC./VOL.',
        confidence: 'high',
        notes: 'French triple sec crafted from sweet and bitter orange peels.',
      },
    ],
  },
];

let mockScanCursor = 0;

/**
 * Async demo helper (~350ms) that cycles through realistic single- and multi-bottle
 * sample scans so users can test the full scan & review flow before configuring an API key.
 *
 * @param {Array<{ id: string }>} [ingredients]
 */
export async function runMockBottleScan(ingredients = []) {
  const start = Date.now();
  await new Promise((resolve) => setTimeout(resolve, 350));

  const scenario = MOCK_SCAN_SCENARIOS[mockScanCursor % MOCK_SCAN_SCENARIOS.length];
  mockScanCursor += 1;

  const validIds = new Set((ingredients || []).map((i) => i && i.id).filter(Boolean));
  const hasCatalog = validIds.size > 0;

  const bottles = scenario.bottles.map((sample) => {
    const matchedIngredientId = !hasCatalog
      ? sample.matchedIngredientId
      : validIds.has(sample.matchedIngredientId)
        ? sample.matchedIngredientId
        : null;

    const alternativeIngredientIds = (!hasCatalog
      ? sample.alternativeIngredientIds
      : sample.alternativeIngredientIds.filter((id) => validIds.has(id))
    )
      .filter((id) => id !== matchedIngredientId)
      .slice(0, 3);

    return {
      ...sample,
      matchedIngredientId,
      alternativeIngredientIds,
      tastingNotes: [...sample.tastingNotes],
    };
  });

  return {
    imageQuality: scenario.imageQuality,
    retakeHint: scenario.retakeHint,
    modelUsed: 'demo-mode',
    latencyMs: Math.max(1, Date.now() - start),
    bottles,
  };
}
