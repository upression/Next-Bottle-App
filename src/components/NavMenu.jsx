import { useEffect, useRef } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  Martini,
  Menu,
  Package,
  Share2,
  Sparkles,
  User,
  Wine,
  X,
} from 'lucide-react';

export const AVATAR_COLORS = {
  amber: {
    bg: 'bg-[#B45309]',
    ring: 'ring-[#B45309]',
    label: 'Amber',
  },
  terracotta: {
    bg: 'bg-[#A85124]',
    ring: 'ring-[#A85124]',
    label: 'Terracotta',
  },
  sage: {
    bg: 'bg-[#3F6A4F]',
    ring: 'ring-[#3F6A4F]',
    label: 'Sage',
  },
  espresso: {
    bg: 'bg-[#4A3728]',
    ring: 'ring-[#4A3728]',
    label: 'Espresso',
  },
  rosewood: {
    bg: 'bg-[#8C3B4A]',
    ring: 'ring-[#8C3B4A]',
    label: 'Rosewood',
  },
};

export function getInitials(name) {
  const parts = String(name || 'HB')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'HB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const NAV_ITEMS = [
  {
    id: 'next-bottle',
    label: 'Next Bottle',
    description: 'Best next buy & leaderboard',
    icon: Sparkles,
  },
  {
    id: 'can-make',
    label: 'Can Make Now',
    description: 'Cocktails ready to mix',
    icon: Martini,
  },
  {
    id: 'inventory',
    label: 'My Inventory',
    description: 'Saved bottles & mixers',
    icon: Package,
  },
  {
    id: 'scan',
    label: 'Scan Bottle',
    description: 'Identify bottles with camera',
    icon: Camera,
  },
  {
    id: 'profile',
    label: 'Profile',
    description: 'Bar stats, settings & backup',
    icon: User,
  },
];

