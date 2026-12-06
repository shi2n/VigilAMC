/**
 * Shared client & server image binary integrity, magic-byte detection,
 * structural completeness validation, and EXIF metadata extraction.
 *
 * Zero external dependencies — works identically in Browser, Capacitor WebView,
 * and Node.js API routes.
 */

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * Unified evidence photo payload limits:
 * - Vercel Serverless Functions enforce a hard 4.5 MB total request body cap.
 * - Multipart/form-data overhead is < 4 KB, so 3.5 MB binary leaves ~1 MB headroom.
 * - Raw camera input cap (25 MB) protects low-RAM Android WebViews from OOM crashes.
 */
export const MAX_RAW_CAMERA_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB raw capture ceiling
export const MAX_EVIDENCE_PHOTO_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB compressed binary cap
export const MAX_SYNC_JSON_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB JSON batch cap
export const MIN_VALID_IMAGE_BYTES = 128; // Anything smaller than 128 bytes cannot be a real photo

export interface ExtractedExifMetadata {
  orientation?: number; // 1..8
  capturedAtIso?: string;
  cameraMake?: string;
  cameraModel?: string;
}

export interface ImageIntegrityResult {
  valid: boolean;
  detectedMime: AllowedImageMime | null;
  rawFormat?: string;
  sizeBytes: number;
  sha256?: string;
  exif?: ExtractedExifMetadata;
  error?: string;
  code?:
    | 'EMPTY_FILE'
    | 'TOO_SMALL'
    | 'TOO_LARGE'
    | 'UNSUPPORTED_FORMAT'
    | 'TRUNCATED_JPEG'
    | 'TRUNCATED_PNG'
    | 'TRUNCATED_WEBP'
    | 'CORRUPTED_BYTES'
    | 'READ_ERROR';
}

export function mimeToExtension(mime: AllowedImageMime): 'jpg' | 'png' | 'webp' {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

/**
 * Detect authentic image MIME type from raw magic bytes (ignores untrusted File.type / headers).
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): AllowedImageMime | null {
  if (!bytes || bytes.byteLength < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Identify non-allowed or mobile-specific formats (e.g. HEIC/HEIF/AVIF/GIF/BMP) for helpful error messages.
 */
export function detectRawContainerFormat(bytes: Uint8Array): string | null {
  const allowed = detectImageMimeFromBytes(bytes);
  if (allowed) return allowed;
  if (!bytes || bytes.byteLength < 12) return null;

  // ISO BMFF (HEIC / HEIF / AVIF): bytes 4..7 == "ftyp"
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (brand.startsWith('hei') || brand.startsWith('mif') || brand === 'msf1') return 'image/heic';
    if (brand.startsWith('avi')) return 'image/avif';
    return `iso-bmff:${brand}`;
  }

  // GIF87a / GIF89a
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif';
  }

  // BMP ("BM")
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp';
  }

  return null;
}

/**
 * Check structural completeness of JPEG / PNG / WebP byte streams to catch truncated
 * camera reads, aborted canvas encodes, or partial storage writes.
 */
