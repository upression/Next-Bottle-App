import { useMemo, useState } from 'react';
import {
  Camera,
  Droplets,
  Package,
  Plus,
  Sparkles,
  Trash2,
  Wine,
} from 'lucide-react';
import BarSidebar, { CATEGORY_META } from './BarSidebar.jsx';

const LEVEL_OPTIONS = [
  {
    value: 'full',
    label: 'Full',
    activeClass: 'border-[#3F6A4F] bg-[#3F6A4F] text-[#FCF9F4]',
  },
  {
    value: 'half',
    label: 'Half',
    activeClass: 'border-[#B45309] bg-[#B45309] text-[#FCF9F4]',
  },
  {
    value: 'low',
    label: 'Low',
    activeClass: 'border-[#9F3A32] bg-[#9F3A32] text-[#FCF9F4]',
  },
];

function formatBottleDisplayName(bottle) {
  if (!bottle) return '';
  const brand = typeof bottle.brand === 'string' ? bottle.brand.trim() : '';
  const product =
    typeof bottle.productName === 'string' ? bottle.productName.trim() : '';
  if (brand && product) {
    return product.toLowerCase().includes(brand.toLowerCase())
      ? product
      : `${brand} ${product}`;
  }
  return product || brand;
}

export default function InventoryView({
  ingredients,
  ownedIds,
  ownedSet,
  effectiveOwnedSet,
  assumePantry,
  inventoryMeta,
  presets,
  onToggleIngredient,
  onSetLevel,
  onDeleteCustomIngredient,
  onApplyPreset,
  onClearBar,
  onOpenScanner,
  scannedBottles = [],
}) {
  const [subTab, setSubTab] = useState(
    ownedIds.length > 0 ? 'stocked' : 'add'
  );

  const stockedByCategory = useMemo(() => {
    const map = { spirit: [], modifier: [], mixer: [], pantry: [] };
    for (const ing of ingredients) {
      if (ownedSet.has(ing.id) && map[ing.category]) {
        map[ing.category].push(ing);
      }
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.name.localeCompare(b.name));
    }
    return map;
  }, [ingredients, ownedSet]);

  const bottlesByIngredientId = useMemo(() => {
    const map = new Map();
    for (const bottle of scannedBottles || []) {
      if (!bottle?.matchedIngredientId) continue;
      if (!map.has(bottle.matchedIngredientId)) {
        map.set(bottle.matchedIngredientId, []);
      }
      map.get(bottle.matchedIngredientId).push(bottle);
    }
    return map;
  }, [scannedBottles]);

  const bottleCount = useMemo(
    () =>
      ingredients.filter((i) => ownedSet.has(i.id) && i.isBottle).length,
    [ingredients, ownedSet]
  );

  const mixerCount = Math.max(0, ownedIds.length - bottleCount);

  return (
    <section className="space-y-5">
      {/* Header + Sub-tabs */}
      <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A85124]">
              <Package className="h-3.5 w-3.5" />
              Saved Home Bar
            </div>
            <h2 className="mt-1 font-serif text-2xl font-bold tracking-tight text-[#2B2118]">
              My Inventory
            </h2>
            <p className="mt-0.5 text-sm text-[#6B5B4D]">
              <strong className="text-[#2B2118]">{bottleCount}</strong>{' '}
              {bottleCount === 1 ? 'bottle' : 'bottles'} ·{' '}
              <strong className="text-[#2B2118]">{mixerCount}</strong>{' '}
              {mixerCount === 1 ? 'mixer & staple' : 'mixers & staples'} saved
            </p>
          </div>

          {/* Right Controls: Scan Bottle + Sub-tabs */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {onOpenScanner && (
              <button
                type="button"
                onClick={onOpenScanner}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#A85124]/40 bg-[#F4E4D4] px-3.5 py-2 text-xs font-semibold text-[#A85124] transition-colors hover:bg-[#A85124] hover:text-[#FCF9F4] sm:text-sm"
              >
                <Camera className="h-4 w-4" />
                Scan a Bottle
              </button>
            )}

            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#EDE4D6]/80 p-1 sm:w-auto">
            <button
              type="button"
              onClick={() => setSubTab('stocked')}
              className={`min-h-[42px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                subTab === 'stocked'
                  ? 'bg-[#FCF9F4] text-[#2B2118] shadow-xs'
                  : 'text-[#6B5B4D] hover:text-[#2B2118]'
              }`}
            >
              My Stocked ({ownedIds.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('add')}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                subTab === 'add'
                  ? 'bg-[#A85124] text-[#FCF9F4] shadow-xs'
                  : 'text-[#6B5B4D] hover:text-[#2B2118]'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Alcohol &amp; Mixers
            </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-tab 1: Stocked Bottles & Ingredients */}
      {subTab === 'stocked' ? (
        ownedIds.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#CBBBA3] bg-[#FCF9F4] px-5 py-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EDE4D6] text-[#A85124]">
              <Wine className="h-6 w-6" />
            </div>
            <h3 className="font-serif text-xl font-semibold text-[#2B2118]">
              Your shelf is empty
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#6B5B4D]">
              Add the spirits, liqueurs, and mixers you already own — or load a
              starter bar below to get instant recommendations.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setSubTab('add')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#A85124] px-4 py-2.5 text-sm font-semibold text-[#FCF9F4] transition-colors hover:bg-[#8F421D]"
              >
                <Plus className="h-4 w-4" />
                Browse &amp; Add Ingredients
              </button>
              {presets
                ?.filter((p) => p.ingredients.length > 0)
                .map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onApplyPreset(preset)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3.5 py-2 text-xs font-semibold text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:bg-[#EDE4D6]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#A85124]" />
                    {preset.name}
                  </button>
                ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {CATEGORY_META.map(({ key, label }) => {
              const items = stockedByCategory[key] || [];
              if (items.length === 0) return null;

              return (
                <div
                  key={key}
                  className="overflow-hidden rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] shadow-xs"
                >
                  <div className="flex items-center justify-between border-b border-[#DDD1BF]/80 bg-[#EDE4D6]/55 px-4 py-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#2B2118]">
                      {label}
                    </h3>
                    <span className="rounded-full bg-[#FCF9F4] px-2.5 py-0.5 text-xs font-semibold text-[#3F6A4F] ring-1 ring-[#DDD1BF]">
                      {items.length}
                    </span>
                  </div>

                  <ul className="divide-y divide-[#EDE4D6]">
                    {items.map((ing) => {
                      const currentLevel =
                        inventoryMeta?.[ing.id]?.level || 'full';
                      const matchedBottles =
                        bottlesByIngredientId.get(ing.id) || [];
                      const primaryBottle = matchedBottles[0] || null;
                      const bottleLabel = primaryBottle
                        ? [
                            formatBottleDisplayName(primaryBottle),
                            primaryBottle.abv,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : '';

                      return (
                        <li
                          key={ing.id}
                          className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {primaryBottle?.thumbnailDataUrl ? (
                              <img
                                src={primaryBottle.thumbnailDataUrl}
                                alt={bottleLabel || ing.name}
                                className="h-9 w-9 shrink-0 rounded-lg border border-[#DDD1BF] object-cover"
                              />
                            ) : (
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5EFE6] text-[#A85124]">
                                {ing.isBottle ? (
                                  <Wine className="h-4 w-4" />
                                ) : (
                                  <Droplets className="h-4 w-4 text-[#6B5B4D]" />
                                )}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-medium text-[#2B2118]">
                                  {ing.name}
                                </span>
                                {ing.isCustom && (
                                  <span className="rounded-full border border-[#A85124]/30 bg-[#F4E4D4] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#A85124]">
                                    Custom
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B5B4D]">
                                <span>
                                  {ing.isBottle ? 'Bottle' : 'Mixer / Staple'}
                                </span>
                                {bottleLabel && (
                                  <>
                                    <span>·</span>
                                    <span className="truncate font-medium text-[#3F6A4F]">
                                      {bottleLabel}
                                    </span>
                                  </>
                                )}
                                {matchedBottles.length > 1 && (
                                  <span className="rounded-full bg-[#E6EFE8] px-1.5 py-0.2 text-[10px] font-semibold text-[#3F6A4F]">
                                    +{matchedBottles.length - 1} more
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Level Selector + Remove / Delete Custom */}
                          <div className="flex items-center justify-between gap-2 sm:justify-end">
                            <div
                              className="inline-flex items-center gap-1 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] p-1"
                              role="group"
                              aria-label={`${ing.name} fill level`}
                            >
                              {LEVEL_OPTIONS.map((opt) => {
                                const isSelected = currentLevel === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => onSetLevel(ing.id, opt.value)}
                                    aria-pressed={isSelected}
                                    className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all ${
                                      isSelected
                                        ? opt.activeClass
                                        : 'border-transparent bg-transparent text-[#6B5B4D] hover:bg-[#EDE4D6] hover:text-[#2B2118]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>

                            {ing.isCustom && onDeleteCustomIngredient ? (
                              <button
                                type="button"
                                onClick={() => onDeleteCustomIngredient(ing.id)}
                                aria-label={`Delete custom ingredient ${ing.name}`}
                                title={`Delete custom ingredient ${ing.name}`}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-2.5 text-xs font-semibold text-[#6B5B4D] transition-colors hover:border-[#9F3A32]/50 hover:bg-[#F8E5E3] hover:text-[#9F3A32]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Delete</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onToggleIngredient(ing.id)}
                                aria-label={`Remove ${ing.name} from inventory`}
                                title={`Remove ${ing.name}`}
                                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] text-[#6B5B4D] transition-colors hover:border-[#9F3A32]/50 hover:bg-[#F8E5E3] hover:text-[#9F3A32]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Sub-tab 2: Add Alcohol & Mixers (reuses warm-beige BarSidebar) */
        <BarSidebar
          ingredients={ingredients}
          ownedSet={ownedSet}
          effectiveOwnedSet={effectiveOwnedSet}
          assumePantry={assumePantry}
          presets={presets}
          onToggleIngredient={onToggleIngredient}
          onApplyPreset={onApplyPreset}
          onClearBar={onClearBar}
          embedded
        />
      )}
    </section>
  );
}
