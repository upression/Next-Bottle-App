import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Droplets,
  RotateCcw,
  Search,
  Sparkles,
  Wine,
  X,
} from 'lucide-react';

export const CATEGORY_META = [
  { key: 'spirit', label: 'Base Spirits' },
  { key: 'modifier', label: 'Liqueurs & Modifiers' },
  { key: 'mixer', label: 'Mixers & Juices' },
  { key: 'pantry', label: 'Pantry & Syrups' },
];

export default function BarSidebar({
  ingredients,
  ownedSet,
  effectiveOwnedSet,
  assumePantry,
  presets,
  onToggleIngredient,
  onApplyPreset,
  onClearBar,
  embedded = false,
}) {
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState({});

  const normalizedQuery = search.trim().toLowerCase();

  const grouped = useMemo(() => {
    const map = { spirit: [], modifier: [], mixer: [], pantry: [] };
    for (const ing of ingredients) {
      if (
        normalizedQuery &&
        !ing.name.toLowerCase().includes(normalizedQuery) &&
        !ing.category.toLowerCase().includes(normalizedQuery)
      ) {
        continue;
      }
      if (map[ing.category]) {
        map[ing.category].push(ing);
      }
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.name.localeCompare(b.name));
    }
    return map;
  }, [ingredients, normalizedQuery]);

  const totalMatches = useMemo(
    () => Object.values(grouped).reduce((sum, list) => sum + list.length, 0),
    [grouped]
  );

  const toggleGroup = (key) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isPresetActive = (preset) => {
    if (preset.ingredients.length !== ownedSet.size) return false;
    return preset.ingredients.every((id) => ownedSet.has(id));
  };

  return (
    <div
      className={`flex flex-col rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] shadow-sm ${
        embedded ? '' : 'lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)]'
      }`}
    >
      {/* Header */}
      <div className="border-b border-[#DDD1BF] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-semibold tracking-tight text-[#2B2118]">
              Add Alcohol &amp; Mixers
            </h3>
            <p className="mt-0.5 text-xs text-[#6B5B4D]">
              <span className="font-semibold text-[#3F6A4F]">{ownedSet.size}</span>{' '}
              {ownedSet.size === 1 ? 'ingredient' : 'ingredients'} in your inventory
            </p>
          </div>
          <button
            type="button"
            onClick={onClearBar}
            disabled={ownedSet.size === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1.5 text-xs font-medium text-[#6B5B4D] transition-colors hover:border-[#CBBBA3] hover:bg-[#EDE4D6] hover:text-[#2B2118] disabled:cursor-not-allowed disabled:opacity-45"
            title="Clear all selected ingredients"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>

        {/* Starter Presets */}
        {presets?.length > 0 && (
          <div className="mt-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B5B4D]">
              <Sparkles className="h-3 w-3 text-[#A85124]" />
              Quick Presets
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((preset) => {
                const active = isPresetActive(preset);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onApplyPreset(preset)}
                    title={preset.description}
                    className={`min-h-[36px] rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                      active
                        ? 'border-[#A85124] bg-[#A85124] text-[#FCF9F4] shadow-xs'
                        : 'border-[#DDD1BF] bg-[#F5EFE6] text-[#2B2118] hover:border-[#A85124]/50 hover:bg-[#EDE4D6]'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Live Search */}
        <div className="relative mt-3.5">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5B4D]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search spirits, liqueurs, mixers..."
            aria-label="Filter ingredients"
            className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/75 py-2 pl-10 pr-9 text-sm text-[#2B2118] placeholder-[#8A7A6B] outline-none transition-colors focus:border-[#A85124] focus:bg-[#FCF9F4] focus:ring-2 focus:ring-[#A85124]/15"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#6B5B4D] hover:bg-[#EDE4D6] hover:text-[#2B2118]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Category Accordions */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3 sm:p-4">
        {totalMatches === 0 ? (
          <div className="py-10 text-center text-sm text-[#6B5B4D]">
            No ingredients matching &ldquo;{search}&rdquo;.
          </div>
        ) : (
          CATEGORY_META.map(({ key, label }) => {
            const list = grouped[key] || [];
            if (list.length === 0) return null;
            const isOpen = normalizedQuery ? true : !collapsed[key];
            const ownedInCat = list.filter((i) => ownedSet.has(i.id)).length;

            return (
              <div
                key={key}
                className="overflow-hidden rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/55"
              >
                <button
                  type="button"
                  onClick={() => toggleGroup(key)}
                  aria-expanded={isOpen}
                  className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-[#EDE4D6]/80"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2B2118]">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-[#A85124]" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[#6B5B4D]" />
                    )}
                    {label}
                  </span>
                  <span className="rounded-full border border-[#DDD1BF] bg-[#FCF9F4] px-2.5 py-0.5 text-[11px] font-semibold text-[#6B5B4D]">
                    <span className={ownedInCat > 0 ? 'text-[#3F6A4F]' : ''}>
                      {ownedInCat}
                    </span>
                    /{list.length}
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-[#DDD1BF]/80 bg-[#FCF9F4] p-2">
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {list.map((ing) => {
                        const checked = ownedSet.has(ing.id);
                        const autoIncluded =
                          !checked && assumePantry && effectiveOwnedSet.has(ing.id);

                        return (
                          <button
                            key={ing.id}
                            type="button"
                            onClick={() => onToggleIngredient(ing.id)}
                            aria-pressed={checked}
                            className={`group flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-all ${
                              checked
                                ? 'border-[#3F6A4F]/50 bg-[#E6EFE8] text-[#233D2D]'
                                : autoIncluded
                                  ? 'border-[#DDD1BF] bg-[#F5EFE6]/80 text-[#2B2118] hover:border-[#A85124]/40'
                                  : 'border-[#EDE4D6] bg-[#FCF9F4] text-[#2B2118] hover:border-[#DDD1BF] hover:bg-[#F5EFE6]'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                  checked
                                    ? 'border-[#3F6A4F] bg-[#3F6A4F] text-[#FCF9F4]'
                                    : 'border-[#CBBBA3] bg-[#FCF9F4] group-hover:border-[#A85124]'
                                }`}
                              >
                                {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                              </span>
                              <span className="truncate font-medium">{ing.name}</span>
                            </span>

                            <span className="flex shrink-0 items-center gap-1.5">
                              {autoIncluded && (
                                <span className="rounded-full bg-[#EDE4D6] px-2 py-0.5 text-[10px] font-semibold text-[#6B5B4D]">
                                  pantry
                                </span>
                              )}
                              {ing.isBottle ? (
                                <Wine
                                  className={`h-3.5 w-3.5 ${
                                    checked ? 'text-[#3F6A4F]' : 'text-[#A85124]/70'
                                  }`}
                                  title="Bottle"
                                />
                              ) : (
                                <Droplets
                                  className={`h-3.5 w-3.5 ${
                                    checked ? 'text-[#3F6A4F]' : 'text-[#8A7A6B]'
                                  }`}
                                  title="Mixer / Pantry"
                                />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
