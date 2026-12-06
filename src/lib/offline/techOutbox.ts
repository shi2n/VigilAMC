/**
 * VigilAMC Technician Offline Outbox, Photo Queue & Cache Engine
 * Zero-dependency IndexedDB storage for offline field resilience.
 *
 * Photo pipeline guarantees:
 * 1. Photos are stored as binary JPEG Blobs in `photo_queue` (DB v3) with stable `clientPhotoId`
 *    and authoritative `capturedAt` timestamp.
 * 2. Upload-first order: pending photos upload via POST /api/photos/upload (oldest first)
 *    and MUST receive a confirmed https:// storageUrl BEFORE their parent record syncs.
 * 3. Single-flight drain mutex: concurrent triggers never drop newly submitted photos/records.
 * 4. Honest counts: `getOutboxCount()` reports pendingPhotos & failedPhotos explicitly.
 * 5. Automatic recovery: `recoverUnsentPhotos()` migrates & drains any stuck local/legacy photos.
 */

import { createClient } from '@/lib/supabase/client';
import {
  AllowedImageMime,
  ExtractedExifMetadata,
  MAX_EVIDENCE_PHOTO_BYTES,
  MAX_SYNC_JSON_BYTES,
  computeSha256HexBrowser,
  mimeToExtension,
  validateImageBytes,
} from '@/lib/imageIntegrity';

const PHOTO_UPLOAD_TIMEOUT_MS = 25_000;
const SYNC_REQUEST_TIMEOUT_MS = 20_000;
const STUCK_UPLOADING_THRESHOLD_MS = 30_000;
const DEFAULT_PHOTO_CONCURRENCY = 2;
let sessionRepairDone = false;

export interface PhotoUploadProgressEvent {
  clientPhotoId: string;
  stage: 'VALIDATING' | 'QUEUED' | 'UPLOADING' | 'CONFIRMED' | 'FAILED';
  percent: number;
  bytesUploaded: number;
  totalBytes: number;
  queueIndex: number;
  queueTotal: number;
  error?: string;
}

function emitOutboxChanged(reason: 'enqueued' | 'updated' | 'synced' | 'failed' | 'deleted') {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('vigil:outbox-changed', { detail: { reason, at: Date.now() } }));
  } catch {}
  if (reason === 'enqueued' || reason === 'failed') {
    registerServiceWorkerBackgroundSync();
  }
}

export function registerServiceWorkerBackgroundSync(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.ready
      .then((reg) => {
        const syncManager = (reg as unknown as { sync?: { register: (tag: string) => Promise<void> } }).sync;
        if (syncManager && typeof syncManager.register === 'function') {
          return syncManager.register('vigil-outbox-sync');
        }
      })
      .catch(() => {});
  } catch {}
}

function generateSyncRequestId(prefix = 'tx'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function isArrayBufferLike(val: unknown): val is ArrayBuffer {
  if (!val || typeof val !== 'object') return false;
  if (val instanceof ArrayBuffer) return true;
  return Object.prototype.toString.call(val) === '[object ArrayBuffer]';
}

export async function getNextRetryDelayMs(): Promise<number | null> {
  if (typeof window === 'undefined') return null;
  try {
    const [items, allPhotos] = await Promise.all([getPendingOutboxItems(), getAllQueuedPhotos()]);
    const photoById = new Map<string, QueuedPhotoItem>();
    for (const p of allPhotos) photoById.set(p.clientPhotoId, p);
    const pendingPhotos = allPhotos.filter((p) => p.status !== 'UPLOADED');
    const now = Date.now();
    let earliest: number | null = null;

    const consider = (entry: {
      status: string;
      attempts?: number;
      lastAttemptAt?: number;
      integrityError?: boolean;
      permanentError?: boolean;
    }) => {
      if (entry.integrityError || entry.permanentError) return;
      if (entry.status === 'PENDING') {
        earliest = 0;
        return;
      }
      if (entry.status === 'FAILED') {
        const delay = getBackoffDelayMs(entry.attempts || 1);
        const remaining = entry.lastAttemptAt ? Math.max(0, entry.lastAttemptAt + delay - now) : 0;
        if (earliest === null || remaining < earliest) {
          earliest = remaining;
        }
      }
    };

    for (const p of pendingPhotos) consider(p);
    for (const i of items) {
      if (i.permanentError) continue;
      // If this record is waiting on linked photos that are NOT yet uploaded,
      // inherit the photo retry window instead of spinning at 0ms while the photo is in backoff or corrupted.
      const pIds: string[] = Array.isArray(i.payload?.pendingPhotoIds)
        ? i.payload.pendingPhotoIds
        : [];
      if (pIds.length > 0) {
        let blockedByUnuploadedPhoto = false;
        for (const pid of pIds) {
          const qp = photoById.get(pid);
          if (!qp || qp.status !== 'UPLOADED' || !qp.uploadedStorageUrl) {
            blockedByUnuploadedPhoto = true;
            break;
          }
        }
        if (blockedByUnuploadedPhoto) {
          continue;
        }
      }
      consider(i);
    }
    return earliest;
  } catch {
    return null;
  }
}

function emitPhotoProgress(
  evt: PhotoUploadProgressEvent,
  callback?: (evt: PhotoUploadProgressEvent) => void
) {
  try {
    callback?.(evt);
  } catch {}
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('vigil:photo-queue-progress', { detail: evt }));
    } catch {}
  }
}

export interface OutboxItem {
  clientSyncId: string;
  actionType:
    | 'COMPLETE_INSPECTION'
    | 'UPDATE_STATUS'
    | 'UPLOAD_PHOTO'
    | 'COMPLETE_WORK_ORDER'
    | 'VISIT_STAMP'
    | 'SEND_MESSAGE';
  payload: any;
  createdAt: number;
  attempts: number;
  status: 'PENDING' | 'SYNCED' | 'FAILED' | 'PAUSED';
  parentClientSyncId?: string;
  lastError?: string;
  httpStatus?: number;
  lastAttemptAt?: number;
  permanentError?: boolean;
  technicianId?: string;
  schemaVersion?: number;
}

export interface QueuedPhotoItem {
  clientPhotoId: string;
  parentSyncId?: string; // Links to COMPLETE_WORK_ORDER or COMPLETE_INSPECTION outbox item
  targetType: 'WORK_ORDER' | 'INSPECTION' | 'REPORT';
  targetId: string;
  buildingId?: string;
  equipmentId?: string;
  folder: 'tasks' | 'inspections' | 'reports';
  blob?: Blob; // Optional in IndexedDB to halve storage usage and avoid WebView DataCloneError
  bytes?: ArrayBuffer; // Structured-clone safe binary copy so photos survive iOS/Android WebView page reloads
  contentType: string;
  sizeBytes: number;
  originalSizeBytes?: number;
  originalMimeType?: string;
  sha256?: string;
  exif?: ExtractedExifMetadata;
  width?: number;
  height?: number;
  capturedAt: number; // Authoritative original capture ms timestamp (NEVER overwritten on retry)
  dayOfWeek: string;
  latitude?: number | null;
  longitude?: number | null;
  gpsAccuracy?: number | null;
  gpsSource: 'LIVE' | 'BASEMENT_CACHED';
  caption?: string;
  category?: string;
  status: 'PENDING' | 'UPLOADING' | 'UPLOADED' | 'FAILED';
  integrityError?: boolean; // True when binary data itself is corrupted (prevents infinite background retries)
  uploadStartedAt?: number; // Watchdog timestamp to recover photos stuck in UPLOADING after crash/reload
  uploadedStorageUrl?: string; // Confirmed https:// storage URL returned by server
  uploadedSignedUrl?: string | null;
  attempts: number;
  lastError?: string;
  httpStatus?: number;
  lastAttemptAt?: number;
  createdAt: number;
}

export interface SyncDiagnosticLog {
  id?: number;
  timestamp: number;
  clientSyncId: string;
  actionType: string;
  status: 'SYNCED' | 'FAILED' | 'HTTP_ERROR';
  httpStatus?: number;
  message: string;
}

const DB_NAME = 'vigil_tech_offline_db';
const DB_VERSION = 3;
const OUTBOX_STORE = 'outbox';
const PHOTO_QUEUE_STORE = 'photo_queue';
const CACHE_STORE = 'cache';
const LOGS_STORE = 'sync_logs';

let dbInstance: IDBDatabase | null = null;

