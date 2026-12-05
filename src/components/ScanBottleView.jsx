import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clipboard,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flashlight,
  FlashlightOff,
  ImagePlus,
  KeyRound,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  SwitchCamera,
  Tag,
  Trash2,
  Upload,
  Wifi,
  Wine,
  X,
  Zap,
} from 'lucide-react';
import {
  AVAILABLE_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  clearGeminiApiKey,
  getGeminiApiKey,
  getGeminiModel,
  hasEnvApiKey,
  runMockBottleScan,
  saveGeminiApiKey,
  saveGeminiModel,
  scanBottleWithGemini,
  verifyGeminiApiKey,
} from '../lib/bottleScanner.js';
import {
  extractImageFileFromClipboard,
  extractImageFileFromDataTransfer,
  prepareBottleImageFromFile,
  prepareBottleImageFromVideo,
} from '../lib/imageCapture.js';
import { CATEGORY_META } from './BarSidebar.jsx';

const CATEGORY_OPTIONS = [
  { value: 'spirit', label: 'Base Spirit' },
  { value: 'modifier', label: 'Liqueur / Modifier' },
  { value: 'mixer', label: 'Mixer / Juice' },
  { value: 'pantry', label: 'Pantry / Syrup' },
];

const FALLBACK_MODELS = [
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (Best accuracy)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fastest)' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash Latest' },
];

