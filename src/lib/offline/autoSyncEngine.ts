'use client';

/**
 * Automatic Offline-First Background Synchronization Engine
 *
 * Coordinates all local IndexedDB outbox & photo queue synchronization automatically:
 * - Reacts immediately when new records/photos are enqueued (`vigil:outbox-changed`)
 * - Automatically drains on network reconnect (`online`), app foreground (`visibilitychange`),
 *   window focus (`focus`), and Service Worker Background Sync messages (`TRIGGER_OUTBOX_SYNC`)
 * - Schedules exact exponential-backoff retries when transient failures occur
 * - Broadcasts live reactive state snapshots to any mounted UI (Technician Shell, Messages, Header)
 * - Zero manual "Sync Now" button required.
 */

import {
  DrainResult,
  drainOutbox,
  getAllQueuedPhotos,
  getNextRetryDelayMs,
  getOutboxCount,
  getPendingOutboxItems,
  OutboxItem,
  QueuedPhotoItem,
  recoverUnsentPhotos,
  registerServiceWorkerBackgroundSync,
} from '@/lib/offline/techOutbox';

export interface AutoSyncSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
  pendingRecords: number;
  failedRecords: number;
  pendingPhotos: number;
  failedPhotos: number;
  totalPending: number;
  unrecoverablePhotos: number;
  queuedPhotos: QueuedPhotoItem[];
  failedItems: OutboxItem[];
  lastSyncedAt: number | null;
  authRequired: boolean;
  lastError: string | null;
  lastResult: DrainResult | null;
}

type SyncListener = (snapshot: AutoSyncSnapshot) => void;
type SyncCompleteHook = (result: DrainResult) => void;

const listeners = new Set<SyncListener>();
const completeHooks = new Set<SyncCompleteHook>();

let started = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let backoffTimer: ReturnType<typeof setTimeout> | null = null;
let runningSync = false;

let snapshot: AutoSyncSnapshot = {
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isSyncing: false,
  pendingRecords: 0,
  failedRecords: 0,
  pendingPhotos: 0,
  failedPhotos: 0,
  totalPending: 0,
  unrecoverablePhotos: 0,
  queuedPhotos: [],
  failedItems: [],
  lastSyncedAt: null,
  authRequired: false,
  lastError: null,
  lastResult: null,
};

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // Never allow one UI subscriber error to break sync coordination
    }
  }
}

function updateSnapshot(patch: Partial<AutoSyncSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  notifyListeners();
}

export function getSyncEngineSnapshot(): AutoSyncSnapshot {
  return snapshot;
}

export function subscribeSyncEngine(listener: SyncListener): () => void {
  listeners.add(listener);
  listener(snapshot);
  if (typeof window !== 'undefined') {
    startAutoSyncEngine();
  }
  return () => {
    listeners.delete(listener);
  };
}

export function onBackgroundSyncComplete(hook: SyncCompleteHook): () => void {
  completeHooks.add(hook);
  return () => {
    completeHooks.delete(hook);
  };
}

export async function refreshSyncSnapshot(): Promise<AutoSyncSnapshot> {
  if (typeof window === 'undefined') return snapshot;
  try {
    const [counts, pendingItems, allPhotos] = await Promise.all([
      getOutboxCount(),
      getPendingOutboxItems(),
      getAllQueuedPhotos(),
    ]);
    const activePhotos = allPhotos.filter((p) => p.status !== 'UPLOADED');
    const failedItems = pendingItems.filter((i) => i.status === 'FAILED');
    const unrecoverablePhotos = activePhotos.filter((p) => Boolean(p.integrityError)).length;

    updateSnapshot({
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      pendingRecords: counts.pending,
      failedRecords: failedItems.length,
      pendingPhotos: counts.pendingPhotos,
      failedPhotos: counts.failedPhotos,
      totalPending: counts.pending + counts.pendingPhotos,
      unrecoverablePhotos,
      queuedPhotos: activePhotos,
      failedItems,
    });
  } catch {
    // Keep last known snapshot on IndexedDB read contention
  }
  return snapshot;
}

function clearTimers() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (backoffTimer) {
    clearTimeout(backoffTimer);
    backoffTimer = null;
  }
}

async function scheduleNextBackoffIfNeeded() {
  if (backoffTimer) {
    clearTimeout(backoffTimer);
    backoffTimer = null;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  const delayMs = await getNextRetryDelayMs();
  if (delayMs === null) return;

  // Clamp automatic retry delay to [3s, 60s] when online so failed items heal quietly
  const clamped = Math.max(3000, Math.min(60000, delayMs));
  backoffTimer = setTimeout(() => {
    backoffTimer = null;
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void runBackgroundSync({ force: false });
    }
  }, clamped);
}