export default function NavMenu({
  activeView,
  onSelectView,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  profile,
  ownedCount,
  canMakeCount,
  scannedCount = 0,
  presets,
  onApplyPreset,
  onClearBar,
  onShareBar,
  copiedShare,
}) {
  const menuContainerRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCloseMenu();
    };

    const handlePointerDown = (e) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target)
      ) {
        onCloseMenu();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [menuOpen, onCloseMenu]);

  const avatarStyle =
    AVATAR_COLORS[profile?.avatarColor] || AVATAR_COLORS.amber;
  const initials = getInitials(profile?.displayName);
  const activeItem =
    NAV_ITEMS.find((item) => item.id === activeView) || NAV_ITEMS[0];

  const handleNavClick = (id) => {
    onSelectView(id);
    onCloseMenu();
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#DDD1BF] bg-[#FCF9F4]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
        {/* Brand Mark */}
        <button
          type="button"
          onClick={() => handleNavClick('next-bottle')}
          className="flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#DDD1BF] bg-[#EDE4D6] text-[#A85124] shadow-xs">
            <Wine className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap font-serif text-lg font-bold leading-tight tracking-tight text-[#2B2118] sm:text-xl">
                Next Bottle
              </span>
              <span className="hidden whitespace-nowrap rounded-full border border-[#DDD1BF] bg-[#EDE4D6]/80 px-2 py-0.5 text-[11px] font-medium text-[#6B5B4D] md:inline-block lg:hidden">
                {activeItem.label}
              </span>
            </div>
            <p className="max-w-[140px] truncate text-[11px] font-medium text-[#6B5B4D] xl:max-w-[180px]">
              {profile?.barName || 'My Home Bar'}
            </p>
          </div>
        </button>

        {/* Desktop Quick Nav (lg+) */}
        <nav
          aria-label="Primary sections"
          className="hidden shrink-0 items-center gap-1 rounded-xl border border-[#DDD1BF] bg-[#EDE4D6]/65 p-1 lg:flex"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            const badge =
              item.id === 'can-make'
                ? canMakeCount
                : item.id === 'inventory'
                  ? ownedCount
                  : item.id === 'scan' && scannedCount > 0
                    ? scannedCount
                    : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all xl:px-3 ${
                  isActive
                    ? 'bg-[#FCF9F4] text-[#2B2118] shadow-xs ring-1 ring-[#DDD1BF]'
                    : 'text-[#6B5B4D] hover:bg-[#FCF9F4]/60 hover:text-[#2B2118]'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isActive ? 'text-[#A85124]' : 'text-[#6B5B4D]'
                  }`}
                />
                <span>{item.label}</span>
                {badge !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isActive
                        ? 'bg-[#E6EFE8] text-[#3F6A4F]'
                        : 'bg-[#DDD1BF]/80 text-[#6B5B4D]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls: Profile Pill + Menu Dropdown */}
        <div className="relative flex shrink-0 items-center gap-2" ref={menuContainerRef}>
          {/* Quick Profile Avatar Pill */}
          <button
            type="button"
            onClick={() => handleNavClick('profile')}
            title={`Profile: ${profile?.displayName || 'Home Bartender'}`}
            aria-label="Open Profile"
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-2 py-1.5 transition-all ${
              activeView === 'profile'
                ? 'border-[#A85124]/60 bg-[#F4E4D4]'
                : 'border-[#DDD1BF] bg-[#FCF9F4] hover:bg-[#EDE4D6]/70'
            }`}
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-[#FCF9F4] ${avatarStyle.bg}`}
            >
              {initials}
            </span>
            <span className="hidden max-w-[100px] truncate whitespace-nowrap text-xs font-semibold text-[#2B2118] xl:inline">
              {profile?.displayName || 'Home Bartender'}
            </span>
          </button>

          {/* Prominent Menu Dropdown Button */}
          <button
            type="button"
            onClick={onToggleMenu}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label="Open navigation menu"
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-sm font-semibold transition-all ${
              menuOpen
                ? 'border-[#2B2118] bg-[#2B2118] text-[#FCF9F4]'
                : 'border-[#DDD1BF] bg-[#EDE4D6] text-[#2B2118] hover:border-[#CBBBA3] hover:bg-[#E5D9C7]'
            }`}
          >
            {menuOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
            <span>Menu</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Dropdown Menu Panel */}
          {menuOpen && (
            <div
              role="menu"
              aria-label="App navigation and quick actions"
              className="absolute right-0 top-full z-40 mt-2 w-[min(calc(100vw-1.5rem),21rem)] overflow-hidden rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] shadow-xl shadow-[#2B2118]/12"
            >
              {/* Sections */}
              <div className="p-2">
                <div className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[#6B5B4D]">
                  Navigate
                </div>
                <div className="space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeView === item.id;
                    const badge =
                      item.id === 'can-make'
                        ? canMakeCount
                        : item.id === 'inventory'
                          ? ownedCount
                          : item.id === 'scan' && scannedCount > 0
                            ? scannedCount
                            : null;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleNavClick(item.id)}
                        className={`flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                          isActive
                            ? 'bg-[#EDE4D6] text-[#2B2118]'
                            : 'text-[#2B2118] hover:bg-[#F5EFE6]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              isActive
                                ? 'bg-[#A85124] text-[#FCF9F4]'
                                : 'bg-[#EDE4D6] text-[#6B5B4D]'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold leading-tight">
                              {item.label}
                            </span>
                            <span className="block truncate text-xs text-[#6B5B4D]">
                              {item.description}
                            </span>
                          </span>
                        </span>

                        {badge !== null && (
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                              item.id === 'can-make'
                                ? 'bg-[#E6EFE8] text-[#3F6A4F]'
                                : 'bg-[#F4E4D4] text-[#A85124]'
                            }`}
                          >
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Actions */}
              <div className="border-t border-[#DDD1BF] bg-[#F5EFE6]/70 p-3">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B5B4D]">
                  Quick Actions
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onShareBar();
                    onCloseMenu();
                  }}
                  className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    copiedShare
                      ? 'border-[#3F6A4F]/40 bg-[#E6EFE8] text-[#3F6A4F]'
                      : 'border-[#A85124]/30 bg-[#FCF9F4] text-[#A85124] hover:bg-[#F4E4D4]'
                  }`}
                >
                  {copiedShare ? (
                    <>
                      <Check className="h-4 w-4" />
                      Bar Link Copied!
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" />
                      Share My Bar Link
                    </>
                  )}
                </button>

                {/* Quick Presets */}
                {presets?.length > 0 && (
                  <div className="mt-3">
                    <div className="mb-1.5 text-[11px] font-medium text-[#6B5B4D]">
                      Load a Starter Preset
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {presets.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            if (preset.ingredients.length === 0) {
                              onClearBar();
                            } else {
                              onApplyPreset(preset);
                            }
                            onCloseMenu();
                          }}
                          className="min-h-[40px] rounded-lg border border-[#DDD1BF] bg-[#FCF9F4] px-2.5 py-1.5 text-center text-xs font-medium text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:bg-[#F4E4D4]/60"
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Active Section Bar on Mobile */}
      <div className="flex items-center justify-between border-t border-[#DDD1BF]/70 bg-[#F5EFE6]/85 px-4 py-1.5 text-xs text-[#6B5B4D] lg:hidden">
        <span className="font-semibold text-[#2B2118]">{activeItem.label}</span>
        <span>
          <strong className="text-[#2B2118]">{ownedCount}</strong> stocked ·{' '}
          <strong className="text-[#3F6A4F]">{canMakeCount}</strong> ready
        </span>
      </div>
    </header>
  );
}
