'use client';

import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Camera, CameraResultType, CameraSource, CameraDirection } from '@capacitor/camera';
import { Geolocation, Position } from '@capacitor/geolocation';
import { PushNotifications, ActionPerformed, PushNotificationSchema, Token } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { detectImageMimeFromBytes, mimeToExtension, validateImageBytes, MAX_RAW_CAMERA_IMAGE_BYTES } from '@/lib/imageIntegrity';

export interface NativeGpsCoords {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
  isBasementCached?: boolean;
}

export interface NativePushStatus {
  available: boolean;
  disabledReason: string | null;
  token: string | null;
}

let currentPushStatus: NativePushStatus = {
  available: true,
  disabledReason: null,
  token: null,
};

const pushStatusListeners = new Set<(status: NativePushStatus) => void>();

function updatePushStatus(patch: Partial<NativePushStatus>) {
  currentPushStatus = { ...currentPushStatus, ...patch };
  pushStatusListeners.forEach((fn) => {
    try {
      fn(currentPushStatus);
    } catch {}
  });
}

export function getNativePushStatus(): NativePushStatus {
  return currentPushStatus;
}

export function subscribeNativePushStatus(listener: (status: NativePushStatus) => void): () => void {
  pushStatusListeners.add(listener);
  try {
    listener(currentPushStatus);
  } catch {}
  return () => {
    pushStatusListeners.delete(listener);
  };
}

/**
 * Returns true only when running inside the Capacitor Android/iOS native shell.
 * Returns false in desktop browsers, mobile Safari/Chrome, and PWA mode.
 */
export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** True inside the iOS app shell. Website and Android keep their own flows. */
export function isIosApp(): boolean {
  if (!isNativePlatform()) return false;
  return Capacitor.getPlatform() === 'ios';
}

/**
 * Website purchase and registration stay hidden until the client confirms
 * this is not the iOS app. The server render matches that, so the App Store
 * webview never receives those links in the HTML.
 */
export function useWebPurchaseAllowed(): boolean {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    setAllowed(!isIosApp());
  }, []);
  return allowed;
}

