import { useEffect, useMemo, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import ingredientsData from './data/ingredients.json';
import cocktailsData from './data/cocktails.json';
import { analyzeBar, STARTER_PRESETS } from './lib/analyzer.js';
import {
  buildShareUrl,
  loadOwnedIds,
  saveOwnedIds,
} from './lib/urlState.js';
import {
  exportBarBackup,
  loadInventoryMeta,
  loadProfile,
  parseBarBackup,
  saveInventoryMeta,
  saveProfile,
} from './lib/profileStore.js';
import { loadScannedBottles } from './lib/scannedBottlesStore.js';
import NavMenu from './components/NavMenu.jsx';
import NextBottleHero from './components/NextBottleHero.jsx';
import NextBottleList from './components/NextBottleList.jsx';
import CocktailGrid from './components/CocktailGrid.jsx';
import InventoryView from './components/InventoryView.jsx';
import ScanBottleView from './components/ScanBottleView.jsx';
import ProfileView from './components/ProfileView.jsx';
import CocktailModal from './components/CocktailModal.jsx';

const PANTRY_EXTRAS = ['lime_juice', 'lemon_juice', 'club_soda'];

export default function App() {
  const validIdsSet = useMemo(
    () => new Set(ingredientsData.map((i) => i.id)),
    []
  );

  const ingredientsById = useMemo(
    () => new Map(ingredientsData.map((i) => [i.id, i])),
    []
  );

  const [ownedIds, setOwnedIds] = useState(() => loadOwnedIds(validIdsSet));
  const [profile, setProfile] = useState(() => loadProfile());
  const [inventoryMeta, setInventoryMeta] = useState(() => loadInventoryMeta());
  const [scannedCount, setScannedCount] = useState(
    () => loadScannedBottles().length
  );

  const [activeView, setActiveView] = useState('next-bottle');
  const [menuOpen, setMenuOpen] = useState(false);

  const [bottlesOnly, setBottlesOnly] = useState(false);
  const [assumePantry, setAssumePantry] = useState(false);
  const [selectedCocktail, setSelectedCocktail] = useState(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    saveOwnedIds(ownedIds);
  }, [ownedIds]);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  useEffect(() => {
    saveInventoryMeta(inventoryMeta);
  }, [inventoryMeta]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const ownedSet = useMemo(() => new Set(ownedIds), [ownedIds]);

  const effectiveOwnedSet = useMemo(() => {
    const set = new Set(ownedIds);
    if (assumePantry) {
      for (const ing of ingredientsData) {
        if (ing.category === 'pantry' || PANTRY_EXTRAS.includes(ing.id)) {
          set.add(ing.id);
        }
      }
    }
    return set;
  }, [ownedIds, assumePantry]);

  const analysis = useMemo(
    () =>
      analyzeBar(ownedIds, cocktailsData, ingredientsData, {
        bottlesOnly,
        assumePantry,
      }),
    [ownedIds, bottlesOnly, assumePantry]
  );

  const showUndoToast = (message, previousOwnedIds) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, previousOwnedIds });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 6000);
  };

  const handleUndo = () => {
    if (!toast) return;
    setOwnedIds(toast.previousOwnedIds);
    setToast(null);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  };

  const ensureMetaForIds = (ids) => {
    const now = new Date().toISOString();
    setInventoryMeta((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of ids) {
        if (!next[id]) {
          next[id] = { level: 'full', addedAt: now };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const handleToggleIngredient = (id) => {
    setOwnedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      ensureMetaForIds([id]);
      return [...prev, id];
    });
  };

  const handleAddIngredientById = (id) => {
    if (!validIdsSet.has(id) || ownedSet.has(id)) return;
    const ing = ingredientsById.get(id);
    const prev = ownedIds;
    setOwnedIds([...prev, id]);
    ensureMetaForIds([id]);
    showUndoToast(
      `Added ${ing?.name || id} to your inventory`,
      prev
    );
  };

  const handleSetLevel = (id, level) => {
    setInventoryMeta((prev) => ({
      ...prev,
      [id]: {
        level,
        addedAt: prev[id]?.addedAt || new Date().toISOString(),
      },
    }));
  };

  const handleSimulateBuy = (ingredient, unlockCount) => {
    if (ownedSet.has(ingredient.id)) return;
    const prev = ownedIds;
    setOwnedIds([...prev, ingredient.id]);
    ensureMetaForIds([ingredient.id]);
    showUndoToast(
      `Added ${ingredient.name}${
        unlockCount
          ? ` — unlocked ${unlockCount} ${
              unlockCount === 1 ? 'cocktail' : 'cocktails'
            }`
          : ''
      }`,
      prev
    );
  };

  const handleSimulateBuyCombo = (pair, unlockCount) => {
    const prev = ownedIds;
    const pairIds = pair.map((i) => i.id);
    const next = [...new Set([...prev, ...pairIds])];
    setOwnedIds(next);
    ensureMetaForIds(pairIds);
    showUndoToast(
      `Added ${pair.map((i) => i.name).join(' + ')} — unlocked ${unlockCount} ${
        unlockCount === 1 ? 'cocktail' : 'cocktails'
      }`,
      prev
    );
  };

  const handleApplyPreset = (preset) => {
    const prev = ownedIds;
    const validPresetIds = preset.ingredients.filter((id) =>
      validIdsSet.has(id)
    );
    setOwnedIds(validPresetIds);
    ensureMetaForIds(validPresetIds);
    showUndoToast(`Loaded "${preset.name}" preset`, prev);
  };

  const handleClearBar = () => {
    if (ownedIds.length === 0) return;
    const prev = ownedIds;
    setOwnedIds([]);
    showUndoToast('Cleared your bar inventory', prev);
  };

  const handleShareBar = async () => {
    const url = buildShareUrl(ownedIds);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2500);
    } catch {
      window.prompt('Copy your shareable bar URL:', url);
    }
  };

  const handleExportBackup = () => {
    const json = exportBarBackup({ profile, ownedIds, inventoryMeta });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `next-bottle-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (jsonString) => {
    const parsed = parseBarBackup(jsonString, validIdsSet);
    const prev = ownedIds;
    setProfile(parsed.profile);
    setOwnedIds(parsed.ownedIds);
    setInventoryMeta(parsed.inventoryMeta);
    showUndoToast(
      `Restored "${parsed.profile.barName}" (${parsed.ownedIds.length} items)`,
      prev
    );
  };

  return (
    <div className="min-h-screen bg-[#F5EFE6] text-[#2B2118] selection:bg-[#A85124]/20 selection:text-[#2B2118]">
      {/* Sticky Top Header + Menu Dropdown */}
      <NavMenu
        activeView={activeView}
        onSelectView={setActiveView}
        menuOpen={menuOpen}
        onToggleMenu={() => setMenuOpen((o) => !o)}
        onCloseMenu={() => setMenuOpen(false)}
        profile={profile}
        ownedCount={ownedIds.length}
        canMakeCount={analysis.canMake.length}
        scannedCount={scannedCount}
        presets={STARTER_PRESETS}
        onApplyPreset={handleApplyPreset}
        onClearBar={handleClearBar}
        onShareBar={handleShareBar}
        copiedShare={copiedShare}
      />

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-3.5 py-5 sm:px-6 sm:py-8">
        {activeView === 'next-bottle' && (
          <div className="space-y-6">
            <NextBottleHero
              topRecommendation={analysis.nextBottles[0] || null}
              twoBottleCombos={analysis.twoBottleCombos}
              ownedCount={ownedIds.length}
              totalCocktails={cocktailsData.length}
              canMakeCount={analysis.canMake.length}
              bottlesOnly={bottlesOnly}
              assumePantry={assumePantry}
              onToggleBottlesOnly={setBottlesOnly}
              onToggleAssumePantry={setAssumePantry}
              onSimulateBuy={handleSimulateBuy}
              onSimulateBuyCombo={handleSimulateBuyCombo}
              onSelectCocktail={setSelectedCocktail}
            />

            <NextBottleList
              nextBottles={analysis.nextBottles}
              onSimulateBuy={handleSimulateBuy}
              onSelectCocktail={setSelectedCocktail}
            />
          </div>
        )}

        {activeView === 'can-make' && (
          <CocktailGrid
            cocktails={analysis.canMake}
            onSelectCocktail={setSelectedCocktail}
          />
        )}

        {activeView === 'inventory' && (
          <InventoryView
            ingredients={ingredientsData}
            ownedIds={ownedIds}
            ownedSet={ownedSet}
            effectiveOwnedSet={effectiveOwnedSet}
            assumePantry={assumePantry}
            inventoryMeta={inventoryMeta}
            presets={STARTER_PRESETS}
            onToggleIngredient={handleToggleIngredient}
            onSetLevel={handleSetLevel}
            onApplyPreset={handleApplyPreset}
            onClearBar={handleClearBar}
            onOpenScanner={() => setActiveView('scan')}
          />
        )}

        {activeView === 'scan' && (
          <ScanBottleView
            ingredients={ingredientsData}
            ingredientsById={ingredientsById}
            ownedSet={ownedSet}
            onAddIngredientById={handleAddIngredientById}
            onQueueCountChange={setScannedCount}
          />
        )}

        {activeView === 'profile' && (
          <ProfileView
            profile={profile}
            onUpdateProfile={setProfile}
            ingredients={ingredientsData}
            ownedSet={ownedSet}
            ownedCount={ownedIds.length}
            canMakeCount={analysis.canMake.length}
            totalCocktails={cocktailsData.length}
            onShareBar={handleShareBar}
            copiedShare={copiedShare}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onClearBar={handleClearBar}
          />
        )}
      </main>

      {/* Undo Toast */}
      {toast && (
        <div className="fixed bottom-4 left-1/2 z-40 flex w-[min(calc(100vw-2rem),28rem)] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-[#2B2118]/15 bg-[#2B2118] px-4 py-3 text-sm text-[#FCF9F4] shadow-xl shadow-[#2B2118]/25">
          <span className="truncate">{toast.message}</span>
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-[#FCF9F4] px-3 py-1 text-xs font-semibold text-[#2B2118] transition-colors hover:bg-[#EDE4D6]"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </button>
        </div>
      )}

      {/* Cocktail Recipe Modal */}
      <CocktailModal
        cocktail={selectedCocktail}
        ingredientsById={ingredientsById}
        effectiveOwnedSet={effectiveOwnedSet}
        onClose={() => setSelectedCocktail(null)}
        onAddIngredient={(ing) => handleSimulateBuy(ing)}
      />
    </div>
  );
}