export function verifyImageStructuralIntegrity(
  bytes: Uint8Array,
  mime: AllowedImageMime
): { ok: true } | { ok: false; code: 'TRUNCATED_JPEG' | 'TRUNCATED_PNG' | 'TRUNCATED_WEBP' | 'CORRUPTED_BYTES'; error: string } {
  const len = bytes.byteLength;
  if (len < MIN_VALID_IMAGE_BYTES) {
    return {
      ok: false,
      code: 'CORRUPTED_BYTES',
      error: `Image data is too small (${len} bytes) and appears corrupted.`,
    };
  }

  // Reject buffers that are all-zero between header and trailing footer (common on failed WebView canvas readbacks)
  let nonZeroSample = false;
  const sampleEnd = Math.min(Math.max(16, len - 8), 512);
  for (let i = 16; i < sampleEnd; i++) {
    if (bytes[i] !== 0) {
      nonZeroSample = true;
      break;
    }
  }
  if (!nonZeroSample) {
    return {
      ok: false,
      code: 'CORRUPTED_BYTES',
      error: 'Image payload contains blank/zeroed data — please retake the photo.',
    };
  }

  if (mime === 'image/jpeg') {
    // Valid JPEGs end with EOI marker FF D9 (some cameras append up to a few trailing 0x00/metadata bytes)
    const searchStart = Math.max(2, len - 64);
    let foundEoi = false;
    for (let i = len - 2; i >= searchStart; i--) {
      if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
        foundEoi = true;
        break;
      }
    }
    if (!foundEoi) {
      return {
        ok: false,
        code: 'TRUNCATED_JPEG',
        error: 'JPEG photo is truncated (missing end-of-image marker). Please retake the photo.',
      };
    }
    return { ok: true };
  }

  if (mime === 'image/png') {
    // Valid PNGs contain the IEND chunk ("IEND" = 49 45 4E 44) near the end of the file
    const searchStart = Math.max(8, len - 64);
    let foundIend = false;
    for (let i = len - 8; i >= searchStart; i--) {
      if (
        bytes[i] === 0x49 &&
        bytes[i + 1] === 0x45 &&
        bytes[i + 2] === 0x4e &&
        bytes[i + 3] === 0x44
      ) {
        foundIend = true;
        break;
      }
    }
    if (!foundIend) {
      return {
        ok: false,
        code: 'TRUNCATED_PNG',
        error: 'PNG photo is truncated (missing IEND footer). Please retake the photo.',
      };
    }
    return { ok: true };
  }

  if (mime === 'image/webp') {
    // Bytes 4..7 hold little-endian RIFF payload size (total file length = riffSize + 8)
    const riffSize =
      (bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24)) >>> 0;
    if (riffSize < 12 || riffSize + 8 > len + 16) {
      return {
        ok: false,
        code: 'TRUNCATED_WEBP',
        error: 'WebP photo is truncated (RIFF length mismatch). Please retake the photo.',
      };
    }
    return { ok: true };
  }

  return { ok: true };
}

/**
 * Lightweight, safe EXIF parser for JPEG APP1 segments.
 * Extracts Orientation (tag 0x0112), Camera Make (0x010F), Model (0x0110),
 * and DateTimeOriginal / DateTime (0x9003 / 0x0132) BEFORE canvas stamping strips EXIF.
 */