/** Turn-by-turn URL. iOS opens Apple Maps. Other platforms open Google Maps. */
export function directionsUrl(destination: string): string {
  const dest = encodeURIComponent(destination);
  return isIosApp()
    ? `https://maps.apple.com/?daddr=${dest}&dirflg=d`
    : `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
}

export function openDirections(destination: string): void {
  window.open(directionsUrl(destination), '_blank', 'noopener,noreferrer');
}

/**
 * Listen to native app state (resumed / brought to foreground)
 */
export function registerNativeLifecycle(onResume: () => void): () => void {
  if (!isNativePlatform()) return () => {};

  let cleanup: (() => void) | null = null;
  try {
    App.addListener('appStateChange', (state) => {
      try {
        if (state.isActive) {
          onResume();
        }
      } catch (cbErr) {
        console.warn('[NativeBridge] appStateChange callback error:', cbErr);
      }
    }).then((handle) => {
      cleanup = () => {
        try {
          handle.remove();
        } catch {}
      };
    }).catch((err) => {
      console.warn('[NativeBridge] Failed to register appStateChange listener:', err);
    });
  } catch (err) {
    console.warn('[NativeBridge] Exception registering appStateChange listener:', err);
  }

  return () => {
    try {
      if (cleanup) cleanup();
    } catch {}
  };
}

/**
 * Send the cached or new FCM push token to the server with technician auth headers
 */
export async function syncNativePushToken(): Promise<string | null> {
  if (!isNativePlatform()) return null;
  try {
    const stored = await Preferences.get({ key: 'vigil_fcm_token' });
    const fcmToken = stored?.value;
    if (!fcmToken) return null;

    const techToken = typeof window !== 'undefined' ? localStorage.getItem('vigil_tech_token') : null;
    const authHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (techToken) {
      authHeaders['Authorization'] = `Bearer ${techToken}`;
    }

    const payload = JSON.stringify({
      fcmToken,
      pushToken: fcmToken,
      platform: Capacitor.getPlatform(),
      techToken: techToken || undefined,
    });

    await Promise.allSettled([
      fetch('/api/technician/push-token', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: payload,
      }),
      fetch('/api/technician/device-token', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: payload,
      }),
    ]);
    return fcmToken;
  } catch (syncErr) {
    console.warn('[NativeBridge] Failed to sync push token to server:', syncErr);
    return null;
  }
}

/**
 * Initialize Push Notifications (FCM) on native Android
 * - Requests POST_NOTIFICATIONS runtime permission (Android 13+)
 * - Registers device token with /api/technician/device-token
 * - Configures tap-through deep links
 */
export async function registerNativePush(options?: {
  onNotificationReceived?: (notification: PushNotificationSchema) => void;
  onNotificationTapped?: (action: ActionPerformed) => void;
}): Promise<string | null> {
  if (!isNativePlatform()) return null;

  try {
    // 1. Create High-Priority Notification Channel for Home-Screen / System-Tray Notifications
    // IMPORTANT: Do NOT pass `sound: 'default'` — Capacitor's NotificationChannelManager maps any
    // non-empty `sound` string to `android.resource://<pkg>/raw/<sound>`, which does not exist and
    // silences the channel. Omitting `sound` preserves the phone's default system notification sound.
    try {
      await PushNotifications.createChannel({
        id: 'vigilamc-tasks-v2',
        name: 'Task Alerts',
        description: 'Instant fire safety task assignment and inspection alerts',
        importance: 4,
        visibility: 1,
        vibration: true,
        lights: true,
        lightColor: '#EA580C',
      });
    } catch (chErr: any) {
      console.warn('[push] disabled: channel creation warning:', chErr?.message || chErr);
    }

    // 2. Request Android 13+ POST_NOTIFICATIONS runtime permission
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
      perm = await PushNotifications.requestPermissions();
    }

    if (perm.receive !== 'granted') {
      const reason = `permission not granted (${perm.receive})`;
      console.warn(`[push] disabled: ${reason}`);
      updatePushStatus({ available: false, disabledReason: reason, token: null });
      return null;
    }

    // 3. Register FCM listeners wrapped in defensive try/catch
    try {
      await PushNotifications.addListener('registration', async (token: Token) => {
        try {
          const fcmToken = token?.value;
          if (!fcmToken) return;
          updatePushStatus({ available: true, disabledReason: null, token: fcmToken });
          await Preferences.set({ key: 'vigil_fcm_token', value: fcmToken });
          await syncNativePushToken();
          console.info('[NativeBridge] Registered push token with server');
        } catch (postErr) {
          console.warn('[NativeBridge] Could not post FCM token to backend:', postErr);
        }
      });
    } catch (lErr: any) {
      console.warn('[push] disabled: failed to bind registration listener:', lErr?.message || lErr);
    }

    try {
      await PushNotifications.addListener('registrationError', (error: any) => {
        const reason = error?.error || error?.message || JSON.stringify(error || 'registrationError');
        console.warn(`[push] disabled: ${reason}`);
        updatePushStatus({ available: false, disabledReason: String(reason), token: null });
      });
    } catch (lErr: any) {
      console.warn('[push] disabled: failed to bind registrationError listener:', lErr?.message || lErr);
    }

    if (options?.onNotificationReceived) {
      const cb = options.onNotificationReceived;
      try {
        await PushNotifications.addListener('pushNotificationReceived', (notif) => {
          try {
            cb(notif);
          } catch (cbErr) {
            console.warn('[NativeBridge] pushNotificationReceived handler error:', cbErr);
          }
        });
      } catch (lErr: any) {
        console.warn('[push] disabled: failed to bind pushNotificationReceived listener:', lErr?.message || lErr);
      }
    }

    if (options?.onNotificationTapped) {
      const cb = options.onNotificationTapped;
      try {
        await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
          try {
            cb(action);
          } catch (cbErr) {
            console.warn('[NativeBridge] pushNotificationActionPerformed handler error:', cbErr);
          }
        });
      } catch (lErr: any) {
        console.warn('[push] disabled: failed to bind pushNotificationActionPerformed listener:', lErr?.message || lErr);
      }
    }

    // 4. Request native FCM registration with fail-safe catch
    try {
      await PushNotifications.register();
    } catch (regErr: any) {
      const reason = regErr?.message || String(regErr || 'Native push registration rejected');
      console.warn(`[push] disabled: ${reason}`);
      updatePushStatus({ available: false, disabledReason: reason, token: null });
      return null;
    }

    // Ensure currently cached token is also synced to backend
    const syncedToken = await syncNativePushToken();
    if (syncedToken) {
      updatePushStatus({ available: true, disabledReason: null, token: syncedToken });
    }
    return syncedToken;
  } catch (err: any) {
    const reason = err?.message || String(err || 'setup error');
    console.warn(`[push] disabled: ${reason}`);
    updatePushStatus({ available: false, disabledReason: reason, token: null });
    return null;
  }
}

