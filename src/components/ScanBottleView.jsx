import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Wine,
  X,
} from 'lucide-react';
import {
  clearGeminiApiKey,
  getGeminiApiKey,
  hasEnvApiKey,
  runMockBottleScan,
  saveGeminiApiKey,
  scanBottleWithGemini,
} from '../lib/bottleScanner.js';
import {
  clearScannedBottles,
  deleteScannedBottle,
  loadScannedBottles,
  saveScannedBottle,
} from '../lib/scannedBottlesStore.js';
import { CATEGORY_META } from './BarSidebar.jsx';

const CATEGORY_OPTIONS = [
  { value: 'spirit', label: 'Base Spirit' },
  { value: 'modifier', label: 'Liqueur / Modifier' },
  { value: 'mixer', label: 'Mixer / Juice' },
  { value: 'pantry', label: 'Pantry / Syrup' },
];

function resizeSourceToJpeg(source, maxWidth, quality) {
  const srcWidth = source.videoWidth || source.naturalWidth || source.width;
  const srcHeight = source.videoHeight || source.naturalHeight || source.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Could not read image dimensions.');
  }

  const scale = srcWidth > maxWidth ? maxWidth / srcWidth : 1;
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
  return canvas.toDataURL('image/jpeg', quality);
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode selected image.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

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

