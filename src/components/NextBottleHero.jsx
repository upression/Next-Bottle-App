import { useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Layers,
  Plus,
  Sparkles,
  Wine,
} from 'lucide-react';

const CATEGORY_LABELS = {
  spirit: 'Base Spirit',
  modifier: 'Liqueur / Modifier',
  mixer: 'Mixer / Juice',
  pantry: 'Pantry / Syrup',
};

export default function NextBottleHero({
  topRecommendation,
  twoBottleCombos,
  ownedCount,
  totalCocktails,
  canMakeCount,
  bottlesOnly,
  assumePantry,
  onToggleBottlesOnly,
  onToggleAssumePantry,
  onSimulateBuy,
  onSimulateBuyCombo,
  onSelectCocktail,
}) {
  const [showAllUnlocks, setShowAllUnlocks] = useState(false);

  const showTwoBottleFallback = !topRecommendation;
  const allCocktailsUnlocked =
    !topRecommendation && totalCocktails > 0 && canMakeCount === totalCocktails;

  const unlockedList = topRecommendation?.unlockedCocktails || [];
  const visibleUnlocks = showAllUnlocks ? unlockedList : unlockedList.slice(0, 8);
  const hiddenCount = Math.max(0, unlockedList.length - visibleUnlocks.length);

  return (
    <section className="space-y-4">
      {/* Results Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]">
          <Sparkles className="h-3.5 w-3.5 text-[#A85124]" />
          Recommendation Options
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <ToggleSwitch
            id="toggle-bottles-only"
            label="Bottles only"
            checked={bottlesOnly}
            onChange={onToggleBottlesOnly}
          />
          <ToggleSwitch
            id="toggle-assume-pantry"
            label="Assume pantry & citrus"
            checked={assumePantry}
            onChange={onToggleAssumePantry}
          />
        </div>
      </div>

      {/* Main Hero Spotlight */}
      {!showTwoBottleFallback && topRecommendation ? (
        <div className="relative overflow-hidden rounded-2xl border border-[#D4BEA0] bg-gradient-to-br from-[#FCF9F4] via-[#FCF9F4] to-[#F3E7D6] p-5 shadow-md shadow-[#2B2118]/5 sm:p-7">
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#A85124]/25 bg-[#F4E4D4] px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#A85124]">
                <Award className="h-3.5 w-3.5" />
                Your #1 Next Buy
              </div>

              <h2 className="font-serif text-2xl font-bold tracking-tight text-[#2B2118] sm:text-3xl">
                {topRecommendation.ingredient.name}
                <span className="mt-1 block font-sans text-base font-semibold text-[#A85124] sm:ml-3 sm:mt-0 sm:inline">
                  — unlocks {topRecommendation.unlockCount}{' '}
                  {topRecommendation.unlockCount === 1 ? 'cocktail' : 'cocktails'}
                </span>
              </h2>

              <p className="flex flex-wrap items-center gap-2 text-xs text-[#6B5B4D]">
                <Wine className="h-3.5 w-3.5 text-[#A85124]" />
                <span>
                  {CATEGORY_LABELS[topRecommendation.ingredient.category] ||
                    topRecommendation.ingredient.category}
                </span>
                <span>·</span>
                <span>Tap any cocktail below to preview its recipe</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                onSimulateBuy(
                  topRecommendation.ingredient,
                  topRecommendation.unlockCount
                )
              }
              className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#A85124] px-5 py-3 text-sm font-semibold text-[#FCF9F4] shadow-sm transition-all hover:bg-[#8F421D] active:scale-[0.98]"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Simulate Buying This
            </button>
          </div>

          {/* Preview Pills of Unlocked Cocktails */}
          <div className="relative mt-5 border-t border-[#DDD1BF] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {visibleUnlocks.map((cocktail) => (
                <button
                  key={cocktail.id}
                  type="button"
                  onClick={() => onSelectCocktail(cocktail)}
                  className="min-h-[36px] rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3 py-1.5 text-xs font-medium text-[#2B2118] transition-all hover:border-[#A85124]/60 hover:bg-[#F4E4D4]/70 hover:text-[#A85124]"
                >
                  {cocktail.name}
                </button>
              ))}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllUnlocks(true)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#A85124]/30 bg-[#F4E4D4] px-3 py-1.5 text-xs font-semibold text-[#A85124] transition-colors hover:bg-[#EDD6C0]"
                >
                  +{hiddenCount} more
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}
              {showAllUnlocks && unlockedList.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllUnlocks(false)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1.5 text-xs font-medium text-[#6B5B4D] hover:text-[#2B2118]"
                >
                  Show less
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : allCocktailsUnlocked ? (
        <div className="rounded-2xl border border-[#3F6A4F]/35 bg-[#E6EFE8] p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#3F6A4F] text-[#FCF9F4]">
            <Award className="h-6 w-6" />
          </div>
          <h2 className="font-serif text-2xl font-bold text-[#233D2D]">
            Full Collection Unlocked!
          </h2>
          <p className="mt-1.5 text-sm text-[#3F6A4F]">
            Your home bar can mix all {totalCocktails} cocktails in the catalog.
          </p>
        </div>
      ) : (
        /* Empty Bar or No Single-Bottle Unlocks -> Best 2-Bottle Combos */
        <div className="relative overflow-hidden rounded-2xl border border-[#D4BEA0] bg-gradient-to-br from-[#FCF9F4] to-[#F3E7D6] p-5 shadow-sm sm:p-6">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#A85124]/25 bg-[#F4E4D4] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#A85124]">
              <Layers className="h-3 w-3" />
              Best 2-Bottle Combos
            </div>
            <h2 className="mt-2 font-serif text-xl font-bold text-[#2B2118] sm:text-2xl">
              {ownedCount === 0
                ? 'Start Your Bar With a High-Impact Pair'
                : 'Next Best 2-Ingredient Combos'}
            </h2>
            <p className="mt-1 text-sm text-[#6B5B4D]">
              {ownedCount === 0
                ? 'Open Menu → My Inventory to stock your shelf, load a quick preset, or add a pair below to unlock drinks immediately.'
                : 'No single ingredient unlocks a new drink right now — here are the highest-value pairs to grab together.'}
            </p>
          </div>

          {twoBottleCombos?.length > 0 ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {twoBottleCombos.slice(0, 6).map((combo) => {
                const [ingA, ingB] = combo.ingredients;
                const comboKey = `${ingA.id}__${ingB.id}`;
                return (
                  <div
                    key={comboKey}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 transition-colors hover:border-[#A85124]/50"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-serif text-base font-semibold text-[#2B2118]">
                          {ingA.name}{' '}
                          <span className="font-sans text-[#A85124]">+</span>{' '}
                          {ingB.name}
                        </h3>
                        <span className="shrink-0 rounded-full bg-[#E6EFE8] px-2.5 py-0.5 text-xs font-bold text-[#3F6A4F]">
                          +{combo.unlockCount}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {combo.unlockedCocktails.slice(0, 4).map((cocktail) => (
                          <button
                            key={cocktail.id}
                            type="button"
                            onClick={() => onSelectCocktail(cocktail)}
                            className="rounded-lg border border-[#DDD1BF] bg-[#F5EFE6] px-2.5 py-1 text-[11px] font-medium text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:text-[#A85124]"
                          >
                            {cocktail.name}
                          </button>
                        ))}
                        {combo.unlockedCocktails.length > 4 && (
                          <span className="self-center text-[11px] text-[#6B5B4D]">
                            +{combo.unlockedCocktails.length - 4} more
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onSimulateBuyCombo([ingA, ingB], combo.unlockCount)
                      }
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#A85124]/35 bg-[#F4E4D4] px-3 py-2 text-xs font-semibold text-[#A85124] transition-colors hover:bg-[#A85124] hover:text-[#FCF9F4]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Both to Inventory
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 text-sm text-[#6B5B4D]">
              Try turning on{' '}
              <span className="font-semibold text-[#A85124]">
                Assume pantry &amp; citrus
              </span>{' '}
              or turning off{' '}
              <span className="font-semibold text-[#A85124]">Bottles only</span>{' '}
              to discover more combinations.
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ToggleSwitch({ id, label, checked, onChange }) {
  return (
    <label
      htmlFor={id}
      className="inline-flex min-h-[36px] cursor-pointer select-none items-center gap-2.5 text-xs font-medium text-[#2B2118]"
    >
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#A85124]/40 ${
          checked ? 'bg-[#A85124]' : 'bg-[#D6C9B5]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-[#FCF9F4] shadow-xs transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-1'
          }`}
        />
      </button>
      <span className={checked ? 'font-semibold text-[#2B2118]' : 'text-[#6B5B4D]'}>
        {label}
      </span>
    </label>
  );
}
