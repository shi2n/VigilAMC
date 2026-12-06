/**
 * Client-side HTML5 <canvas> image compression utility.
 * Scales max dimension to 1280px (preserving aspect ratio) and encodes to WebP/JPEG at 0.75 quality
 * (~70–110 KB instead of 5–10 MB raw camera photos).
 *
 * Guarantees:
 * - Pure in-memory base64 -> Uint8Array -> Blob conversion (never calls fetch(dataUrl), avoiding CSP/WebView failures)
 * - Always validates output Blob/File has size > 0 and an allowed image MIME type (image/webp, image/jpeg, image/png)
 * - Returns both canonical `url` (storageUrl for DB persistence) AND `signedUrl` / `localPreviewUrl` for immediate UI display
 */

import {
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
}

const VALID_OUTPUT_MIMES = new Set(['image/webp', 'image/jpeg', 'image/png']);

function normalizeMime(raw?: string | null): 'image/webp' | 'image/jpeg' | 'image/png' {
  const clean = (raw || '').toLowerCase().trim();
  if (clean === 'image/jpg' || clean === 'image/jpeg') return 'image/jpeg';
  if (clean === 'image/webp') return 'image/webp';
  if (clean === 'image/png') return 'image/png';
  return 'image/jpeg';
}

function dataUrlToValidatedBytes(dataUrl: string, maxBytes = 4 * 1024 * 1024): {
  blob: Blob;
  bytes: Uint8Array;
  mime: 'image/webp' | 'image/jpeg' | 'image/png';
} {
  const match = dataUrl.trim().match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  if (!match || !match[2]) {
    throw new Error('Image compression produced an invalid data URL');
  }
  const binStr = atob(match[2]);
  if (binStr.length === 0) {
    throw new Error('Image compression produced an empty image (0 bytes)');
  }
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  const check = validateImageBytes(bytes, { maxBytes });
  if (!check.valid || !check.detectedMime) {
    throw new Error(check.error || 'Image compression produced corrupted or invalid image bytes');
  }
  const blob = new Blob([bytes], { type: check.detectedMime });
  if (blob.size === 0) {
    throw new Error('Image compression produced a 0-byte Blob');
  }
  return { blob, bytes, mime: check.detectedMime };
}