export default function ScanBottleView({
  ingredients,
  ingredientsById,
  ownedSet,
  onAddIngredientById,
  onQueueCountChange,
}) {
  const [apiKeyPresent, setApiKeyPresent] = useState(() =>
    Boolean(getGeminiApiKey())
  );
  const [envKeyActive] = useState(() => hasEnvApiKey());
  const [keyPanelOpen, setKeyPanelOpen] = useState(false);
  const [keyInput, setKeyInput] = useState(() =>
    hasEnvApiKey() ? '' : getGeminiApiKey()
  );
  const [showKey, setShowKey] = useState(false);
  const [keyNotice, setKeyNotice] = useState('');

  // Camera & capture state
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState(null); // { previewDataUrl, base64Data, mimeType, thumbnailDataUrl }

  // Scan state
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [draft, setDraft] = useState(null);
  const [saveFeedback, setSaveFeedback] = useState('');

  // Scanned queue
  const [queue, setQueue] = useState(() => loadScannedBottles());

  const groupedIngredients = useMemo(() => {
    const groups = { spirit: [], modifier: [], mixer: [], pantry: [] };
    for (const ing of ingredients) {
      if (groups[ing.category]) groups[ing.category].push(ing);
    }
    for (const key of Object.keys(groups)) {
      groups[key].sort((a, b) => a.name.localeCompare(b.name));
    }
    return groups;
  }, [ingredients]);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  const handleSaveKey = (e) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) return;
    saveGeminiApiKey(trimmed);
    setApiKeyPresent(Boolean(getGeminiApiKey()));
    setKeyNotice('Gemini API key saved locally in your browser.');
    setTimeout(() => setKeyNotice(''), 3000);
  };

  const handleClearKey = () => {
    clearGeminiApiKey();
    setKeyInput('');
    setApiKeyPresent(Boolean(getGeminiApiKey()));
    setKeyNotice('Cleared saved browser API key.');
    setTimeout(() => setKeyNotice(''), 3000);
  };

  const handleOpenCamera = async () => {
    setCameraError('');
    setScanError('');
    setSaveFeedback('');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        'Live camera is unavailable in this browser or requires HTTPS. Use "Take Photo / Upload" below — it works on phones over local Wi-Fi too.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch (err) {
      const reason =
        err?.name === 'NotAllowedError'
          ? 'Camera permission was denied.'
          : err?.name === 'NotFoundError'
            ? 'No camera was detected on this device.'
            : 'Live camera could not start (mobile browsers often require HTTPS for live video).';
      setCameraError(
        `${reason} Use "Take Photo / Upload" instead to snap or pick a bottle photo.`
      );
    }
  };

  const handleCaptureSnapshot = () => {
    if (!videoRef.current) return;
    try {
      const previewDataUrl = resizeSourceToJpeg(videoRef.current, 1024, 0.85);
      const thumbnailDataUrl = resizeSourceToJpeg(videoRef.current, 240, 0.72);
      const base64Data = previewDataUrl.replace(/^data:image\/\w+;base64,/, '');
      setCapturedPhoto({
        previewDataUrl,
        base64Data,
        mimeType: 'image/jpeg',
        thumbnailDataUrl,
      });
      setDraft(null);
      setScanError('');
      stopCameraStream();
    } catch (err) {
      setCameraError(err?.message || 'Could not capture photo from camera.');
    }
  };

  const handleFilePicked = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    setScanError('');
    setSaveFeedback('');
    stopCameraStream();

    try {
      const img = await loadImageFromFile(file);
      const previewDataUrl = resizeSourceToJpeg(img, 1024, 0.85);
      const thumbnailDataUrl = resizeSourceToJpeg(img, 240, 0.72);
      const base64Data = previewDataUrl.replace(/^data:image\/\w+;base64,/, '');
      setCapturedPhoto({
        previewDataUrl,
        base64Data,
        mimeType: 'image/jpeg',
        thumbnailDataUrl,
      });
      setDraft(null);
    } catch (err) {
      setCameraError(err?.message || 'Could not process the selected image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleRetake = () => {
    setCapturedPhoto(null);
    setDraft(null);
    setScanError('');
    setSaveFeedback('');
  };

  const populateDraftFromResult = (result, isDemo = false) => {
    setDraft({
      brand: result.brand || '',
      productName: result.productName || '',
      matchedIngredientId: result.matchedIngredientId || '',
      suggestedCategory: result.suggestedCategory || 'spirit',
      isBottle: typeof result.isBottle === 'boolean' ? result.isBottle : true,
      abv: result.abv || '',
      volume: result.volume || '',
      tastingNotes: Array.isArray(result.tastingNotes)
        ? result.tastingNotes
        : [],
      confidence: result.confidence || 'medium',
      notes: result.notes || '',
      isDemo,
    });
  };

  const handleScanWithGemini = async () => {
    if (!capturedPhoto) return;
    setScanning(true);
    setScanError('');
    setSaveFeedback('');
    try {
      const result = await scanBottleWithGemini({
        base64Data: capturedPhoto.base64Data,
        mimeType: capturedPhoto.mimeType,
        ingredients,
      });
      populateDraftFromResult(result, false);
    } catch (err) {
      setScanError(err?.message || 'Gemini bottle scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleDemoScan = async () => {
    setScanning(true);
    setScanError('');
    setSaveFeedback('');
    try {
      const result = await runMockBottleScan(ingredients);
      populateDraftFromResult(result, true);
    } catch (err) {
      setScanError(err?.message || 'Demo scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleSaveDraft = (e) => {
    e.preventDefault();
    if (!draft) return;

    const matchedId = draft.matchedIngredientId || null;
    const updated = saveScannedBottle({
      brand: draft.brand.trim(),
      productName: draft.productName.trim(),
      matchedIngredientId: matchedId,
      suggestedCategory: draft.suggestedCategory,
      isBottle: draft.isBottle,
      abv: draft.abv.trim(),
      volume: draft.volume.trim(),
      tastingNotes: draft.tastingNotes,
      notes: draft.notes.trim(),
      thumbnailDataUrl: capturedPhoto?.thumbnailDataUrl || '',
    });

    setQueue(updated);
    onQueueCountChange?.(updated.length);

    let addedLabel = '';
    if (matchedId) {
      const matchedIng = ingredientsById.get(matchedId);
      if (!ownedSet.has(matchedId)) {
        onAddIngredientById(matchedId);
        addedLabel = matchedIng
          ? ` and added ${matchedIng.name} to My Inventory`
          : ' and added to My Inventory';
      } else if (matchedIng) {
        addedLabel = ` (${matchedIng.name} is already in My Inventory)`;
      }
    }

    setSaveFeedback(
      `Saved "${draft.productName || draft.brand || 'Bottle'}" to DB queue${addedLabel}.`
    );
    setDraft(null);
    setCapturedPhoto(null);
  };

  const handleDeleteQueueItem = (scanId) => {
    const updated = deleteScannedBottle(scanId);
    setQueue(updated);
    onQueueCountChange?.(updated.length);
  };

  const handleClearQueue = () => {
    const updated = clearScannedBottles();
    setQueue(updated);
    onQueueCountChange?.(updated.length);
  };

  return (
    <section className="space-y-6">
      {/* 1. Header & Gemini API Key Status */}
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
              Snap a photo of any spirit, liqueur, or mixer to identify it and
              stage it for your inventory.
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
                ? 'Gemini API Ready'
                : 'API Key Not Set — Demo Mode Ready'}
            </span>
          </div>
        </div>

        {/* Collapsible Gemini API Key Settings */}
        <div className="mt-4 overflow-hidden rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70">
          <button
            type="button"
            onClick={() => setKeyPanelOpen((o) => !o)}
            aria-expanded={keyPanelOpen}
            className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[#2B2118] transition-colors hover:bg-[#EDE4D6]/80"
          >
            <span className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#A85124]" />
              Gemini API Key Settings
            </span>
            {keyPanelOpen ? (
              <ChevronUp className="h-4 w-4 text-[#6B5B4D]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#6B5B4D]" />
            )}
          </button>

          {keyPanelOpen && (
            <div className="border-t border-[#DDD1BF] bg-[#FCF9F4] p-4 text-xs text-[#6B5B4D]">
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
                <div className="mt-3 rounded-lg border border-[#3F6A4F]/30 bg-[#E6EFE8] px-3 py-2 font-medium text-[#233D2D]">
                  An environment key (<code>VITE_GEMINI_API_KEY</code>) is
                  currently active.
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
          )}
        </div>
      </div>

      {/* Save Confirmation Banner */}
      {saveFeedback && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#3F6A4F]/40 bg-[#E6EFE8] px-4 py-3 text-sm font-medium text-[#233D2D]">
          <Check className="h-4 w-4 shrink-0 text-[#3F6A4F]" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {/* 2. Camera & Photo Capture Card */}
      <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 shadow-xs sm:p-6">
        <h3 className="font-serif text-lg font-semibold text-[#2B2118]">
          Capture Bottle Photo
        </h3>
        <p className="mt-0.5 text-xs text-[#6B5B4D]">
          Frame the front label clearly in good light for the most accurate
          match.
        </p>

        {/* Action Buttons when no live camera & no photo captured */}
        {!cameraOpen && !capturedPhoto && (
          <div className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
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
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-4 py-3 text-sm font-semibold text-[#2B2118] transition-colors hover:border-[#A85124]/50 hover:bg-[#EDE4D6]"
              >
                <ImagePlus className="h-4 w-4 text-[#A85124]" />
                Take Photo / Upload
              </button>
            </div>

            {!apiKeyPresent && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6]/70 px-3.5 py-2.5 text-xs text-[#6B5B4D]">
                <span>
                  Want to preview the full scan workflow without a photo or API
                  key?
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

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFilePicked}
          className="hidden"
        />

        {/* Camera Error Fallback */}
        {cameraError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#D9A760]/70 bg-[#FBF0DD] px-3.5 py-2.5 text-xs text-[#7C4410]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{cameraError}</span>
          </div>
        )}

        {/* Live Camera Viewfinder */}
        {cameraOpen && (
          <div className="mt-4 space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-[#DDD1BF] bg-[#2B2118]">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="max-h-[420px] w-full object-cover"
              />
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
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Captured Photo Preview + Scan CTAs */}
        {capturedPhoto && (
          <div className="mt-4 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-[#DDD1BF] bg-[#EDE4D6]/60">
              <img
                src={capturedPhoto.previewDataUrl}
                alt="Captured bottle preview"
                className="mx-auto max-h-[340px] w-full object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {apiKeyPresent ? (
                <>
                  <button
                    type="button"
                    onClick={handleScanWithGemini}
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
                        Scan with Gemini
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDemoScan}
                    disabled={scanning}
                    className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3.5 py-2.5 text-xs font-semibold text-[#6B5B4D] transition-colors hover:bg-[#EDE4D6] hover:text-[#2B2118] disabled:opacity-50"
                  >
                    Demo Scan
                  </button>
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
                    disabled
                    title="Add your Gemini API key above to enable live AI scanning"
                    className="inline-flex min-h-[46px] cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-[#DDD1BF] bg-[#EDE4D6]/60 px-3.5 py-2.5 text-xs font-semibold text-[#8A7A6B]"
                  >
                    Scan with Gemini (Add API Key above)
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

        {/* Scan Error */}
        {scanError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#9F3A32]/40 bg-[#F8E5E3] px-3.5 py-2.5 text-xs font-medium text-[#7D2B24]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{scanError}</span>
          </div>
        )}
      </div>

      {/* 3. Review & Confirm Form */}
      {draft && (
        <form
          onSubmit={handleSaveDraft}
          className="rounded-2xl border border-[#D4BEA0] bg-gradient-to-br from-[#FCF9F4] to-[#F5EFE6] p-4 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A85124]">
                <Sparkles className="h-3.5 w-3.5" />
                {draft.isDemo ? 'Demo Scan Result' : 'Gemini Scan Result'}
              </span>
              <h3 className="mt-0.5 font-serif text-xl font-bold text-[#2B2118]">
                Review &amp; Confirm Bottle
              </h3>
            </div>

            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                draft.confidence === 'high'
                  ? 'border-[#3F6A4F]/35 bg-[#E6EFE8] text-[#3F6A4F]'
                  : draft.confidence === 'medium'
                    ? 'border-[#D9A760]/70 bg-[#FBF0DD] text-[#B45309]'
                    : 'border-[#DDD1BF] bg-[#EDE4D6] text-[#6B5B4D]'
              }`}
            >
              {draft.confidence} confidence
            </span>
          </div>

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
                value={draft.brand}
                onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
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
                value={draft.productName}
                onChange={(e) =>
                  setDraft({ ...draft, productName: e.target.value })
                }
                placeholder="e.g. Hendrick's Gin"
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>

            <div>
              <label
                htmlFor="scan-matched-ingredient"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#6B5B4D]"
              >
                Matched Catalog Ingredient
              </label>
              <select
                id="scan-matched-ingredient"
                value={draft.matchedIngredientId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const matched = nextId ? ingredientsById.get(nextId) : null;
                  setDraft({
                    ...draft,
                    matchedIngredientId: nextId,
                    suggestedCategory:
                      matched?.category || draft.suggestedCategory,
                    isBottle:
                      matched !== null
                        ? Boolean(matched.isBottle)
                        : draft.isBottle,
                  });
                }}
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              >
                <option value="">None / Custom bottle</option>
                {CATEGORY_META.map(({ key, label }) => (
                  <optgroup key={key} label={label}>
                    {(groupedIngredients[key] || []).map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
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
                value={draft.suggestedCategory}
                onChange={(e) =>
                  setDraft({ ...draft, suggestedCategory: e.target.value })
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
                value={draft.abv}
                onChange={(e) => setDraft({ ...draft, abv: e.target.value })}
                placeholder="e.g. 44%"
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
                value={draft.volume}
                onChange={(e) => setDraft({ ...draft, volume: e.target.value })}
                placeholder="e.g. 750 ml"
                className="min-h-[44px] w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>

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
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Label details or tasting notes..."
                className="w-full rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-3.5 py-2.5 text-sm text-[#2B2118] outline-none focus:border-[#A85124]"
              />
            </div>
          </div>

          {draft.tastingNotes?.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {draft.tastingNotes.map((note) => (
                <span
                  key={note}
                  className="rounded-full border border-[#DDD1BF] bg-[#EDE4D6]/80 px-2.5 py-0.5 text-[11px] font-medium text-[#6B5B4D]"
                >
                  {note}
                </span>
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#3F6A4F] px-5 py-2.5 text-sm font-semibold text-[#FCF9F4] shadow-xs transition-colors hover:bg-[#325740] sm:flex-none"
            >
              <Check className="h-4 w-4" />
              Save to Inventory &amp; DB Queue
            </button>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="min-h-[46px] rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] px-4 py-2.5 text-sm font-semibold text-[#6B5B4D] hover:bg-[#EDE4D6] hover:text-[#2B2118]"
            >
              Discard
            </button>
          </div>
        </form>
      )}

      {/* 4. Scanned Bottles Queue ("Pending Database Sync") */}
      <div className="rounded-2xl border border-[#DDD1BF] bg-[#FCF9F4] p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EDE4D6] text-[#A85124]">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-serif text-lg font-semibold text-[#2B2118]">
                Pending Database Sync ({queue.length})
              </h3>
              <p className="text-xs text-[#6B5B4D]">
                Stored locally in your browser until a backend database is
                connected.
              </p>
            </div>
          </div>

          {queue.length > 0 && (
            <button
              type="button"
              onClick={handleClearQueue}
              className="min-h-[38px] rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] px-3 py-1.5 text-xs font-semibold text-[#6B5B4D] transition-colors hover:border-[#9F3A32]/40 hover:bg-[#F8E5E3] hover:text-[#9F3A32]"
            >
              Clear Queue
            </button>
          )}
        </div>

        {queue.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#CBBBA3] bg-[#F5EFE6]/55 px-4 py-8 text-center text-sm text-[#6B5B4D]">
            No scanned bottles queued yet. Snap a photo or run a Demo Scan above
            to stage your first bottle.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#EDE4D6]">
            {queue.map((item) => {
              const matchedIng = item.matchedIngredientId
                ? ingredientsById.get(item.matchedIngredientId)
                : null;
              return (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 py-3.5 first:pt-1 last:pb-0"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {item.thumbnailDataUrl ? (
                      <img
                        src={item.thumbnailDataUrl}
                        alt={item.productName || item.brand || 'Scanned bottle'}
                        className="h-14 w-14 shrink-0 rounded-xl border border-[#DDD1BF] object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#DDD1BF] bg-[#F5EFE6] text-[#A85124]">
                        <Wine className="h-6 w-6" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#2B2118]">
                          {item.productName || item.brand || 'Unnamed Bottle'}
                        </span>
                        <span className="rounded-full border border-[#D9A760]/60 bg-[#FBF0DD] px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                          Pending DB
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#6B5B4D]">
                        {item.brand &&
                          item.productName &&
                          !item.productName
                            .toLowerCase()
                            .includes(item.brand.toLowerCase()) && (
                            <span>{item.brand} ·</span>
                          )}
                        {matchedIng && (
                          <span className="rounded-full bg-[#E6EFE8] px-2 py-0.5 text-[11px] font-semibold text-[#3F6A4F]">
                            {matchedIng.name}
                          </span>
                        )}
                        {item.abv && <span>{item.abv}</span>}
                        {item.volume && <span>· {item.volume}</span>}
                        {item.scannedAt && (
                          <span>· {formatTimestamp(item.scannedAt)}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteQueueItem(item.id)}
                    aria-label={`Remove ${item.productName || item.brand || 'bottle'} from queue`}
                    className="inline-flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl border border-[#DDD1BF] bg-[#FCF9F4] text-[#6B5B4D] transition-colors hover:border-[#9F3A32]/50 hover:bg-[#F8E5E3] hover:text-[#9F3A32]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
