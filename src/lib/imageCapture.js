export const MAX_SCAN_EDGE = 1600;
export const SCAN_JPEG_QUALITY = 0.9;
export const MAX_THUMB_EDGE = 280;
export const THUMB_JPEG_QUALITY = 0.78;

const IMAGE_EXTENSION_RE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

/**
 * Computes resized dimensions by constraining the longest edge (width or height)
 * while preserving the aspect ratio.
 *
 * @param {number} srcWidth
 * @param {number} srcHeight
 * @param {number} maxEdge
 * @returns {{ width: number, height: number, scale: number }}
 */
export function computeConstrainedDimensions(srcWidth, srcHeight, maxEdge) {
  if (
    !Number.isFinite(srcWidth) ||
    !Number.isFinite(srcHeight) ||
    srcWidth <= 0 ||
    srcHeight <= 0
  ) {
    throw new Error('Could not read image dimensions.');
  }

  const longestEdge = Math.max(srcWidth, srcHeight);
  const scale =
    Number.isFinite(maxEdge) && maxEdge > 0 && longestEdge > maxEdge
      ? maxEdge / longestEdge
      : 1;

  return {
    width: Math.max(1, Math.round(srcWidth * scale)),
    height: Math.max(1, Math.round(srcHeight * scale)),
    scale,
  };
}

/**
 * Extracts natural/video pixel dimensions from an image-like canvas source.
 *
 * @param {HTMLVideoElement | HTMLImageElement | ImageBitmap | HTMLCanvasElement} source
 * @returns {{ width: number, height: number }}
 */
export function getSourceDimensions(source) {
  const width = source?.videoWidth || source?.naturalWidth || source?.width || 0;
  const height =
    source?.videoHeight || source?.naturalHeight || source?.height || 0;
  return { width, height };
}

/**
 * Draws an image/video/bitmap source to an offscreen canvas constrained by its
 * longest edge and encodes it as JPEG.
 *
 * @param {HTMLVideoElement | HTMLImageElement | ImageBitmap | HTMLCanvasElement} source
 * @param {number} [maxEdge=MAX_SCAN_EDGE]
 * @param {number} [quality=SCAN_JPEG_QUALITY]
 * @returns {{ dataUrl: string, base64Data: string, mimeType: string, width: number, height: number, originalWidth: number, originalHeight: number }}
 */
export function resizeImageSourceToJpeg(
  source,
  maxEdge = MAX_SCAN_EDGE,
  quality = SCAN_JPEG_QUALITY
) {
  const { width: originalWidth, height: originalHeight } =
    getSourceDimensions(source);
  const { width, height } = computeConstrainedDimensions(
    originalWidth,
    originalHeight,
    maxEdge
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable.');
  }

  // Fill white behind transparent PNG/WebP images before JPEG encoding
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64Data = dataUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

  return {
    dataUrl,
    base64Data,
    mimeType: 'image/jpeg',
    width,
    height,
    originalWidth,
    originalHeight,
  };
}

function isLikelyImageFile(file) {
  if (!file) return false;
  if (typeof file.type === 'string' && file.type.startsWith('image/')) {
    return true;
  }
  if (typeof file.name === 'string' && IMAGE_EXTENSION_RE.test(file.name)) {
    return true;
  }
  return false;
}

function loadViaObjectUrl(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode the selected image.'));
    };
    img.src = objectUrl;
  });
}

function loadViaFileReader(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve({ source: img, cleanup: () => {} });
      img.onerror = () =>
        reject(new Error('Failed to decode the selected image.'));
      img.src = reader.result;
    };
    reader.onerror = () =>
      reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Loads an image File/Blob in an EXIF-orientation-safe manner.
 * Prefers createImageBitmap(..., { imageOrientation: 'from-image' }) so
 * smartphone photos rotate upright reliably, with clean fallbacks.
 *
 * @param {File | Blob} file
 * @returns {Promise<{ source: ImageBitmap | HTMLImageElement, cleanup: () => void }>}
 */
export async function loadImageSourceFromFile(file) {
  if (!isLikelyImageFile(file)) {
    throw new Error('Please choose an image file (JPEG, PNG, or WebP).');
  }

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      return {
        source: bitmap,
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // Ignore close errors
          }
        },
      };
    } catch {
      // Fall back to HTMLImageElement decoding
    }
  }

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      return await loadViaObjectUrl(file);
    } catch {
      // Fall back to FileReader
    }
  }

  return loadViaFileReader(file);
}

/**
 * Prepares a scan-ready JPEG (max 1600px longest edge, 0.90 quality) and a
 * lightweight thumbnail (max 280px longest edge, 0.78 quality) from a File/Blob.
 *
 * @param {File | Blob} file
 */
export async function prepareBottleImageFromFile(file) {
  const { source, cleanup } = await loadImageSourceFromFile(file);
  try {
    const full = resizeImageSourceToJpeg(
      source,
      MAX_SCAN_EDGE,
      SCAN_JPEG_QUALITY
    );
    const thumb = resizeImageSourceToJpeg(
      source,
      MAX_THUMB_EDGE,
      THUMB_JPEG_QUALITY
    );

    return {
      previewDataUrl: full.dataUrl,
      base64Data: full.base64Data,
      mimeType: full.mimeType,
      thumbnailDataUrl: thumb.dataUrl,
      width: full.width,
      height: full.height,
      originalWidth: full.originalWidth,
      originalHeight: full.originalHeight,
    };
  } finally {
    cleanup();
  }
}

/**
 * Captures a scan-ready JPEG and thumbnail directly from an active <video> frame.
 *
 * @param {HTMLVideoElement} videoElement
 */
export function prepareBottleImageFromVideo(videoElement) {
  const full = resizeImageSourceToJpeg(
    videoElement,
    MAX_SCAN_EDGE,
    SCAN_JPEG_QUALITY
  );
  const thumb = resizeImageSourceToJpeg(
    videoElement,
    MAX_THUMB_EDGE,
    THUMB_JPEG_QUALITY
  );

  return {
    previewDataUrl: full.dataUrl,
    base64Data: full.base64Data,
    mimeType: full.mimeType,
    thumbnailDataUrl: thumb.dataUrl,
    width: full.width,
    height: full.height,
    originalWidth: full.originalWidth,
    originalHeight: full.originalHeight,
  };
}

/**
 * Extracts the first image File from a DragEvent's dataTransfer.
 *
 * @param {DataTransfer | null | undefined} dataTransfer
 * @returns {File | null}
 */
export function extractImageFileFromDataTransfer(dataTransfer) {
  if (!dataTransfer) return null;

  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (const item of dataTransfer.items) {
      if (item.kind === 'file' && item.type?.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }

  if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (const file of dataTransfer.files) {
      if (isLikelyImageFile(file)) return file;
    }
  }

  return null;
}

/**
 * Extracts an image File from a ClipboardEvent's clipboardData.
 *
 * @param {DataTransfer | null | undefined} clipboardData
 * @returns {File | null}
 */
export function extractImageFileFromClipboard(clipboardData) {
  return extractImageFileFromDataTransfer(clipboardData);
}