function openDB(): Promise<IDBDatabase> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('IndexedDB not supported on server'));
  }
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        const store = db.createObjectStore(OUTBOX_STORE, { keyPath: 'clientSyncId' });
        store.createIndex('status', 'status', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(PHOTO_QUEUE_STORE)) {
        const pStore = db.createObjectStore(PHOTO_QUEUE_STORE, { keyPath: 'clientPhotoId' });
        pStore.createIndex('status', 'status', { unique: false });
        pStore.createIndex('createdAt', 'createdAt', { unique: false });
        pStore.createIndex('parentSyncId', 'parentSyncId', { unique: false });
      }
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(LOGS_STORE)) {
        db.createObjectStore(LOGS_STORE, { keyPath: 'id', autoIncrement: true });
      }
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      dbInstance.onclose = () => {
        dbInstance = null;
      };
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error || new Error('Failed to open IndexedDB'));
    };
  });
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const match = dataUrl.trim().match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
    if (!match) return null;
    const mime = match[1].toLowerCase();
    const binStr = atob(match[2]);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export function getBackoffDelayMs(attempts: number): number {
  const delays = [5000, 15000, 45000, 120000, 300000];
  const idx = Math.min(Math.max(0, (attempts || 1) - 1), delays.length - 1);
  return delays[idx];
}

export function isItemReadyForRetry(
  item: {
    attempts?: number;
    status: string;
    lastAttemptAt?: number;
    integrityError?: boolean;
    permanentError?: boolean;
  },
  force = false
): boolean {
  if (item.integrityError && !force) {
    // Permanently corrupted local bytes must not loop forever or block healthy uploads
    return false;
  }
  if (item.permanentError && !force) {
    // Permanent 4xx validation/authz rejection surfaced in UI; only retry on explicit reset
    return false;
  }
  if (force) return true;
  if (item.status === 'PENDING' || item.status === 'UPLOADING') return true;
  if (item.status === 'FAILED') {
    if (!item.lastAttemptAt) return true;
    const delay = getBackoffDelayMs(item.attempts || 1);
    return Date.now() - item.lastAttemptAt >= delay;
  }
  return false;
}

export async function recordSyncDiagnosticLog(
  entry: Omit<SyncDiagnosticLog, 'id' | 'timestamp'>
): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const db = await openDB();
    const tx = db.transaction(LOGS_STORE, 'readwrite');
    const store = tx.objectStore(LOGS_STORE);

    store.add({
      ...entry,
      timestamp: Date.now(),
    });

    const countReq = store.count();
    countReq.onsuccess = () => {
      if (countReq.result > 65) {
        const openReq = store.openCursor();
        let deleted = 0;
        const targetDelete = countReq.result - 60;
        openReq.onsuccess = (e: any) => {
          const cursor = e.target.result;
          if (cursor && deleted < targetDelete) {
            cursor.delete();
            deleted++;
            cursor.continue();
          }
        };
      }
    };
  } catch (err) {
    console.warn('Failed to record sync diagnostic log:', err);
  }
}

export async function getSyncDiagnosticLogs(): Promise<SyncDiagnosticLog[]> {
  if (typeof window === 'undefined') return [];
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(LOGS_STORE, 'readonly');
      const store = tx.objectStore(LOGS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const logs: SyncDiagnosticLog[] = req.result || [];
        logs.sort((a, b) => b.timestamp - a.timestamp);
        resolve(logs.slice(0, 50));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

// ====================================================================================
// PHOTO QUEUE STORE CRUD (DB v3)
// ====================================================================================

async function reconstructValidatedPhotoBytes(photo: QueuedPhotoItem): Promise<
  | {
      ok: true;
      blob: Blob;
      bytes: Uint8Array;
      contentType: AllowedImageMime;
      sha256?: string;
    }
  | { ok: false; error: string; integrityError: boolean }
> {
  let bytes: Uint8Array | null = null;

  if (isArrayBufferLike(photo.bytes) && photo.bytes.byteLength > 0) {
    bytes = new Uint8Array(photo.bytes);
  } else if (ArrayBuffer.isView(photo.bytes) && photo.bytes.byteLength > 0) {
    const copy = new Uint8Array(photo.bytes.byteLength);
    copy.set(new Uint8Array(photo.bytes.buffer, photo.bytes.byteOffset, photo.bytes.byteLength));
    bytes = copy;
  } else if (photo.blob && typeof (photo.blob as Blob).arrayBuffer === 'function' && (photo.blob as Blob).size > 0) {
    try {
      const ab = await (photo.blob as Blob).arrayBuffer();
      if (ab.byteLength > 0) {
        bytes = new Uint8Array(ab);
      }
    } catch {
      bytes = null;
    }
  }

  if (!bytes || bytes.byteLength === 0) {
    return {
      ok: false,
      error: 'Saved photo data is empty or missing from local storage — please retake photo.',
      integrityError: true,
    };
  }

  const check = validateImageBytes(bytes, { maxBytes: MAX_EVIDENCE_PHOTO_BYTES });
  if (!check.valid || !check.detectedMime) {
    return {
      ok: false,
      error: check.error || 'Saved photo is corrupted — please retake photo.',
      integrityError: check.code !== 'TOO_LARGE',
    };
  }

  const sha256 = photo.sha256 || (await computeSha256HexBrowser(bytes));
  const verifiedMime = check.detectedMime;
  const ownedBuffer = bytes.slice().buffer;

  return {
    ok: true,
    blob: new Blob([ownedBuffer], { type: verifiedMime }),
    bytes,
    contentType: verifiedMime,
    sha256,
  };
}

export async function enqueuePhotoUpload(item: QueuedPhotoItem): Promise<void> {
  // Materialize ArrayBuffer BEFORE opening IndexedDB transaction so async reads never abort the transaction
  // and photos remain 100% intact across iOS Safari / Android WebView reloads.
  let rawBytes: Uint8Array | null = null;
  if (isArrayBufferLike(item.bytes) && item.bytes.byteLength > 0) {
    rawBytes = new Uint8Array(item.bytes);
  } else if (ArrayBuffer.isView(item.bytes) && item.bytes.byteLength > 0) {
    rawBytes = new Uint8Array(item.bytes.buffer, item.bytes.byteOffset, item.bytes.byteLength).slice();
  } else if (item.blob && typeof item.blob.arrayBuffer === 'function' && item.blob.size > 0) {
    rawBytes = new Uint8Array(await item.blob.arrayBuffer());
  }

  if (!rawBytes || rawBytes.byteLength === 0) {
    throw new Error('Captured photo is empty (0 bytes) — please retake photo.');
  }

  // Validate binary magic bytes, structural completeness, and size BEFORE saving to IndexedDB
  const check = validateImageBytes(rawBytes, { maxBytes: MAX_EVIDENCE_PHOTO_BYTES });
  if (!check.valid || !check.detectedMime) {
    throw new Error(check.error || 'Captured photo failed integrity verification — please retake photo.');
  }

  const verifiedMime = check.detectedMime;
  const sha256 = item.sha256 || (await computeSha256HexBrowser(rawBytes));
  const ownedArrayBuffer = rawBytes.slice().buffer;

  // Store ONLY ArrayBuffer in IndexedDB (omit duplicate Blob to halve quota usage & prevent WebView DataCloneError)
  const { blob: _omitBlob, ...restItem } = item;
  const recordToStore: QueuedPhotoItem = {
    ...restItem,
    bytes: ownedArrayBuffer,
    contentType: verifiedMime,
    sizeBytes: ownedArrayBuffer.byteLength,
    sha256,
    exif: item.exif || check.exif,
    integrityError: false,
  };

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(PHOTO_QUEUE_STORE);
    store.put(recordToStore);
    tx.oncomplete = () => {
      emitOutboxChanged('enqueued');
      resolve();
    };
    tx.onerror = () => reject(tx.error || new Error('Failed to save photo to offline storage'));
    tx.onabort = () => reject(tx.error || new Error('Offline photo save transaction aborted'));
  });
}