/**
 * Remove device token on logout
 */
export async function unregisterNativePush(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const stored = await Preferences.get({ key: 'vigil_fcm_token' });
    const fcmToken = stored.value;
    if (fcmToken) {
      let authToken: string | null = null;
      try {
        authToken = typeof window !== 'undefined' ? window.localStorage.getItem('vigil_tech_token') : null;
      } catch {}
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }
      await Promise.allSettled([
        fetch('/api/technician/push-token', {
          method: 'DELETE',
          credentials: 'include',
          headers,
          body: JSON.stringify({ fcmToken, pushToken: fcmToken }),
        }),
        fetch('/api/technician/device-token', {
          method: 'DELETE',
          credentials: 'include',
          headers,
          body: JSON.stringify({ fcmToken, pushToken: fcmToken }),
        }),
      ]);
      await Preferences.remove({ key: 'vigil_fcm_token' });
    }
  } catch (err) {
    console.warn('[NativeBridge] Unregister push error:', err);
  }
}

let appReadyDispatched = false;

/**
 * Signal native Android launch overlay / SplashScreen that web UI has first-painted.
 * Safe and idempotent across Capacitor WebView and normal browsers.
 */
export async function notifyNativeAppReady(): Promise<void> {
  if (typeof window === 'undefined' || appReadyDispatched) return;
  appReadyDispatched = true;
  try {
    document.documentElement.dataset.appReady = 'true';
    window.dispatchEvent(new CustomEvent('vigil:app-ready'));
  } catch {}

  try {
    const nativeBridge = (window as any).VigilNativeSplash;
    if (nativeBridge && typeof nativeBridge.hide === 'function') {
      nativeBridge.hide();
    }
  } catch {}

  try {
    const splashPlugin = (Capacitor as any)?.Plugins?.SplashScreen;
    if (splashPlugin && typeof splashPlugin.hide === 'function') {
      await splashPlugin.hide({ fadeOutDuration: 300 });
    }
  } catch {}
}

/**
 * Fallback: post local notification for newly detected task assignment
 */
export async function showLocalTaskNotification(task: {
  id: string;
  title: string;
  buildingName?: string;
  dueDate?: string | null;
}): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== 'granted') return;
    }
    const dueStr = task.dueDate
      ? ` · Due ${new Date(task.dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`
      : '';
    const bldgStr = task.buildingName ? ` · ${task.buildingName}` : '';
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.abs(task.id.split('').reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)) % 100000,
          title: 'New Task Assigned',
          body: `${task.title}${bldgStr}${dueStr}`,
          channelId: 'vigilamc-tasks-v2',
          smallIcon: 'ic_stat_fire',
          iconColor: '#EA580C',
          extra: { taskId: task.id, type: 'task_assigned' },
        },
      ],
    });
  } catch (err) {
    console.warn('[NativeBridge] Fallback local notification error:', err);
  }
}

/**
 * Schedule offline local reminders for tasks due within 48h
 */
