import { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Martini,
  Package,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Wine,
} from 'lucide-react';
import { AVATAR_COLORS, getInitials } from './NavMenu.jsx';

const TASTE_NOTE_OPTIONS = [
  'classic',
  'refreshing',
  'boozy',
  'bitter',
  'sweet',
  'sour',
  'citrus',
  'tropical',
  'herbal',
  'bubbly',
  'smoky',
  'creamy',
];

export default function ProfileView({
  profile,
  onUpdateProfile,
  ingredients,
  ownedSet,
  ownedCount,
  canMakeCount,
  totalCocktails,
  onShareBar,
  copiedShare,
  onExportBackup,
  onImportBackup,
  onClearBar,
}) {
  const fileInputRef = useRef(null);
  const [importStatus, setImportStatus] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const spiritsCount = ingredients.filter(
    (ing) => ing.category === 'spirit' && ownedSet.has(ing.id)
  ).length;

  const progressPct =
    totalCocktails > 0 ? Math.round((canMakeCount / totalCocktails) * 100) : 0;

  const avatarStyle =
    AVATAR_COLORS[profile?.avatarColor] || AVATAR_COLORS.amber;
  const initials = getInitials(profile?.displayName);
  const favoriteTags = Array.isArray(profile?.favoriteTags)
    ? profile.favoriteTags
    : [];

  const toggleFavoriteTag = (tag) => {
    const exists = favoriteTags.includes(tag);
    const next = exists
      ? favoriteTags.filter((t) => t !== tag)
      : [...favoriteTags, tag];
    onUpdateProfile({ ...profile, favoriteTags: next });
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      onImportBackup(text);
      setImportStatus({
        type: 'success',
        message: 'Backup restored successfully!',
      });
    } catch (err) {
      setImportStatus({
        type: 'error',
        message: err?.message || 'Could not import backup file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <section className="space-y-6">
      {/* Profile Identity Card */}
      <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div
            className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-xl font-bold text-[#FCF9F4] shadow-sm ${avatarStyle.bg}`}
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-serif text-2xl font-bold text-[#2B2118]">
              {profile?.displayName || 'Home Bartender'}
            </h2>
            <p className="text-sm text-[#6B5B4D]">
              {profile?.barName || 'My Home Bar'} · Saved locally on this device
            </p>
          </div>
        </div>

        {/* Editable Inputs */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="profile-display-name"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
            >
              Display Name
            </label>
            <input
              id="profile-display-name"
              type="text"
              value={profile?.displayName ?? ''}
              onChange={(e) =>
                onUpdateProfile({ ...profile, displayName: e.target.value })
              }
              placeholder="Home Bartender"
              className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70 px-3.5 py-2 text-sm text-[#2B2118] outline-none transition-colors focus:border-[#A85124] focus:bg-[#FCF9F4] focus:ring-2 focus:ring-[#A85124]/15"
            />
          </div>

          <div>
            <label
              htmlFor="profile-bar-name"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
            >
              Home Bar Name
            </label>
            <input
              id="profile-bar-name"
              type="text"
              value={profile?.barName ?? ''}
              onChange={(e) =>
                onUpdateProfile({ ...profile, barName: e.target.value })
              }
              placeholder="My Home Bar"
              className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70 px-3.5 py-2 text-sm text-[#2B2118] outline-none transition-colors focus:border-[#A85124] focus:bg-[#FCF9F4] focus:ring-2 focus:ring-[#A85124]/15"
            />
          </div>
        </div>

        {/* Avatar Color Swatches */}
        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]">
            Avatar Color
          </div>
          <div className="flex flex-wrap gap-2.5">
            {Object.entries(AVATAR_COLORS).map(([key, swatch]) => {
              const isSelected = (profile?.avatarColor || 'amber') === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    onUpdateProfile({ ...profile, avatarColor: key })
                  }
                  aria-label={`Select ${swatch.label} avatar color`}
                  aria-pressed={isSelected}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                    isSelected
                      ? 'border-[#2B2118] bg-[#EDE4D6] text-[#2B2118]'
                      : 'border-[#DDD1BF] bg-[#FCF9F4] text-[#6B5B4D] hover:bg-[#F5EFE6]'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full text-[#FCF9F4] ${swatch.bg}`}
                  >
                    {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <span>{swatch.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Favorite Taste Notes */}
        <div className="mt-5">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]">
            <Sparkles className="h-3.5 w-3.5 text-[#A85124]" />
            Favorite Taste Notes
          </div>
          <div className="flex flex-wrap gap-2">
            {TASTE_NOTE_OPTIONS.map((tag) => {
              const active = favoriteTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleFavoriteTag(tag)}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-full border px-3.5 py-1 text-xs font-semibold capitalize transition-all ${
                    active
                      ? 'border-[#A85124] bg-[#A85124] text-[#FCF9F4]'
                      : 'border-[#DDD1BF] bg-[#F5EFE6] text-[#2B2118] hover:border-[#A85124]/50 hover:bg-[#EDE4D6]'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bar Stats Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          icon={Package}
          label="Saved Items"
          value={ownedCount}
          accent="text-[#A85124]"
        />
        <StatCard
          icon={Wine}
          label="Base Spirits"
          value={spiritsCount}
          accent="text-[#B45309]"
        />
        <StatCard
          icon={Martini}
          label="Ready to Mix"
          value={canMakeCount}
          accent="text-[#3F6A4F]"
        />
        <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 shadow-xs">
          <div className="text-xs font-medium text-[#6B5B4D]">
            Collection Progress
          </div>
          <div className="mt-1 font-serif text-2xl font-bold text-[#2B2118]">
            {progressPct}%
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EDE4D6]">
            <div
              className="h-full rounded-full bg-[#3F6A4F] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-[#6B5B4D]">
            {canMakeCount} of {totalCocktails} drinks
          </div>
        </div>
      </div>

      {/* Data & Sharing */}
      <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-5 shadow-xs sm:p-6">
        <h3 className="font-serif text-lg font-semibold text-[#2B2118]">
          Data &amp; Sharing
        </h3>
        <p className="mt-1 text-xs text-[#6B5B4D]">
          Share your bar with friends via URL or save a full JSON backup of your
          profile and bottle levels.
        </p>

        {importStatus && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              importStatus.type === 'success'
                ? 'border-[#3F6A4F]/40 bg-[#E6EFE8] text-[#233D2D]'
                : 'border-[#9F3A32]/40 bg-[#F8E5E3] text-[#7D2B24]'
            }`}
          >
            {importStatus.type === 'success' ? (
              <Check className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{importStatus.message}</span>
          </div>
        )}

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={onShareBar}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${
              copiedShare
                ? 'border-[#3F6A4F]/50 bg-[#E6EFE8] text-[#3F6A4F]'
                : 'border-[#A85124]/40 bg-[#F4E4D4] text-[#A85124] hover:bg-[#EDD6C0]'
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

          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-4 py-2.5 text-sm font-semibold text-[#2B2118] transition-colors hover:border-[#CBBBA3] hover:bg-[#EDE4D6]"
          >
            <Download className="h-4 w-4 text-[#A85124]" />
            Export Backup (.json)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-4 py-2.5 text-sm font-semibold text-[#2B2118] transition-colors hover:border-[#CBBBA3] hover:bg-[#EDE4D6]"
          >
            <Upload className="h-4 w-4 text-[#3F6A4F]" />
            Import Backup (.json)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={ownedCount === 0}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#9F3A32]/30 bg-[#F8E5E3]/70 px-4 py-2.5 text-sm font-semibold text-[#9F3A32] transition-colors hover:bg-[#F8E5E3] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" />
              Clear Inventory
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearBar();
                  setConfirmClear(false);
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-[#9F3A32] px-3 py-2 text-xs font-semibold text-[#FCF9F4] hover:bg-[#822E27]"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[44px] rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-2 text-xs font-semibold text-[#2B2118] hover:bg-[#EDE4D6]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#6B5B4D]">{label}</span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <div className="mt-1.5 font-serif text-2xl font-bold text-[#2B2118]">
        {value}
      </div>
    </div>
  );
}