export function extractJpegExifMetadata(bytes: Uint8Array): ExtractedExifMetadata | undefined {
  try {
    if (!bytes || bytes.byteLength < 24) return undefined;
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 2;

    while (offset + 4 < bytes.byteLength) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      // Start of Scan (0xDA) or EOI (0xD9) -> stop scanning headers
      if (marker === 0xda || marker === 0xd9) break;

      const segmentLength = view.getUint16(offset + 2, false);
      if (segmentLength < 2 || offset + 2 + segmentLength > bytes.byteLength) break;

      // APP1 EXIF marker (0xE1)
      if (marker === 0xe1 && segmentLength > 14) {
        const exifHeaderOffset = offset + 4;
        // "Exif\0\0"
        if (
          bytes[exifHeaderOffset] === 0x45 &&
          bytes[exifHeaderOffset + 1] === 0x78 &&
          bytes[exifHeaderOffset + 2] === 0x69 &&
          bytes[exifHeaderOffset + 3] === 0x66 &&
          bytes[exifHeaderOffset + 4] === 0x00 &&
          bytes[exifHeaderOffset + 5] === 0x00
        ) {
          const tiffStart = exifHeaderOffset + 6;
          if (tiffStart + 8 > bytes.byteLength) break;

          const littleEndian =
            bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49; // "II"
          const bigEndian =
            bytes[tiffStart] === 0x4d && bytes[tiffStart + 1] === 0x4d; // "MM"
          if (!littleEndian && !bigEndian) break;

          const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
          const ifd0Start = tiffStart + firstIfdOffset;
          if (ifd0Start + 2 > bytes.byteLength) break;

          const meta: ExtractedExifMetadata = {};

          const readAscii = (valOffset: number, count: number): string | undefined => {
            if (count <= 0 || count > 128) return undefined;
            const start = count <= 4 ? valOffset : tiffStart + view.getUint32(valOffset, littleEndian);
            if (start < tiffStart || start + count > bytes.byteLength) return undefined;
            let out = '';
            for (let j = 0; j < count; j++) {
              const ch = bytes[start + j];
              if (ch === 0) break;
              if (ch >= 32 && ch <= 126) out += String.fromCharCode(ch);
            }
            return out.trim() || undefined;
          };

          const parseIfd = (ifdOffset: number) => {
            if (ifdOffset + 2 > bytes.byteLength) return null;
            const entryCount = view.getUint16(ifdOffset, littleEndian);
            let exifSubIfdPointer: number | null = null;

            for (let i = 0; i < Math.min(entryCount, 64); i++) {
              const entryOffset = ifdOffset + 2 + i * 12;
              if (entryOffset + 12 > bytes.byteLength) break;
              const tag = view.getUint16(entryOffset, littleEndian);
              const count = view.getUint32(entryOffset + 4, littleEndian);
              const valOffset = entryOffset + 8;

              if (tag === 0x0112) {
                const orient = view.getUint16(valOffset, littleEndian);
                if (orient >= 1 && orient <= 8) meta.orientation = orient;
              } else if (tag === 0x010f) {
                meta.cameraMake = readAscii(valOffset, count);
              } else if (tag === 0x0110) {
                meta.cameraModel = readAscii(valOffset, count);
              } else if (tag === 0x0132 || tag === 0x9003) {
                const rawDt = readAscii(valOffset, count);
                if (rawDt && /^\d{4}:\d{2}:\d{2}\s+\d{2}:\d{2}:\d{2}/.test(rawDt)) {
                  const isoCandidate = rawDt
                    .replace(/^(\d{4}):(\d{2}):(\d{2})\s+/, '$1-$2-$3T');
                  const parsed = new Date(isoCandidate);
                  if (!isNaN(parsed.getTime())) {
                    // Prefer DateTimeOriginal (0x9003) over ModifyDate (0x0132)
                    if (tag === 0x9003 || !meta.capturedAtIso) {
                      meta.capturedAtIso = parsed.toISOString();
                    }
                  }
                }
              } else if (tag === 0x8769) {
                exifSubIfdPointer = tiffStart + view.getUint32(valOffset, littleEndian);
              }
            }
            return exifSubIfdPointer;
          };

          const subIfd = parseIfd(ifd0Start);
          if (subIfd && subIfd > tiffStart && subIfd < bytes.byteLength) {
            parseIfd(subIfd);
          }

          if (meta.orientation || meta.cameraMake || meta.cameraModel || meta.capturedAtIso) {
            return meta;
          }
          break;
        }
      }

      offset += 2 + segmentLength;
    }
  } catch {
    // Non-fatal: never block photo processing on malformed EXIF tags
  }
  return undefined;
}

/**
 * Compute SHA-256 hex digest in Browser (Web Crypto) without external libraries.
 * Returns undefined only if Web Crypto is unavailable (e.g. non-HTTPS HTTP origin).
 */
export async function computeSha256HexBrowser(bytes: Uint8Array): Promise<string | undefined> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const hashBuf = await crypto.subtle.digest('SHA-256', copy.buffer);
      const hashArr = new Uint8Array(hashBuf);
      let hex = '';
      for (let i = 0; i < hashArr.length; i++) {
        hex += hashArr[i].toString(16).padStart(2, '0');
      }
      return hex;
    }
  } catch {
    // Non-fatal on insecure origins
  }
  return undefined;
}

/**
 * Validate raw image bytes (before canvas compression OR right before upload).
 */
