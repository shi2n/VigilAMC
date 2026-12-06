/**
 * High-fidelity client-side image validation & upload utility.
 *
 * Design guarantees:
 * 1. Validates raw file binary integrity (magic bytes, structural completeness, non-zero body, size) BEFORE decoding or sending.
 * 2. Eliminates aggressive compression: intact JPEG/PNG/WebP files already within the upload size cap are uploaded as-is
 *    (preserving original sharpness, EXIF, and PNG transparency for logos/signatures).
 * 3. Only gently downscales (max 2048px, quality 0.92 -> 0.86 -> 0.80) when a raw camera file exceeds the payload cap
 *    or uses a non-web container (e.g. HEIC/HEIF/BMP).
 * 4. Computes SHA-256 digest and verifies transit integrity with POST /api/upload (auto-retrying once on HTTP 422 checksum mismatch).
 * 5. Returns canonical `url` (storageUrl for DB persistence), `signedUrl` (for private evidence folders), and `previewUrl`.
 */

import {
  AllowedImageMime,
  MAX_EVIDENCE_PHOTO_BYTES,
  computeSha256HexBrowser,
  mimeToExtension,
  validateImageBytes,
  validateRawImageFile,
} from '@/lib/imageIntegrity';

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
  mimeType?: string;
  maxBytes?: number;
  forceReencode?: boolean;
}

const VALID_OUTPUT_MIMES = new Set<AllowedImageMime>(['image/webp', 'image/jpeg', 'image/png']);

function normalizeMime(raw?: string | null): AllowedImageMime {
  const clean = (raw || '').toLowerCase().trim();
  if (clean === 'image/jpg' || clean === 'image/jpeg') return 'image/jpeg';
  if (clean === 'image/webp') return 'image/webp';
  if (clean === 'image/png') return 'image/png';
  return 'image/jpeg';
}

function bytesToDataUrl(bytes: Uint8Array, mime: AllowedImageMime): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function dataUrlToValidatedBytes(
  dataUrl: string,
  maxBytes = 4 * 1024 * 1024
): {
  blob: Blob;
  bytes: Uint8Array;
  mime: AllowedImageMime;
} {
  const match = dataUrl.trim().match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  if (!match || !match[2]) {
    throw new Error('Image processing produced an invalid data URL');
  }
  const binStr = atob(match[2]);
  if (binStr.length === 0) {
    throw new Error('Image processing produced an empty image (0 bytes)');
  }
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  const check = validateImageBytes(bytes, { maxBytes });
  if (!check.valid || !check.detectedMime) {
    throw new Error(check.error || 'Image processing produced corrupted or invalid image bytes');
  }
  const ownedBuffer = bytes.slice().buffer;
  const blob = new Blob([ownedBuffer], { type: check.detectedMime });
  if (blob.size === 0) {
    throw new Error('Image processing produced a 0-byte Blob');
  }
  return { blob, bytes: new Uint8Array(ownedBuffer), mime: check.detectedMime };
}

async function decodeImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if ((img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0) {
        resolve(img);
      } else {
        reject(new Error('Image has invalid zero dimensions'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.onload = () => {
        const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawDataUrl.startsWith('data:')) {
          reject(new Error('Unsupported image format'));
          return;
        }
        const fallbackImg = new Image();
        fallbackImg.onerror = () =>
          reject(new Error('Unsupported or corrupted image format. Please select a JPEG, PNG, or WebP image.'));
        fallbackImg.onload = () => resolve(fallbackImg);
        fallbackImg.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    };
    img.src = url;
  });
}