export async function compressImageToDataUrl(
  file: File,
  options?: CompressImageOptions
): Promise<string> {
  // Validate raw file binary integrity BEFORE reading/decoding
  const rawCheck = await validateRawImageFile(file, { allowHeicForBrowserDecode: true });
  if (!rawCheck.valid) {
    throw new Error(rawCheck.error || 'Selected image file is empty or corrupted.');
  }

  const maxDimension = options?.maxDimension ?? 1600;
  const quality = options?.quality ?? 0.82;
  const requestedMime = normalizeMime(options?.mimeType ?? 'image/jpeg');

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl.startsWith('data:')) {
        reject(new Error('Unsupported image format'));
        return;
      }

      const img = new Image();
      img.onerror = () => {
        // Only fall back to raw data URL if its binary magic bytes & structure are genuinely valid
        if (rawCheck.detectedMime && VALID_OUTPUT_MIMES.has(rawCheck.detectedMime)) {
          resolve(rawDataUrl);
        } else {
          reject(new Error('Unsupported or corrupted image format. Please select a JPEG, PNG, or WebP photo.'));
        }
      };
      img.onload = () => {
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;
          if (!width || !height) {
            reject(new Error('Image has invalid zero dimensions'));
            return;
          }

          if (width > maxDimension || height > maxDimension) {
            if (width >= height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas 2D context unavailable for image compression'));
            return;
          }

          if (requestedMime === 'image/jpeg') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          let compressedDataUrl = canvas.toDataURL(requestedMime, quality);
          // Fallback to JPEG if browser does not support requested canvas encoding or returned empty data URL
          if (
            !compressedDataUrl ||
            compressedDataUrl === 'data:,' ||
            !compressedDataUrl.startsWith(`data:${requestedMime};base64,`)
          ) {
            compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
          }

          // Free canvas backing store immediately
          canvas.width = 0;
          canvas.height = 0;

          if (!compressedDataUrl || compressedDataUrl === 'data:,' || compressedDataUrl.length < 64) {
            reject(new Error('Failed to encode compressed image'));
            return;
          }

          resolve(compressedDataUrl);
        } catch (err) {
          reject(err);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function compressImageToFile(
  file: File,
  options?: CompressImageOptions
): Promise<File> {
  const dataUrl = await compressImageToDataUrl(file, options);
  const { blob, mime } = dataUrlToValidatedBytes(dataUrl, 4 * 1024 * 1024);
  const baseName = (file.name || 'photo').replace(/\.[^/.]+$/, '');
  const ext = mimeToExtension(mime);
  const compressedFile = new File([blob], `${baseName}.${ext}`, {
    type: mime,
    lastModified: Date.now(),
  });
  if (compressedFile.size === 0) {
    throw new Error('Compressed image file is empty (0 bytes)');
  }
  return compressedFile;
}

/**
 * Validates & compresses an image on-device (max 1600px, 0.82 quality) and uploads it
 * via POST /api/upload with SHA-256 integrity verification, returning:
 * - `url`: confirmed canonical https:// storageUrl (safe to persist to DB)
 * - `signedUrl`: short-lived presigned read URL (for private evidence folders) or null (for public CDN folders)
 * - `previewUrl`: immediately displayable URL (`signedUrl || url` or localPreviewUrl)
 */
export async function uploadCompressedPhoto(
  file: File,
  folder: 'inspections' | 'equipment' | 'defects' | 'branding' = 'equipment',
  options?: CompressImageOptions
): Promise<{
  url: string;
  signedUrl: string | null;
  previewUrl: string;
  key?: string;
  sizeBytes: number;
  localPreviewUrl: string;
}> {
  const maxAllowed = folder === 'branding' || folder === 'equipment' ? 4 * 1024 * 1024 : MAX_EVIDENCE_PHOTO_BYTES;
  const localPreviewUrl = await compressImageToDataUrl(file, options);
  const { blob, bytes, mime } = dataUrlToValidatedBytes(localPreviewUrl, maxAllowed);
  const sha256 = await computeSha256HexBrowser(bytes);
  const baseName = (file.name || 'photo').replace(/\.[^/.]+$/, '');
  const ext = mimeToExtension(mime);
  const compressedFile = new File([blob], `${baseName}.${ext}`, {
    type: mime,
    lastModified: Date.now(),
  });

  if (compressedFile.size === 0) {
    throw new Error('Compressed image is empty (0 bytes) — upload aborted.');
  }

  const formData = new FormData();
  formData.append('file', compressedFile);
  formData.append('folder', folder);
  if (sha256) {
    formData.append('sha256', sha256);
  }

  const uploadHeaders: Record<string, string> = {};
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
  const uploadRes = await fetchWithAuth('/api/upload', {
    method: 'POST',
    headers: uploadHeaders,
    body: formData,
  });

  const json = await uploadRes.json().catch(() => ({}));
  const canonicalUrl: string | undefined = json.storageUrl || json.url;
  if (!uploadRes.ok || typeof canonicalUrl !== 'string' || !canonicalUrl.startsWith('https://')) {
    throw new Error(json.error || `Photo upload failed (HTTP ${uploadRes.status})`);
  }

  const signedUrl: string | null =
    typeof json.signedUrl === 'string' && json.signedUrl.startsWith('https://')
      ? json.signedUrl
      : null;

  return {
    url: canonicalUrl,
    signedUrl,
    previewUrl: signedUrl || (canonicalUrl.includes('.r2.cloudflarestorage.com') ? localPreviewUrl : canonicalUrl),
    key: json.key as string | undefined,
    sizeBytes: (json.sizeBytes as number) || compressedFile.size,
    localPreviewUrl,
  };
}

export default compressImageToDataUrl;
