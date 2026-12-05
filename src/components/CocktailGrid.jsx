import { useMemo, useState } from 'react';
import { GlassWater, Martini, Search, X } from 'lucide-react';

export default function CocktailGrid({ cocktails, onSelectCocktail }) {
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState('all');

  const availableTags = useMemo(() => {
    const counts = new Map();
    for (const c of cocktails) {
      for (const tag of c.tags || []) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag);
  }, [cocktails]);

  const effectiveTag =
    selectedTag !== 'all' && !availableTags.includes(selectedTag)
      ? 'all'
      : selectedTag;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cocktails.filter((c) => {
      if (effectiveTag !== 'all' && !(c.tags || []).includes(effectiveTag)) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.glass || '').toLowerCase().includes(q) ||
        (c.method || '').toLowerCase().includes(q) ||
        (c.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [cocktails, search, effectiveTag]);

  return (
    <section className="space-y-4">
      {/* Header + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6EFE8] text-[#3F6A4F]">
            <Martini className="h-4 w-4" />
          </div>
          <h2 className="font-serif text-xl font-bold text-[#2B2118] sm:text-2xl">
            Can Make Now
          </h2>
          <span className="rounded-full border border-[#3F6A4F]/30 bg-[#E6EFE8] px-2.5 py-0.5 text-xs font-bold text-[#3F6A4F]">
            {cocktails.length}
          </span>
        </div>

        {cocktails.length > 0 && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5B4D]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ready drinks..."
              aria-label="Search cocktails you can make"
              className="min-h-[42px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] py-2 pl-9 pr-8 text-sm text-[#2B2118] placeholder-[#8A7A6B] outline-none transition-colors focus:border-[#A85124] focus:ring-2 focus:ring-[#A85124]/15"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear cocktail search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#6B5B4D] hover:bg-[#EDE4D6] hover:text-[#2B2118]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Taste Tag Filter Pills */}
      {availableTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedTag('all')}
            className={`min-h-[36px] rounded-full border px-3.5 py-1 text-xs font-semibold capitalize transition-all ${
              effectiveTag === 'all'
                ? 'border-[#2B2118] bg-[#2B2118] text-[#FCF9F4]'
                : 'border-[#DDD1BF] bg-[#FCF9F4] text-[#6B5B4D] hover:border-[#CBBBA3] hover:text-[#2B2118]'
            }`}
          >
            All ({cocktails.length})
          </button>
          {availableTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`min-h-[36px] rounded-full border px-3.5 py-1 text-xs font-semibold capitalize transition-all ${
                effectiveTag === tag
                  ? 'border-[#2B2118] bg-[#2B2118] text-[#FCF9F4]'
                  : 'border-[#DDD1BF] bg-[#FCF9F4] text-[#6B5B4D] hover:border-[#CBBBA3] hover:text-[#2B2118]'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      {/* Cards Grid or Empty State */}
      {cocktails.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#CBBBA3] bg-[#FCF9F4] px-6 py-12 text-center">
          <Martini className="mx-auto mb-3 h-8 w-8 text-[#A85124]/60" />
          <p className="font-serif text-lg font-semibold text-[#2B2118]">
            No cocktails ready to pour yet
          </p>
          <p className="mt-1 text-sm text-[#6B5B4D]">
            Add ingredients in My Inventory or load a starter preset from the
            Menu to see what you can mix right now.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] px-6 py-10 text-center text-sm text-[#6B5B4D]">
          No cocktails match your current filter.
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((cocktail) => (
            <button
              key={cocktail.id}
              type="button"
              onClick={() => onSelectCocktail(cocktail)}
              className="group flex flex-col justify-between rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#A85124]/50 hover:shadow-md hover:shadow-[#2B2118]/5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-serif text-lg font-semibold text-[#2B2118] transition-colors group-hover:text-[#A85124]">
                    {cocktail.name}
                  </h3>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#EDE4D6]/85 px-2 py-0.5 text-[11px] font-medium text-[#6B5B4D]">
                    <GlassWater className="h-3 w-3 text-[#A85124]" />
                    {cocktail.glass}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#6B5B4D]">
                  {cocktail.method}
                </p>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-[#EDE4D6] pt-3">
                {(cocktail.tags || []).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[#DDD1BF] bg-[#F5EFE6] px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[#6B5B4D]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