export async function runBackgroundSync(opts?: {
  force?: boolean;
  targetSyncId?: string;
  targetPhotoId?: string;
  recoverFirst?: boolean;
}): Promise<DrainResult | null> {
  if (typeof window === 'undefined') return null;

  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  if (!online) {
    updateSnapshot({ isOnline: false, isSyncing: false });
    registerServiceWorkerBackgroundSync();
    await refreshSyncSnapshot();
    return null;
  }

  if (runningSync && !opts?.targetSyncId && !opts?.targetPhotoId) {
    return null;
  }

  runningSync = true;
  updateSnapshot({ isOnline: true, isSyncing: true });

  try {
    if (opts?.recoverFirst) {
      await recoverUnsentPhotos().catch(() => null);
    }

    const result = await drainOutbox({
      force: opts?.force ?? false,
      targetSyncId: opts?.targetSyncId,
      targetPhotoId: opts?.targetPhotoId,
    });

    const syncedSomething = result.syncedCount > 0 || result.uploadedPhotosCount > 0;
    updateSnapshot({
      isSyncing: false,
      authRequired: Boolean(result.authRequired),
      lastSyncedAt: syncedSomething || result.success ? Date.now() : snapshot.lastSyncedAt,
      lastError: result.errors?.[0] || null,
      lastResult: result,
    });

    await refreshSyncSnapshot();

    if (!result.authRequired) {
      await scheduleNextBackoffIfNeeded();
    }

    if (syncedSomething || result.authRequired || result.failedCount > 0 || result.failedPhotosCount > 0) {
      for (const hook of completeHooks) {
        try {
          hook(result);
        } catch {}
      }
    }

    return result;
  } catch (err: any) {
    updateSnapshot({
      isSyncing: false,
      lastError: err?.message || 'Background sync error',
    });
    await refreshSyncSnapshot();
    await scheduleNextBackoffIfNeeded();
    return null;
  } finally {
    runningSync = false;
  }
}

export function requestBackgroundSync(opts?: {
  force?: boolean;
  debounceMs?: number;
  targetSyncId?: string;
  targetPhotoId?: string;
}): void {
  if (typeof window === 'undefined') return;
  const delay = opts?.debounceMs ?? 150;
  if (delay <= 0 || opts?.targetSyncId || opts?.targetPhotoId) {
    void runBackgroundSync({
      force: opts?.force ?? false,
      targetSyncId: opts?.targetSyncId,
      targetPhotoId: opts?.targetPhotoId,
    });
    return;
  }
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runBackgroundSync({ force: opts?.force ?? false });
  }, delay);
}

export function startAutoSyncEngine(): void {
  if (typeof window === 'undefined' || started) return;
  started = true;

  updateSnapshot({ isOnline: navigator.onLine });
  void refreshSyncSnapshot().then(() => {
    if (navigator.onLine) {
      requestBackgroundSync({ force: false, debounceMs: 300 });
    }
  });

  window.addEventListener('online', () => {
    updateSnapshot({ isOnline: true });
    void runBackgroundSync({ force: true, recoverFirst: true });
  });

  window.addEventListener('offline', () => {
    clearTimers();
    updateSnapshot({ isOnline: false, isSyncing: false });
    registerServiceWorkerBackgroundSync();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void refreshSyncSnapshot();
      if (navigator.onLine) {
        requestBackgroundSync({ force: false, debounceMs: 250 });
      }
    }
  });

  window.addEventListener('focus', () => {
    if (navigator.onLine) {
      void refreshSyncSnapshot().then((snap) => {
        if (snap.totalPending > 0) {
          requestBackgroundSync({ force: false, debounceMs: 250 });
        }
      });
    }
  });

  window.addEventListener('vigil:outbox-changed', (ev: Event) => {
    const reason = (ev as CustomEvent<{ reason?: string }>)?.detail?.reason;
    void refreshSyncSnapshot();
    if (reason === 'enqueued' && navigator.onLine) {
      requestBackgroundSync({ force: false, debounceMs: 180 });
    }
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
      if (event.data?.type === 'TRIGGER_OUTBOX_SYNC' && navigator.onLine) {
        void runBackgroundSync({ force: true });
      }
    });
  }
}