function formatTimestamp(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatLatency(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function getShortModelLabel(modelId, models) {
  const found = (models || []).find((m) => m.id === modelId);
  if (found?.label) {
    return found.label.replace(/\s*\([^)]*\)\s*$/, '').trim();
  }
  return modelId || DEFAULT_GEMINI_MODEL || 'gemini-3.5-flash';
}

function computeUnlockedCocktails(candidateId, cocktails, effectiveOwnedSet) {
  if (!candidateId || !Array.isArray(cocktails) || cocktails.length === 0) {
    return [];
  }
  if (effectiveOwnedSet?.has(candidateId)) {
    return [];
  }

  const nextOwned = new Set(effectiveOwnedSet || []);
  nextOwned.add(candidateId);

  const unlocked = [];
  for (const cocktail of cocktails) {
    const slots = cocktail?.ingredients || [];
    if (slots.length === 0) continue;

    let wasMakeable = true;
    let isNowMakeable = true;

    for (const slot of slots) {
      const alts = Array.isArray(slot.alternatives) ? slot.alternatives : [];
      const hadSlot =
        effectiveOwnedSet?.has(slot.id) ||
        alts.some((altId) => effectiveOwnedSet?.has(altId));
      if (!hadSlot) {
        wasMakeable = false;
      }

      const hasSlotNow =
        nextOwned.has(slot.id) || alts.some((altId) => nextOwned.has(altId));
      if (!hasSlotNow) {
        isNowMakeable = false;
        break;
      }
    }

    if (!wasMakeable && isNowMakeable) {
      unlocked.push(cocktail);
    }
  }

  unlocked.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  return unlocked;
}

function formatBottleDisplayName(brand, productName) {
  const b = typeof brand === 'string' ? brand.trim() : '';
  const p = typeof productName === 'string' ? productName.trim() : '';
  if (b && p) {
    return p.toLowerCase().includes(b.toLowerCase()) ? p : `${b} ${p}`;
  }
  return p || b || '';
}

function createDraftFromBottle(bottle, index) {
  const brand = typeof bottle?.brand === 'string' ? bottle.brand.trim() : '';
  const productName =
    typeof bottle?.productName === 'string' ? bottle.productName.trim() : '';
  const matchedIngredientId =
    typeof bottle?.matchedIngredientId === 'string'
      ? bottle.matchedIngredientId.trim()
      : '';
  const defaultCustomName = formatBottleDisplayName(brand, productName);

  const rawAlts = Array.isArray(bottle?.alternativeIngredientIds)
    ? bottle.alternativeIngredientIds
        .filter((id) => typeof id === 'string' && id.trim())
        .map((id) => id.trim())
    : [];

  return {
    _draftKey: `draft-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
    brand,
    productName,
    style: typeof bottle?.style === 'string' ? bottle.style.trim() : '',
    matchedIngredientId,
    initialMatchedIngredientId: matchedIngredientId,
    alternativeIngredientIds: Array.from(new Set(rawAlts)),
    suggestedCategory: bottle?.suggestedCategory || 'spirit',
    isBottle: typeof bottle?.isBottle === 'boolean' ? bottle.isBottle : true,
    abv: typeof bottle?.abv === 'string' ? bottle.abv.trim() : '',
    volume: typeof bottle?.volume === 'string' ? bottle.volume.trim() : '',
    tastingNotes: Array.isArray(bottle?.tastingNotes)
      ? Array.from(
          new Set(
            bottle.tastingNotes
              .filter((n) => typeof n === 'string')
              .map((n) => n.trim().toLowerCase())
              .filter(Boolean)
          )
        )
      : [],
    labelText:
      typeof bottle?.labelText === 'string' ? bottle.labelText.trim() : '',
    confidence: bottle?.confidence || 'medium',
    notes: typeof bottle?.notes === 'string' ? bottle.notes.trim() : '',
    createCustomIngredient: !matchedIngredientId,
    customIngredientName: defaultCustomName,
    customNameTouched: false,
    saved: false,
  };
}

function normalizeScanResult(result, isDemo) {
  const rawBottles = Array.isArray(result?.bottles)
    ? result.bottles
    : result && (result.brand || result.productName || result.matchedIngredientId)
      ? [result]
      : [];

  const drafts = rawBottles.map((bottle, idx) =>
    createDraftFromBottle(bottle, idx)
  );

  const imageQuality =
    result?.imageQuality === 'good' ||
    result?.imageQuality === 'fair' ||
    result?.imageQuality === 'poor'
      ? result.imageQuality
      : drafts.length > 0
        ? 'good'
        : 'poor';

  return {
    drafts,
    meta: {
      imageQuality,
      retakeHint:
        typeof result?.retakeHint === 'string' ? result.retakeHint.trim() : '',
      modelUsed:
        typeof result?.modelUsed === 'string' ? result.modelUsed.trim() : '',
      latencyMs:
        typeof result?.latencyMs === 'number' && Number.isFinite(result.latencyMs)
          ? result.latencyMs
          : 0,
      isDemo,
    },
  };
}

function isAbortError(err) {
  return (
    err?.name === 'AbortError' ||
    (typeof err?.message === 'string' &&
      err.message.toLowerCase().includes('abort'))
  );
}

export default function ScanBottleView({
  ingredients = [],
  ingredientsById,
  cocktails = [],
  ownedSet,
  effectiveOwnedSet,
  bottles = [],
  onAddIngredientById = () => {},
  onCreateCustomIngredient,
  onSaveBottles,
  onDeleteBottle,
  onClearBottles,
  onImportDatabase,
  onExportDatabase,
}) {
  const modelOptions = useMemo(
    () =>
      Array.isArray(AVAILABLE_GEMINI_MODELS) && AVAILABLE_GEMINI_MODELS.length > 0
        ? AVAILABLE_GEMINI_MODELS
        : FALLBACK_MODELS,
    []
  );

  const resolvedIngredientsById = useMemo(() => {
    if (ingredientsById instanceof Map) return ingredientsById;
    return new Map((ingredients || []).map((ing) => [ing.id, ing]));
  }, [ingredients, ingredientsById]);

  const resolvedOwnedSet = useMemo(
    () => (ownedSet instanceof Set ? ownedSet : new Set(ownedSet || [])),
    [ownedSet]
  );

  const resolvedEffectiveOwnedSet = useMemo(
    () =>
      effectiveOwnedSet instanceof Set
        ? effectiveOwnedSet
        : resolvedOwnedSet,
    [effectiveOwnedSet, resolvedOwnedSet]
  );

  // API key & model settings state
  const [apiKeyPresent, setApiKeyPresent] = useState(() =>
    Boolean(getGeminiApiKey())
  );
  const [envKeyActive] = useState(() => hasEnvApiKey());
  const [selectedModel, setSelectedModel] = useState(
    () => getGeminiModel?.() || DEFAULT_GEMINI_MODEL || 'gemini-3.5-flash'
  );
  const [keyPanelOpen, setKeyPanelOpen] = useState(false);
  const [keyInput, setKeyInput] = useState(() =>
    hasEnvApiKey() ? '' : getGeminiApiKey()
  );
  const [showKey, setShowKey] = useState(false);
  const [keyNotice, setKeyNotice] = useState('');
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState(null); // { ok, model, latencyMs, message }

  // Camera & capture state
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const takePhotoInputRef = useRef(null);
  const uploadPhotoInputRef = useRef(null);
  const importDbInputRef = useRef(null);
  const scanAbortRef = useRef(null);
  const verifyAbortRef = useRef(null);
  const dragDepthRef = useRef(0);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState('environment');
  const [switchingCamera, setSwitchingCamera] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [autoScan, setAutoScan] = useState(true);

  // Scan & review state
  const [scanning, setScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState('');
  const [scanError, setScanError] = useState('');
  const [scanMeta, setScanMeta] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [activeDraftIndex, setActiveDraftIndex] = useState(0);
  const [tastingNoteInput, setTastingNoteInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState('');

  // Scanned bottle library state
  const [librarySearch, setLibrarySearch] = useState('');
  const [confirmClearLibrary, setConfirmClearLibrary] = useState(false);
  const [libraryFeedback, setLibraryFeedback] = useState('');
  const [libraryError, setLibraryError] = useState('');

  const groupedIngredients = useMemo(() => {
    const groups = { spirit: [], modifier: [], mixer: [], pantry: [] };
    for (const ing of ingredients || []) {
      if (groups[ing.category]) groups[ing.category].push(ing);
    }
    for (const key of Object.keys(groups)) {
      groups[key].sort((a, b) => a.name.localeCompare(b.name));
    }
    return groups;
  }, [ingredients]);

  const activeDraft = drafts[activeDraftIndex] || null;
  const unsavedDraftCount = useMemo(
    () => drafts.filter((d) => !d.saved).length,
    [drafts]
  );

  // Cocktails unlocked preview for active draft's matched ingredient
  const activeUnlockedCocktails = useMemo(() => {
    if (!activeDraft?.matchedIngredientId) return [];
    return computeUnlockedCocktails(
      activeDraft.matchedIngredientId,
      cocktails,
      resolvedEffectiveOwnedSet
    );
  }, [activeDraft?.matchedIngredientId, cocktails, resolvedEffectiveOwnedSet]);

  // Quick-pick alternative ingredient candidates for active draft
  const activeQuickPickIds = useMemo(() => {
    if (!activeDraft) return [];
    const candidates = [
      ...(activeDraft.alternativeIngredientIds || []),
      ...(activeDraft.initialMatchedIngredientId &&
      activeDraft.initialMatchedIngredientId !== activeDraft.matchedIngredientId
        ? [activeDraft.initialMatchedIngredientId]
        : []),
    ];
    return Array.from(new Set(candidates)).filter(
      (id) =>
        id &&
        id !== activeDraft.matchedIngredientId &&
        resolvedIngredientsById.has(id)
    );
  }, [activeDraft, resolvedIngredientsById]);

  // Filtered library bottles
  const filteredBottles = useMemo(() => {
    const list = Array.isArray(bottles) ? bottles : [];
    const q = librarySearch.trim().toLowerCase();
    if (!q) return list;

    return list.filter((item) => {
      const matchedName = item.matchedIngredientId
        ? resolvedIngredientsById.get(item.matchedIngredientId)?.name || ''
        : '';
      const haystack = [
        item.brand,
        item.productName,
        item.style,
        item.notes,
        item.abv,
        matchedName,
        ...(Array.isArray(item.tastingNotes) ? item.tastingNotes : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [bottles, librarySearch, resolvedIngredientsById]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
    setTorchSupported(false);
    setTorchEnabled(false);
  }, []);

  const abortActiveScan = useCallback(() => {
    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
      scanAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (scanAbortRef.current) {
        scanAbortRef.current.abort();
        scanAbortRef.current = null;
      }
      if (verifyAbortRef.current) {
        verifyAbortRef.current.abort();
        verifyAbortRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen, cameraFacingMode]);

  useEffect(() => {
    setTastingNoteInput('');
  }, [activeDraftIndex, drafts.length]);

  // API key & model handlers
  const handleModelChange = (e) => {
    const nextModel = e.target.value;
    setSelectedModel(nextModel);
    saveGeminiModel?.(nextModel);
    setConnectionStatus(null);
  };

  const handleSaveKey = (e) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) return;
    saveGeminiApiKey(trimmed);
    setApiKeyPresent(Boolean(getGeminiApiKey()));
    setConnectionStatus(null);
    setKeyNotice('Gemini API key saved locally in your browser.');
    setTimeout(() => setKeyNotice(''), 3500);
  };

  const handleClearKey = () => {
    clearGeminiApiKey();
    setKeyInput('');
    setApiKeyPresent(Boolean(getGeminiApiKey()));
    setConnectionStatus(null);
    setKeyNotice('Cleared saved browser API key.');
    setTimeout(() => setKeyNotice(''), 3500);
  };

  const handleTestConnection = async () => {
    if (verifyAbortRef.current) {
      verifyAbortRef.current.abort();
    }
    const controller = new AbortController();
    verifyAbortRef.current = controller;

    setTestingConnection(true);
    setConnectionStatus(null);

    try {
      const candidateKey = keyInput.trim() || undefined;
      const result = await verifyGeminiApiKey({
        apiKey: candidateKey,
        model: selectedModel,
        signal: controller.signal,
      });
      setConnectionStatus(result);
    } catch (err) {
      if (!isAbortError(err)) {
        setConnectionStatus({
          ok: false,
          model: selectedModel,
          latencyMs: 0,
          message: err?.message || 'Could not reach Gemini API.',
        });
      }
    } finally {
      if (verifyAbortRef.current === controller) {
        verifyAbortRef.current = null;
      }
      setTestingConnection(false);
    }
  };

  // Gemini & Demo scan runners
  const runGeminiScan = useCallback(
    async (photo) => {
      if (!photo) return;
      abortActiveScan();

      const controller = new AbortController();
      scanAbortRef.current = controller;

      setScanning(true);
      setScanError('');
      setScanNotice('');
      setSaveFeedback('');

      try {
        const result = await scanBottleWithGemini({
          base64Data: photo.base64Data,
          mimeType: photo.mimeType,
          ingredients,
          model: selectedModel,
          signal: controller.signal,
        });

        const normalized = normalizeScanResult(result, false);
        setScanMeta(normalized.meta);
        setDrafts(normalized.drafts);
        setActiveDraftIndex(0);
      } catch (err) {
        if (isAbortError(err)) {
          setScanNotice('Scan canceled. You can scan again or retake the photo.');
        } else {
          setScanError(err?.message || 'Gemini bottle scan failed.');
        }
      } finally {
        if (scanAbortRef.current === controller) {
          scanAbortRef.current = null;
        }
        setScanning(false);
      }
    },
    [abortActiveScan, ingredients, selectedModel]
  );

  const handleCancelScan = () => {
    abortActiveScan();
    setScanning(false);
    setScanNotice('Scan canceled. You can scan again or choose another photo.');
  };

  const handleDemoScan = async () => {
    abortActiveScan();
    setScanning(true);
    setScanError('');
    setScanNotice('');
    setSaveFeedback('');

    try {
      const result = await runMockBottleScan(ingredients);
      const normalized = normalizeScanResult(result, true);
      setScanMeta(normalized.meta);
      setDrafts(normalized.drafts);
      setActiveDraftIndex(0);
    } catch (err) {
      setScanError(err?.message || 'Demo scan failed.');
    } finally {
      setScanning(false);
    }
  };

  // Camera controls
  const startCameraStream = useCallback(
    async (requestedFacing = 'environment') => {
      setCameraError('');
      setScanError('');
      setScanNotice('');
      setSaveFeedback('');

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraError(
          'Live camera is unavailable in this browser or requires HTTPS. Use "Take Photo" or "Upload Photo" below.'
        );
        return false;
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        let canTorch = false;
        try {
          const caps = track?.getCapabilities?.();
          canTorch = Boolean(caps && 'torch' in caps && caps.torch);
        } catch {
          canTorch = false;
        }

        setCameraFacingMode(requestedFacing);
        setTorchSupported(canTorch);
        setTorchEnabled(false);
        setCameraOpen(true);

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        return true;
      } catch (err) {
        const reason =
          err?.name === 'NotAllowedError'
            ? 'Camera permission was denied.'
            : err?.name === 'NotFoundError'
              ? 'No camera was detected on this device.'
              : 'Live camera could not start (mobile browsers often require HTTPS for live video).';
        setCameraError(
          `${reason} Use "Take Photo" or "Upload Photo" instead to snap or pick a bottle photo.`
        );
        return false;
      }
    },
    []
  );

  const handleOpenCamera = async () => {
    abortActiveScan();
    setCapturedPhoto(null);
    setDrafts([]);
    setScanMeta(null);
    await startCameraStream(cameraFacingMode);
  };

  const handleFlipCamera = async () => {
    if (switchingCamera) return;
    setSwitchingCamera(true);
    const nextFacing =
      cameraFacingMode === 'environment' ? 'user' : 'environment';
    await startCameraStream(nextFacing);
    setSwitchingCamera(false);
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !torchSupported) return;
    const nextTorch = !torchEnabled;
    try {
      await track.applyConstraints({ advanced: [{ torch: nextTorch }] });
      setTorchEnabled(nextTorch);
    } catch {
      setTorchSupported(false);
      setTorchEnabled(false);
    }
  };

  const acceptPreparedPhoto = useCallback(
    (photo) => {
      setCapturedPhoto(photo);
      setDrafts([]);
      setScanMeta(null);
      setActiveDraftIndex(0);
      setScanError('');
      setScanNotice('');
      setSaveFeedback('');

      if (autoScan && apiKeyPresent) {
        runGeminiScan(photo);
      }
    },
    [apiKeyPresent, autoScan, runGeminiScan]
  );

  const handleCaptureSnapshot = () => {
    if (!videoRef.current) return;
    try {
      const photo = prepareBottleImageFromVideo(videoRef.current);
      stopCameraStream();
      acceptPreparedPhoto(photo);
    } catch (err) {
      setCameraError(err?.message || 'Could not capture photo from camera.');
    }
  };

  const handleIncomingImageFile = useCallback(
    async (file) => {
      if (!file) return;
      abortActiveScan();
      setCameraError('');
      setScanError('');
      setScanNotice('');
      setSaveFeedback('');
      stopCameraStream();

      try {
        const photo = await prepareBottleImageFromFile(file);
        acceptPreparedPhoto(photo);
      } catch (err) {
        setCameraError(err?.message || 'Could not process the selected image.');
      }
    },
    [abortActiveScan, acceptPreparedPhoto, stopCameraStream]
  );

  // Keep latest file handler accessible to global paste listener without re-binding
  const incomingFileHandlerRef = useRef(handleIncomingImageFile);
  useEffect(() => {
    incomingFileHandlerRef.current = handleIncomingImageFile;
  }, [handleIncomingImageFile]);

  // Global Cmd+V / Ctrl+V image paste support
  useEffect(() => {
    const onPaste = (e) => {
      const imageFile = extractImageFileFromClipboard(e.clipboardData);
      if (!imageFile) return;
      e.preventDefault();
      incomingFileHandlerRef.current(imageFile);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleFileInputChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      await handleIncomingImageFile(file);
    }
  };

  // Drag & Drop handlers on the capture card
  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    const file = extractImageFileFromDataTransfer(e.dataTransfer);
    if (file) {
      await handleIncomingImageFile(file);
    } else {
      setCameraError('Dropped item was not a supported image file.');
    }
  };

  const handleRetake = () => {
    abortActiveScan();
    setScanning(false);
    setCapturedPhoto(null);
    setDrafts([]);
    setScanMeta(null);
    setActiveDraftIndex(0);
    setScanError('');
    setScanNotice('');
    setSaveFeedback('');
  };

  // Active draft field mutation helpers
  const updateActiveDraft = (updater) => {
    setDrafts((prev) =>
      prev.map((d, idx) => {
        if (idx !== activeDraftIndex) return d;
        return typeof updater === 'function' ? updater(d) : { ...d, ...updater };
      })
    );
  };

  const handleSelectMatchedIngredient = (nextId) => {
    const matched = nextId ? resolvedIngredientsById.get(nextId) : null;
    updateActiveDraft((d) => ({
      ...d,
      matchedIngredientId: nextId,
      suggestedCategory: matched?.category || d.suggestedCategory,
      isBottle: matched ? Boolean(matched.isBottle) : d.isBottle,
      createCustomIngredient: nextId ? false : true,
      customIngredientName: d.customNameTouched
        ? d.customIngredientName
        : formatBottleDisplayName(d.brand, d.productName),
    }));
  };

  const handleAddTastingNote = (rawValue) => {
    const raw = typeof rawValue === 'string' ? rawValue : tastingNoteInput;
    const entries = raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (entries.length === 0) return;

    updateActiveDraft((d) => ({
      ...d,
      tastingNotes: Array.from(new Set([...(d.tastingNotes || []), ...entries])),
    }));
    setTastingNoteInput('');
  };

  const handleRemoveTastingNote = (noteToRemove) => {
    updateActiveDraft((d) => ({
      ...d,
      tastingNotes: (d.tastingNotes || []).filter((n) => n !== noteToRemove),
    }));
  };

  // Persist a set of draft indices into IndexedDB + custom ingredients + bar inventory
  const persistDraftsAtIndices = async (indices) => {
    const targets = indices
      .map((idx) => ({ idx, draft: drafts[idx] }))
      .filter(({ draft }) => draft && !draft.saved);

    if (targets.length === 0) return;

    setSaving(true);
    setScanError('');

    try {
      const recordsToSave = [];
      const existingIdsToAdd = [];
      const createdCustomNames = [];
      const savedLabels = [];
      const savedIdxSet = new Set();

      for (const { idx, draft } of targets) {
        let finalMatchedId = draft.matchedIngredientId || null;

        // Dynamically create custom ingredient when unmatched and checked
        if (
          !finalMatchedId &&
          draft.createCustomIngredient &&
          typeof onCreateCustomIngredient === 'function'
        ) {
          const customName = (
            draft.customIngredientName ||
            formatBottleDisplayName(draft.brand, draft.productName)
          ).trim();
          if (customName) {
            const created = await onCreateCustomIngredient({
              name: customName,
              category: draft.suggestedCategory,
              isBottle: draft.isBottle,
              brand: draft.brand.trim(),
              style: draft.style.trim(),
              abv: draft.abv.trim(),
              notes: draft.notes.trim(),
            });
            if (created?.id) {
              finalMatchedId = created.id;
              createdCustomNames.push(created.name || customName);
            }
          }
        } else if (finalMatchedId && !resolvedOwnedSet.has(finalMatchedId)) {
          existingIdsToAdd.push(finalMatchedId);
        }

        const record = {
          brand: draft.brand.trim(),
          productName: draft.productName.trim(),
          style: draft.style.trim(),
          matchedIngredientId: finalMatchedId,
          suggestedCategory: draft.suggestedCategory,
          isBottle: Boolean(draft.isBottle),
          abv: draft.abv.trim(),
          volume: draft.volume.trim(),
          tastingNotes: draft.tastingNotes || [],
          labelText: draft.labelText.trim(),
          confidence: draft.confidence || 'medium',
          notes: draft.notes.trim(),
          thumbnailDataUrl: capturedPhoto?.thumbnailDataUrl || '',
        };

        recordsToSave.push(record);
        savedLabels.push(
          formatBottleDisplayName(record.brand, record.productName) ||
            `Bottle #${idx + 1}`
        );
        savedIdxSet.add(idx);
      }

      if (typeof onSaveBottles === 'function') {
        await onSaveBottles(recordsToSave);
      }

      // Add any matched built-in/existing catalog ingredients not yet owned
      const uniqueExistingIds = Array.from(new Set(existingIdsToAdd));
      for (const id of uniqueExistingIds) {
        onAddIngredientById(id);
      }

      // Compose concise feedback summary
      const summaryParts = [];
      if (recordsToSave.length === 1) {
        summaryParts.push(`Saved "${savedLabels[0]}" to your bottle library`);
      } else {
        summaryParts.push(
          `Saved ${recordsToSave.length} bottles (${savedLabels.join(', ')}) to your library`
        );
      }
      if (createdCustomNames.length > 0) {
        summaryParts.push(
          `created custom ${createdCustomNames.length === 1 ? 'ingredient' : 'ingredients'} (${createdCustomNames.join(', ')})`
        );
      }
      if (uniqueExistingIds.length > 0) {
        const addedNames = uniqueExistingIds
          .map((id) => resolvedIngredientsById.get(id)?.name || id)
          .join(', ');
        summaryParts.push(`added ${addedNames} to My Inventory`);
      }

      setSaveFeedback(`${summaryParts.join(' · ')}.`);

      // Check whether any unsaved bottles remain in this multi-bottle scan
      const remainingIndices = drafts
        .map((d, idx) => (!d.saved && !savedIdxSet.has(idx) ? idx : -1))
        .filter((idx) => idx >= 0);

      if (remainingIndices.length === 0) {
        setDrafts([]);
        setScanMeta(null);
        setCapturedPhoto(null);
        setActiveDraftIndex(0);
      } else {
        setDrafts((prev) =>
          prev.map((d, idx) =>
            savedIdxSet.has(idx) ? { ...d, saved: true } : d
          )
        );
        setActiveDraftIndex(remainingIndices[0]);
      }
    } catch (err) {
      setScanError(err?.message || 'Could not save bottle to database.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveActiveDraft = async (e) => {
    e.preventDefault();
    if (!activeDraft || activeDraft.saved) return;
    await persistDraftsAtIndices([activeDraftIndex]);
  };

  const handleSaveAllDrafts = async () => {
    const unsavedIndices = drafts
      .map((d, idx) => (!d.saved ? idx : -1))
      .filter((idx) => idx >= 0);
    await persistDraftsAtIndices(unsavedIndices);
  };

  const handleDiscardActiveDraft = () => {
    if (drafts.length <= 1) {
      setDrafts([]);
      setScanMeta(null);
      setActiveDraftIndex(0);
      return;
    }
    const nextDrafts = drafts.filter((_, idx) => idx !== activeDraftIndex);
    setDrafts(nextDrafts);
    setActiveDraftIndex((curr) => Math.min(curr, nextDrafts.length - 1));
  };

  // Library import / export / clear handlers
  const handleImportFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || typeof onImportDatabase !== 'function') return;

    setLibraryError('');
    setLibraryFeedback('');
    try {
      const text = await file.text();
      const result = await onImportDatabase(text);
      const bCount = result?.addedBottles ?? 0;
      const iCount = result?.addedIngredients ?? 0;
      setLibraryFeedback(
        `Imported ${bCount} ${bCount === 1 ? 'bottle' : 'bottles'} and ${iCount} custom ${iCount === 1 ? 'ingredient' : 'ingredients'}.`
      );
      setTimeout(() => setLibraryFeedback(''), 5000);
    } catch (err) {
      setLibraryError(err?.message || 'Could not import bottle database JSON.');
    }
  };

  const handleConfirmClearLibrary = async () => {
    setConfirmClearLibrary(false);
    setLibraryError('');
    setLibraryFeedback('');
    try {
      await onClearBottles?.();
      setLibraryFeedback('Cleared your scanned bottle library.');
      setTimeout(() => setLibraryFeedback(''), 3500);
    } catch (err) {
      setLibraryError(err?.message || 'Could not clear bottle library.');
    }
  };

  const showQualityWarning =
    scanMeta &&
    (scanMeta.imageQuality === 'poor' || drafts.length === 0) &&
    !scanning;

  const shortModelName = getShortModelLabel(selectedModel, modelOptions);

  return (
    <section className="space-y-6">
      {/* 1. Header & Gemini API / Model Settings */}
      <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A85124]">
              <Camera className="h-3.5 w-3.5" />
              Gemini Vision Scanner
            </div>
            <h2 className="mt-1 font-serif text-2xl font-bold tracking-tight text-[#2B2118]">
              Scan a Bottle
            </h2>
            <p className="mt-0.5 text-sm text-[#6B5B4D]">
              Capture a single bottle or an entire shelf to read labels, match
              ingredients, preview unlocked cocktails, and build your bottle
              library.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                apiKeyPresent
                  ? 'border-[#3F6A4F]/35 bg-[#E6EFE8] text-[#3F6A4F]'
                  : 'border-[#D9A760]/70 bg-[#FBF0DD] text-[#B45309]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  apiKeyPresent ? 'bg-[#3F6A4F]' : 'bg-[#B45309]'
                }`}
              />
              {apiKeyPresent
                ? `Gemini API Ready · ${shortModelName}`
                : 'API Key Not Set'}
            </span>
          </div>
        </div>

        {/* Collapsible Gemini API Key & Model Settings */}
        <div className="mt-4 overflow-hidden rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70">
          <button
            type="button"
            onClick={() => setKeyPanelOpen((o) => !o)}
            aria-expanded={keyPanelOpen}
            className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[#2B2118] transition-colors hover:bg-[#EDE4D6]/80"
          >
            <span className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#A85124]" />
              Gemini API Key &amp; Model Settings
            </span>
            {keyPanelOpen ? (
              <ChevronUp className="h-4 w-4 text-[#6B5B4D]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#6B5B4D]" />
            )}
          </button>

          {keyPanelOpen && (
            <div className="space-y-4 border-t border-[#DDD1BF] bg-[#FCF9F4] p-4 text-xs text-[#6B5B4D]">
              {/* Model Selector */}
              <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                <div>
                  <label
                    htmlFor="gemini-model-select"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#6B5B4D]"
                  >
                    Vision Model
                  </label>
                  <select
                    id="gemini-model-select"
                    value={selectedModel}
                    onChange={handleModelChange}
                    className="min-h-[42px] w-full rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70 px-3 py-2 text-xs font-medium text-[#2B2118] outline-none focus:border-[#A85124] focus:bg-[#FCF9F4]"
                  >
                    {modelOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={
                      testingConnection || (!apiKeyPresent && !keyInput.trim())
                    }
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#A85124]/40 bg-[#F4E4D4]/70 px-3.5 py-2 text-xs font-semibold text-[#A85124] transition-colors hover:bg-[#A85124] hover:text-[#FCF9F4] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {testingConnection ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Testing...
                      </>
                    ) : (
                      <>
                        <Wifi className="h-3.5 w-3.5" />
                        Test Connection
                      </>
                    )}
                  </button>
                </div>
              </div>

              {connectionStatus && (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                    connectionStatus.ok
                      ? 'border-[#3F6A4F]/35 bg-[#E6EFE8] text-[#233D2D]'
                      : 'border-[#9F3A32]/40 bg-[#F8E5E3] text-[#7D2B24]'
                  }`}
                >
                  {connectionStatus.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#3F6A4F]" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#9F3A32]" />
                  )}
                  <div className="min-w-0">
                    <span>{connectionStatus.message}</span>
                    {connectionStatus.latencyMs > 0 && (
                      <span className="ml-1.5 inline-block rounded-full bg-[#FCF9F4]/80 px-2 py-0.5 font-mono text-[10px]">
                        {formatLatency(connectionStatus.latencyMs)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* API Key Instructions & Input */}
              <div className="border-t border-[#EDE4D6] pt-3">
                <p className="leading-relaxed">
                  For local development, add{' '}
                  <code className="rounded bg-[#EDE4D6] px-1.5 py-0.5 font-mono text-[#2B2118]">
                    VITE_GEMINI_API_KEY=...
                  </code>{' '}
                  to your git-ignored{' '}
                  <code className="rounded bg-[#EDE4D6] px-1.5 py-0.5 font-mono text-[#2B2118]">
                    .env.local
                  </code>{' '}
                  file, or paste a key below (stored only in this browser&apos;s{' '}
                  <code className="rounded bg-[#EDE4D6] px-1 py-0.5 font-mono text-[#2B2118]">
                    localStorage
                  </code>
                  ).
                </p>

                {envKeyActive && (
                  <div className="mt-2.5 rounded-lg border border-[#3F6A4F]/30 bg-[#E6EFE8] px-3 py-2 font-medium text-[#233D2D]">
                    An environment key (<code>VITE_GEMINI_API_KEY</code>) from{' '}
                    <code>.env.local</code> is currently active.
                  </div>
                )}

                <form
                  onSubmit={handleSaveKey}
                  className="mt-3 flex flex-col gap-2 sm:flex-row"
                >
                  <div className="relative flex-1">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                      placeholder="Paste Gemini API key (AIza...)"
                      aria-label="Gemini API key"
                      className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70 py-2 pl-3.5 pr-10 font-mono text-xs text-[#2B2118] outline-none focus:border-[#A85124] focus:bg-[#FCF9F4]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      aria-label={showKey ? 'Hide API key' : 'Show API key'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#6B5B4D] hover:bg-[#EDE4D6] hover:text-[#2B2118]"
                    >
                      {showKey ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={!keyInput.trim()}
                      className="min-h-[44px] flex-1 rounded-xl bg-[#A85124] px-4 py-2 text-xs font-semibold text-[#FCF9F4] transition-colors hover:bg-[#8F421D] disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
                    >
                      Save Key
                    </button>
                    <button
                      type="button"
                      onClick={handleClearKey}
                      className="min-h-[44px] rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3.5 py-2 text-xs font-semibold text-[#6B5B4D] transition-colors hover:bg-[#EDE4D6] hover:text-[#2B2118]"
                    >
                      Clear
                    </button>
                  </div>
                </form>

                {keyNotice && (
                  <p className="mt-2 font-medium text-[#3F6A4F]">{keyNotice}</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Save Confirmation Banner */}
      {saveFeedback && (
        <div className="flex items-start justify-between gap-2.5 rounded-2xl border border-[#3F6A4F]/40 bg-[#E6EFE8] px-4 py-3 text-sm font-medium text-[#233D2D]">
          <div className="flex items-start gap-2.5">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#3F6A4F]" />
            <span>{saveFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveFeedback('')}
            aria-label="Dismiss confirmation"
            className="rounded-lg p-1 text-[#3F6A4F] hover:bg-[#3F6A4F]/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 2. Camera & Photo Capture Card (with Drag & Drop + Paste) */}
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-2xl border p-4 shadow-xs transition-colors sm:p-6 ${
          isDragging
            ? 'border-2 border-dashed border-[#A85124] bg-[#F4E4D4]/55'
            : 'border-[#DDD1BF] bg-[#FCF9F4]'
        }`}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-serif text-lg font-semibold text-[#2B2118]">
              Capture Bottle Photo
            </h3>
            <p className="mt-0.5 text-xs text-[#6B5B4D]">
              Frame one bottle or a row of bottles clearly in good light for
              sharp label recognition.
            </p>
          </div>

          {/* Auto-scan toggle */}
          <label className="inline-flex cursor-pointer select-none items-center gap-2 self-start rounded-full border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1.5 text-xs font-medium text-[#2B2118] sm:self-auto">
            <input
              type="checkbox"
              checked={autoScan}
              onChange={(e) => setAutoScan(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#A85124]"
            />
            <Zap className="h-3.5 w-3.5 text-[#A85124]" />
            <span>Auto-scan on capture</span>
          </label>
        </div>

        {/* Hidden file inputs: one with capture="environment", one WITHOUT capture for photo libraries */}
        <input
          ref={takePhotoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileInputChange}
          className="hidden"
        />
        <input
          ref={uploadPhotoInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileInputChange}
          className="hidden"
        />

        {/* Capture Methods when idle */}
        {!cameraOpen && !capturedPhoto && (
          <div className="mt-4 space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={handleOpenCamera}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#A85124] px-4 py-3 text-sm font-semibold text-[#FCF9F4] shadow-xs transition-colors hover:bg-[#8F421D]"
              >
                <Camera className="h-4 w-4" />
                Open Live Camera
              </button>

              <button
                type="button"
                onClick={() => takePhotoInputRef.current?.click()}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-4 py-3 text-sm font-semibold text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:bg-[#EDE4D6]"
              >
                <Camera className="h-4 w-4 text-[#A85124]" />
                Take Photo
              </button>

              <button
                type="button"
                onClick={() => uploadPhotoInputRef.current?.click()}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-4 py-3 text-sm font-semibold text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:bg-[#EDE4D6]"
              >
                <ImagePlus className="h-4 w-4 text-[#A85124]" />
                Upload Photo
              </button>
            </div>

            {/* Drag & Drop / Paste Dropzone Hint */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 rounded-xl border border-dashed border-[#CBBBA3] bg-[#F5EFE6]/55 px-4 py-3 text-center text-xs text-[#6B5B4D]">
              <span className="inline-flex items-center gap-1.5">
                <Upload className="h-3.5 w-3.5 text-[#A85124]" />
                {isDragging
                  ? 'Drop bottle photo to scan'
                  : 'Drag & drop a photo here'}
              </span>
              <span className="hidden text-[#CBBBA3] sm:inline">•</span>
              <span className="inline-flex items-center gap-1.5">
                <Clipboard className="h-3.5 w-3.5 text-[#A85124]" />
                Paste from clipboard (Cmd+V / Ctrl+V)
              </span>
            </div>

            {!apiKeyPresent && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70 px-3.5 py-2.5 text-xs text-[#6B5B4D]">
                <span>
                  Want to preview multi-bottle scanning and custom ingredients
                  without an API key?
                </span>
                <button
                  type="button"
                  onClick={handleDemoScan}
                  disabled={scanning}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A85124]/35 bg-[#F4E4D4] px-3 py-1 font-semibold text-[#A85124] transition-colors hover:bg-[#A85124] hover:text-[#FCF9F4] disabled:opacity-50"
                >
                  {scanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Try Demo Scan
                </button>
              </div>
            )}
          </div>
        )}

        {/* Camera Error Fallback */}
        {cameraError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#D9A760]/70 bg-[#FBF0DD] px-3.5 py-2.5 text-xs text-[#7C4410]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{cameraError}</span>
          </div>
        )}

        {/* Live Camera Viewfinder (HD, WYSIWYG object-contain, framing guide, flip & torch) */}
        {cameraOpen && (
          <div className="mt-4 space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-[#DDD1BF] bg-[#1D1510]">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="mx-auto max-h-[460px] min-h-[260px] w-full object-contain"
              />

              {/* Bottle Framing Guide Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="relative h-[78%] w-[52%] max-w-[230px] rounded-2xl border border-[#FCF9F4]/30">
                  <span className="absolute -left-0.5 -top-0.5 h-5 w-5 rounded-tl-lg border-l-2 border-t-2 border-[#FCF9F4]" />
                  <span className="absolute -right-0.5 -top-0.5 h-5 w-5 rounded-tr-lg border-r-2 border-t-2 border-[#FCF9F4]" />
                  <span className="absolute -bottom-0.5 -left-0.5 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 border-[#FCF9F4]" />
                  <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-br-lg border-b-2 border-r-2 border-[#FCF9F4]" />
                  <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-lg border border-dashed border-[#FCF9F4]/40 py-6 text-center">
                    <span className="rounded-full bg-[#2B2118]/75 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#FCF9F4]">
                      Align front label here
                    </span>
                  </div>
                </div>
              </div>

              {/* Camera utility controls (Flip & Torch) */}
              <div className="absolute right-3 top-3 flex items-center gap-2">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={handleToggleTorch}
                    aria-label={
                      torchEnabled ? 'Turn off flashlight' : 'Turn on flashlight'
                    }
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold backdrop-blur-xs transition-colors ${
                      torchEnabled
                        ? 'border-[#D9A760] bg-[#D9A760] text-[#2B2118]'
                        : 'border-[#FCF9F4]/30 bg-[#2B2118]/75 text-[#FCF9F4] hover:bg-[#2B2118]'
                    }`}
                  >
                    {torchEnabled ? (
                      <Flashlight className="h-3.5 w-3.5" />
                    ) : (
                      <FlashlightOff className="h-3.5 w-3.5" />
                    )}
                    {torchEnabled ? 'Light On' : 'Light'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleFlipCamera}
                  disabled={switchingCamera}
                  aria-label="Flip camera"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#FCF9F4]/30 bg-[#2B2118]/75 px-3 py-1.5 text-xs font-semibold text-[#FCF9F4] backdrop-blur-xs transition-colors hover:bg-[#2B2118] disabled:opacity-50"
                >
                  <SwitchCamera className="h-3.5 w-3.5" />
                  Flip
                </button>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleCaptureSnapshot}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#A85124] px-5 py-3 text-sm font-semibold text-[#FCF9F4] shadow-sm transition-colors hover:bg-[#8F421D] sm:flex-none"
              >
                <Camera className="h-4 w-4" />
                Capture Bottle
              </button>
              <button
                type="button"
                onClick={stopCameraStream}
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-4 py-3 text-sm font-semibold text-[#2B2118] transition-colors hover:bg-[#EDE4D6]"
              >
                <X className="h-4 w-4" />
                Close
              </button>
            </div>
          </div>
        )}

        {/* Captured Photo Preview + Scan Controls */}
        {capturedPhoto && (
          <div className="mt-4 space-y-4">
            <div className="relative overflow-hidden rounded-2xl border border-[#DDD1BF] bg-[#EDE4D6]/60">
              <img
                src={capturedPhoto.previewDataUrl}
                alt="Captured bottle preview"
                className="mx-auto max-h-[360px] w-full object-contain"
              />
              {capturedPhoto.width && capturedPhoto.height && (
                <span className="absolute bottom-2 right-2 rounded-full bg-[#2B2118]/75 px-2.5 py-0.5 font-mono text-[10px] text-[#FCF9F4]">
                  {capturedPhoto.width}×{capturedPhoto.height}
                </span>
              )}
              {scanning && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#2B2118]/45 backdrop-blur-[1px]">
                  <div className="flex items-center gap-2 rounded-full bg-[#FCF9F4] px-4 py-2 text-xs font-semibold text-[#2B2118] shadow-md">
                    <Loader2 className="h-4 w-4 animate-spin text-[#A85124]" />
                    Analyzing label with {shortModelName}...
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {apiKeyPresent ? (
                <>
                  <button
                    type="button"
                    onClick={() => runGeminiScan(capturedPhoto)}
                    disabled={scanning}
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#A85124] px-4 py-2.5 text-sm font-semibold text-[#FCF9F4] shadow-xs transition-colors hover:bg-[#8F421D] disabled:opacity-60 sm:flex-none"
                  >
                    {scanning ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Scanning Bottle...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        {drafts.length > 0 ? 'Re-scan with Gemini' : 'Scan with Gemini'}
                      </>
                    )}
                  </button>

                  {scanning ? (
                    <button
                      type="button"
                      onClick={handleCancelScan}
                      className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#9F3A32]/40 bg-[#F8E5E3] px-4 py-2.5 text-xs font-semibold text-[#7D2B24] transition-colors hover:bg-[#9F3A32] hover:text-[#FCF9F4]"
                    >
                      <X className="h-4 w-4" />
                      Cancel Scan
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleDemoScan}
                      className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3.5 py-2.5 text-xs font-semibold text-[#6B5B4D] transition-colors hover:bg-[#EDE4D6] hover:text-[#2B2118]"
                    >
                      Demo Scan
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleDemoScan}
                    disabled={scanning}
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#A85124] px-4 py-2.5 text-sm font-semibold text-[#FCF9F4] shadow-xs transition-colors hover:bg-[#8F421D] disabled:opacity-60 sm:flex-none"
                  >
                    {scanning ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Running Demo Scan...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Try Demo Scan
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeyPanelOpen(true)}
                    className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3.5 py-2.5 text-xs font-semibold text-[#6B5B4D] transition-colors hover:border-[#A85124]/40 hover:text-[#A85124]"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Add API Key for Live Scan
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleRetake}
                disabled={scanning}
                className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2.5 text-xs font-semibold text-[#2B2118] transition-colors hover:bg-[#F5EFE6] disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retake
              </button>
            </div>
          </div>
        )}

        {/* Scan Notice (e.g., canceled) */}
        {scanNotice && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#D9A760]/60 bg-[#FBF0DD] px-3.5 py-2.5 text-xs font-medium text-[#7C4410]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{scanNotice}</span>
          </div>
        )}

        {/* Scan Error */}
        {scanError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#9F3A32]/40 bg-[#F8E5E3] px-3.5 py-2.5 text-xs font-medium text-[#7D2B24]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{scanError}</span>
          </div>
        )}
      </div>

      {/* 3A. Image Quality / No-Bottle Callout */}
      {showQualityWarning && (
        <div
          className={`rounded-2xl border p-4 shadow-xs sm:p-5 ${
            drafts.length === 0
              ? 'border-[#9F3A32]/40 bg-[#F8E5E3]/80 text-[#7D2B24]'
              : 'border-[#D9A760]/80 bg-[#FBF0DD] text-[#7C4410]'
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h3 className="text-sm font-bold">
                  {drafts.length === 0
                    ? 'No Clear Bottle Detected'
                    : 'Low Photo Clarity — Double-Check Details'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed">
                  {scanMeta.retakeHint ||
                    'Move closer to the front label, reduce glare, and shoot in brighter light for the cleanest match.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={handleOpenCamera}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#A85124] px-3.5 py-1.5 text-xs font-semibold text-[#FCF9F4] transition-colors hover:bg-[#8F421D]"
              >
                <Camera className="h-3.5 w-3.5" />
                Retake Photo
              </button>
              <button
                type="button"
                onClick={() => uploadPhotoInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-1.5 text-xs font-semibold text-[#2B2118] transition-colors hover:bg-[#F5EFE6]"
              >
                <ImagePlus className="h-3.5 w-3.5 text-[#A85124]" />
                Upload Another
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3B. Multi-bottle & Quality-aware Review Form */}
      {activeDraft && (
        <form
          onSubmit={handleSaveActiveDraft}
          className="rounded-2xl border border-[#D4BEA0] bg-gradient-to-br from-[#FCF9F4] to-[#F5EFE6] p-4 shadow-sm sm:p-6"
        >
          {/* Fair-quality soft tip */}
          {scanMeta?.imageQuality === 'fair' && scanMeta.retakeHint && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#D9A760]/60 bg-[#FBF0DD]/80 px-3.5 py-2 text-xs text-[#7C4410]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{scanMeta.retakeHint}</span>
            </div>
          )}

          {/* Header & Meta Badges */}
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A85124]">
                <Sparkles className="h-3.5 w-3.5" />
                {scanMeta?.isDemo ? 'Demo Scan Result' : 'Gemini Scan Result'}
                {drafts.length > 1 && ` · ${drafts.length} Bottles Detected`}
              </span>
              <h3 className="mt-0.5 font-serif text-xl font-bold text-[#2B2118]">
                Review &amp; Confirm Bottle
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(scanMeta?.modelUsed || scanMeta?.latencyMs > 0) && (
                <span className="rounded-full border border-[#DDD1BF] bg-[#FCF9F4] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#6B5B4D]">
                  {scanMeta.modelUsed || shortModelName}
                  {scanMeta.latencyMs > 0
                    ? ` · ${formatLatency(scanMeta.latencyMs)}`
                    : ''}
                </span>
              )}

              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                  activeDraft.confidence === 'high'
                    ? 'border-[#3F6A4F]/35 bg-[#E6EFE8] text-[#3F6A4F]'
                    : activeDraft.confidence === 'medium'
                      ? 'border-[#D9A760]/70 bg-[#FBF0DD] text-[#B45309]'
                      : 'border-[#9F3A32]/35 bg-[#F8E5E3] text-[#7D2B24]'
                }`}
              >
                {activeDraft.confidence} confidence
              </span>
            </div>
          </div>

          {/* Multi-Bottle Selector Tabs */}
          {drafts.length > 1 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DDD1BF] bg-[#FCF9F4]/80 p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {drafts.map((d, idx) => {
                  const isActive = idx === activeDraftIndex;
                  const tabLabel =
                    d.brand || d.productName || `Bottle ${idx + 1}`;
                  return (
                    <button
                      key={d._draftKey}
                      type="button"
                      onClick={() => setActiveDraftIndex(idx)}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                        isActive
                          ? 'border-[#A85124] bg-[#A85124] text-[#FCF9F4] shadow-xs'
                          : d.saved
                            ? 'border-[#3F6A4F]/35 bg-[#E6EFE8] text-[#3F6A4F] hover:bg-[#dce9df]'
                            : 'border-[#DDD1BF] bg-[#F5EFE6] text-[#2B2118] hover:border-[#A85124]/50'
                      }`}
                    >
                      <span>
                        {idx + 1}. {tabLabel}
                      </span>
                      {d.saved && (
                        <Check
                          className={`h-3.5 w-3.5 ${
                            isActive ? 'text-[#FCF9F4]' : 'text-[#3F6A4F]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {unsavedDraftCount > 1 && (
                <button
                  type="button"
                  onClick={handleSaveAllDrafts}
                  disabled={saving}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#3F6A4F] px-3 py-1.5 text-xs font-semibold text-[#FCF9F4] transition-colors hover:bg-[#325740] disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Save All Bottles ({unsavedDraftCount})
                </button>
              )}
            </div>
          )}

          {/* Label OCR Snippet */}
          {activeDraft.labelText && (
            <div className="mt-4 rounded-xl border border-[#DDD1BF] bg-[#FCF9F4]/90 px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B5B4D]">
                <FileText className="h-3.5 w-3.5 text-[#A85124]" />
                Label OCR Read
              </div>
              <p className="mt-1 font-mono text-xs leading-relaxed text-[#2B2118]">
                &ldquo;{activeDraft.labelText}&rdquo;
              </p>
            </div>
          )}

          {/* Editable Bottle Metadata Grid */}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="scan-brand"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                Brand
              </label>
              <input
                id="scan-brand"
                type="text"
                value={activeDraft.brand}
                onChange={(e) => {
                  const nextBrand = e.target.value;
                  updateActiveDraft((d) => ({
                    ...d,
                    brand: nextBrand,
                    customIngredientName: d.customNameTouched
                      ? d.customIngredientName
                      : formatBottleDisplayName(nextBrand, d.productName),
                  }));
                }}
                placeholder="e.g. Hendrick's"
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>

            <div>
              <label
                htmlFor="scan-product"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                Product Name
              </label>
              <input
                id="scan-product"
                type="text"
                value={activeDraft.productName}
                onChange={(e) => {
                  const nextName = e.target.value;
                  updateActiveDraft((d) => ({
                    ...d,
                    productName: nextName,
                    customIngredientName: d.customNameTouched
                      ? d.customIngredientName
                      : formatBottleDisplayName(d.brand, nextName),
                  }));
                }}
                placeholder="e.g. Hendrick's Gin"
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>

            <div>
              <label
                htmlFor="scan-style"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                Style
              </label>
              <input
                id="scan-style"
                type="text"
                value={activeDraft.style}
                onChange={(e) => updateActiveDraft({ style: e.target.value })}
                placeholder="e.g. London Dry Gin, Italian Amaro"
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>

            <div>
              <label
                htmlFor="scan-category"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                Category
              </label>
              <select
                id="scan-category"
                value={activeDraft.suggestedCategory}
                onChange={(e) =>
                  updateActiveDraft({ suggestedCategory: e.target.value })
                }
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Matched Catalog Ingredient + Quick-Pick Runner-ups */}
            <div className="sm:col-span-2">
              <label
                htmlFor="scan-matched-ingredient"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                Matched Catalog Ingredient
              </label>
              <select
                id="scan-matched-ingredient"
                value={activeDraft.matchedIngredientId}
                onChange={(e) => handleSelectMatchedIngredient(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              >
                <option value="">No catalog match (Custom ingredient)</option>
                {CATEGORY_META.map(({ key, label }) => (
                  <optgroup key={key} label={label}>
                    {(groupedIngredients[key] || []).map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name}
                        {ing.isCustom ? ' (Custom)' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              {/* Alternative Ingredient Quick-Pick Pills */}
              {activeQuickPickIds.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#6B5B4D]">
                    Closest alternatives:
                  </span>
                  {activeQuickPickIds.map((altId) => {
                    const altIng = resolvedIngredientsById.get(altId);
                    if (!altIng) return null;
                    return (
                      <button
                        key={altId}
                        type="button"
                        onClick={() => handleSelectMatchedIngredient(altId)}
                        className="rounded-full border border-[#A85124]/35 bg-[#F4E4D4]/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#A85124] transition-colors hover:bg-[#A85124] hover:text-[#FCF9F4]"
                      >
                        {altIng.name}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Cocktails Unlocked Preview */}
              {activeDraft.matchedIngredientId && (
                <div className="mt-2.5">
                  {resolvedEffectiveOwnedSet.has(
                    activeDraft.matchedIngredientId
                  ) ? (
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#3F6A4F]/30 bg-[#E6EFE8]/80 px-3 py-1.5 text-xs font-medium text-[#233D2D]">
                      <Check className="h-3.5 w-3.5 text-[#3F6A4F]" />
                      {resolvedIngredientsById.get(
                        activeDraft.matchedIngredientId
                      )?.name || 'Ingredient'}{' '}
                      is already in your bar inventory.
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#3F6A4F]/35 bg-[#E6EFE8]/75 px-3.5 py-2.5 text-xs text-[#233D2D]">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <Sparkles className="h-3.5 w-3.5 text-[#3F6A4F]" />
                        {activeUnlockedCocktails.length > 0 ? (
                          <span>
                            Adding this unlocks{' '}
                            <strong className="text-[#1F4A30]">
                              {activeUnlockedCocktails.length}{' '}
                              {activeUnlockedCocktails.length === 1
                                ? 'cocktail'
                                : 'cocktails'}
                            </strong>{' '}
                            right away!
                          </span>
                        ) : (
                          <span>
                            Adds to your bar (0 immediate cocktail unlocks yet —
                            builds toward more recipes).
                          </span>
                        )}
                      </div>
                      {activeUnlockedCocktails.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {activeUnlockedCocktails.slice(0, 4).map((c) => (
                            <span
                              key={c.id || c.name}
                              className="rounded-full border border-[#3F6A4F]/25 bg-[#FCF9F4] px-2.5 py-0.5 text-[11px] font-medium text-[#2B2118]"
                            >
                              {c.name}
                            </span>
                          ))}
                          {activeUnlockedCocktails.length > 4 && (
                            <span className="rounded-full bg-[#3F6A4F]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#233D2D]">
                              +{activeUnlockedCocktails.length - 4} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Dynamic Custom Ingredient Creation (when unmatched) */}
              {!activeDraft.matchedIngredientId && (
                <div className="mt-2.5 rounded-xl border border-[#A85124]/35 bg-[#F4E4D4]/45 p-3.5">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#2B2118]">
                    <input
                      type="checkbox"
                      checked={activeDraft.createCustomIngredient}
                      onChange={(e) =>
                        updateActiveDraft({
                          createCustomIngredient: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-[#A85124]"
                    />
                    <span>Add as Custom Ingredient to My Bar</span>
                  </label>

                  {activeDraft.createCustomIngredient && (
                    <div className="mt-2.5">
                      <label
                        htmlFor="scan-custom-ingredient-name"
                        className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#6B5B4D]"
                      >
                        Custom Ingredient Name
                      </label>
                      <input
                        id="scan-custom-ingredient-name"
                        type="text"
                        value={activeDraft.customIngredientName}
                        onChange={(e) =>
                          updateActiveDraft({
                            customIngredientName: e.target.value,
                            customNameTouched: true,
                          })
                        }
                        placeholder="e.g. Amaro Montenegro"
                        className="min-h-[40px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3 py-1.5 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
                      />
                      <p className="mt-1 text-[11px] text-[#6B5B4D]">
                        Saved to your dynamic IndexedDB catalog and added to My
                        Inventory automatically.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="scan-abv"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                ABV
              </label>
              <input
                id="scan-abv"
                type="text"
                value={activeDraft.abv}
                onChange={(e) => updateActiveDraft({ abv: e.target.value })}
                placeholder="e.g. 47.3%"
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>

            <div>
              <label
                htmlFor="scan-volume"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                Volume
              </label>
              <input
                id="scan-volume"
                type="text"
                value={activeDraft.volume}
                onChange={(e) => updateActiveDraft({ volume: e.target.value })}
                placeholder="e.g. 750 ml"
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>

            {/* Is Bottle Toggle */}
            <div className="sm:col-span-2">
              <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2.5 text-xs font-medium text-[#2B2118]">
                <input
                  type="checkbox"
                  checked={activeDraft.isBottle}
                  onChange={(e) =>
                    updateActiveDraft({ isBottle: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#A85124]"
                />
                <span>
                  Count as a spirit / liqueur bottle (included in &ldquo;Bottles
                  Only&rdquo; recommendations)
                </span>
              </label>
            </div>

            {/* Editable Tasting Notes Chips */}
            <div className="sm:col-span-2">
              <label
                htmlFor="scan-tasting-note-input"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                <Tag className="h-3.5 w-3.5 text-[#A85124]" />
                Tasting Notes
              </label>

              <div className="rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] p-2.5">
                {activeDraft.tastingNotes?.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {activeDraft.tastingNotes.map((note) => (
                      <span
                        key={note}
                        className="inline-flex items-center gap-1 rounded-full border border-[#DDD1BF] bg-[#EDE4D6]/85 py-0.5 pl-2.5 pr-1.5 text-xs font-medium text-[#2B2118]"
                      >
                        {note}
                        <button
                          type="button"
                          onClick={() => handleRemoveTastingNote(note)}
                          aria-label={`Remove tasting note ${note}`}
                          className="rounded-full p-0.5 text-[#6B5B4D] transition-colors hover:bg-[#DDD1BF] hover:text-[#2B2118]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    id="scan-tasting-note-input"
                    type="text"
                    value={tastingNoteInput}
                    onChange={(e) => setTastingNoteInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddTastingNote();
                      }
                    }}
                    placeholder="Add tasting note (e.g. juniper, oak, citrus)..."
                    className="min-h-[38px] flex-1 rounded-lg border border-[#EDE4D6] bg-[#F5EFE6]/60 px-3 py-1 text-xs text-[#2B2118] outline-none focus:border-[#A85124] focus:bg-[#FCF9F4]"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTastingNote()}
                    disabled={!tastingNoteInput.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1 text-xs font-semibold text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:bg-[#EDE4D6] disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              </div>
            </div>

            {/* Notes */}
            <div className="sm:col-span-2">
              <label
                htmlFor="scan-notes"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                Notes
              </label>
              <textarea
                id="scan-notes"
                rows={2}
                value={activeDraft.notes}
                onChange={(e) => updateActiveDraft({ notes: e.target.value })}
                placeholder="Label details, bottle vintage, or personal notes..."
                className="w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2.5 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>
          </div>

          {/* Form Submit & Multi-bottle Actions */}
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={saving || activeDraft.saved}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#3F6A4F] px-5 py-2.5 text-sm font-semibold text-[#FCF9F4] shadow-xs transition-colors hover:bg-[#325740] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              {activeDraft.saved
                ? 'Saved to Library'
                : 'Save Bottle & Add to Bar'}
            </button>

            {drafts.length > 1 && unsavedDraftCount > 1 && (
              <button
                type="button"
                onClick={handleSaveAllDrafts}
                disabled={saving}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#A85124] px-4 py-2.5 text-sm font-semibold text-[#FCF9F4] shadow-xs transition-colors hover:bg-[#8F421D] disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                Save All Bottles ({unsavedDraftCount})
              </button>
            )}

            <button
              type="button"
              onClick={handleDiscardActiveDraft}
              disabled={saving}
              className="min-h-[46px] rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-4 py-2.5 text-sm font-semibold text-[#6B5B4D] transition-colors hover:bg-[#EDE4D6] hover:text-[#2B2118] disabled:opacity-50"
            >
              {drafts.length > 1 ? 'Skip Bottle' : 'Discard'}
            </button>
          </div>
        </form>
      )}

      {/* 4. Dynamic "My Scanned Bottle Library" (IndexedDB-backed) */}
      <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EDE4D6] text-[#A85124]">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-serif text-lg font-semibold text-[#2B2118]">
                  My Scanned Bottle Library
                </h3>
                <span className="rounded-full border border-[#DDD1BF] bg-[#F5EFE6] px-2.5 py-0.5 text-xs font-semibold text-[#6B5B4D]">
                  {bottles.length} {bottles.length === 1 ? 'bottle' : 'bottles'}
                </span>
              </div>
              <p className="text-xs text-[#6B5B4D]">
                Stored locally in your IndexedDB bottle database with unlimited
                capacity and JSON backup.
              </p>
            </div>
          </div>

          {/* Export / Import / Clear Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importDbInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFileChange}
              className="hidden"
            />

            {typeof onExportDatabase === 'function' && (
              <button
                type="button"
                onClick={() => onExportDatabase()}
                disabled={bottles.length === 0}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1.5 text-xs font-semibold text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:bg-[#EDE4D6] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5 text-[#A85124]" />
                Export JSON
              </button>
            )}

            {typeof onImportDatabase === 'function' && (
              <button
                type="button"
                onClick={() => importDbInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1.5 text-xs font-semibold text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:bg-[#EDE4D6]"
              >
                <Upload className="h-3.5 w-3.5 text-[#A85124]" />
                Import JSON
              </button>
            )}

            {bottles.length > 0 && typeof onClearBottles === 'function' && (
              confirmClearLibrary ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleConfirmClearLibrary}
                    className="min-h-[38px] rounded-xl bg-[#9F3A32] px-3 py-1.5 text-xs font-semibold text-[#FCF9F4] transition-colors hover:bg-[#7D2B24]"
                  >
                    Confirm Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearLibrary(false)}
                    className="min-h-[38px] rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-2.5 py-1.5 text-xs font-semibold text-[#6B5B4D] hover:bg-[#EDE4D6]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearLibrary(true)}
                  className="min-h-[38px] rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1.5 text-xs font-semibold text-[#6B5B4D] transition-colors hover:border-[#9F3A32]/40 hover:bg-[#F8E5E3] hover:text-[#9F3A32]"
                >
                  Clear All
                </button>
              )
            )}
          </div>
        </div>

        {/* Library Feedback / Error */}
        {libraryFeedback && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#3F6A4F]/35 bg-[#E6EFE8] px-3.5 py-2 text-xs font-medium text-[#233D2D]">
            <Check className="h-3.5 w-3.5 shrink-0 text-[#3F6A4F]" />
            <span>{libraryFeedback}</span>
          </div>
        )}
        {libraryError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#9F3A32]/40 bg-[#F8E5E3] px-3.5 py-2 text-xs font-medium text-[#7D2B24]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{libraryError}</span>
          </div>
        )}

        {/* Search Filter */}
        {bottles.length > 0 && (
          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7A6B]" />
            <input
              type="text"
              value={librarySearch}
              onChange={(e) => setLibrarySearch(e.target.value)}
              placeholder="Search by brand, product, style, or tasting note..."
              aria-label="Search scanned bottle library"
              className="min-h-[42px] w-full rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70 py-2 pl-10 pr-10 text-xs text-[#2B2118] outline-none focus:border-[#A85124] focus:bg-[#FCF9F4]"
            />
            {librarySearch && (
              <button
                type="button"
                onClick={() => setLibrarySearch('')}
                aria-label="Clear library search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#6B5B4D] hover:bg-[#EDE4D6] hover:text-[#2B2118]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Bottle Cards */}
        {bottles.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#CBBBA3] bg-[#F5EFE6]/55 px-4 py-8 text-center text-sm text-[#6B5B4D]">
            No bottles in your scanned library yet. Snap a photo, drop an image,
            or run a Demo Scan above to start building your collection.
          </div>
        ) : filteredBottles.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#CBBBA3] bg-[#F5EFE6]/55 px-4 py-6 text-center text-xs text-[#6B5B4D]">
            No scanned bottles match &ldquo;{librarySearch}&rdquo;.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#EDE4D6]">
            {filteredBottles.map((item) => {
              const displayName =
                formatBottleDisplayName(item.brand, item.productName) ||
                'Unnamed Bottle';
              const matchedIng = item.matchedIngredientId
                ? resolvedIngredientsById.get(item.matchedIngredientId)
                : null;
              const isInBar = Boolean(
                item.matchedIngredientId &&
                  resolvedOwnedSet.has(item.matchedIngredientId)
              );

              return (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {item.thumbnailDataUrl ? (
                      <img
                        src={item.thumbnailDataUrl}
                        alt={displayName}
                        className="h-16 w-16 shrink-0 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] text-[#A85124]">
                        <Wine className="h-6 w-6" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#2B2118]">
                          {displayName}
                        </span>
                        {item.style && (
                          <span className="rounded-full border border-[#DDD1BF] bg-[#F5EFE6] px-2 py-0.5 text-[10px] font-semibold text-[#6B5B4D]">
                            {item.style}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#6B5B4D]">
                        {matchedIng && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              matchedIng.isCustom
                                ? 'border border-[#A85124]/30 bg-[#F4E4D4] text-[#8F421D]'
                                : 'bg-[#E6EFE8] text-[#3F6A4F]'
                            }`}
                          >
                            {isInBar && <Check className="h-3 w-3" />}
                            {matchedIng.name}
                            {matchedIng.isCustom ? ' · Custom' : ''}
                          </span>
                        )}

                        {item.abv && <span>{item.abv}</span>}
                        {item.volume && <span>· {item.volume}</span>}
                        {item.scannedAt && (
                          <span>· {formatTimestamp(item.scannedAt)}</span>
                        )}
                      </div>

                      {Array.isArray(item.tastingNotes) &&
                        item.tastingNotes.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {item.tastingNotes.map((note) => (
                              <span
                                key={note}
                                className="rounded-full border border-[#EDE4D6] bg-[#F5EFE6] px-2 py-0.5 text-[10px] font-medium text-[#6B5B4D]"
                              >
                                {note}
                              </span>
                            ))}
                          </div>
                        )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-2">
                    {matchedIng && !isInBar && (
                      <button
                        type="button"
                        onClick={() => onAddIngredientById(matchedIng.id)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#3F6A4F]/40 bg-[#E6EFE8] px-3 py-1.5 text-xs font-semibold text-[#3F6A4F] transition-colors hover:bg-[#3F6A4F] hover:text-[#FCF9F4]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add to Bar
                      </button>
                    )}

                    {typeof onDeleteBottle === 'function' && (
                      <button
                        type="button"
                        onClick={() => onDeleteBottle(item.id)}
                        aria-label={`Remove ${displayName} from library`}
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
        )}
      </div>
    </section>
  );
}