async function prepareValidatedImageBytes(
  file: File,
  options?: CompressImageOptions
): Promise<{
  blob: Blob;
  bytes: Uint8Array;
  mime: AllowedImageMime;
  passthrough: boolean;
}> {
  const maxBytes = options?.maxBytes ?? 4 * 1024 * 1024;
  const rawCheck = await validateRawImageFile(file, { allowHeicForBrowserDecode: true });
  if (!rawCheck.valid) {
    throw new Error(rawCheck.error || 'Selected image file is empty or corrupted.');
  }

  // Pass-through intact JPEG/PNG/WebP files already within the size budget (zero quality loss!)
  if (
    !options?.forceReencode &&
    rawCheck.bytes &&
    rawCheck.detectedMime &&
    VALID_OUTPUT_MIMES.has(rawCheck.detectedMime) &&
    rawCheck.bytes.byteLength <= maxBytes
  ) {
    const owned = rawCheck.bytes.slice().buffer;
    const verifiedMime = rawCheck.detectedMime;
    return {
      blob: new Blob([owned], { type: verifiedMime }),
      bytes: new Uint8Array(owned),
      mime: verifiedMime,
      passthrough: true,
    };
  }

  // Gently downscale/re-encode only when oversized or non-web container (e.g. HEIC)
  const maxDimension = options?.maxDimension ?? 2048;
  const startQuality = Math.min(0.95, Math.max(0.75, options?.quality ?? 0.92));
  const preferredMime: AllowedImageMime = options?.mimeType
    ? normalizeMime(options.mimeType)
    : rawCheck.detectedMime === 'image/png'
    ? 'image/png'
    : 'image/jpeg';

  const stableSource =
    rawCheck.bytes && rawCheck.bytes.byteLength > 0
      ? new File([rawCheck.bytes.slice().buffer], file.name || 'image.jpg', {
          type: rawCheck.detectedMime || file.type || 'image/jpeg',
          lastModified: file.lastModified || Date.now(),
        })
      : file;

  const img = await decodeImageFromFile(stableSource);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  let baseW = origW;
  let baseH = origH;
  if (baseW > maxDimension || baseH > maxDimension) {
    if (baseW >= baseH) {
      baseH = Math.max(1, Math.round((baseH * maxDimension) / baseW));
      baseW = maxDimension;
    } else {
      baseW = Math.max(1, Math.round((baseW * maxDimension) / baseH));
      baseH = maxDimension;
    }
  }

  const ladder: Array<{ scale: number; quality: number; mime: AllowedImageMime }> = [
    { scale: 1.0, quality: startQuality, mime: preferredMime },
    { scale: 1.0, quality: Math.min(startQuality, 0.86), mime: preferredMime === 'image/png' ? 'image/jpeg' : preferredMime },
    { scale: 0.85, quality: 0.84, mime: 'image/jpeg' },
    { scale: 0.72, quality: 0.8, mime: 'image/jpeg' },
  ];

  let lastResult: { blob: Blob; bytes: Uint8Array; mime: AllowedImageMime } | null = null;

  for (const step of ladder) {
    const w = Math.max(Math.min(baseW, 800), Math.round(baseW * step.scale));
    const h = Math.max(Math.min(baseH, 600), Math.round(baseH * step.scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      if (step.mime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);

      let encodedBlob: Blob | null = null;
      if (typeof canvas.toBlob === 'function') {
        encodedBlob = await new Promise<Blob | null>((res) => {
          try {
            canvas.toBlob((b) => res(b), step.mime, step.quality);
          } catch {
            res(null);
          }
        });
      }

      if (encodedBlob && encodedBlob.size > 0) {
        const bytes = new Uint8Array(await encodedBlob.arrayBuffer());
        const check = validateImageBytes(bytes, { maxBytes: Math.max(maxBytes * 3, 12 * 1024 * 1024) });
        if (check.valid && check.detectedMime) {
          const owned = bytes.slice().buffer;
          lastResult = {
            blob: new Blob([owned], { type: check.detectedMime }),
            bytes: new Uint8Array(owned),
            mime: check.detectedMime,
          };
          if (owned.byteLength <= maxBytes) {
            return { ...lastResult, passthrough: false };
          }
          continue;
        }
      }

      // Fallback via toDataURL on constrained WebViews
      const dataUrl = canvas.toDataURL(step.mime, step.quality);
      if (dataUrl && dataUrl !== 'data:,' && dataUrl.length > 64) {
        const decoded = dataUrlToValidatedBytes(dataUrl, Math.max(maxBytes * 3, 12 * 1024 * 1024));
        lastResult = decoded;
        if (decoded.bytes.byteLength <= maxBytes) {
          return { ...decoded, passthrough: false };
        }
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  if (!lastResult || lastResult.bytes.byteLength === 0) {
    throw new Error('Failed to process image file — please select another image.');
  }

  const finalCheck = validateImageBytes(lastResult.bytes, { maxBytes });
  if (!finalCheck.valid || !finalCheck.detectedMime) {
    throw new Error(
      finalCheck.error ||
        `Image is still ${(lastResult.bytes.byteLength / (1024 * 1024)).toFixed(2)} MB (limit ${(
          maxBytes /
          (1024 * 1024)
        ).toFixed(1)} MB).`
    );
  }

  return { ...lastResult, mime: finalCheck.detectedMime, passthrough: false };
}

export async function compressImageToDataUrl(
  file: File,
  options?: CompressImageOptions
): Promise<string> {
  const prepared = await prepareValidatedImageBytes(file, options);
  return bytesToDataUrl(prepared.bytes, prepared.mime);
}

export async function compressImageToFile(
  file: File,
  options?: CompressImageOptions
): Promise<File> {
  const prepared = await prepareValidatedImageBytes(file, options);
  const baseName = (file.name || 'photo').replace(/\.[^/.]+$/, '');
  const ext = mimeToExtension(prepared.mime);
  const outputFile = new File([prepared.blob], `${baseName}.${ext}`, {
    type: prepared.mime,
    lastModified: file.lastModified || Date.now(),
  });
  if (outputFile.size === 0) {
    throw new Error('Processed image file is empty (0 bytes)');
  }
  return outputFile;
}

/**
 * Validates raw image integrity (passing intact files through without aggressive re-compression)
 * and uploads via POST /api/upload with SHA-256 verification.
 */
export async function uploadCompressedPhoto(
  file: File,
  folder: 'inspections' | 'equipment' | 'defects' | 'branding' | 'reports' = 'equipment',
  options?: CompressImageOptions
): Promise<{
  url: string;
  signedUrl: string | null;
  previewUrl: string;
  key?: string;
  sizeBytes: number;
  sha256?: string;
  localPreviewUrl: string;
}> {
  const maxAllowed =
    options?.maxBytes ??
    (folder === 'branding' || folder === 'equipment' ? 4 * 1024 * 1024 : MAX_EVIDENCE_PHOTO_BYTES);

  const prepared = await prepareValidatedImageBytes(file, {
    ...options,
    maxBytes: maxAllowed,
  });

  const sha256 = await computeSha256HexBrowser(prepared.bytes);
  const baseName = (file.name || 'photo').replace(/\.[^/.]+$/, '');
  const ext = mimeToExtension(prepared.mime);
  const uploadFile = new File([prepared.blob], `${baseName}.${ext}`, {
    type: prepared.mime,
    lastModified: file.lastModified || Date.now(),
  });

  if (uploadFile.size === 0) {
    throw new Error('Image file is empty (0 bytes) — upload aborted.');
  }

  const localPreviewUrl = URL.createObjectURL(prepared.blob);

  const buildFormData = () => {
    const fd = new FormData();
    fd.append('file', uploadFile);
    fd.append('folder', folder);
    if (sha256) {
      fd.append('sha256', sha256);
    }
    return fd;
  };

  const uploadHeaders: Record<string, string> = {};
  if (sha256) {
    uploadHeaders['X-Content-SHA256'] = sha256;
  }
  try {
    const { getFreshAccessToken } = await import('@/lib/clientAuth');
    const token = await getFreshAccessToken(false);
    if (token) {
      uploadHeaders['Authorization'] = `Bearer ${token}`;
    }
  } catch {
    // Fall back to cookies if token helper fails
  }

  const { fetchWithAuth } = await import('@/lib/clientAuth');
  let uploadRes = await fetchWithAuth('/api/upload', {
    method: 'POST',
    headers: uploadHeaders,
    body: buildFormData(),
  });

  // Auto-retry once on HTTP 422 checksum mismatch (transit corruption)
  if (uploadRes.status === 422 && sha256) {
    uploadRes = await fetchWithAuth('/api/upload', {
      method: 'POST',
      headers: uploadHeaders,
      body: buildFormData(),
    });
  }

  const json = await uploadRes.json().catch(() => ({}));
  const canonicalUrl: string | undefined = json.storageUrl || json.url;
  if (!uploadRes.ok || typeof canonicalUrl !== 'string' || !canonicalUrl.startsWith('https://')) {
    URL.revokeObjectURL(localPreviewUrl);
    throw new Error(json.error || `Photo upload failed (HTTP ${uploadRes.status})`);
  }

  const signedUrl: string | null =
    typeof json.signedUrl === 'string' && json.signedUrl.startsWith('https://')
      ? json.signedUrl
      : null;

  return {
    url: canonicalUrl,
    signedUrl,
    previewUrl: signedUrl || canonicalUrl || localPreviewUrl,
    key: json.key,
    sizeBytes: uploadFile.size,
    sha256: json.sha256 || sha256,
    localPreviewUrl,
  };
}

export default compressImageToDataUrl;