export function validateImageBytes(
  bytes: Uint8Array,
  options?: {
    maxBytes?: number;
    allowHeicForBrowserDecode?: boolean;
  }
): ImageIntegrityResult {
  const maxBytes = options?.maxBytes ?? MAX_EVIDENCE_PHOTO_BYTES;

  if (!bytes || bytes.byteLength === 0) {
    return {
      valid: false,
      detectedMime: null,
      sizeBytes: 0,
      code: 'EMPTY_FILE',
      error: 'Photo file is empty (0 bytes). Please retake the photo.',
    };
  }

  if (bytes.byteLength < MIN_VALID_IMAGE_BYTES) {
    return {
      valid: false,
      detectedMime: null,
      sizeBytes: bytes.byteLength,
      code: 'TOO_SMALL',
      error: `Photo file is incomplete (${bytes.byteLength} bytes). Please retake the photo.`,
    };
  }

  if (bytes.byteLength > maxBytes) {
    return {
      valid: false,
      detectedMime: null,
      sizeBytes: bytes.byteLength,
      code: 'TOO_LARGE',
      error: `Photo exceeds ${(maxBytes / (1024 * 1024)).toFixed(1)} MB limit (${(
        bytes.byteLength /
        (1024 * 1024)
      ).toFixed(2)} MB).`,
    };
  }

  const detectedMime = detectImageMimeFromBytes(bytes);
  if (!detectedMime) {
    const rawFormat = detectRawContainerFormat(bytes) || 'unknown';
    // Safari / iOS WebViews can decode HEIC/HEIF natively into <canvas>, so optionally allow it pre-compression
    if (
      options?.allowHeicForBrowserDecode &&
      (rawFormat === 'image/heic' || rawFormat === 'image/avif' || rawFormat === 'image/bmp' || rawFormat === 'image/gif')
    ) {
      return {
        valid: true,
        detectedMime: null,
        rawFormat,
        sizeBytes: bytes.byteLength,
      };
    }

    const hint =
      rawFormat === 'image/heic'
        ? 'HEIC/HEIF photo format is not supported directly — please switch camera format to JPEG or retake.'
        : 'Unsupported or corrupted image file. Please capture a valid JPEG, PNG, or WebP photo.';

    return {
      valid: false,
      detectedMime: null,
      rawFormat,
      sizeBytes: bytes.byteLength,
      code: 'UNSUPPORTED_FORMAT',
      error: hint,
    };
  }

  const structural = verifyImageStructuralIntegrity(bytes, detectedMime);
  if (!structural.ok) {
    return {
      valid: false,
      detectedMime,
      rawFormat: detectedMime,
      sizeBytes: bytes.byteLength,
      code: structural.code,
      error: structural.error,
    };
  }

  const exif = detectedMime === 'image/jpeg' ? extractJpegExifMetadata(bytes) : undefined;

  return {
    valid: true,
    detectedMime,
    rawFormat: detectedMime,
    sizeBytes: bytes.byteLength,
    exif,
  };
}

/**
 * Validate a raw browser File/Blob before decoding or compressing.
 * Returns the validated bytes, detected format, and extracted EXIF metadata.
 */
export async function validateRawImageFile(
  file: File | Blob,
  options?: { maxBytes?: number; allowHeicForBrowserDecode?: boolean }
): Promise<ImageIntegrityResult & { bytes?: Uint8Array }> {
  if (!file || file.size === 0) {
    return {
      valid: false,
      detectedMime: null,
      sizeBytes: 0,
      code: 'EMPTY_FILE',
      error: 'Selected photo is empty (0 bytes). Please retake the photo.',
    };
  }

  const maxBytes = options?.maxBytes ?? MAX_RAW_CAMERA_IMAGE_BYTES;
  if (file.size > maxBytes) {
    return {
      valid: false,
      detectedMime: null,
      sizeBytes: file.size,
      code: 'TOO_LARGE',
      error: `Raw photo is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB; max ${(
        maxBytes /
        (1024 * 1024)
      ).toFixed(0)} MB).`,
    };
  }

  try {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const result = validateImageBytes(bytes, {
      maxBytes,
      allowHeicForBrowserDecode: options?.allowHeicForBrowserDecode ?? true,
    });
    return { ...result, bytes };
  } catch {
    return {
      valid: false,
      detectedMime: null,
      sizeBytes: file.size,
      code: 'READ_ERROR',
      error: 'Could not read photo file from device storage. Please retake the photo.',
    };
  }
}