export async function scheduleOfflineDueReminders(
  tasks: Array<{ id: string; title: string; dueDate?: string | null }>
): Promise<void> {
  if (!isNativePlatform() || !Array.isArray(tasks)) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== 'granted') return;
    }

    const now = Date.now();
    const notificationsToSchedule = [];

    for (let i = 0; i < Math.min(tasks.length, 5); i++) {
      const task = tasks[i];
      if (!task.dueDate) continue;

      const dueTime = new Date(task.dueDate).getTime();
      // Fire reminder 4 hours before due time or tomorrow 8 AM
      const reminderTime = dueTime - 4 * 60 * 60 * 1000;
      if (reminderTime > now) {
        notificationsToSchedule.push({
          id: Math.abs(task.id.split('').reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)) % 100000,
          title: `Task Due Soon: ${task.title}`,
          body: `Due in 4 hours. Tap to review checklists and equipment.`,
          channelId: 'vigilamc-tasks-v2',
          schedule: { at: new Date(reminderTime) },
          smallIcon: 'ic_stat_fire',
          iconColor: '#EA580C',
          extra: { taskId: task.id },
        });
      }
    }

    if (notificationsToSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: notificationsToSchedule });
    }
  } catch (err) {
    console.warn('[NativeBridge] Local notification scheduling error:', err);
  }
}

function decodeBase64ToBytes(rawBase64: string): Uint8Array {
  const clean = rawBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!clean) {
    throw new Error('Native camera returned empty image data.');
  }
  const binStr = atob(clean);
  if (binStr.length === 0) {
    throw new Error('Native camera returned 0 bytes.');
  }
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

