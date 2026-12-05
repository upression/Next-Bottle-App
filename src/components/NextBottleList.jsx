import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, TrendingUp } from 'lucide-react';

const CATEGORY_SHORT = {
  spirit: 'Spirit',
  modifier: 'Modifier',
  mixer: 'Mixer',
  pantry: 'Pantry',
};

export default function NextBottleList({
  nextBottles,
  onSimulateBuy,
  onSelectCocktail,
}) {
  const [expandedId, setExpandedId] = useState(null);

  if (!nextBottles || nextBottles.length === 0) {
    return null;
  }

  const topItems = nextBottles.slice(0, 10);
  const maxCount = Math.max(1, topItems[0]?.unlockCount || 1);

  const toggleExpand = (id) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <section className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 shadow-xs sm:p-5">
      <div className="mb-4 flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4E4D4] text-[#A85124]">
          <TrendingUp className="h-4 w-4" />
        </div>
        <div>
          <h3 className="font-serif text-lg font-semibold text-[#2B2118]">
            Next Bottle Leaderboard
          </h3>
          <p className="text-xs text-[#6B5B4D]">
            Top {topItems.length} highest-impact additions to your bar
          </p>
        </div>
      </div>

      <div className="divide-y divide-[#EDE4D6]">
        {topItems.map((item, idx) => {
          const { ingredient, unlockCount, unlockedCocktails } = item;
          const isExpanded = expandedId === ingredient.id;
          const barPercent = Math.max(8, Math.round((unlockCount / maxCount) * 100));
          const isTop = idx === 0;

          return (
            <div key={ingredient.id} className="py-2 first:pt-0 last:pb-0">
              <div className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-[#F5EFE6]/80">
                {/* Expandable Trigger Area */}
                <button
                  type="button"
                  onClick={() => toggleExpand(ingredient.id)}
                  aria-expanded={isExpanded}
                  className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isTop
                        ? 'bg-[#A85124] text-[#FCF9F4]'
                        : 'bg-[#EDE4D6] text-[#6B5B4D]'
                    }`}
                  >
                    {idx + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-semibold text-[#2B2118]">
                          {ingredient.name}
                        </span>
                        <span className="hidden rounded-md bg-[#EDE4D6] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B5B4D] sm:inline">
                          {CATEGORY_SHORT[ingredient.category] || ingredient.category}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-[#A85124]">
                        +{unlockCount}{' '}
                        <span className="font-normal text-[#6B5B4D]">
                          {unlockCount === 1 ? 'cocktail' : 'cocktails'}
                        </span>
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EDE4D6]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isTop
                            ? 'bg-gradient-to-r from-[#A85124] to-[#C87A32]'
                            : 'bg-gradient-to-r from-[#B45309]/80 to-[#D48A43]'
                        }`}
                        style={{ width: `${barPercent}%` }}
                      />
                    </div>
                  </div>

                  <span className="shrink-0 text-[#6B5B4D]">
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-[#A85124]" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </span>
                </button>

                {/* Quick Add Button */}
                <button
                  type="button"
                  onClick={() => onSimulateBuy(ingredient, unlockCount)}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1.5 text-xs font-semibold text-[#2B2118] transition-all hover:border-[#A85124] hover:bg-[#A85124] hover:text-[#FCF9F4]"
                  title={`Add ${ingredient.name} to My Inventory`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              {/* Expanded Unlocked Cocktails */}
              {isExpanded && (
                <div className="mt-2 ml-4 mr-1 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/75 p-3 sm:ml-9 sm:mr-2">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B5B4D]">
                    Unlocks {unlockedCocktails.length}{' '}
                    {unlockedCocktails.length === 1 ? 'recipe' : 'recipes'} — tap
                    to inspect:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {unlockedCocktails.map((cocktail) => (
                      <button
                        key={cocktail.id}
                        type="button"
                        onClick={() => onSelectCocktail(cocktail)}
                        className="min-h-[34px] rounded-lg border border-[#DDD1BF] bg-[#FCF9F4] px-2.5 py-1 text-xs font-medium text-[#2B2118] transition-colors hover:border-[#A85124]/60 hover:bg-[#F4E4D4] hover:text-[#A85124]"
                      >
                        {cocktail.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