export async function getQueuedPhoto(clientPhotoId: string): Promise<QueuedPhotoItem | null> {
  if (typeof window === 'undefined') return null;
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(PHOTO_QUEUE_STORE, 'readonly');
      const store = tx.objectStore(PHOTO_QUEUE_STORE);
      const req = store.get(clientPhotoId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getAllQueuedPhotos(): Promise<QueuedPhotoItem[]> {
  if (typeof window === 'undefined') return [];
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(PHOTO_QUEUE_STORE, 'readonly');
      const store = tx.objectStore(PHOTO_QUEUE_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const all: QueuedPhotoItem[] = req.result || [];
        all.sort((a, b) => a.createdAt - b.createdAt); // oldest first
        resolve(all);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function getPendingQueuedPhotos(): Promise<QueuedPhotoItem[]> {
  const all = await getAllQueuedPhotos();
  return all.filter((p) => p.status !== 'UPLOADED');
}

export async function getFailedQueuedPhotos(): Promise<QueuedPhotoItem[]> {
  const all = await getAllQueuedPhotos();
  return all.filter((p) => p.status === 'FAILED');
}

export async function updateQueuedPhoto(
  clientPhotoId: string,
  patch: Partial<QueuedPhotoItem>
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(PHOTO_QUEUE_STORE);
    const req = store.get(clientPhotoId);
    req.onsuccess = () => {
      const existing: QueuedPhotoItem | undefined = req.result;
      if (existing) {
        store.put({ ...existing, ...patch });
      }
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to update queued photo'));
    tx.onabort = () => reject(tx.error || new Error('Queued photo update transaction aborted'));
  });
}

export async function deleteQueuedPhoto(clientPhotoId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(PHOTO_QUEUE_STORE);
    store.delete(clientPhotoId);
    tx.oncomplete = () => {
      emitOutboxChanged('deleted');
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function resetQueuedPhotoForRetry(clientPhotoId: string): Promise<void> {
  await updateQueuedPhoto(clientPhotoId, {
    status: 'PENDING',
    integrityError: false,
    uploadStartedAt: undefined,
    lastAttemptAt: 0,
    lastError: undefined,
    httpStatus: undefined,
  });
}

// ====================================================================================
// OUTBOX STORE CRUD
// ====================================================================================

export async function migrateLegacyLocalStorageQueue(): Promise<number> {
  if (typeof window === 'undefined') return 0;
  try {
    const legacyKey = 'vigil_offline_insp_queue';
    const legacyRaw = localStorage.getItem(legacyKey);
    if (!legacyRaw) return 0;

    const legacyItems = JSON.parse(legacyRaw);
    if (!Array.isArray(legacyItems) || legacyItems.length === 0) {
      localStorage.removeItem(legacyKey);
      return 0;
    }

    let count = 0;
    for (const item of legacyItems) {
      const clientSyncId =
        item.clientSyncId || `LEGACY-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await enqueueOutboxItem({
        clientSyncId,
        actionType: 'COMPLETE_INSPECTION',
        payload: item,
        createdAt: item.createdAt || Date.now(),
        attempts: 0,
        status: 'PENDING',
        schemaVersion: 2,
      });
      count++;
    }

    localStorage.removeItem(legacyKey);
    return count;
  } catch (err) {
    console.warn('Error during legacy queue migration:', err);
    return 0;
  }
}

export async function enqueueOutboxItem(item: OutboxItem): Promise<void> {
  const payloadStr =
    typeof item.payload === 'string' ? item.payload : JSON.stringify(item.payload || {});

  if (payloadStr.length > MAX_SYNC_JSON_BYTES) {
    throw new Error(
      `Payload exceeds ${(MAX_SYNC_JSON_BYTES / (1024 * 1024)).toFixed(1)} MB maximum allowed client size budget.`
    );
  }

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    const store = tx.objectStore(OUTBOX_STORE);
    store.put({
      ...item,
      schemaVersion: item.schemaVersion || 2,
    });
    tx.oncomplete = () => {
      emitOutboxChanged('enqueued');
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingOutboxItems(): Promise<OutboxItem[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readonly');
    const store = tx.objectStore(OUTBOX_STORE);
    const request = store.getAll();
    request.onsuccess = () => {
      const all: OutboxItem[] = request.result || [];
      const pending = all.filter((i) => i.status !== 'SYNCED');
      pending.sort((a, b) => a.createdAt - b.createdAt);
      resolve(pending);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function getAllOutboxItems(): Promise<OutboxItem[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readonly');
    const store = tx.objectStore(OUTBOX_STORE);
    const request = store.getAll();
    request.onsuccess = () => {
      const all: OutboxItem[] = request.result || [];
      all.sort((a, b) => b.createdAt - a.createdAt);
      resolve(all);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function markOutboxItemSynced(clientSyncId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    const store = tx.objectStore(OUTBOX_STORE);
    store.delete(clientSyncId);
    tx.oncomplete = () => {
      emitOutboxChanged('synced');
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function markOutboxItemFailed(
  clientSyncId: string,
  errorMsg: string,
  httpStatus?: number,
  options?: { permanentError?: boolean }
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    const store = tx.objectStore(OUTBOX_STORE);
    const getReq = store.get(clientSyncId);
    getReq.onsuccess = () => {
      const item: OutboxItem = getReq.result;
      if (item) {
        item.status = 'FAILED';
        item.attempts = (item.attempts || 0) + 1;
        item.lastError = errorMsg;
        if (httpStatus !== undefined) item.httpStatus = httpStatus;
        if (options?.permanentError !== undefined) {
          item.permanentError = options.permanentError;
        }
        item.lastAttemptAt = Date.now();
        store.put(item);
      }
    };
    getReq.onerror = () => reject(getReq.error);
    tx.oncomplete = () => {
      emitOutboxChanged('failed');
      resolve();
    };
    tx.onerror = () => reject(tx.error || new Error('Failed to update outbox item'));
    tx.onabort = () => reject(tx.error || new Error('Outbox failure update transaction aborted'));
  });
}

export async function discardOutboxItem(clientSyncId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    const store = tx.objectStore(OUTBOX_STORE);
    store.delete(clientSyncId);
    tx.oncomplete = () => {
      emitOutboxChanged('deleted');
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function resetOutboxItemForRetry(clientSyncId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    const store = tx.objectStore(OUTBOX_STORE);
    const req = store.get(clientSyncId);
    req.onsuccess = () => {
      const item: OutboxItem = req.result;
      if (item) {
        item.status = 'PENDING';
        item.permanentError = false;
        item.lastAttemptAt = 0;
        store.put(item);
      }
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to reset outbox item'));
    tx.onabort = () => reject(tx.error || new Error('Outbox retry reset transaction aborted'));
  });
}

export async function getPendingMessageOutboxItems(
  technicianId?: string,
  dmKey?: string
): Promise<OutboxItem[]> {
  try {
    const items = await getPendingOutboxItems();
    return items.filter((i) => {
      if (i.actionType !== 'SEND_MESSAGE') return false;
      if (dmKey) {
        const itemDmKey = i.payload?.dmKey || (i.technicianId ? `office__${i.technicianId}` : '');
        return itemDmKey === dmKey;
      }
      return !technicianId || !i.technicianId || i.technicianId === technicianId;
    });
  } catch {
    return [];
  }
}

/**
 * Honest outbox counts including BOTH pending records AND pending/failed photo uploads.
 * Guarantees "Online • All synced" is NEVER shown while any photo is un-uploaded or failed.
 */
export async function getOutboxCount(): Promise<{
  pending: number;
  failed: number;
  pendingPhotos: number;
  failedPhotos: number;
}> {
  try {
    const [items, photos] = await Promise.all([getPendingOutboxItems(), getPendingQueuedPhotos()]);
    const legacyUploadPhotos = items.filter((i) => i.actionType === 'UPLOAD_PHOTO');
    const pendingPhotos = photos.length + legacyUploadPhotos.length;
    const failedPhotos =
      photos.filter((p) => p.status === 'FAILED').length +
      legacyUploadPhotos.filter((i) => i.status === 'FAILED').length;

    const failedRecords = items.filter((i) => i.status === 'FAILED').length;
    const standalonePhotos = photos.filter((p) => !p.parentSyncId).length;
    const pending = items.length + standalonePhotos;
    const failed = Math.max(failedRecords, failedPhotos);

    return { pending, failed, pendingPhotos, failedPhotos };
  } catch {
    return { pending: 0, failed: 0, pendingPhotos: 0, failedPhotos: 0 };
  }
}

export async function setLocalCache(key: string, data: any): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CACHE_STORE, 'readwrite');
    const store = tx.objectStore(CACHE_STORE);
    store.put({ key, data, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalCache<T = any>(
  key: string
): Promise<{ data: T; updatedAt: number } | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const store = tx.objectStore(CACHE_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        if (req.result) {
          resolve({ data: req.result.data, updatedAt: req.result.updatedAt });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function resolveAuthHeader(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  const localTechToken = localStorage.getItem('vigil_tech_token');
  if (localTechToken) {
    return `Bearer ${localTechToken}`;
  }

  try {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      return `Bearer ${session.access_token}`;
    }
  } catch (err) {
    console.warn('Failed to read Supabase session:', err);
  }

  return null;
}

async function refreshAuthSession(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  try {
    const supabase = createClient();
    const {
      data: { session },
      error,
    } = await supabase.auth.refreshSession();
    if (!error && session?.access_token) {
      return `Bearer ${session.access_token}`;
    }
  } catch (err) {
    console.warn('Supabase refreshSession failed:', err);
  }

  return resolveAuthHeader();
}

async function postFormWithProgress(params: {
  url: string;
  formData: FormData;
  headers: Record<string, string>;
  timeoutMs: number;
  onUploadProgress?: (loaded: number, total: number) => void;
}): Promise<{ ok: boolean; status: number; json: any; timedOut?: boolean; networkError?: boolean }> {
  // Prefer XMLHttpRequest in browser so we get true byte-level upload progress + deterministic timeout
  if (typeof XMLHttpRequest !== 'undefined') {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', params.url, true);
      xhr.withCredentials = true;
      xhr.timeout = params.timeoutMs;

      for (const [k, v] of Object.entries(params.headers)) {
        xhr.setRequestHeader(k, v);
      }

      if (xhr.upload && params.onUploadProgress) {
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && e.total > 0) {
            params.onUploadProgress?.(e.loaded, e.total);
          }
        };
      }

      xhr.onload = () => {
        let parsed: any = {};
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        } catch {
          parsed = {};
        }
        resolve({
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          json: parsed,
        });
      };

      xhr.ontimeout = () => {
        resolve({ ok: false, status: 408, json: {}, timedOut: true });
      };

      xhr.onerror = () => {
        resolve({ ok: false, status: 0, json: {}, networkError: true });
      };

      xhr.onabort = () => {
        resolve({ ok: false, status: 0, json: {}, networkError: true });
      };

      try {
        xhr.send(params.formData);
      } catch {
        resolve({ ok: false, status: 0, json: {}, networkError: true });
      }
    });
  }

  // Fallback to fetch + AbortController
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), params.timeoutMs) : null;
  try {
    const res = await fetch(params.url, {
      method: 'POST',
      headers: params.headers,
      credentials: 'include',
      cache: 'no-store',
      body: params.formData,
      signal: controller?.signal,
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  } catch (err: any) {
    const timedOut = err?.name === 'AbortError';
    return { ok: false, status: timedOut ? 408 : 0, json: {}, timedOut, networkError: !timedOut };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      signal: controller?.signal,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Upload a single QueuedPhotoItem via POST /api/photos/upload (idempotent by clientPhotoId).
 * - Validates binary integrity BEFORE sending (magic bytes, structural completeness, size, SHA-256)
 * - Streams real upload progress via XMLHttpRequest with a 30s hard timeout (never blocks queue!)
 * - Auto-retries once immediately on HTTP 422 checksum mismatch (in-transit corruption)
 * - Returns confirmed https:// storageUrl ONLY after HTTP 200 confirmation.
 */
async function uploadSinglePhotoItem(
  photo: QueuedPhotoItem,
  authHeader: string | null,
  progressCtx?: {
    queueIndex: number;
    queueTotal: number;
    onPhotoProgress?: (evt: PhotoUploadProgressEvent) => void;
  }
): Promise<{
  ok: boolean;
  storageUrl?: string;
  signedUrl?: string | null;
  error?: string;
  httpStatus?: number;
  authRequired?: boolean;
  networkDrop?: boolean;
  refreshedAuthHeader?: string | null;
}> {
  const qIdx = progressCtx?.queueIndex ?? 0;
  const qTotal = progressCtx?.queueTotal ?? 1;
  const totalBytesEstimate = photo.sizeBytes || 0;

  emitPhotoProgress(
    {
      clientPhotoId: photo.clientPhotoId,
      stage: 'VALIDATING',
      percent: 5,
      bytesUploaded: 0,
      totalBytes: totalBytesEstimate,
      queueIndex: qIdx,
      queueTotal: qTotal,
    },
    progressCtx?.onPhotoProgress
  );

  const validated = await reconstructValidatedPhotoBytes(photo);
  if (!validated.ok) {
    const errMsg = validated.error;
    await updateQueuedPhoto(photo.clientPhotoId, {
      status: 'FAILED',
      integrityError: validated.integrityError,
      uploadStartedAt: undefined,
      attempts: (photo.attempts || 0) + 1,
      lastError: errMsg,
      httpStatus: 400,
      lastAttemptAt: Date.now(),
    });
    await recordSyncDiagnosticLog({
      clientSyncId: photo.clientPhotoId,
      actionType: 'PHOTO_UPLOAD',
      status: 'FAILED',
      httpStatus: 400,
      message: errMsg,
    });
    emitPhotoProgress(
      {
        clientPhotoId: photo.clientPhotoId,
        stage: 'FAILED',
        percent: 0,
        bytesUploaded: 0,
        totalBytes: totalBytesEstimate,
        queueIndex: qIdx,
        queueTotal: qTotal,
        error: errMsg,
      },
      progressCtx?.onPhotoProgress
    );
    return { ok: false, error: errMsg, httpStatus: 400 };
  }

  const totalBytes = validated.bytes.byteLength;
  const buildForm = () => {
    const fd = new FormData();
    const ext = mimeToExtension(validated.contentType);
    const file = new File([validated.blob], `${photo.clientPhotoId}.${ext}`, {
      type: validated.contentType,
      lastModified: photo.capturedAt || Date.now(),
    });
    fd.append('file', file);
    fd.append('clientPhotoId', photo.clientPhotoId);
    fd.append('folder', photo.folder || 'inspections');
    fd.append('capturedAt', String(photo.capturedAt));
    if (validated.sha256) {
      fd.append('sha256', validated.sha256);
    }
    if (photo.width) fd.append('width', String(photo.width));
    if (photo.height) fd.append('height', String(photo.height));
    if (photo.originalSizeBytes) fd.append('originalSizeBytes', String(photo.originalSizeBytes));
    if (photo.originalMimeType) fd.append('originalMimeType', photo.originalMimeType);
    if (photo.exif) {
      try {
        fd.append('exif', JSON.stringify(photo.exif));
      } catch {}
    }
    return fd;
  };

  await updateQueuedPhoto(photo.clientPhotoId, {
    status: 'UPLOADING',
    uploadStartedAt: Date.now(),
    sha256: validated.sha256,
    contentType: validated.contentType,
    sizeBytes: totalBytes,
  }).catch(() => {});

  const photoRequestId = generateSyncRequestId('ph');
  const attemptNo = (photo.attempts || 0) + 1;

  const doPost = (hdr: string | null) => {
    const reqHeaders: Record<string, string> = {
      'X-Request-Id': photoRequestId,
      'X-Client-Photo-Id': photo.clientPhotoId,
      'X-Sync-Attempt': String(attemptNo),
    };
    if (hdr) reqHeaders['Authorization'] = hdr;
    if (validated.sha256) reqHeaders['X-Content-SHA256'] = validated.sha256;

    return postFormWithProgress({
      url: '/api/photos/upload',
      formData: buildForm(),
      headers: reqHeaders,
      timeoutMs: PHOTO_UPLOAD_TIMEOUT_MS,
      onUploadProgress: (loaded, total) => {
        const pct = Math.min(96, Math.max(10, Math.round((loaded / Math.max(total, 1)) * 95)));
        emitPhotoProgress(
          {
            clientPhotoId: photo.clientPhotoId,
            stage: 'UPLOADING',
            percent: pct,
            bytesUploaded: loaded,
            totalBytes: total,
            queueIndex: qIdx,
            queueTotal: qTotal,
          },
          progressCtx?.onPhotoProgress
        );
      },
    });
  };

  let activeAuth = authHeader;
  let uploadRes = await doPost(activeAuth);

  // Auto-retry ONCE immediately if transit corruption (HTTP 422 checksum mismatch) occurred
  if (uploadRes.status === 422 && validated.sha256) {
    uploadRes = await doPost(activeAuth);
  }

  if (uploadRes.status === 401) {
    const fresh = await refreshAuthSession();
    if (fresh) {
      activeAuth = fresh;
      uploadRes = await doPost(activeAuth);
    }
    if (uploadRes.status === 401) {
      await updateQueuedPhoto(photo.clientPhotoId, {
        status: 'PENDING',
        uploadStartedAt: undefined,
      });
      await recordSyncDiagnosticLog({
        clientSyncId: photo.clientPhotoId,
        actionType: 'PHOTO_UPLOAD',
        status: 'HTTP_ERROR',
        httpStatus: 401,
        message: 'Session expired during photo upload',
      });
      emitPhotoProgress(
        {
          clientPhotoId: photo.clientPhotoId,
          stage: 'FAILED',
          percent: 0,
          bytesUploaded: 0,
          totalBytes,
          queueIndex: qIdx,
          queueTotal: qTotal,
          error: 'Session expired',
        },
        progressCtx?.onPhotoProgress
      );
      return {
        ok: false,
        authRequired: true,
        httpStatus: 401,
        error: 'Session expired. Please sign in to upload your saved photos.',
      };
    }
  }

  if (uploadRes.timedOut || uploadRes.networkError) {
    const errMsg = uploadRes.timedOut
      ? 'Photo upload timed out on slow network — queued for automatic retry.'
      : 'Network error while uploading photo — tap Retry.';
    await updateQueuedPhoto(photo.clientPhotoId, {
      status: 'FAILED',
      uploadStartedAt: undefined,
      attempts: (photo.attempts || 0) + 1,
      lastError: errMsg,
      httpStatus: uploadRes.status,
      lastAttemptAt: Date.now(),
    });
    await recordSyncDiagnosticLog({
      clientSyncId: photo.clientPhotoId,
      actionType: 'PHOTO_UPLOAD',
      status: 'FAILED',
      httpStatus: uploadRes.status,
      message: `[req=${photoRequestId}] ${errMsg}`,
    });
    emitPhotoProgress(
      {
        clientPhotoId: photo.clientPhotoId,
        stage: 'FAILED',
        percent: 0,
        bytesUploaded: 0,
        totalBytes,
        queueIndex: qIdx,
        queueTotal: qTotal,
        error: errMsg,
      },
      progressCtx?.onPhotoProgress
    );
    return {
      ok: false,
      error: errMsg,
      httpStatus: uploadRes.status,
      networkDrop: true,
      refreshedAuthHeader: activeAuth,
    };
  }

  const json = uploadRes.json || {};
  const confirmedUrl: string | undefined = json?.storageUrl || json?.url;

  if (!uploadRes.ok || !json?.ok || typeof confirmedUrl !== 'string' || !confirmedUrl.startsWith('https://')) {
    const errMsg =
      uploadRes.status === 413
        ? `Photo exceeds ${(MAX_EVIDENCE_PHOTO_BYTES / (1024 * 1024)).toFixed(1)} MB limit — retake photo.`
        : json?.error || `Photo upload failed (HTTP ${uploadRes.status})`;
    const isPermanentCorruption =
      uploadRes.status === 400 && /corrupt|truncated|empty|invalid image/i.test(errMsg);
    await updateQueuedPhoto(photo.clientPhotoId, {
      status: 'FAILED',
      integrityError: isPermanentCorruption,
      uploadStartedAt: undefined,
      attempts: (photo.attempts || 0) + 1,
      lastError: errMsg,
      httpStatus: uploadRes.status,
      lastAttemptAt: Date.now(),
    });
    await recordSyncDiagnosticLog({
      clientSyncId: photo.clientPhotoId,
      actionType: 'PHOTO_UPLOAD',
      status: 'FAILED',
      httpStatus: uploadRes.status,
      message: `[req=${photoRequestId}] ${errMsg}`,
    });
    emitPhotoProgress(
      {
        clientPhotoId: photo.clientPhotoId,
        stage: 'FAILED',
        percent: 0,
        bytesUploaded: 0,
        totalBytes,
        queueIndex: qIdx,
        queueTotal: qTotal,
        error: errMsg,
      },
      progressCtx?.onPhotoProgress
    );
    return { ok: false, error: errMsg, httpStatus: uploadRes.status, refreshedAuthHeader: activeAuth };
  }

  await updateQueuedPhoto(photo.clientPhotoId, {
    status: 'UPLOADED',
    integrityError: false,
    uploadStartedAt: undefined,
    uploadedStorageUrl: confirmedUrl,
    uploadedSignedUrl: json?.signedUrl || null,
    lastError: undefined,
    httpStatus: 200,
    lastAttemptAt: Date.now(),
  });
  await recordSyncDiagnosticLog({
    clientSyncId: photo.clientPhotoId,
    actionType: 'PHOTO_UPLOAD',
    status: 'SYNCED',
    httpStatus: 200,
    message: `[req=${photoRequestId}] Photo uploaded (${Math.round(totalBytes / 1024)} KB, ${validated.contentType})`,
  });
  emitPhotoProgress(
    {
      clientPhotoId: photo.clientPhotoId,
      stage: 'CONFIRMED',
      percent: 100,
      bytesUploaded: totalBytes,
      totalBytes,
      queueIndex: qIdx,
      queueTotal: qTotal,
    },
    progressCtx?.onPhotoProgress
  );

  return {
    ok: true,
    storageUrl: confirmedUrl,
    signedUrl: json?.signedUrl || null,
    httpStatus: 200,
    refreshedAuthHeader: activeAuth,
  };
}

/**
 * Direct single-photo retry helper (reuses exact same clientPhotoId -> 100% idempotent).
 */
export async function retryQueuedPhotoUpload(clientPhotoId: string): Promise<DrainResult> {
  await resetQueuedPhotoForRetry(clientPhotoId);
  return drainOutbox({ force: true, targetPhotoId: clientPhotoId });
}

export interface DrainOptions {
  force?: boolean;
  targetSyncId?: string;
  targetPhotoId?: string;
  concurrency?: number;
  onProgress?: (synced: number, total: number) => void;
  onPhotoProgress?: (evt: PhotoUploadProgressEvent) => void;
}

export interface DrainResult {
  success: boolean;
  syncedCount: number;
  failedCount: number;
  uploadedPhotosCount: number;
  failedPhotosCount: number;
  errors: string[];
  authRequired?: boolean;
}

// Single-flight mutex so concurrent triggers NEVER silently drop newly queued photos/records
let activeDrainPromise: Promise<DrainResult> | null = null;
let queuedFollowUpNeeded = false;
let queuedFollowUpForce = false;
const recentlySyncedIds = new Map<string, number>();

function recordRecentlySynced(clientSyncId: string) {
  const now = Date.now();
  recentlySyncedIds.set(clientSyncId, now);
  // Prune entries older than 5 minutes
  for (const [k, ts] of recentlySyncedIds.entries()) {
    if (now - ts > 5 * 60 * 1000) {
      recentlySyncedIds.delete(k);
    }
  }
}

export async function drainOutbox(options?: DrainOptions): Promise<DrainResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      success: false,
      syncedCount: 0,
      failedCount: 0,
      uploadedPhotosCount: 0,
      failedPhotosCount: 0,
      errors: ['Offline'],
    };
  }

  // Strict single-flight mutex loop: if multiple callers arrive concurrently, serialize every pass cleanly
  while (activeDrainPromise) {
    queuedFollowUpNeeded = true;
    if (options?.force) queuedFollowUpForce = true;
    await activeDrainPromise.catch(() => {});
    if (options?.targetSyncId && recentlySyncedIds.has(options.targetSyncId)) {
      return {
        success: true,
        syncedCount: 1,
        failedCount: 0,
        uploadedPhotosCount: 0,
        failedPhotosCount: 0,
        errors: [],
      };
    }
    if (!options?.targetSyncId && !options?.targetPhotoId && !queuedFollowUpNeeded) {
      return {
        success: true,
        syncedCount: 0,
        failedCount: 0,
        uploadedPhotosCount: 0,
        failedPhotosCount: 0,
        errors: [],
      };
    }
    const followForce = Boolean(options?.force || queuedFollowUpForce);
    queuedFollowUpNeeded = false;
    queuedFollowUpForce = false;
    options = { ...options, force: followForce };
  }

  const run = performDrain(options);
  activeDrainPromise = run;
  try {
    return await run;
  } finally {
    if (activeDrainPromise === run) {
      activeDrainPromise = null;
    }
  }
}

async function performDrain(options?: DrainOptions): Promise<DrainResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      success: false,
      syncedCount: 0,
      failedCount: 0,
      uploadedPhotosCount: 0,
      failedPhotosCount: 0,
      errors: ['Offline'],
    };
  }

  // Step 0: Auto-migrate any legacy inline-base64 outbox items once per session (avoid scanning IDB on every submit)
  if (!sessionRepairDone) {
    sessionRepairDone = true;
    try {
      await repairOversizedOutboxItems();
    } catch (repairErr) {
      console.warn('[VigilAMC Sync] Pre-drain repair warning:', repairErr);
    }
  }

  let authHeader = await resolveAuthHeader();
  let refreshedOnce = false;

  let uploadedPhotosCount = 0;
  let failedPhotosCount = 0;
  let syncedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  // =========================================================================
  // PHASE 1: PROGRESSIVE NON-BLOCKING PHOTO UPLOAD QUEUE (OLDEST FIRST -> CONFIRMED https://)
  // =========================================================================
  const [rawPendingPhotos, preOutboxItems] = await Promise.all([
    getPendingQueuedPhotos(),
    options?.targetSyncId ? getPendingOutboxItems() : Promise.resolve([] as OutboxItem[]),
  ]);

  // Watchdog: reset any photo left stuck in UPLOADING after a tab reload or app kill (> 45s)
  const nowMs = Date.now();
  const allPendingPhotos: QueuedPhotoItem[] = [];
  for (const p of rawPendingPhotos) {
    if (
      p.status === 'UPLOADING' &&
      (!p.uploadStartedAt || nowMs - p.uploadStartedAt > STUCK_UPLOADING_THRESHOLD_MS)
    ) {
      await updateQueuedPhoto(p.clientPhotoId, {
        status: 'PENDING',
        uploadStartedAt: undefined,
      }).catch(() => {});
      allPendingPhotos.push({ ...p, status: 'PENDING', uploadStartedAt: undefined });
    } else {
      allPendingPhotos.push(p);
    }
  }

  const targetLinkedPhotoIds = new Set<string>();
  if (options?.targetSyncId) {
    const targetItem = preOutboxItems.find((i) => i.clientSyncId === options.targetSyncId);
    if (Array.isArray(targetItem?.payload?.pendingPhotoIds)) {
      for (const pid of targetItem.payload.pendingPhotoIds) {
        if (typeof pid === 'string' && pid) targetLinkedPhotoIds.add(pid);
      }
    }
  }

  const eligiblePhotos = options?.targetPhotoId
    ? allPendingPhotos.filter((p) => p.clientPhotoId === options.targetPhotoId)
    : options?.targetSyncId
    ? allPendingPhotos.filter(
        (p) => p.parentSyncId === options.targetSyncId || targetLinkedPhotoIds.has(p.clientPhotoId)
      )
    : allPendingPhotos.filter((p) => isItemReadyForRetry(p, options?.force));

  // Strictly oldest first
  eligiblePhotos.sort((a, b) => a.createdAt - b.createdAt);

  if (eligiblePhotos.length > 0) {
    const maxWorkers = Math.max(
      1,
      Math.min(options?.concurrency ?? DEFAULT_PHOTO_CONCURRENCY, eligiblePhotos.length)
    );
    let cursor = 0;
    let authBlocked = false;
    let authErrorMsg = 'Session expired. Please sign in to upload saved photos.';
    let throttleSequential = false;

    const runWorker = async (workerIdx: number): Promise<void> => {
      while (!authBlocked) {
        // If network congestion/timeout occurred, throttle back to 1 active worker so bandwidth isn't split
        if (throttleSequential && workerIdx > 0) {
          return;
        }
        const idx = cursor++;
        if (idx >= eligiblePhotos.length) return;
        const photo = eligiblePhotos[idx];

        emitPhotoProgress(
          {
            clientPhotoId: photo.clientPhotoId,
            stage: 'QUEUED',
            percent: 2,
            bytesUploaded: 0,
            totalBytes: photo.sizeBytes || 0,
            queueIndex: idx + 1,
            queueTotal: eligiblePhotos.length,
          },
          options?.onPhotoProgress
        );

        const upRes = await uploadSinglePhotoItem(photo, authHeader, {
          queueIndex: idx + 1,
          queueTotal: eligiblePhotos.length,
          onPhotoProgress: options?.onPhotoProgress,
        });

        if (upRes.refreshedAuthHeader) {
          authHeader = upRes.refreshedAuthHeader;
        }
        if (upRes.networkDrop) {
          throttleSequential = true;
        }
        if (upRes.authRequired) {
          authBlocked = true;
          authErrorMsg = upRes.error || authErrorMsg;
          return;
        }
        if (upRes.ok && upRes.storageUrl) {
          uploadedPhotosCount++;
          // If standalone photo (no parentSyncId in outbox), enqueue an idempotent UPLOAD_PHOTO sync item
          if (!photo.parentSyncId) {
            const attachSyncId = `ATTACH-${photo.clientPhotoId}`;
            await enqueueOutboxItem({
              clientSyncId: attachSyncId,
              actionType: 'UPLOAD_PHOTO',
              payload: {
                clientPhotoId: photo.clientPhotoId,
                photoUrl: upRes.storageUrl,
                workOrderId: photo.targetType === 'WORK_ORDER' ? photo.targetId : undefined,
                inspectionId: photo.targetType === 'INSPECTION' ? photo.targetId : undefined,
                equipmentId: photo.equipmentId,
                buildingId: photo.buildingId,
                category: photo.category || 'GAUGE',
                caption: photo.caption || null,
                capturedAt: photo.capturedAt,
                dayOfWeek: photo.dayOfWeek,
                latitude: photo.latitude,
                longitude: photo.longitude,
                gpsAccuracy: photo.gpsAccuracy,
                gpsSource: photo.gpsSource,
              },
              createdAt: photo.createdAt,
              attempts: 0,
              status: 'PENDING',
            });
          }
        } else {
          failedPhotosCount++;
          if (upRes.error && !errors.includes(upRes.error)) errors.push(upRes.error);
        }
      }
    };

    await Promise.all(Array.from({ length: maxWorkers }, (_, i) => runWorker(i)));

    if (authBlocked) {
      return {
        success: false,
        syncedCount,
        failedCount,
        uploadedPhotosCount,
        failedPhotosCount,
        errors: [authErrorMsg],
        authRequired: true,
      };
    }
  }

  // =========================================================================
  // PHASE 2: DRAIN OUTBOX RECORDS (ONLY AFTER LINKED PHOTOS ARE CONFIRMED!)
  // =========================================================================
  const allItems = await getPendingOutboxItems();
  if (allItems.length === 0) {
    return {
      success: failedPhotosCount === 0,
      syncedCount,
      failedCount,
      uploadedPhotosCount,
      failedPhotosCount,
      errors,
    };
  }

  const targetId = options?.targetSyncId;
  let eligibleItems = targetId
    ? allItems.filter((i) => i.clientSyncId === targetId)
    : options?.targetPhotoId
    ? allItems.filter((i) => {
        const pIds: string[] = Array.isArray(i.payload?.pendingPhotoIds)
          ? i.payload.pendingPhotoIds
          : [];
        return (
          pIds.includes(options.targetPhotoId!) ||
          i.clientSyncId === `ATTACH-${options.targetPhotoId}`
        );
      })
    : allItems.filter((i) => isItemReadyForRetry(i, options?.force));

  // Oldest first; parent records before legacy child UPLOAD_PHOTO
  eligibleItems.sort((a, b) => {
    const aIsChild = Boolean(
      a.parentClientSyncId || (a.actionType === 'UPLOAD_PHOTO' && a.payload?.parentClientSyncId)
    );
    const bIsChild = Boolean(
      b.parentClientSyncId || (b.actionType === 'UPLOAD_PHOTO' && b.payload?.parentClientSyncId)
    );
    if (!aIsChild && bIsChild) return -1;
    if (aIsChild && !bIsChild) return 1;
    return a.createdAt - b.createdAt;
  });

  for (let i = 0; i < eligibleItems.length; i++) {
    const item = eligibleItems[i];
    const clientSyncId = item.clientSyncId;

    // Gate: If this record references queued photos, EVERY photo MUST be confirmed UPLOADED first!
    const pendingPhotoIds: string[] = Array.isArray(item.payload?.pendingPhotoIds)
      ? item.payload.pendingPhotoIds
      : [];

    let hydratedPayload = item.payload;
    const confirmedPhotoIdsToClean: string[] = [];

    if (pendingPhotoIds.length > 0) {
      const photoRecords: any[] = [];
      let blockingError: string | null = null;
      let permanentPhotoBlock = false;

      for (const pid of pendingPhotoIds) {
        let qp = await getQueuedPhoto(pid);
        if (!qp) {
          blockingError = 'Queued photo missing from local storage — please retake photo.';
          permanentPhotoBlock = true;
          break;
        }
        if (qp.integrityError) {
          blockingError = qp.lastError || 'Saved photo is unreadable — please retake photo.';
          permanentPhotoBlock = true;
          break;
        }
        // If this linked photo was enqueued after Phase 1 started (still PENDING and ready),
        // upload it synchronously now and wait for the confirmed storage URL before syncing the inspection.
        if (qp.status === 'PENDING' && isItemReadyForRetry(qp, options?.force)) {
          const inlineUp = await uploadSinglePhotoItem(qp, authHeader, {
            queueIndex: 1,
            queueTotal: pendingPhotoIds.length,
            onPhotoProgress: options?.onPhotoProgress,
          });
          if (inlineUp.refreshedAuthHeader) {
            authHeader = inlineUp.refreshedAuthHeader;
          }
          if (inlineUp.authRequired) {
            return {
              success: false,
              syncedCount,
              failedCount,
              uploadedPhotosCount,
              failedPhotosCount: failedPhotosCount + 1,
              errors: [inlineUp.error || 'Session expired. Please sign in to upload saved photos.'],
              authRequired: true,
            };
          }
          if (inlineUp.ok && inlineUp.storageUrl) {
            uploadedPhotosCount++;
          } else {
            failedPhotosCount++;
          }
          qp = await getQueuedPhoto(pid);
          if (!qp) {
            blockingError = 'Queued photo missing from local storage — please retake photo.';
            permanentPhotoBlock = true;
            break;
          }
        }
        if (qp.status !== 'UPLOADED' || !qp.uploadedStorageUrl || !qp.uploadedStorageUrl.startsWith('https://')) {
          blockingError = qp.lastError || 'Photo upload pending — waiting for confirmed upload.';
          break;
        }
        confirmedPhotoIdsToClean.push(pid);
        photoRecords.push({
          clientPhotoId: qp.clientPhotoId,
          photoUrl: qp.uploadedStorageUrl,
          category: qp.category || 'GAUGE',
          caption: qp.caption || null,
          capturedAt: qp.capturedAt,
          dayOfWeek: qp.dayOfWeek,
          latitude: qp.latitude,
          longitude: qp.longitude,
          gpsAccuracy: qp.gpsAccuracy,
          gpsSource: qp.gpsSource,
        });
      }

      if (blockingError) {
        // NEVER sync record while its photo is unconfirmed!
        // If photo is missing or permanently corrupted, surface the failure explicitly on the outbox record.
        if (permanentPhotoBlock) {
          await markOutboxItemFailed(clientSyncId, blockingError, 400, { permanentError: true });
          await recordSyncDiagnosticLog({
            clientSyncId,
            actionType: item.actionType,
            status: 'FAILED',
            httpStatus: 400,
            message: `Blocked by photo attachment: ${blockingError}`,
          });
        }
        failedCount++;
        if (!errors.includes(blockingError)) errors.push(blockingError);
        continue;
      }

      hydratedPayload = {
        ...item.payload,
        photoUrl: photoRecords[0]?.photoUrl || undefined,
        photos: photoRecords.map((r) => r.photoUrl),
        photoRecords,
        photoDataUrl: undefined,
      };
    }

    const isChatMessage = item.actionType === 'SEND_MESSAGE';
    const targetUrl = isChatMessage ? '/api/messages' : '/api/technician/sync';
    const requestPayload = isChatMessage
      ? {
          target: hydratedPayload?.target || undefined,
          dmKey: hydratedPayload?.dmKey || undefined,
          recipientId: hydratedPayload?.recipientId || undefined,
          technicianId: hydratedPayload?.technicianId || item.technicianId || undefined,
          body: hydratedPayload?.body,
          clientMsgId: item.clientSyncId,
        }
      : { items: [{ ...item, payload: hydratedPayload }] };

    const syncRequestId = generateSyncRequestId('sync');
    const syncAttemptNo = (item.attempts || 0) + 1;
    let res: Response;
    let resStatus = 0;

    try {
      res = await fetchWithTimeout(
        targetUrl,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Request-Id': syncRequestId,
            'X-Client-Sync-Id': clientSyncId,
            'X-Sync-Attempt': String(syncAttemptNo),
            ...(authHeader ? { Authorization: authHeader } : {}),
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(requestPayload),
        },
        SYNC_REQUEST_TIMEOUT_MS
      );
      resStatus = res.status;
    } catch (syncNetErr: any) {
      const errMsg =
        syncNetErr?.name === 'AbortError'
          ? 'Sync request timed out — will retry automatically.'
          : 'Network dropped — will retry automatically.';
      await markOutboxItemFailed(clientSyncId, errMsg, syncNetErr?.name === 'AbortError' ? 408 : 0);
      await recordSyncDiagnosticLog({
        clientSyncId,
        actionType: item.actionType,
        status: 'FAILED',
        httpStatus: syncNetErr?.name === 'AbortError' ? 408 : 0,
        message: `[req=${syncRequestId}] ${errMsg}`,
      });
      failedCount++;
      errors.push(errMsg);
      continue;
    }

    if (resStatus === 401) {
      if (!refreshedOnce) {
        refreshedOnce = true;
        const freshHeader = await refreshAuthSession();
        if (freshHeader) {
          authHeader = freshHeader;
          try {
            const retryRes = await fetchWithTimeout(
              targetUrl,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: authHeader,
                },
                credentials: 'include',
                cache: 'no-store',
                body: JSON.stringify(requestPayload),
              },
              SYNC_REQUEST_TIMEOUT_MS
            );
            if (retryRes.ok) {
              res = retryRes;
              resStatus = retryRes.status;
            }
          } catch {}
        }
      }

      if (resStatus === 401) {
        await recordSyncDiagnosticLog({
          clientSyncId,
          actionType: item.actionType,
          status: 'HTTP_ERROR',
          httpStatus: 401,
          message: 'Session expired — authentication required',
        });
        return {
          success: false,
          syncedCount,
          failedCount,
          uploadedPhotosCount,
          failedPhotosCount,
          errors: ['Session expired. Please sign in to send your saved items.'],
          authRequired: true,
        };
      }
    }

    if (resStatus === 413) {
      const msg413 = 'Payload too large — tap Retry to try again';
      await markOutboxItemFailed(clientSyncId, msg413, 413);
      await recordSyncDiagnosticLog({
        clientSyncId,
        actionType: item.actionType,
        status: 'FAILED',
        httpStatus: 413,
        message: msg413,
      });
      failedCount++;
      errors.push(msg413);
      continue;
    }

    if (!res.ok) {
      const resBodyText = await res.text().catch(() => 'Server error');
      const errMsg = `HTTP ${resStatus}: ${resBodyText.slice(0, 120)}`;
      await markOutboxItemFailed(clientSyncId, errMsg, resStatus);
      await recordSyncDiagnosticLog({
        clientSyncId,
        actionType: item.actionType,
        status: 'FAILED',
        httpStatus: resStatus,
        message: errMsg,
      });
      failedCount++;
      errors.push(errMsg);
      continue;
    }

    try {
      const data = await res.json();

      if (isChatMessage) {
        if (data?.ok && data?.message) {
          await markOutboxItemSynced(clientSyncId);
          await recordSyncDiagnosticLog({
            clientSyncId,
            actionType: item.actionType,
            status: 'SYNCED',
            httpStatus: resStatus,
            message: data.deduplicated ? 'Message already synced (deduplicated)' : 'Message sent',
          });
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('vigil:message-outbox-synced', {
                detail: {
                  clientMsgId: clientSyncId,
                  message: data.message,
                  deduplicated: Boolean(data.deduplicated),
                },
              })
            );
          }
          syncedCount++;
        } else {
          const errMsg = data?.error || 'Server rejected chat message';
          await markOutboxItemFailed(clientSyncId, errMsg, resStatus);
          failedCount++;
          errors.push(errMsg);
        }
      } else {
        const perItemResult = Array.isArray(data.results) ? data.results[0] : null;

        if (perItemResult && perItemResult.status === 'SYNCED') {
          await markOutboxItemSynced(clientSyncId);
          recordRecentlySynced(clientSyncId);
          // Clean up confirmed photo blobs ONLY AFTER parent record is confirmed synced
          for (const pid of confirmedPhotoIdsToClean) {
            await deleteQueuedPhoto(pid).catch(() => {});
          }
          if (clientSyncId.startsWith('ATTACH-')) {
            await deleteQueuedPhoto(clientSyncId.slice('ATTACH-'.length)).catch(() => {});
          }
          await recordSyncDiagnosticLog({
            clientSyncId,
            actionType: item.actionType,
            status: 'SYNCED',
            httpStatus: 200,
            message: `[req=${syncRequestId}] ${perItemResult.message || 'Synced successfully'}`,
          });
          syncedCount++;
        } else {
          const errMsg = perItemResult?.error || 'Server rejected item';
          const itemHttpStatus = typeof perItemResult?.httpStatus === 'number' ? perItemResult.httpStatus : 200;
          const isPermanent = perItemResult?.retryable === false;
          await markOutboxItemFailed(clientSyncId, errMsg, itemHttpStatus, {
            permanentError: isPermanent,
          });
          await recordSyncDiagnosticLog({
            clientSyncId,
            actionType: item.actionType,
            status: 'FAILED',
            httpStatus: itemHttpStatus,
            message: `[req=${syncRequestId}] ${errMsg}`,
          });
          failedCount++;
          errors.push(errMsg);
        }
      }
    } catch {
      const errMsg = 'Invalid JSON response from server';
      await markOutboxItemFailed(clientSyncId, errMsg, 200);
      failedCount++;
      errors.push(errMsg);
    }

    if (options?.onProgress) {
      options.onProgress(syncedCount + failedCount, eligibleItems.length);
    }
  }

  return {
    success: failedCount === 0 && failedPhotosCount === 0,
    syncedCount,
    failedCount,
    uploadedPhotosCount,
    failedPhotosCount,
    errors,
  };
}

/**
 * Migrate any legacy inline-base64 outbox items (COMPLETE_INSPECTION, COMPLETE_WORK_ORDER, UPLOAD_PHOTO)
 * into the dedicated binary `photo_queue` so they drain via confirmed upload-first pipeline.
 */
export async function repairOversizedOutboxItems(): Promise<number> {
  if (typeof window === 'undefined') return 0;
  try {
    const items = await getPendingOutboxItems();
    let repairedCount = 0;
    const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

    for (const item of items) {
      const payload =
        typeof item.payload === 'string'
          ? JSON.parse(item.payload)
          : item.payload
          ? { ...item.payload }
          : null;
      if (!payload) continue;

      // Case 1: Legacy UPLOAD_PHOTO outbox item with inline dataUrl -> upload via photo_queue linked to this outbox item
      if (
        item.actionType === 'UPLOAD_PHOTO' &&
        typeof payload.photoDataUrl === 'string' &&
        payload.photoDataUrl.startsWith('data:image/')
      ) {
        const blob = dataUrlToBlob(payload.photoDataUrl);
        if (blob) {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const check = validateImageBytes(bytes, { maxBytes: MAX_EVIDENCE_PHOTO_BYTES });
          if (!check.valid || !check.detectedMime) {
            await markOutboxItemFailed(
              item.clientSyncId,
              check.error || 'Legacy saved photo is corrupted and cannot be recovered — please retake photo.',
              400
            );
            continue;
          }
          const cpid = payload.clientPhotoId || item.clientSyncId;
          const capMs = payload.capturedAt ? new Date(payload.capturedAt).getTime() : item.createdAt;
          const safeCap = isNaN(capMs) ? item.createdAt : capMs;
          await enqueuePhotoUpload({
            clientPhotoId: cpid,
            // Link parentSyncId to item.clientSyncId so Phase 1 does NOT create a duplicate ATTACH-<id> record!
            parentSyncId: item.clientSyncId,
            targetType: payload.workOrderId ? 'WORK_ORDER' : 'INSPECTION',
            targetId: payload.workOrderId || payload.inspectionId || '',
            buildingId: payload.buildingId,
            equipmentId: payload.equipmentId,
            folder: payload.workOrderId ? 'tasks' : 'inspections',
            blob,
            bytes: bytes.slice().buffer,
            contentType: check.detectedMime,
            sizeBytes: bytes.byteLength,
            capturedAt: safeCap,
            dayOfWeek: payload.dayOfWeek || dayNames[new Date(safeCap).getDay()],
            latitude: payload.latitude ?? null,
            longitude: payload.longitude ?? null,
            gpsAccuracy: payload.gpsAccuracy ?? null,
            gpsSource: payload.gpsSource === 'BASEMENT_CACHED' ? 'BASEMENT_CACHED' : 'LIVE',
            caption: payload.caption || undefined,
            category: payload.category || 'GAUGE',
            status: 'PENDING',
            attempts: 0,
            createdAt: item.createdAt,
          });
          payload.pendingPhotoIds = [cpid];
          payload.photoDataUrl = undefined;
          await enqueueOutboxItem({
            ...item,
            payload,
            status: 'PENDING',
            attempts: 0,
            lastError: undefined,
            httpStatus: undefined,
          });
          repairedCount++;
        }
        continue;
      }

      // Case 2: Legacy COMPLETE_INSPECTION or COMPLETE_WORK_ORDER with inline dataUrl
      if (
        (item.actionType === 'COMPLETE_INSPECTION' || item.actionType === 'COMPLETE_WORK_ORDER') &&
        !Array.isArray(payload.pendingPhotoIds)
      ) {
        const inlinePhoto =
          (typeof payload.photoDataUrl === 'string' && payload.photoDataUrl.startsWith('data:image/')
            ? payload.photoDataUrl
            : null) ||
          (Array.isArray(payload.photos) &&
          typeof payload.photos[0] === 'string' &&
          payload.photos[0].startsWith('data:image/')
            ? payload.photos[0]
            : null);

        if (inlinePhoto) {
          const blob = dataUrlToBlob(inlinePhoto);
          if (blob) {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const check = validateImageBytes(bytes, { maxBytes: MAX_EVIDENCE_PHOTO_BYTES });
            if (!check.valid || !check.detectedMime) {
              await markOutboxItemFailed(
                item.clientSyncId,
                check.error || 'Legacy saved photo is corrupted and cannot be recovered — please retake photo.',
                400
              );
              continue;
            }
            const cpid = payload.clientPhotoId || `REC-${item.clientSyncId}`;
            const capMs = payload.capturedAt ? new Date(payload.capturedAt).getTime() : item.createdAt;
            const safeCap = isNaN(capMs) ? item.createdAt : capMs;
            const isWo = item.actionType === 'COMPLETE_WORK_ORDER';
            await enqueuePhotoUpload({
              clientPhotoId: cpid,
              parentSyncId: item.clientSyncId,
              targetType: isWo ? 'WORK_ORDER' : 'INSPECTION',
              targetId: isWo ? payload.workOrderId || '' : payload.equipmentId || payload.buildingId || '',
              buildingId: payload.buildingId,
              equipmentId: payload.equipmentId,
              folder: isWo ? 'tasks' : 'inspections',
              blob,
              bytes: bytes.slice().buffer,
              contentType: check.detectedMime,
              sizeBytes: bytes.byteLength,
              capturedAt: safeCap,
              dayOfWeek: payload.dayOfWeek || dayNames[new Date(safeCap).getDay()],
              latitude: payload.latitude ?? null,
              longitude: payload.longitude ?? null,
              gpsAccuracy: payload.gpsAccuracy ?? null,
              gpsSource: payload.gpsSource === 'BASEMENT_CACHED' ? 'BASEMENT_CACHED' : 'LIVE',
              caption: payload.remarks || payload.notes || undefined,
              category: isWo ? 'TASK_COMPLETION' : 'GAUGE',
              status: 'PENDING',
              attempts: 0,
              createdAt: item.createdAt,
            });
            payload.photoDataUrl = undefined;
            payload.photos = [];
            payload.pendingPhotoIds = [cpid];
            await enqueueOutboxItem({
              ...item,
              payload,
              status: 'PENDING',
              attempts: 0,
              lastError: undefined,
              httpStatus: undefined,
            });
            repairedCount++;
          }
        }
      }
    }

    return repairedCount;
  } catch (err) {
    console.warn('Error repairing legacy outbox items:', err);
    return 0;
  }
}

/**
 * Reset all transient FAILED photos and outbox records (skipping permanently corrupted/rejected items)
 * so network restoration immediately retries EVERY queued offline record and attachment.
 */
export async function resetTransientFailuresOnReconnect(): Promise<number> {
  if (typeof window === 'undefined') return 0;
  try {
    const [pendingPhotos, pendingOutboxItems] = await Promise.all([
      getPendingQueuedPhotos(),
      getPendingOutboxItems(),
    ]);
    let resetCount = 0;
    for (const p of pendingPhotos) {
      if (p.status === 'FAILED' && !p.integrityError) {
        await resetQueuedPhotoForRetry(p.clientPhotoId);
        resetCount++;
      }
    }
    for (const item of pendingOutboxItems) {
      if (item.status === 'FAILED' && !item.permanentError) {
        await resetOutboxItemForRetry(item.clientSyncId);
        resetCount++;
      }
    }
    return resetCount;
  } catch {
    return 0;
  }
}

/**
 * Recovery routine for already-captured, un-uploaded photos & records stored locally in IndexedDB.
 * Runs automatically on app open & network reconnect.
 * Returns exact counts: { found, uploaded, failed }.
 */
export async function recoverUnsentPhotos(): Promise<{
  found: number;
  uploaded: number;
  failed: number;
}> {
  if (typeof window === 'undefined') return { found: 0, uploaded: 0, failed: 0 };
  try {
    await migrateLegacyLocalStorageQueue();
    await repairOversizedOutboxItems();

    const [pendingPhotos, pendingOutboxItems] = await Promise.all([
      getPendingQueuedPhotos(),
      getPendingOutboxItems(),
    ]);
    const found = pendingPhotos.length;
    if (found === 0 && pendingOutboxItems.length === 0) {
      return { found: 0, uploaded: 0, failed: 0 };
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { found, uploaded: 0, failed: 0 };
    }

    // Reset ALL previously failed transient photos AND outbox records (skipping permanent errors)
    await resetTransientFailuresOnReconnect();

    const res = await drainOutbox({ force: true });
    console.info(
      `[VigilAMC Recovery] Found ${found} unsent local photo(s); uploaded=${res.uploadedPhotosCount}, failed=${res.failedPhotosCount}`
    );
    return {
      found,
      uploaded: res.uploadedPhotosCount,
      failed: res.failedPhotosCount,
    };
  } catch (err) {
    console.warn('[VigilAMC Recovery] Error recovering unsent photos:', err);
    return { found: 0, uploaded: 0, failed: 0 };
  }
}

export async function seedOversizedOutboxItemForTest(clientSyncId: string): Promise<void> {
  const db = await openDB();
  const oversizedPhoto = 'data:image/jpeg;base64,' + 'A'.repeat(200000);
  const brokenItem: OutboxItem = {
    clientSyncId,
    actionType: 'COMPLETE_INSPECTION',
    payload: {
      clientSyncId,
      buildingId: 'test-building',
      equipmentId: 'test-equipment',
      status: 'PASSED',
      photoDataUrl: oversizedPhoto,
      remarks: 'Seeded oversized test inspection',
    },
    createdAt: Date.now(),
    attempts: 2,
    status: 'FAILED',
    lastError: 'HTTP 413: Payload too large',
    httpStatus: 413,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    const store = tx.objectStore(OUTBOX_STORE);
    store.put(brokenItem);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