async function convertNativeCameraResultToFile(image: {
  base64String?: string;
  dataUrl?: string;
  webPath?: string;
}): Promise<File> {
  let rawBytes: Uint8Array | null = null;
  if (typeof image.base64String === 'string' && image.base64String.trim().length > 0) {
    rawBytes = decodeBase64ToBytes(image.base64String);
  } else if (typeof image.dataUrl === 'string' && image.dataUrl.trim().length > 0) {
    rawBytes = decodeBase64ToBytes(image.dataUrl);
  } else if (image.webPath) {
    const res = await fetch(image.webPath);
    if (!res.ok) {
      throw new Error(`Native photo read failed (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      throw new Error('Native camera returned an empty photo (0 bytes)');
    }
    rawBytes = new Uint8Array(await blob.arrayBuffer());
  }

  if (!rawBytes || rawBytes.byteLength === 0) {
    throw new Error('Native camera did not return photo bytes. Please try again.');
  }

  const check = validateImageBytes(rawBytes, {
    maxBytes: MAX_RAW_CAMERA_IMAGE_BYTES,
    allowHeicForBrowserDecode: true,
  });
  if (!check.valid) {
    throw new Error(check.error || 'Native camera returned an unreadable photo. Please retake.');
  }

  const verifiedMime = check.detectedMime || detectImageMimeFromBytes(rawBytes) || 'image/jpeg';
  const ext = mimeToExtension(verifiedMime);
  const filename = `vigil_native_${Date.now()}.${ext}`;

  return new File([rawBytes.slice().buffer], filename, {
    type: verifiedMime,
    lastModified: Date.now(),
  });
}

/**
 * Listen for Android OS Activity-recreation recovery (`appRestoredResult`) when low-RAM Android
 * kills MainActivity while the system Camera app is open and later delivers the Camera photo result.
 */
export function registerNativeRestoredPhotoListener(
  onPhotoRestored: (file: File) => void
): () => void {
  if (!isNativePlatform()) return () => {};
  let cleanup: (() => void) | null = null;
  try {
    App.addListener('appRestoredResult', async (restored) => {
      try {
        if (
          restored?.pluginId === 'Camera' &&
          restored?.methodName === 'getPhoto' &&
          restored?.success &&
          restored?.data
        ) {
          const file = await convertNativeCameraResultToFile(restored.data);
          onPhotoRestored(file);
        }
      } catch (err) {
        console.warn('[NativeBridge] appRestoredResult camera recovery failed:', err);
      }
    })
      .then((handle) => {
        cleanup = () => {
          try {
            handle.remove();
          } catch {}
        };
      })
      .catch(() => {});
  } catch {}
  return () => {
    try {
      if (cleanup) cleanup();
    } catch {}
  };
}

/**
 * Capture photo using native Android/iOS camera (or gallery) via Capacitor Camera plugin.
 * Uses CameraResultType.Base64 at 1600px / q=85 (~250-500 KB) so image bytes cross the native
 * bridge reliably without fetch(image.webPath), avoiding CSP/SW interception and WebView OOMs.
 */
export async function capturePhotoNative(
  mode: 'CAMERA' | 'GALLERY' = 'CAMERA'
): Promise<File | null> {
  if (!isNativePlatform()) return null;

  const requestPhoto = (maxDim: number, quality: number) =>
    Camera.getPhoto({
      quality,
      width: maxDim,
      height: maxDim,
      correctOrientation: true,
      allowEditing: false,
      resultType: CameraResultType.Base64,
      source: mode === 'GALLERY' ? CameraSource.Photos : CameraSource.Camera,
      direction: CameraDirection.Rear,
      saveToGallery: false,
    });

  try {
    let image;
    try {
      image = await requestPhoto(1280, 82);
    } catch (firstErr: any) {
      const firstMsg = String(firstErr?.message || firstErr || '');
      if (/out of memory|oom|unable to process/i.test(firstMsg)) {
        image = await requestPhoto(1024, 75);
      } else {
        throw firstErr;
      }
    }

    return await convertNativeCameraResultToFile(image);
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    // User explicitly backed out / cancelled camera or gallery picker
    if (/cancel|dismiss|no image picked|user denied/i.test(msg) && !/permission/i.test(msg)) {
      return null;
    }
    console.warn('[NativeBridge] Native camera error:', err);
    throw new Error(msg || 'Could not capture photo from camera. Please try again or use Gallery.');
  }
}

/**
 * Get high accuracy location using native Android Geolocation provider
 */
export async function getNativeLocation(): Promise<NativeGpsCoords | null> {
  if (!isNativePlatform()) return null;

  try {
    const perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted') {
      const requested = await Geolocation.requestPermissions();
      if (requested.location !== 'granted') return null;
    }

    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 5000,
    });

    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: Math.round(pos.coords.accuracy || 8),
      timestamp: pos.timestamp,
      isBasementCached: false,
    };
  } catch (err) {
    console.warn('[NativeBridge] Native location error:', err);
    return null;
  }
}

/**
 * Watch native location changes
 */
export async function watchNativeLocation(
  onCoords: (coords: NativeGpsCoords) => void,
  onError?: (err: any) => void
): Promise<string | null> {
  if (!isNativePlatform()) return null;

  try {
    const perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted') {
      const requested = await Geolocation.requestPermissions();
      if (requested.location !== 'granted') return null;
    }

    const watchId = await Geolocation.watchPosition(
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000,
      },
      (position: Position | null, err?: any) => {
        if (err) {
          if (onError) onError(err);
          return;
        }
        if (position) {
          onCoords({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: Math.round(position.coords.accuracy || 10),
            timestamp: position.timestamp,
            isBasementCached: false,
          });
        }
      }
    );

    return watchId;
  } catch (err) {
    if (onError) onError(err);
    return null;
  }
}

export async function clearNativeWatch(watchId: string): Promise<void> {
  if (!isNativePlatform() || !watchId) return;
  try {
    await Geolocation.clearWatch({ id: watchId });
  } catch {}
}

/**
 * Native preferences helper for durable settings (e.g. language, offline state)
 */
export async function getStoredPreference(key: string): Promise<string | null> {
  if (!isNativePlatform()) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    const item = await Preferences.get({ key });
    return item.value;
  } catch {
    return null;
  }
}

export async function setStoredPreference(key: string, value: string): Promise<void> {
  if (!isNativePlatform()) {
    try {
      localStorage.setItem(key, value);
    } catch {}
    return;
  }
  try {
    await Preferences.set({ key, value });
  } catch {}
}
