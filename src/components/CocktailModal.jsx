import { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GlassWater,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';

export default function CocktailModal({
  cocktail,
  ingredientsById,
  effectiveOwnedSet,
  onClose,
  onAddIngredient,
}) {
  useEffect(() => {
    if (!cocktail) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [cocktail, onClose]);

  if (!cocktail) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B2118]/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cocktail-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] shadow-2xl shadow-[#2B2118]/20"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#DDD1BF] bg-[#FCF9F4]/95 px-5 py-4 backdrop-blur sm:px-6 sm:py-5">
          <div>
            <h2
              id="cocktail-modal-title"
              className="font-serif text-2xl font-bold tracking-tight text-[#2B2118]"
            >
              {cocktail.name}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#6B5B4D]">
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#EDE4D6] px-2.5 py-0.5 font-medium text-[#2B2118]">
                <GlassWater className="h-3.5 w-3.5 text-[#A85124]" />
                {cocktail.glass}
              </span>
              {cocktail.garnish && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#F5EFE6] px-2.5 py-0.5 text-[#6B5B4D]">
                  <Sparkles className="h-3 w-3 text-[#A85124]" />
                  Garnish: {cocktail.garnish}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close recipe modal"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] text-[#6B5B4D] transition-colors hover:bg-[#EDE4D6] hover:text-[#2B2118]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="space-y-6 p-5 sm:p-6">
          {/* Ingredients List */}
          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]">
              Ingredients
            </h3>
            <ul className="space-y-2">
              {cocktail.ingredients.map((slot, index) => {
                const primary = ingredientsById.get(slot.id);
                const alternatives = (slot.alternatives || [])
                  .map((altId) => ingredientsById.get(altId))
                  .filter(Boolean);

                const isOwned =
                  effectiveOwnedSet.has(slot.id) ||
                  (slot.alternatives || []).some((altId) =>
                    effectiveOwnedSet.has(altId)
                  );

                return (
                  <li
                    key={`${slot.id}-${index}`}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                      isOwned
                        ? 'border-[#DDD1BF] bg-[#F5EFE6]/70 text-[#2B2118]'
                        : 'border-[#D9A760] bg-[#FBF0DD] text-[#2B2118]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {isOwned ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#3F6A4F]" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-[#B45309]" />
                      )}
                      <div className="min-w-0">
                        <span className="font-semibold">
                          {primary?.name || slot.id}
                        </span>
                        {alternatives.length > 0 && (
                          <span className="ml-1.5 text-xs text-[#6B5B4D]">
                            (or {alternatives.map((a) => a.name).join(', ')})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-xs font-medium text-[#6B5B4D]">
                        {slot.amount}
                      </span>
                      {!isOwned && primary && (
                        <button
                          type="button"
                          onClick={() => onAddIngredient(primary)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#A85124] px-2.5 py-1 text-[11px] font-semibold text-[#FCF9F4] transition-colors hover:bg-[#8F421D]"
                          title={`Add ${primary.name} to My Inventory`}
                        >
                          <Plus className="h-3 w-3" />
                          Add
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Method */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]">
              Method
            </h3>
            <p className="rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70 p-4 text-sm leading-relaxed text-[#2B2118]">
              {cocktail.method}
            </p>
          </div>

          {/* Tags */}
          {cocktail.tags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {cocktail.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-0.5 text-xs font-semibold capitalize text-[#6B5B4D]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
