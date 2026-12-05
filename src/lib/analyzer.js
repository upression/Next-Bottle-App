export const STARTER_PRESETS = [
  {
    id: 'empty',
    name: 'Empty Bar',
    description: 'Start from scratch and see the highest-impact bottles to buy first.',
    ingredients: [],
  },
  {
    id: 'starter',
    name: 'Starter Bar',
    description: 'Essential spirits, citrus, simple syrup, soda, and bitters for classic drinks.',
    ingredients: [
      'gin',
      'vodka',
      'bourbon',
      'lime_juice',
      'lemon_juice',
      'simple_syrup',
      'club_soda',
      'angostura_bitters',
    ],
  },
  {
    id: 'italian-aperitivo',
    name: 'Italian Aperitivo',
    description: 'Bitter, bubbly, and vermouth-driven classics like the Negroni and Spritz.',
    ingredients: [
      'gin',
      'campari',
      'sweet_vermouth',
      'aperol',
      'prosecco',
      'club_soda',
    ],
  },
  {
    id: 'tiki-tropical',
    name: 'Tiki & Tropical',
    description: 'Rum-forward island favorites with citrus, pineapple, orgeat, and orange liqueur.',
    ingredients: [
      'white_rum',
      'dark_rum',
      'lime_juice',
      'pineapple_juice',
      'simple_syrup',
      'orgeat',
      'cointreau',
    ],
  },
];

const PANTRY_EXTRA_IDS = ['lime_juice', 'lemon_juice', 'club_soda'];

/**
 * Analyze a user's owned bar against the cocktail and ingredient catalog.
 *
 * @param {Iterable<string>} ownedIds
 * @param {Array<object>} cocktails
 * @param {Array<object>} ingredients
 * @param {{ bottlesOnly?: boolean, assumePantry?: boolean }} [options]
 * @returns {{
 *   canMake: Array<object>,
 *   nextBottles: Array<{ ingredient: object, unlockCount: number, unlockedCocktails: Array<object> }>,
 *   twoBottleCombos: Array<{ ingredients: [object, object], unlockCount: number, unlockedCocktails: Array<object> }>
 * }}
 */
export function analyzeBar(
  ownedIds,
  cocktails,
  ingredients,
  options = { bottlesOnly: false, assumePantry: false }
) {
  const { bottlesOnly = false, assumePantry = false } = options || {};

  const ingredientById = new Map();
  for (const ing of ingredients || []) {
    if (ing && ing.id) {
      ingredientById.set(ing.id, ing);
    }
  }

  const effectiveOwned = new Set(ownedIds || []);
  if (assumePantry) {
    for (const ing of ingredients || []) {
      if (ing && ing.category === 'pantry') {
        effectiveOwned.add(ing.id);
      }
    }
    for (const extraId of PANTRY_EXTRA_IDS) {
      if (ingredientById.has(extraId)) {
        effectiveOwned.add(extraId);
      }
    }
  }

  const canMake = [];
  const nextBottleMap = new Map(); // ingredientId -> Array<cocktail>
  const comboMap = new Map(); // "idA|idB" -> { ids: [idA, idB], cocktails: Array<cocktail> }

  for (const cocktail of cocktails || []) {
    const slots = cocktail.ingredients || [];
    const missingSet = new Set();

    for (const slot of slots) {
      const hasPrimary = effectiveOwned.has(slot.id);
      const hasAlternative =
        Array.isArray(slot.alternatives) &&
        slot.alternatives.some((altId) => effectiveOwned.has(altId));

      if (!hasPrimary && !hasAlternative) {
        missingSet.add(slot.id);
      }
    }

    const missingIds = Array.from(missingSet);

    if (missingIds.length === 0) {
      canMake.push(cocktail);
    } else if (missingIds.length === 1) {
      const missingId = missingIds[0];
      const ing = ingredientById.get(missingId);
      if (!ing) continue;
      if (bottlesOnly && !ing.isBottle) continue;

      if (!nextBottleMap.has(missingId)) {
        nextBottleMap.set(missingId, []);
      }
      nextBottleMap.get(missingId).push(cocktail);
    } else if (missingIds.length === 2) {
      const [rawA, rawB] = missingIds;
      const ingA = ingredientById.get(rawA);
      const ingB = ingredientById.get(rawB);
      if (!ingA || !ingB) continue;
      if (bottlesOnly && (!ingA.isBottle || !ingB.isBottle)) continue;

      const sortedIds = rawA < rawB ? [rawA, rawB] : [rawB, rawA];
      const key = `${sortedIds[0]}|${sortedIds[1]}`;
      if (!comboMap.has(key)) {
        comboMap.set(key, { ids: sortedIds, cocktails: [] });
      }
      comboMap.get(key).cocktails.push(cocktail);
    }
  }

  canMake.sort((a, b) => a.name.localeCompare(b.name));

  const nextBottles = Array.from(nextBottleMap.entries())
    .map(([id, unlockedCocktails]) => {
      unlockedCocktails.sort((a, b) => a.name.localeCompare(b.name));
      return {
        ingredient: ingredientById.get(id),
        unlockCount: unlockedCocktails.length,
        unlockedCocktails,
      };
    })
    .sort((a, b) => {
      if (b.unlockCount !== a.unlockCount) {
        return b.unlockCount - a.unlockCount;
      }
      return a.ingredient.name.localeCompare(b.ingredient.name);
    });

  const twoBottleCombos = Array.from(comboMap.values())
    .map(({ ids, cocktails: unlockedCocktails }) => {
      unlockedCocktails.sort((a, b) => a.name.localeCompare(b.name));
      const pair = [ingredientById.get(ids[0]), ingredientById.get(ids[1])].sort(
        (a, b) => a.name.localeCompare(b.name)
      );
      return {
        ingredients: pair,
        unlockCount: unlockedCocktails.length,
        unlockedCocktails,
      };
    })
    .sort((a, b) => {
      if (b.unlockCount !== a.unlockCount) {
        return b.unlockCount - a.unlockCount;
      }
      const nameA = `${a.ingredients[0].name} + ${a.ingredients[1].name}`;
      const nameB = `${b.ingredients[0].name} + ${b.ingredients[1].name}`;
      return nameA.localeCompare(nameB);
    })
    .slice(0, 6);

  return { canMake, nextBottles, twoBottleCombos };
}
