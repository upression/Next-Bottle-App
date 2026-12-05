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
import {
  clearBottles,
  createCustomIngredient,
  deleteBottle,
  deleteCustomIngredient,
  exportBottleDatabase,
  getAllBottles,
  getAllCustomIngredients,
  importBottleDatabase,
  saveBottles,
} from './lib/bottleDb.js';
import NavMenu from './components/NavMenu.jsx';
import NextBottleHero from './components/NextBottleHero.jsx';
import NextBottleList from './components/NextBottleList.jsx';
import CocktailGrid from './components/CocktailGrid.jsx';
import InventoryView from './components/InventoryView.jsx';
import ScanBottleView from './components/ScanBottleView.jsx';
import ProfileView from './components/ProfileView.jsx';
import CocktailModal from './components/CocktailModal.jsx';

const PANTRY_EXTRAS = ['lime_juice', 'lemon_juice', 'club_soda'];

const BUILT_IN_IDS_SET = new Set(ingredientsData.map((i) => i.id));

function loadInitialOwnedIds() {
  // Preserve both built-in IDs and any persisted custom_* IDs until IndexedDB hydrates
  return loadOwnedIds().filter(
    (id) => BUILT_IN_IDS_SET.has(id) || id.startsWith('custom_')
  );
}

export default function App() {
  const [customIngredients, setCustomIngredients] = useState([]);
  const [scannedBottles, setScannedBottles] = useState([]);

  const allIngredients = useMemo(
    () => [...ingredientsData, ...customIngredients],
    [customIngredients]
  );

  const validIdsSet = useMemo(
    () => new Set(allIngredients.map((i) => i.id)),
    [allIngredients]
  );

  const ingredientsById = useMemo(
    () => new Map(allIngredients.map((i) => [i.id, i])),
    [allIngredients]
  );

  const [ownedIds, setOwnedIds] = useState(() => loadInitialOwnedIds());
  const [profile, setProfile] = useState(() => loadProfile());
  const [inventoryMeta, setInventoryMeta] = useState(() => loadInventoryMeta());

  const [activeView, setActiveView] = useState('next-bottle');
  const [menuOpen, setMenuOpen] = useState(false);

  const [bottlesOnly, setBottlesOnly] = useState(false);
  const [assumePantry, setAssumePantry] = useState(false);
  const [selectedCocktail, setSelectedCocktail] = useState(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  // Hydrate dynamic IndexedDB stores (bottles + custom ingredients) on mount
  useEffect(() => {
    let active = true;
    Promise.all([getAllBottles(), getAllCustomIngredients()])
      .then(([loadedBottles, loadedCustom]) => {
        if (!active) return;
        setScannedBottles(loadedBottles);
        setCustomIngredients(loadedCustom);
        const hydratedValidIds = new Set([
          ...BUILT_IN_IDS_SET,
          ...loadedCustom.map((c) => c.id),
        ]);
        setOwnedIds((prev) => {
          const filtered = prev.filter((id) => hydratedValidIds.has(id));
          return filtered.length === prev.length ? prev : filtered;
        });
      })
      .catch(() => {
        // Fallback safely if storage cannot be read
      });

    return () => {
      active = false;
    };
  }, []);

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
      for (const ing of allIngredients) {
        if (ing.category === 'pantry' || PANTRY_EXTRAS.includes(ing.id)) {
          set.add(ing.id);
        }
      }
    }
    return set;
  }, [ownedIds, assumePantry, allIngredients]);

  const analysis = useMemo(
    () =>
      analyzeBar(ownedIds, cocktailsData, allIngredients, {
        bottlesOnly,
        assumePantry,
      }),
    [ownedIds, allIngredients, bottlesOnly, assumePantry]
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
    if (!id || (!validIdsSet.has(id) && !id.startsWith('custom_'))) return;
    if (ownedSet.has(id)) return;
    const ing = ingredientsById.get(id);
    const prev = ownedIds;
    setOwnedIds((curr) => (curr.includes(id) ? curr : [...curr, id]));
    ensureMetaForIds([id]);
    showUndoToast(`Added ${ing?.name || id} to your inventory`, prev);
  };

  const handleCreateCustomIngredient = async (input) => {
    const created = await createCustomIngredient(input);
    setCustomIngredients((prev) =>
      prev.some((c) => c.id === created.id)
        ? prev.map((c) => (c.id === created.id ? created : c))
        : [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
    );
    if (!ownedSet.has(created.id)) {
      const prevOwned = ownedIds;
      setOwnedIds((curr) =>
        curr.includes(created.id) ? curr : [...curr, created.id]
      );
      ensureMetaForIds([created.id]);
      showUndoToast(
        `Added custom ingredient "${created.name}" to your inventory`,
        prevOwned
      );
    }
    return created;
  };

  const handleDeleteCustomIngredient = async (id) => {
    const target = customIngredients.find((c) => c.id === id);
    await deleteCustomIngredient(id);
    setCustomIngredients((prev) => prev.filter((c) => c.id !== id));
    const prevOwned = ownedIds;
    setOwnedIds((curr) => curr.filter((item) => item !== id));
    setInventoryMeta((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (target) {
      showUndoToast(`Deleted custom ingredient "${target.name}"`, prevOwned);
    }
  };

  const handleSaveScannedBottles = async (records) => {
    const list = Array.isArray(records) ? records : [records];
    await saveBottles(list);
    const updated = await getAllBottles();
    setScannedBottles(updated);
    return updated;
  };

  const handleDeleteScannedBottle = async (id) => {
    await deleteBottle(id);
    const updated = await getAllBottles();
    setScannedBottles(updated);
  };

  const handleClearScannedBottles = async () => {
    await clearBottles();
    setScannedBottles([]);
  };

  const handleExportBottleDatabase = async () => {
    const json = await exportBottleDatabase();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `next-bottle-database-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportBottleDatabase = async (jsonString) => {
    const result = await importBottleDatabase(jsonString);
    setScannedBottles(result.bottles);
    setCustomIngredients(result.customIngredients);
    return {
      addedBottles: result.addedBottles,
      addedIngredients: result.addedIngredients,
    };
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
    const json = exportBarBackup({
      profile,
      ownedIds,
      inventoryMeta,
      customIngredients,
      scannedBottles,
    });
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

    if (
      parsed.customIngredients.length > 0 ||
      parsed.scannedBottles.length > 0
    ) {
      importBottleDatabase(
        JSON.stringify({
          version: 1,
          bottles: parsed.scannedBottles,
          customIngredients: parsed.customIngredients,
        })
      )
        .then((res) => {
          setScannedBottles(res.bottles);
          setCustomIngredients(res.customIngredients);
        })
        .catch(() => {
          // Ignore DB sync error on backup restore
        });
    }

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
        scannedCount={scannedBottles.length}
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
            ingredients={allIngredients}
            ownedIds={ownedIds}
            ownedSet={ownedSet}
            effectiveOwnedSet={effectiveOwnedSet}
            assumePantry={assumePantry}
            inventoryMeta={inventoryMeta}
            scannedBottles={scannedBottles}
            presets={STARTER_PRESETS}
            onToggleIngredient={handleToggleIngredient}
            onSetLevel={handleSetLevel}
            onDeleteCustomIngredient={handleDeleteCustomIngredient}
            onApplyPreset={handleApplyPreset}
            onClearBar={handleClearBar}
            onOpenScanner={() => setActiveView('scan')}
          />
        )}

        {activeView === 'scan' && (
          <ScanBottleView
            ingredients={allIngredients}
            ingredientsById={ingredientsById}
            cocktails={cocktailsData}
            ownedSet={ownedSet}
            effectiveOwnedSet={effectiveOwnedSet}
            bottles={scannedBottles}
            onAddIngredientById={handleAddIngredientById}
            onCreateCustomIngredient={handleCreateCustomIngredient}
            onSaveBottles={handleSaveScannedBottles}
            onDeleteBottle={handleDeleteScannedBottle}
            onClearBottles={handleClearScannedBottles}
            onImportDatabase={handleImportBottleDatabase}
            onExportDatabase={handleExportBottleDatabase}
          />
        )}

        {activeView === 'profile' && (
          <ProfileView
            profile={profile}
            onUpdateProfile={setProfile}
            ingredients={allIngredients}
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
