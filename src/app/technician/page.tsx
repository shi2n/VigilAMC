'use client';

import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { copyToClipboard } from '@/lib/clipboard';
import {
  ShieldCheck,
  Menu,
  Mail,
  HelpCircle,
  Activity,
  Building2,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Camera,
  Layers,
  ArrowRight,
  LogOut,
  RefreshCw,
  Search,
  Check,
  Phone,
  Mic,
  MicOff,
  Wifi,
  WifiOff,
  Download,
  Flame,
  Sliders,
  Headphones,
  TrendingUp,
  Award,
  LayoutDashboard,
  Bell,
  Wrench,
  ChevronRight,
  ArrowLeft,
  PenTool,
  Lock,
  Shield,
  User,
  Sparkles,
  Eye,
  EyeOff,
  Globe,
  Navigation,
  ListTodo,
  History as HistoryIcon,
  Clock,
  Calendar,
  Crosshair,
  FileCheck2,
  Info,
  X,
  ChevronDown,
  ChevronUp,
  Trash2,
  Copy,
  BellRing,
  Settings,
  MessageSquare,
  BookOpen,
} from 'lucide-react';
import { getMessagingDictionary, getMessagingSoundDictionary, formatMsgTemplate } from '@/lib/i18n/messaging';
import { subscribeToTechnicianThread } from '@/lib/messagingRealtime';
import { onMessageReceived } from '@/lib/messagingHooks';
import {
  ensureMessageSoundHookRegistered,
  isMessageSoundEnabled,
  setMessageSoundEnabled,
} from '@/lib/messagingSound';
import { createClient } from '@/lib/supabase/client';
import {
  isNativePlatform,
  registerNativeLifecycle,
  registerNativePush,
  syncNativePushToken,
  unregisterNativePush,
  notifyNativeAppReady,
  scheduleOfflineDueReminders,
  showLocalTaskNotification,
  capturePhotoNative,
  getNativeLocation,
  watchNativeLocation,
  clearNativeWatch,
  getNativePushStatus,
  subscribeNativePushStatus,
  useWebPurchaseAllowed,
  NativePushStatus,
} from '@/lib/native/nativeBridge';
import {
  compressSignatureToBudget,
  stampAndNormalizeEvidencePhoto,
  startPreUploadEvidencePhoto,
  StampedEvidencePhoto,
} from '@/lib/photoPipeline';
import {
  enqueueOutboxItem,
  enqueuePhotoUpload,
  getAllQueuedPhotos,
  getPendingOutboxItems,
  getOutboxCount,
  setLocalCache,
  getLocalCache,
  recoverUnsentPhotos,
  repairOversizedOutboxItems,
  retryQueuedPhotoUpload,
  migrateLegacyLocalStorageQueue,
  discardOutboxItem,
  deleteQueuedPhoto,
  getSyncDiagnosticLogs,
  OutboxItem,
  PhotoUploadProgressEvent,
  QueuedPhotoItem,
  SyncDiagnosticLog,
} from '@/lib/offline/techOutbox';
import {
  clearSyncAuthRequired,
  onBackgroundSyncComplete,
  refreshSyncSnapshot,
  requestBackgroundSync,
  runBackgroundSync,
  subscribeSyncEngine,
} from '@/lib/offline/autoSyncEngine';
import { TechnicianHeader } from '@/components/technician/TechnicianHeader';
import {
  TechnicianNotificationCenter,
  TechnicianNotificationItem,
} from '@/components/technician/TechnicianNotificationCenter';
import {
  SupportedLanguage,
  SUPPORTED_LANGUAGES,
  TRANSLATIONS,
  formatLocalizedDate,
  formatLocalizedTime,
  formatLocalizedDateTime,
} from '@/lib/i18n/technician';
import { todayCalendarDateString, addCalendarDays, addCalendarMonths, fromDbDate, calendarDayDiff, dueChip, formatDisplay, safeFormatDueDate, safeParseDate } from '@/lib/dates';
import {
  AssignedTaskDetailView,
  TaskCompleteSubmitModal,
  TaskSubmitPayload,
} from '@/components/technician/AssignedTaskFlow';
import {
  buildSiteGroups,
  MySitesHomeView,
  SiteGroup,
  TechnicianBottomNav,
  TechnicianBottomTab,
  UnifiedSiteDetailView,
} from '@/components/technician/SiteCardsAndDetail';
import { getTaskActionDictionary, getActionTakenLabel } from '@/lib/i18n/taskAction';
import { getPhotoEvidenceDictionary, formatPhotoTemplate } from '@/lib/i18n/photoEvidence';

interface GPSCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
  isBasementCached?: boolean;
}

interface StoredPhotoMetadata {
  url: string;
  capturedAt: number;
  dayOfWeek: string;
  latitude?: number;
  longitude?: number;
  gpsAccuracy?: number;
  gpsSource: 'LIVE' | 'BASEMENT_CACHED';
}

/**
 * Overlay unsynced local outbox mutations onto server/cached task and history arrays.
 * Prevents an online refresh from overwriting completed or in-progress offline work
 * before background sync finishes propagating those records to the backend.
 */
function applyPendingOutboxOverlay(
  baseTasks: any[],
  baseHistory: any[],
  pendingItems: OutboxItem[],
  existingHistory: any[] = []
): { tasks: any[]; history: any[] } {
  if (!Array.isArray(pendingItems) || pendingItems.length === 0) {
    return {
      tasks: Array.isArray(baseTasks) ? baseTasks : [],
      history: Array.isArray(baseHistory) ? baseHistory : [],
    };
  }

  const orderedPending = [...pendingItems].sort((a, b) => a.createdAt - b.createdAt);
  const taskStatusOverlay = new Map<string, Record<string, any>>();
  const completedEquipmentOverlay = new Map<string, { completedAt: string }>();

  for (const item of orderedPending) {
    const p = item.payload || {};
    if (item.actionType === 'UPDATE_STATUS' && p.workOrderId && p.status) {
      taskStatusOverlay.set(String(p.workOrderId), {
        ...(taskStatusOverlay.get(String(p.workOrderId)) || {}),
        status: p.status,
        localSyncStatus: item.status,
      });
    } else if (item.actionType === 'COMPLETE_WORK_ORDER' && p.workOrderId) {
      taskStatusOverlay.set(String(p.workOrderId), {
        ...(taskStatusOverlay.get(String(p.workOrderId)) || {}),
        status: 'COMPLETED',
        actionTaken: p.actionTaken ?? null,
        notes: p.notes ?? null,
        completedAt: p.completedAt || new Date(item.createdAt).toISOString(),
        localSyncStatus: item.status,
      });
    } else if (item.actionType === 'COMPLETE_INSPECTION' && p.equipmentId) {
      completedEquipmentOverlay.set(String(p.equipmentId), {
        completedAt: p.inspectedAt || new Date(item.createdAt).toISOString(),
      });
    }
  }

  const safeTasks = Array.isArray(baseTasks) ? baseTasks : [];
  const taskById = new Map<string, any>();
  for (const task of safeTasks) {
    if (task?.id) taskById.set(String(task.id), task);
  }

  const mergedTasks = safeTasks.map((task: any) => {
    const byId = task?.id ? taskStatusOverlay.get(String(task.id)) : undefined;
    const byEq = task?.equipmentId ? completedEquipmentOverlay.get(String(task.equipmentId)) : undefined;
    if (!byId && !byEq) return task;
    return {
      ...task,
      ...(byEq ? { status: 'COMPLETED', completedAt: byEq.completedAt } : {}),
      ...(byId || {}),
    };
  });

  const safeBaseHistory = Array.isArray(baseHistory) ? baseHistory : [];
  const existingById = new Map<string, any>();
  for (const h of Array.isArray(existingHistory) ? existingHistory : []) {
    if (h?.id) existingById.set(String(h.id), h);
    if (h?.workOrderId) existingById.set(`WO:${String(h.workOrderId)}`, h);
  }

  const syncedIds = new Set<string>();
  for (const h of safeBaseHistory) {
    if (h?.id && h.syncStatus !== 'PENDING' && h.syncStatus !== 'FAILED') {
      syncedIds.add(String(h.id));
    }
  }

  const localPendingEntries: any[] = [];
  for (const item of [...orderedPending].reverse()) {
    const p = item.payload || {};
    const itemSyncStatus = item.status === 'FAILED' ? 'FAILED' : 'PENDING';

    if (item.actionType === 'COMPLETE_WORK_ORDER' && p.workOrderId) {
      const woId = String(p.workOrderId);
      if (syncedIds.has(woId)) continue;
      const existing = existingById.get(item.clientSyncId) || existingById.get(`WO:${woId}`);
      const matchedTask = taskById.get(woId);
      localPendingEntries.push({
        ...(existing || {}),
        id: item.clientSyncId,
        workOrderId: woId,
        source: 'WORK_ORDER',
        date: p.completedAt || existing?.date || new Date(item.createdAt).toISOString(),
        building: existing?.building || {
          id: matchedTask?.building?.id || matchedTask?.buildingId || '',
          name: matchedTask?.building?.name || matchedTask?.buildingName || 'Assigned Site',
          address: matchedTask?.building?.address || '',
        },
        assetTag: existing?.assetTag || matchedTask?.equipment?.qrCode || matchedTask?.equipmentId || 'Work Order',
        equipmentType: existing?.equipmentType || matchedTask?.title || 'Work Order',
        floorZone: existing?.floorZone || matchedTask?.equipment?.floor || matchedTask?.equipment?.location || 'General',
        result: 'COMPLETED',
        actionTaken: p.actionTaken ?? existing?.actionTaken ?? null,
        remarks: p.notes ?? existing?.remarks ?? '',
        photos: Array.isArray(existing?.photos) ? existing.photos : [],
        syncStatus: itemSyncStatus,
        syncError: item.lastError || null,
      });
    } else if (item.actionType === 'COMPLETE_INSPECTION' && !syncedIds.has(item.clientSyncId)) {
      const existing = existingById.get(item.clientSyncId);
      if (existing) {
        localPendingEntries.push({
          ...existing,
          syncStatus: itemSyncStatus,
          syncError: item.lastError || null,
        });
      } else if (p.buildingId) {
        localPendingEntries.push({
          id: item.clientSyncId,
          source: 'INSPECTION',
          date: p.inspectedAt || new Date(item.createdAt).toISOString(),
          building: {
            id: p.buildingId,
            name: p.buildingName || 'Assigned Site',
            address: '',
          },
          assetTag: p.equipmentId || 'General Inspection',
          equipmentType: 'Fire Safety Equipment',
          floorZone: 'Main Zone',
          result: p.status || 'PASSED',
          remarks: p.remarks || '',
          photos: [],
          syncStatus: itemSyncStatus,
          syncError: item.lastError || null,
        });
      }
    }
  }

  const localEntryIds = new Set(localPendingEntries.map((e) => String(e.id)));
  const mergedHistory = [
    ...localPendingEntries,
    ...safeBaseHistory.filter((h: any) => !localEntryIds.has(String(h?.id))),
  ];

  return { tasks: mergedTasks, history: mergedHistory };
}

const COMMON_DEFECT_CHIPS = [
  { id: 'LOW_PRESSURE', label: 'Low Pressure / Refill', icon: '📉' },
  { id: 'HOSE_LEAK', label: 'Valve / Hose Leak', icon: '💧' },
  { id: 'SEAL_MISSING', label: 'Pin / Seal Missing', icon: '🔒' },
  { id: 'DAMAGED_PART', label: 'Damaged Horn / Part', icon: '⚠️' },
  { id: 'PANEL_FAULT', label: 'Battery / Panel Fault', icon: '⚡' },
  { id: 'BLOCKED_ACCESS', label: 'Missing / Blocked', icon: '🚫' },
];

export default function TechnicianPWA() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  // ----------------------------------------------------------------------------------
  // I18N STATE
  // ----------------------------------------------------------------------------------
  const [currentLang, setCurrentLang] = useState<SupportedLanguage>('en');
  const [showLanguageSheet, setShowLanguageSheet] = useState(false);
  const t = useMemo(() => TRANSLATIONS[currentLang] || TRANSLATIONS.en, [currentLang]);
  const taskT = useMemo(() => getTaskActionDictionary(currentLang), [currentLang]);
  const photoT = useMemo(() => getPhotoEvidenceDictionary(currentLang), [currentLang]);
  const msgT = useMemo(() => getMessagingDictionary(currentLang), [currentLang]);
  const msgSoundT = useMemo(() => getMessagingSoundDictionary(currentLang), [currentLang]);
  const [msgSoundOn, setMsgSoundOn] = useState<boolean>(true);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState<number>(0);
  const [incomingMsgBanner, setIncomingMsgBanner] = useState<{
    senderName: string;
    preview: string;
    dmKey?: string;
  } | null>(null);

  // ----------------------------------------------------------------------------------
  // NAVIGATION TAB STATE (4-TAB BOTTOM NAV: SITES | HISTORY | MESSAGES | PROFILE)
  // ----------------------------------------------------------------------------------
  const [activeTab, setActiveTab] = useState<TechnicianBottomTab>('SITES');
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [siteDetailTab, setSiteDetailTab] = useState<'SERVICE' | 'CHECKLIST'>('SERVICE');
  const [showProgressModal, setShowProgressModal] = useState<boolean>(false);
  const [showSupportModal, setShowSupportModal] = useState<boolean>(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState<boolean>(false);
  const [showLocationPrePrompt, setShowLocationPrePrompt] = useState<boolean>(false);
  const [activeFaqIndex, setActiveFaqIndex] = useState<number | null>(null);
  const [pushPermissionDenied, setPushPermissionDenied] = useState<boolean>(false);
  const [nativePushStatus, setNativePushStatus] = useState<NativePushStatus>(() => getNativePushStatus());

  // ----------------------------------------------------------------------------------
  // AUTHENTICATION & PROFILE STATE
  // ----------------------------------------------------------------------------------
  const [authChecking, setAuthChecking] = useState(true);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isAdminTester, setIsAdminTester] = useState(false);
  const webPurchaseAllowed = useWebPurchaseAllowed();
  const [pendingDeletionRequest, setPendingDeletionRequest] = useState<any>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePinInput, setDeletePinInput] = useState('');
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  // In-App Login Form
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // PWA Install Prompt
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isAppInstalled, setIsAppInstalled] = useState(false);

  // ----------------------------------------------------------------------------------
  // DATA STATE
  // ----------------------------------------------------------------------------------
  const [dataLoading, setDataLoading] = useState(false);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [taskList, setTaskList] = useState<any[]>([]);
  const [taskFilter, setTaskFilter] = useState<'ALL' | 'OVERDUE' | 'DUE_SOON' | 'OK'>('ALL');
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyDateRange, setHistoryDateRange] = useState<'week' | 'month' | 'all'>('all');
  const [historyResultFilter, setHistoryResultFilter] = useState<'ALL' | 'PASSED' | 'FAILED' | 'SERVICE_REQUIRED'>('ALL');
  const [activePhotoViewer, setActivePhotoViewer] = useState<any | null>(null);

  // Building & Checklist Flow
  const [selectedBuilding, setSelectedBuilding] = useState<any>(null);
  const [activeFloorFilter, setActiveFloorFilter] = useState<string>('ALL');
  const [activeAssetInspection, setActiveAssetInspection] = useState<any>(null);

  // Assigned Task (Work-Order) Detail & Submit Flow (task-scoped; checklists untouched)
  const [activeTaskDetailId, setActiveTaskDetailId] = useState<string | null>(null);
  const [showTaskSubmitModal, setShowTaskSubmitModal] = useState<boolean>(false);
  const [submittingTaskCompletion, setSubmittingTaskCompletion] = useState<boolean>(false);
  const activeTaskDetail = useMemo(
    () => (activeTaskDetailId ? taskList.find((item: any) => item.id === activeTaskDetailId) || null : null),
    [activeTaskDetailId, taskList]
  );

  // Assignment Nudge Banner (Section 8.7)
  const [assignmentNudge, setAssignmentNudge] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState<boolean>(false);

  // Freshness, Polling & Session Notification tracking
  const knownTaskIdsRef = useRef<Set<string> | null>(null);
  const [sessionNewTaskIds, setSessionNewTaskIds] = useState<Set<string>>(new Set());
  const [pullY, setPullY] = useState<number>(0);
  const [isPullRefreshing, setIsPullRefreshing] = useState<boolean>(false);
  const touchStartYRef = useRef<number>(0);


  // Mark notification read handler (optimistic + offline cache + rollback on error)
  const handleMarkNotificationRead = async (id?: string) => {
    const prevNotifs = notifications;
    const nextNotifs = id
      ? prevNotifs.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      : prevNotifs.map((n) => ({ ...n, isRead: true }));
    setNotifications(nextNotifs);
    await setLocalCache('technician_notifications_v2', nextNotifs).catch(() => {});

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    try {
      const techToken =
        typeof window !== 'undefined' ? localStorage.getItem('vigil_tech_token') : null;
      const res = await fetch('/api/technician/notifications', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(techToken ? { Authorization: `Bearer ${techToken}` } : {}),
        },
        body: JSON.stringify(id ? { id } : { markAllRead: true, markAll: true }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setNotifications(prevNotifs);
        await setLocalCache('technician_notifications_v2', prevNotifs).catch(() => {});
        triggerToast(errData.error || 'Could not update notification status');
      }
    } catch (e: any) {
      setNotifications(prevNotifs);
      await setLocalCache('technician_notifications_v2', prevNotifs).catch(() => {});
      triggerToast(e?.message || 'Could not update notification status');
    }
  };

  // ----------------------------------------------------------------------------------
  // LIVE GPS TRACKER
  // ----------------------------------------------------------------------------------
  const [gpsLocation, setGpsLocation] = useState<GPSCoordinates | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'LOCKING' | 'LOCKED' | 'BASEMENT_CACHED' | 'DENIED'>('LOCKING');
  const lastKnownGpsRef = useRef<GPSCoordinates | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // ----------------------------------------------------------------------------------
  // OFFLINE & SYNC LEDGER (IndexedDB techOutbox)
  // ----------------------------------------------------------------------------------
  const [isOnline, setIsOnline] = useState(true);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [failedSyncCount, setFailedSyncCount] = useState(0);
  const [pendingPhotoCount, setPendingPhotoCount] = useState(0);
  const [failedPhotoCount, setFailedPhotoCount] = useState(0);
  const [queuedPhotos, setQueuedPhotos] = useState<QueuedPhotoItem[]>([]);
  const [failedItemsList, setFailedItemsList] = useState<OutboxItem[]>([]);
  const [showFailedDetails, setShowFailedDetails] = useState(false);
  const [showSyncDiagnostics, setShowSyncDiagnostics] = useState(false);
  const [diagnosticLogs, setDiagnosticLogs] = useState<SyncDiagnosticLog[]>([]);
  const [sessionExpiredAlert, setSessionExpiredAlert] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedTime, setLastSyncedTime] = useState<string | null>(null);
  const [cachedDataNotice, setCachedDataNotice] = useState(false);
  const [tasksFetchError, setTasksFetchError] = useState<string | null>(null);
  const [isWrongOrigin, setIsWrongOrigin] = useState<boolean>(false);
  const [wrongOriginPreserving, setWrongOriginPreserving] = useState<boolean>(false);
  const [unrecoverableNoteDismissed, setUnrecoverableNoteDismissed] = useState<boolean>(false);
  const recoveryRanRef = useRef<boolean>(false);
  const [taskPhotoUploadError, setTaskPhotoUploadError] = useState<string | null>(null);
  const [activePhotoProgress, setActivePhotoProgress] = useState<PhotoUploadProgressEvent | null>(null);
  const activeTaskPendingSyncIdRef = useRef<string | null>(null);
  const activeInspPendingSyncIdRef = useRef<string | null>(null);

  // ----------------------------------------------------------------------------------
  // INSPECTION MODAL STATE
  // ----------------------------------------------------------------------------------
  const [inspStatus, setInspStatus] = useState<'PASSED' | 'FAILED'>('PASSED');
  const [selectedIssues, setSelectedIssues] = useState<string[]>([]);
  const [pressureReading, setPressureReading] = useState('');
  const [remarks, setRemarks] = useState('');
  const [isListeningMic, setIsListeningMic] = useState(false);
  const [submittingInspection, setSubmittingInspection] = useState(false);

  // Camera & Geo-Stamped Photo State (Feature E — shared normalized JPEG Blob pipeline)
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [capturedStampedPhoto, setCapturedStampedPhoto] = useState<StampedEvidencePhoto | null>(null);
  const [inspPhotoUploadError, setInspPhotoUploadError] = useState<string | null>(null);
  const [photoMeta, setPhotoMeta] = useState<StoredPhotoMetadata | null>(null);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [photoStampConfirmed, setPhotoStampConfirmed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const isCaptureModalActiveRef = useRef<boolean>(false);

  useEffect(() => {
    isCaptureModalActiveRef.current = Boolean(
      showTaskSubmitModal || activeAssetInspection || isProcessingPhoto
    );
  }, [showTaskSubmitModal, activeAssetInspection, isProcessingPhoto]);

  // Guard Signature Pad
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [guardName, setGuardName] = useState('');
  const [guardDesignation, setGuardDesignation] = useState('Site Security Supervisor');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [isDrawingSignature, setIsDrawingSignature] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Toasts (brief 2.4s auto-dismiss; only for errors and key submit confirmations)
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  // Audible and Haptic notification for field technicians
  const playChimeNotification = useCallback(() => {
    try {
      if (typeof window !== 'undefined') {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.15);
          gain.gain.setValueAtTime(0.18, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.35);
        }
      }
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([150, 80, 150]);
      }
    } catch {
      // Audio or vibration unavailable in background
    }
  }, []);

  // Web Notification API (PWA & browser foreground/background tray)
  const triggerWebNotification = useCallback(
    (title: string, dueDate?: string | Date) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission === 'granted') {
        try {
          const dueStr = dueDate
            ? ` · Due: ${formatLocalizedDate(dueDate, currentLang)}`
            : '';
          new Notification(t.pushTaskAssignedTitle || 'New Task Assigned', {
            body: `Work Order: "${title}" assigned to you${dueStr}`,
            icon: '/logo.jpg',
            tag: `vigil-task-${title}`,
          });
        } catch (e) {
          console.warn('Web notification dispatch failed:', e);
        }
      }
    },
    [currentLang, t.pushTaskAssignedTitle]
  );

  // ----------------------------------------------------------------------------------
  // 1. INITIALIZATION: LANGUAGE + OFFLINE CACHE + LEGACY MIGRATION
  // ----------------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Load preferred language from localStorage or navigator
    const savedLang = localStorage.getItem('vigil_preferred_lang') as SupportedLanguage;
    if (savedLang && TRANSLATIONS[savedLang]) {
      setCurrentLang(savedLang);
    } else {
      const navLang = navigator.language.slice(0, 2).toLowerCase() as SupportedLanguage;
      if (TRANSLATIONS[navLang]) {
        setCurrentLang(navLang);
      }
    }

    // Support direct tab selection via URL query param (e.g. /technician?tab=PROFILE)
    const requestedTab = (new URLSearchParams(window.location.search).get('tab') || '').toUpperCase();
    if (
      requestedTab === 'SITES' ||
      requestedTab === 'HISTORY' ||
      requestedTab === 'MESSAGES' ||
      requestedTab === 'PROFILE'
    ) {
      setActiveTab(requestedTab as TechnicianBottomTab);
    }

    // Set online status
    setIsOnline(navigator.onLine);
    ensureMessageSoundHookRegistered();
    setMsgSoundOn(isMessageSoundEnabled('TECHNICIAN'));

    // Check installed mode
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsAppInstalled(true);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    // Safety cap: never trap the user on native launch splash if network stalls
    const splashFailsafe = setTimeout(() => {
      notifyNativeAppReady();
    }, 8500);

    return () => {
      clearTimeout(splashFailsafe);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const refreshOutboxCounts = useCallback(async () => {
    const [counts, pending, photos] = await Promise.all([
      getOutboxCount(),
      getPendingOutboxItems(),
      getAllQueuedPhotos(),
    ]);
    setPendingSyncCount(counts.pending);
    setFailedSyncCount(counts.failed);
    setPendingPhotoCount(counts.pendingPhotos);
    setFailedPhotoCount(counts.failedPhotos);
    setFailedItemsList(pending.filter((i) => i.status === 'FAILED'));
    setQueuedPhotos(photos.filter((p) => p.status !== 'UPLOADED'));
  }, []);

  const agencySubscriptionActive = dashboardData?.subscription
    ? dashboardData.subscription.isActive !== false
    : true;
  const agencySubscriptionStatus: string =
    dashboardData?.subscription?.effectiveStatus || 'ACTIVE';
  const agencyPlanName: string = dashboardData?.subscription?.planName || 'Basic';
  const messagingAllowed = dashboardData?.permissions
    ? Boolean(dashboardData.permissions.messagingIncluded)
    : false;
  const messagingLocked = Boolean(dashboardData?.permissions) && !messagingAllowed;

  const refreshUnreadMessages = useCallback(async () => {
    if (!messagingAllowed) {
      setUnreadMessagesCount(0);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('vigil_tech_token') : null;
      const res = await fetch('/api/messages/unread', {
        credentials: 'include',
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = await res.json();
        setUnreadMessagesCount(typeof json?.total === 'number' ? json.total : 0);
      }
    } catch {
      // Non-fatal badge poll
    }
  }, [messagingAllowed]);

  useEffect(() => {
    const techId = userProfile?.id;
    if (!techId || !messagingAllowed) {
      setUnreadMessagesCount(0);
      return;
    }
    refreshUnreadMessages();
    const handle = subscribeToTechnicianThread({
      supabase,
      technicianId: techId,
      onInsert: (row) => {
        const isIncoming = row.sender_id !== techId;
        if (isIncoming) {
          refreshUnreadMessages();
          const senderName =
            row.sender_name ||
            (row.sender_role === 'AGENCY'
              ? dashboardData?.organization?.name || msgT.agencyOffice
              : 'Technician');
          const preview = (row.body || msgT.photoLabel).slice(0, 80);
          const dmKey = row.dm_key || undefined;
          setIncomingMsgBanner({ senderName, preview, dmKey });
          onMessageReceived({
            surface: 'TECHNICIAN',
            messageId: row.id,
            technicianId: row.technician_id,
            senderRole: row.sender_role,
            senderId: row.sender_id,
            dmKey,
            isOwn: false,
            senderName,
            preview,
            hasImage: row.attachment_kind === 'IMAGE',
            createdAt: row.created_at,
          });
        }
      },
      onUpdate: () => {
        refreshUnreadMessages();
      },
      onPollFallback: refreshUnreadMessages,
    });
    return () => {
      handle.unsubscribe().catch(() => null);
    };
  }, [userProfile?.id, messagingAllowed, dashboardData?.organization?.name, supabase, refreshUnreadMessages, msgT.agencyOffice, msgT.photoLabel]);

  useEffect(() => {
    if (!incomingMsgBanner) return;
    const timer = setTimeout(() => setIncomingMsgBanner(null), 6000);
    return () => clearTimeout(timer);
  }, [incomingMsgBanner]);

  // ----------------------------------------------------------------------------------
  // Section 5: VISIT STAMP RECORDING (Dedupe 30m per building)
  // ----------------------------------------------------------------------------------
  const recordVisitStamp = useCallback(
    async (buildingId: string, taskId?: string) => {
      if (!buildingId || typeof window === 'undefined') return;
      const cacheKey = `vigil_visit_stamp_${buildingId}`;
      const lastStamp = sessionStorage.getItem(cacheKey);
      const now = Date.now();
      if (lastStamp && now - Number(lastStamp) < 30 * 60 * 1000) {
        return; // Dedupe: at most one visit stamp per building per 30 minutes
      }

      const clientSyncId = `VISIT-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const visitPayload = {
        buildingId,
        taskId: taskId || null,
        latitude: gpsLocation?.latitude ?? lastKnownGpsRef.current?.latitude ?? null,
        longitude: gpsLocation?.longitude ?? lastKnownGpsRef.current?.longitude ?? null,
        gpsAccuracy: gpsLocation?.accuracy ?? lastKnownGpsRef.current?.accuracy ?? 8,
        arrivedAt: now,
        deviceId: 'MOBILE_PWA',
      };

      try {
        await enqueueOutboxItem({
          clientSyncId,
          actionType: 'VISIT_STAMP',
          payload: visitPayload,
          createdAt: now,
          attempts: 0,
          status: 'PENDING',
        });
        sessionStorage.setItem(cacheKey, String(now));
        await refreshOutboxCounts();
        // Route through AutoSyncEngine so visit stamps never race active drains
        requestBackgroundSync({ force: false, debounceMs: 250 });
      } catch (err) {
        console.warn('Failed to record visit stamp:', err);
      }
    },
    [gpsLocation, refreshOutboxCounts]
  );

  // Re-request GPS on open / foreground
  const requestLiveLocation = useCallback(async () => {
    if (isNativePlatform()) {
      setGpsStatus('LOCKING');
      const nativeCoords = await getNativeLocation();
      if (nativeCoords) {
        setGpsLocation(nativeCoords);
        setGpsStatus('LOCKED');
        lastKnownGpsRef.current = nativeCoords;
        try {
          localStorage.setItem('vigil_last_known_gps', JSON.stringify(nativeCoords));
        } catch {}
        return;
      }
    }

    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('DENIED');
      return;
    }
    setGpsStatus('LOCKING');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: GPSCoordinates = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 8),
          timestamp: pos.timestamp,
          isBasementCached: false,
        };
        setGpsLocation(coords);
        setGpsStatus('LOCKED');
        lastKnownGpsRef.current = coords;
        try {
          localStorage.setItem('vigil_last_known_gps', JSON.stringify(coords));
        } catch {}
      },
      (err) => {
        console.warn('Live location error:', err);
        if (lastKnownGpsRef.current) {
          setGpsStatus('BASEMENT_CACHED');
        } else {
          setGpsStatus('DENIED');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  }, []);

  // Foreground listener: re-request live location when app comes into view
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestLiveLocation();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [requestLiveLocation]);

  // ----------------------------------------------------------------------------------
  // 2. CONTINUOUS GPS WATCHER (DEFERRED UNTIL AUTHENTICATED & FIRST PAINT COMPLETE)
  // ----------------------------------------------------------------------------------
  useEffect(() => {
    if (authChecking || !userProfile?.id) return;

    let nativeWatchId: string | null = null;
    let isCancelled = false;

    const gpsStartTimer = setTimeout(() => {
      if (isCancelled) return;

      if (isNativePlatform()) {
        setGpsStatus('LOCKING');
        try {
          const savedGps = localStorage.getItem('vigil_last_known_gps');
          if (savedGps) lastKnownGpsRef.current = JSON.parse(savedGps);
        } catch {}

        watchNativeLocation(
          (coords) => {
            if (isCancelled) return;
            setGpsLocation(coords);
            setGpsStatus('LOCKED');
            lastKnownGpsRef.current = coords;
            try {
              localStorage.setItem('vigil_last_known_gps', JSON.stringify(coords));
            } catch {}
          },
          (err) => {
            if (isCancelled) return;
            console.warn('Native GPS drop:', err);
            if (lastKnownGpsRef.current) {
              setGpsLocation({ ...lastKnownGpsRef.current, isBasementCached: true });
              setGpsStatus('BASEMENT_CACHED');
            } else {
              setGpsStatus('DENIED');
            }
          }
        ).then((id) => {
          if (!isCancelled) nativeWatchId = id;
          else if (id) clearNativeWatch(id);
        });
        return;
      }

      if (typeof window !== 'undefined' && 'geolocation' in navigator) {
        setGpsStatus('LOCKING');
        try {
          const savedGps = localStorage.getItem('vigil_last_known_gps');
          if (savedGps) {
            lastKnownGpsRef.current = JSON.parse(savedGps);
          }
        } catch {}

        watchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            const coords: GPSCoordinates = {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: Math.round(pos.coords.accuracy || 10),
              timestamp: pos.timestamp,
              isBasementCached: false,
            };
            setGpsLocation(coords);
            setGpsStatus('LOCKED');
            lastKnownGpsRef.current = coords;
            try {
              localStorage.setItem('vigil_last_known_gps', JSON.stringify(coords));
            } catch {}
          },
          (err) => {
            console.warn('Geolocation drop / basement entry:', err);
            if (lastKnownGpsRef.current) {
              setGpsLocation({
                ...lastKnownGpsRef.current,
                isBasementCached: true,
              });
              setGpsStatus('BASEMENT_CACHED');
            } else {
              setGpsStatus('DENIED');
            }
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
        );
      }
    }, 750);

    return () => {
      isCancelled = true;
      clearTimeout(gpsStartTimer);
      if (nativeWatchId) clearNativeWatch(nativeWatchId);
      if (watchIdRef.current !== null && typeof window !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [authChecking, userProfile?.id]);

  // ----------------------------------------------------------------------------------
  // 3. DATA LOADING: LOAD LOCAL CACHE FIRST, THEN REFRESH FROM NETWORK
  // ----------------------------------------------------------------------------------
  const loadDashboardData = useCallback(async () => {
    setDataLoading(true);

    // Read LOCAL state first in parallel (v2 cache keys discard pre-isolation stale caches)
    const [cachedTasks, cachedDashboard, cachedHistory, cachedProfile, cachedNotifs] = await Promise.all([
      getLocalCache<any[]>('technician_tasks_v2'),
      getLocalCache<any>('technician_dashboard_v2'),
      getLocalCache<any[]>('technician_history'),
      getLocalCache<any>('technician_profile'),
      getLocalCache<any[]>('technician_notifications_v2'),
    ]);

    if (cachedProfile?.data) {
      setUserProfile(cachedProfile.data);
      if (cachedProfile.data.preferredLanguage && TRANSLATIONS[cachedProfile.data.preferredLanguage as SupportedLanguage]) {
        setCurrentLang(cachedProfile.data.preferredLanguage as SupportedLanguage);
      }
    }
    if (cachedDashboard?.data) {
      setDashboardData(cachedDashboard.data);
      setIsAdminTester(
        cachedDashboard.data.profile?.role === 'ORG_ADMIN' ||
        cachedDashboard.data.profile?.role === 'SUPER_ADMIN'
      );
    }
    const pendingBeforeFetch = await getPendingOutboxItems().catch(() => []);
    if (cachedTasks?.data || cachedHistory?.data) {
      const hydrated = applyPendingOutboxOverlay(
        cachedTasks?.data || [],
        cachedHistory?.data || [],
        pendingBeforeFetch,
        cachedHistory?.data || []
      );
      if (cachedTasks?.data) {
        setTaskList(hydrated.tasks);
      }
      if (cachedHistory?.data) {
        setHistoryList(hydrated.history);
      }
    }
    if (Array.isArray(cachedNotifs?.data)) {
      setNotifications(cachedNotifs.data);
    }

    // Release skeleton blocking immediately if cached profile is ready (SWR-style UI paint)
    if (cachedProfile?.data) {
      setAuthChecking(false);
    }

    if (!navigator.onLine) {
      if (cachedTasks || cachedDashboard) {
        setCachedDataNotice(true);
      }
      setDataLoading(false);
      setAuthChecking(false);
      await refreshOutboxCounts();
      return;
    }

    const techToken =
      typeof window !== 'undefined' ? localStorage.getItem('vigil_tech_token') : null;

    // Fast-path unauthenticated cold launch: skip 4 guaranteed-401 API calls when no local session exists
    if (!cachedProfile?.data && !techToken) {
      const { data: sessionData } = await supabase.auth
        .getSession()
        .catch(() => ({ data: { session: null } }));
      if (!sessionData?.session) {
        setUserProfile(null);
        setAuthChecking(false);
        setDataLoading(false);
        await refreshOutboxCounts();
        return;
      }
    }

    const authHeaders: Record<string, string> = techToken
      ? { Authorization: `Bearer ${techToken}` }
      : {};

    try {
      // 1. Fetch Dashboard, Tasks Feed, & Notifications in parallel
      const [dashRes, tasksRes, historyRes, notifsRes] = await Promise.all([
        fetch('/api/technician/dashboard', { headers: authHeaders, credentials: 'include' }).catch(() => null),
        fetch('/api/technician/tasks', { headers: authHeaders, credentials: 'include' }).catch(() => null),
        fetch('/api/technician/history?dateRange=all', { headers: authHeaders, credentials: 'include' }).catch(() => null),
        fetch('/api/technician/notifications', { headers: authHeaders, credentials: 'include' }).catch(() => null),
      ]);

      if (dashRes && dashRes.status === 401) {
        setUserProfile(null);
        await setLocalCache('technician_profile', null).catch(() => {});
        try {
          localStorage.removeItem('vigil_tech_token');
        } catch {}
        setAuthChecking(false);
        setDataLoading(false);
        return;
      }

      if (dashRes && dashRes.ok) {
        const dashJson = await dashRes.json();
        setDashboardData(dashJson);
        setUserProfile(dashJson.profile);
        setIsAdminTester(dashJson.profile?.role === 'ORG_ADMIN' || dashJson.profile?.role === 'SUPER_ADMIN');
        await setLocalCache('technician_dashboard_v2', dashJson);
        await setLocalCache('technician_profile', dashJson.profile);

        if (dashJson.pendingDeletionRequest || dashJson.profile?.pendingDeletionRequest) {
          setPendingDeletionRequest(dashJson.pendingDeletionRequest || dashJson.profile?.pendingDeletionRequest);
        } else {
          setPendingDeletionRequest(null);
        }

        // Apply profile language if available
        if (dashJson.profile?.preferredLanguage && TRANSLATIONS[dashJson.profile.preferredLanguage as SupportedLanguage]) {
          setCurrentLang(dashJson.profile.preferredLanguage as SupportedLanguage);
        }
      }

      const pendingAfterFetch = await getPendingOutboxItems().catch(() => []);

      let incomingTasksOverlaySource: any[] | null = null;
      if (tasksRes && tasksRes.ok) {
        setTasksFetchError(null);
        const tasksJson = await tasksRes.json();
        const rawIncomingTasks: any[] = tasksJson.tasks || [];
        const { tasks: incomingTasks } = applyPendingOutboxOverlay(
          rawIncomingTasks,
          [],
          pendingAfterFetch,
          cachedHistory?.data || []
        );
        incomingTasksOverlaySource = incomingTasks;

        // Quietly mark newly arrived tasks with the subtle card NEW pill (no intrusive popup/banner/chime/local-notif spam)
        const prevIds =
          knownTaskIdsRef.current ||
          (cachedTasks?.data && Array.isArray(cachedTasks.data)
            ? new Set(cachedTasks.data.map((t: any) => t.id))
            : null);

        if (prevIds) {
          const newAssignedTasks = incomingTasks.filter(
            (t: any) =>
              !prevIds.has(t.id) &&
              t.status !== 'COMPLETED' &&
              t.status !== 'CANCELLED'
          );

          if (newAssignedTasks.length > 0) {
            setSessionNewTaskIds((prev) => {
              const next = new Set(prev);
              newAssignedTasks.forEach((nt: any) => next.add(nt.id));
              return next;
            });
          }
        }

        knownTaskIdsRef.current = new Set(incomingTasks.map((t: any) => t.id));
        setTaskList(incomingTasks);
        scheduleOfflineDueReminders(incomingTasks);
        fetch('/api/technician/digest', { headers: authHeaders, credentials: 'include' }).catch(() => null);
        await setLocalCache('technician_tasks_v2', incomingTasks);
      } else {
        setTasksFetchError('FAILED');
      }

      if (historyRes && historyRes.ok) {
        const historyJson = await historyRes.json();
        const { history: mergedHistory } = applyPendingOutboxOverlay(
          incomingTasksOverlaySource || cachedTasks?.data || [],
          historyJson.history || [],
          pendingAfterFetch,
          cachedHistory?.data || []
        );
        setHistoryList(mergedHistory);
        await setLocalCache('technician_history', mergedHistory);
      }

      if (notifsRes && notifsRes.ok) {
        const notifsJson = await notifsRes.json().catch(() => ({}));
        if (Array.isArray(notifsJson.notifications)) {
          const normalized = notifsJson.notifications.map((n: any) => ({
            ...n,
            isRead: n.read ?? n.isRead ?? false,
          }));
          setNotifications(normalized);
          await setLocalCache('technician_notifications_v2', normalized).catch(() => {});
        }
      }

      setCachedDataNotice(false);
    } catch (err: any) {
      console.warn('Network load error, falling back to cached state:', err);
      setCachedDataNotice(true);
      setTasksFetchError('FAILED');
    } finally {
      setDataLoading(false);
      setAuthChecking(false);
      await refreshOutboxCounts();
    }
  }, [supabase, refreshOutboxCounts, playChimeNotification, triggerWebNotification, t.newTaskAssignedToast]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Signal native launch splash / overlay only after actual UI (Login or Tasks) has first-painted
  useEffect(() => {
    if (authChecking) return;
    let cancelled = false;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (!cancelled) {
          notifyNativeAppReady();
        }
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [authChecking]);

  // Defer non-critical migration/repair and runtime chunk warming until after first paint
  const postPaintWorkStartedRef = useRef(false);
  useEffect(() => {
    if (authChecking || postPaintWorkStartedRef.current) return;
    postPaintWorkStartedRef.current = true;

    const timer = setTimeout(() => {
      migrateLegacyLocalStorageQueue()
        .then((migratedCount) => {
          if (migratedCount > 0) {
            console.log(`Migrated ${migratedCount} legacy offline inspections to IndexedDB`);
            refreshOutboxCounts();
          }
        })
        .catch(() => null);

      repairOversizedOutboxItems()
        .then((repaired) => {
          if (repaired > 0) {
            console.log(`Auto-repaired ${repaired} oversized outbox items into parent/child items`);
            refreshOutboxCounts();
          }
        })
        .catch(() => null);

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof performance !== 'undefined') {
        try {
          const urls = performance
            .getEntriesByType('resource')
            .map((entry) => entry.name)
            .filter((u) => u.includes('/_next/static/') || u.includes('/brand/'));
          if (urls.length > 0) {
            navigator.serviceWorker.ready
              .then((reg) => {
                reg.active?.postMessage({ type: 'WARM_STATIC_ASSETS', urls });
              })
              .catch(() => null);
          }
        } catch {}
      }
    }, 1200);

    return () => clearTimeout(timer);
  }, [authChecking, refreshOutboxCounts]);

  // ----------------------------------------------------------------------------------
  // 4. AUTOMATIC OFFLINE-FIRST BACKGROUND SYNC ENGINE (Zero Manual Sync Button)
  // ----------------------------------------------------------------------------------
  const handleTriggerSync = useCallback(
    async (opts?: { force?: boolean; recoverFirst?: boolean; targetSyncId?: string; targetPhotoId?: string }) => {
      if (!navigator.onLine) {
        await refreshSyncSnapshot();
        return;
      }

      const result = await runBackgroundSync({
        force: opts?.force ?? false,
        recoverFirst: opts?.recoverFirst ?? false,
        targetSyncId: opts?.targetSyncId,
        targetPhotoId: opts?.targetPhotoId,
      });

      if (!result) return;

      const nowStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      setLastSyncedTime(nowStr);

      if (result.authRequired) {
        setSessionExpiredAlert(true);
        triggerToast('Session expired — sign in to sync saved items.');
      } else if (result.syncedCount > 0 || result.uploadedPhotosCount > 0) {
        setSessionExpiredAlert(false);
        await loadDashboardData();
      }
      await refreshOutboxCounts();
    },
    [loadDashboardData, refreshOutboxCounts]
  );

  // Subscribe to singleton AutoSyncEngine for reactive online/queue/syncing state
  useEffect(() => {
    const unsubState = subscribeSyncEngine((snap) => {
      setIsOnline(snap.isOnline);
      setIsSyncing(snap.isSyncing);
      setPendingSyncCount(snap.pendingRecords);
      setFailedSyncCount(snap.failedRecords);
      setPendingPhotoCount(snap.pendingPhotos);
      setFailedPhotoCount(snap.failedPhotos);
      setQueuedPhotos(snap.queuedPhotos);
      setFailedItemsList(snap.failedItems);
      if (snap.authRequired) setSessionExpiredAlert(true);
      if (snap.lastSyncedAt) {
        setLastSyncedTime(
          new Date(snap.lastSyncedAt).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
      }
    });

    const unsubComplete = onBackgroundSyncComplete((result) => {
      if (result.authRequired) {
        setSessionExpiredAlert(true);
        triggerToast('Session expired — sign in to sync saved items.');
        return;
      }
      if (result.syncedCount > 0 || result.uploadedPhotosCount > 0) {
        setSessionExpiredAlert(false);
        void loadDashboardData();
      }
    });

    return () => {
      unsubState();
      unsubComplete();
    };
  }, [loadDashboardData]);

  // Automatic photo recovery on app open (once authenticated) — drains any stuck local/legacy photos
  useEffect(() => {
    if (authChecking || !userProfile?.id || recoveryRanRef.current) return;
    recoveryRanRef.current = true;
    (async () => {
      const rec = await recoverUnsentPhotos();
      await refreshSyncSnapshot();
      await refreshOutboxCounts();
      if (rec.uploaded > 0) {
        triggerToast(formatPhotoTemplate(photoT.recoveryUploadedToast, rec.uploaded));
        await loadDashboardData();
      }
    })();
  }, [authChecking, userProfile?.id, refreshOutboxCounts, loadDashboardData, photoT.recoveryUploadedToast]);

  // Subscribe to progressive photo upload queue events for live non-blocking UI feedback
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let clearTimer: ReturnType<typeof setTimeout> | null = null;
    const onProgressEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<PhotoUploadProgressEvent>)?.detail;
      if (!detail) return;
      if (clearTimer) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      if (detail.stage === 'CONFIRMED' || detail.stage === 'FAILED') {
        setActivePhotoProgress(detail);
        clearTimer = setTimeout(() => {
          setActivePhotoProgress((prev) =>
            prev?.clientPhotoId === detail.clientPhotoId ? null : prev
          );
        }, 1200);
      } else {
        setActivePhotoProgress(detail);
      }
    };
    window.addEventListener('vigil:photo-queue-progress', onProgressEvent);
    return () => {
      if (clearTimer) clearTimeout(clearTimer);
      window.removeEventListener('vigil:photo-queue-progress', onProgressEvent);
    };
  }, []);

  // Count ONLY genuinely corrupted/unrecoverable local queued photos (never flag guard sign-offs or optional-photo records!)
  const unrecoverablePhotosCount = useMemo(() => {
    return queuedPhotos.filter((p) => Boolean(p.integrityError)).length;
  }, [queuedPhotos]);

  // Network Online / Visibility / Window Focus / 60s Task Freshness Polling (sync itself is driven automatically by AutoSyncEngine)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onOnline = () => {
      // Header sync pill already reflects online/syncing state without a noisy toast popup
      getOutboxCount()
        .then((counts) => {
          const totalQueued =
            counts.pending + counts.failed + counts.pendingPhotos + counts.failedPhotos;
          if (totalQueued === 0) {
            void loadDashboardData();
          }
        })
        .catch(() => {
          void loadDashboardData();
        });
    };
    const onOffline = () => {
      // Header sync pill already switches to Offline
    };
    const onVisibility = () => {
      // Never interrupt an active camera/submit modal when returning from Android/iOS Camera app
      if (isCaptureModalActiveRef.current) return;
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void loadDashboardData();
      }
    };
    const onFocus = () => {
      if (isCaptureModalActiveRef.current) return;
      if (navigator.onLine) {
        void loadDashboardData();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    const interval = setInterval(() => {
      if (navigator.onLine && document.visibilityState === 'visible') {
        void loadDashboardData();
      }
    }, 60000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      clearInterval(interval);
    };
  }, [loadDashboardData, t.networkRestoredToast, t.offlineBannerMsg]);

  // ----------------------------------------------------------------------------------
  // 5. LANGUAGE SWITCHER HANDLER (Feature D)
  // ----------------------------------------------------------------------------------
  const handleSelectLanguage = async (langCode: SupportedLanguage) => {
    setCurrentLang(langCode);
    setShowLanguageSheet(false);
    try {
      localStorage.setItem('vigil_preferred_lang', langCode);
      if (navigator.onLine) {
        await fetch('/api/technician/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferredLanguage: langCode }),
        }).catch(() => {});
      }
    } catch {}
  };

  // ----------------------------------------------------------------------------------
  // SERVICE WORKER REGISTRATION & WRONG-ORIGIN SELF-HEAL (Sections 1 & 8)
  // ----------------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 1. Service Worker v2 Registration with automatic one-shot reload when a new SW takes control
    let swCleanup: (() => void) | null = null;
    if ('serviceWorker' in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      const reloadForSwUpdate = (versionTag: string) => {
        if (isCaptureModalActiveRef.current) return;
        const guardKey = `vigil_sw_reloaded_${versionTag}`;
        try {
          if (sessionStorage.getItem(guardKey)) return;
          sessionStorage.setItem(guardKey, '1');
        } catch {}
        window.location.reload();
      };
      const onControllerChange = () => {
        if (!hadController) return;
        reloadForSwUpdate('controller');
      };
      const onSwMessage = (ev: MessageEvent) => {
        if (ev.data?.type === 'SW_UPDATED' && ev.data?.version) {
          reloadForSwUpdate(String(ev.data.version));
        }
      };
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      swCleanup = () => {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      };

      navigator.serviceWorker
        .register('/sw-field-v2.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => null);
        })
        .catch((err) => {
          console.warn('[sw-field-v2] Registration failed:', err);
        });
    }

    // 2. Wrong-Origin Self-Heal: treat custom domain (www.vigilamc.com / vigilamc.com) as canonical
    const hostname = window.location.hostname.toLowerCase();
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local');
    const isCorrectOrigin =
      isLocal || hostname === 'www.vigilamc.com' || hostname === 'vigilamc.com';
    if (!isCorrectOrigin) {
      setIsWrongOrigin(true);
      (async () => {
        try {
          const counts = await getOutboxCount();
          if (counts.pending > 0) {
            setWrongOriginPreserving(true);
            await runBackgroundSync({ force: true, recoverFirst: true });
          }
        } catch (err) {
          console.warn('[WrongOrigin] Outbox preservation warning:', err);
        } finally {
          setWrongOriginPreserving(false);
          await refreshOutboxCounts();
        }
      })();
    }

    return () => {
      if (swCleanup) swCleanup();
    };
  }, [refreshOutboxCounts]);

  const exportOutboxAndLogs = useCallback(async () => {
    try {
      const [pendingItems, diagnosticLogs, counts] = await Promise.all([
        getPendingOutboxItems(),
        getSyncDiagnosticLogs(),
        getOutboxCount(),
      ]);
      const payload = {
        exportedAt: new Date().toISOString(),
        sourceOrigin: typeof window !== 'undefined' ? window.location.origin : '',
        targetOrigin: 'https://www.vigilamc.com',
        counts,
        pendingItems,
        diagnosticLogs,
      };
      const serialized = JSON.stringify(payload, null, 2);
      await copyToClipboard(serialized);

      try {
        const blob = new Blob([serialized], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `vigilamc-outbox-${Date.now()}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {}

      triggerToast(
        `${t.wrongOriginExportSuccess || 'Saved outbox & diagnostics exported'} (${counts.pending} pending)`
      );
    } catch (err: any) {
      triggerToast(err?.message || 'Failed to export outbox records');
    }
  }, [t.wrongOriginExportSuccess]);

  // ----------------------------------------------------------------------------------
  // 6. IN-APP MOBILE / STAFF ID LOGIN
  // ----------------------------------------------------------------------------------
  const handleInAppLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);

    if (!navigator.onLine) {
      setLoginError(t.offlineLoginWarning);
      setLoginLoading(false);
      return;
    }

    try {
      const rawIdent = loginIdentifier.trim();
      const rawPass = loginPassword.trim();

      // Step A: First try POST /api/technician/login
      const techRes = await fetch('/api/technician/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: rawIdent, password: rawPass }),
      });
      const techData = await techRes.json().catch(() => ({}));

      if (techRes.ok && techData.success) {
        if (techData.token) {
          localStorage.setItem('vigil_tech_token', techData.token);
        }
        if (techData.profile) {
          setUserProfile(techData.profile);
          setAuthChecking(false);
          await setLocalCache('technician_profile', techData.profile).catch(() => {});
        }
        setSessionExpiredAlert(false);
        clearSyncAuthRequired();
        triggerToast('✅ Signed in successfully!');
        syncNativePushToken().catch(() => null);
        await loadDashboardData();
        handleTriggerSync({ force: true, recoverFirst: true });
        return;
      } else if (techRes.status === 403) {
        throw new Error(techData.error || 'This staff account has been deactivated.');
      }

      // Step B: Fallback to Supabase password login
      let resolvedEmail = rawIdent.toLowerCase();
      if (!rawIdent.includes('@')) {
        const resolveRes = await fetch('/api/auth/resolve-identifier', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: rawIdent }),
        });
        const resolveData = await resolveRes.json().catch(() => ({}));
        if (!resolveRes.ok || !resolveData.email) {
          throw new Error(resolveData.error || 'Account not found. Please check with your supervisor.');
        }
        resolvedEmail = resolveData.email.trim().toLowerCase();
      }

      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password: rawPass,
      });

      if (authErr) {
        throw new Error(authErr.message || 'Invalid credentials or PIN.');
      }

      if (authData.session) {
        setSessionExpiredAlert(false);
        clearSyncAuthRequired();
        triggerToast('✅ Signed in successfully!');
        syncNativePushToken().catch(() => null);
        await loadDashboardData();
        handleTriggerSync({ force: true, recoverFirst: true });
      }
    } catch (err: any) {
      setLoginError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoginLoading(false);
    }
  };

  // Native Android Shell: Defer push registration until after login & first paint
  useEffect(() => {
    if (!isNativePlatform() || authChecking || !userProfile?.id) return;

    const unbindPushStatus = subscribeNativePushStatus((status) => {
      setNativePushStatus(status);
      if (!status.available) {
        setPushPermissionDenied(true);
      }
    });

    let unbindLifecycle = () => {};
    try {
      unbindLifecycle = registerNativeLifecycle(async () => {
        try {
          syncNativePushToken().catch(() => null);
          if (isCaptureModalActiveRef.current) return;
          requestBackgroundSync({ force: false, debounceMs: 150 });
          await loadDashboardData();
        } catch (err) {
          console.warn('[push] disabled: resume handler warning:', err);
        }
      });
    } catch (err) {
      console.warn('[push] disabled: lifecycle init warning:', err);
    }

    const pushInitTimer = setTimeout(() => {
      try {
        registerNativePush({
          onNotificationReceived: () => {
            const techToken =
              typeof window !== 'undefined' ? localStorage.getItem('vigil_tech_token') : null;
            fetch('/api/technician/notifications', {
              headers: techToken ? { Authorization: `Bearer ${techToken}` } : {},
              credentials: 'include',
            })
              .then((r) => r.json())
              .then((d) => {
                if (d.notifications) setNotifications(d.notifications);
              })
              .catch(() => null);
          },
          onNotificationTapped: (action) => {
            const taskId = action.notification?.data?.taskId;
            if (taskId) {
              setActiveTab('SITES');
              setActiveTaskDetailId(taskId);
            }
          },
        }).catch((err) => {
          console.warn('[push] disabled:', err?.message || err);
        });
      } catch (err: any) {
        console.warn('[push] disabled:', err?.message || err);
      }
    }, 1200);

    // Check URL parameters for tapped notification deep link (?taskId=...) or bottom-nav tab (?tab=...)
    if (typeof window !== 'undefined') {
      try {
        const sp = new URLSearchParams(window.location.search);
        const paramTaskId = sp.get('taskId');
        const paramTab = (sp.get('tab') || '').toUpperCase();
        if (paramTaskId) {
          setActiveTab('SITES');
          setActiveTaskDetailId(paramTaskId);
        } else if (paramTab === 'SITES' || paramTab === 'HISTORY' || paramTab === 'PROFILE') {
          setActiveTab(paramTab);
        }
      } catch {}
    }

    return () => {
      clearTimeout(pushInitTimer);
      try {
        unbindPushStatus();
      } catch {}
      try {
        unbindLifecycle();
      } catch {}
    };
  }, [authChecking, userProfile?.id, loadDashboardData]);


  // ----------------------------------------------------------------------------------
  // ACCOUNT DELETION HANDLERS (DPDP Act 2023 Right-to-Erasure)
  // ----------------------------------------------------------------------------------
  const handleRequestDeletion = async () => {
    if (!deletePinInput || !deletePinInput.trim()) {
      triggerToast(t.pinRequiredToast || 'Please enter your 6-digit PIN');
      return;
    }
    setDeleteSubmitting(true);
    try {
      const res = await fetch('/api/technician/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', pin: deletePinInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        triggerToast(data.error || 'Failed to submit deletion request');
        return;
      }
      setPendingDeletionRequest(data.request || { status: 'PENDING' });
      setShowDeleteModal(false);
      setDeletePinInput('');
      triggerToast(t.deletionRequestedToast || 'Account deletion request submitted');
    } catch (err: any) {
      triggerToast(err.message || 'Network error while requesting deletion');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const handleCancelDeletion = async () => {
    setCancelSubmitting(true);
    try {
      const res = await fetch('/api/technician/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel' }),
      });
      const data = await res.json();
      if (!res.ok) {
        triggerToast(data.error || 'Failed to cancel deletion request');
        return;
      }
      setPendingDeletionRequest(null);
      triggerToast(t.deletionCancelledToast || 'Account deletion request cancelled');
    } catch (err: any) {
      triggerToast(err.message || 'Network error while cancelling deletion');
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await unregisterNativePush().catch(() => null);
      localStorage.removeItem('vigil_tech_token');
      await Promise.all([
        setLocalCache('technician_profile', null),
        setLocalCache('technician_dashboard', null),
        setLocalCache('technician_dashboard_v2', null),
        setLocalCache('technician_tasks_v2', null),
        setLocalCache('technician_tasks_v2', null),
        setLocalCache('technician_history', null),
      ]).catch(() => {});
      await fetch('/api/technician/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
      await supabase.auth.signOut().catch(() => {});
    } finally {
      setUserProfile(null);
      setDashboardData(null);
      setSelectedBuilding(null);
      setSelectedSiteId(null);
      setActiveAssetInspection(null);
      setActiveTaskDetailId(null);
      setShowTaskSubmitModal(false);
      triggerToast('Signed out');
    }
  };

  const handleInstallApp = async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsAppInstalled(true);
        setDeferredInstallPrompt(null);
      }
    } else {
      triggerToast('📱 Open browser menu & select "Add to Home Screen"');
    }
  };

  // ----------------------------------------------------------------------------------
  // 7. FEATURE E: SHARED PHOTO STAMP + JPEG NORMALIZATION PIPELINE (1600px, q≈0.82, <=2MB)
  // ----------------------------------------------------------------------------------
  const processPhotoFile = async (file: File) => {
    try {
      setIsProcessingPhoto(true);
      setPhotoStampConfirmed(false);
      setInspPhotoUploadError(null);

      const originalSize = file.size;
      const bldgName = selectedBuilding?.name || 'VigilAMC Site Inspection';
      const assetCode = activeAssetInspection?.qrCode || activeAssetInspection?.id || 'Fire Unit';
      const coords = gpsLocation || lastKnownGpsRef.current;
      const isBasement = gpsLocation?.isBasementCached || gpsStatus === 'BASEMENT_CACHED';

      const stamped = await stampAndNormalizeEvidencePhoto({
        file,
        buildingName: bldgName,
        subjectLabel: assetCode,
        formattedDateTime: formatLocalizedDateTime(new Date(), currentLang),
        gps: coords,
        isBasementCached: isBasement,
      });

      if (capturedPhotoUrl?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(capturedPhotoUrl);
        } catch {}
      }

      setCapturedStampedPhoto(stamped);
      setCapturedPhotoUrl(stamped.previewUrl);
      activeInspPendingSyncIdRef.current = null;
      // Start uploading immediately in the background so Submit finishes near-instantly
      void startPreUploadEvidencePhoto(stamped, 'inspections');

      const meta: StoredPhotoMetadata = {
        url: stamped.previewUrl,
        capturedAt: stamped.capturedAt,
        dayOfWeek: stamped.dayOfWeek,
        latitude: stamped.latitude ?? undefined,
        longitude: stamped.longitude ?? undefined,
        gpsAccuracy: stamped.gpsAccuracy ?? undefined,
        gpsSource: stamped.gpsSource,
      };
      setPhotoMeta(meta);
      setPhotoStampConfirmed(true);
    } catch (err: any) {
      console.error('Error stamping photo:', err);
      const errMsg = err?.message || 'Error capturing photo. Please try again.';
      setInspPhotoUploadError(errMsg);
      triggerToast(errMsg);
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    try {
      if (file) {
        await processPhotoFile(file);
      }
    } finally {
      // Reset file input so retaking a photo with the same camera filename always triggers onChange
      e.target.value = '';
    }
  };

  const handleCameraTrigger = async (mode: 'CAMERA' | 'GALLERY' = 'CAMERA') => {
    setInspPhotoUploadError(null);
    if (isNativePlatform()) {
      try {
        setIsProcessingPhoto(true);
        const nativeFile = await capturePhotoNative(mode);
        if (nativeFile) {
          await processPhotoFile(nativeFile);
        }
      } catch (err: any) {
        console.warn('Native camera capture error:', err);
        const errMsg = err?.message || 'Camera capture failed. Tap Gallery to choose a photo.';
        setInspPhotoUploadError(errMsg);
        triggerToast(errMsg);
      } finally {
        setIsProcessingPhoto(false);
      }
    } else if (mode === 'GALLERY') {
      galleryInputRef.current?.click();
    } else {
      fileInputRef.current?.click();
    }
  };

  // ----------------------------------------------------------------------------------
  // 8. VOICE-TO-TEXT MIC HANDLER (Feature 7.2)
  // ----------------------------------------------------------------------------------
  const toggleSpeechRecognition = (target: 'remarks' | 'history' = 'remarks') => {
    if (typeof window === 'undefined') return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      triggerToast(t.voiceUnavailable);
      return;
    }

    if (isListeningMic) {
      setIsListeningMic(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;

      // Map to selected language's BCP-47 tag
      const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === currentLang);
      recognition.lang = langMeta?.bcp47 || 'hi-IN';

      recognition.onstart = () => {
        setIsListeningMic(true);
        triggerToast(`${t.micListening} (${langMeta?.name || 'Speech'})`);
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (target === 'history') {
          setHistorySearch(transcript);
        } else {
          setRemarks((prev) => (prev ? `${prev}, ${transcript}` : transcript));
        }
        setIsListeningMic(false);
        triggerToast('Voice input captured');
      };

      recognition.onerror = (e: any) => {
        console.warn('Speech recognition error:', e);
        setIsListeningMic(false);
        triggerToast(t.voiceUnavailable);
      };

      recognition.onend = () => {
        setIsListeningMic(false);
      };

      recognition.start();
    } catch {
      setIsListeningMic(false);
      triggerToast(t.voiceUnavailable);
    }
  };

  // ----------------------------------------------------------------------------------
  // 9. SUBMIT CHECK SHEET: ENQUEUE PHOTO BLOB FIRST -> CONFIRMED UPLOAD -> SYNC RECORD
  // ----------------------------------------------------------------------------------
  const handleSubmitChecksheet = async () => {
    if (!selectedBuilding || !activeAssetInspection || submittingInspection) return;
    if (!agencySubscriptionActive) {
      triggerToast('Your agency subscription is currently inactive. Ask your agency admin to renew before submitting inspections.');
      return;
    }
    if (isProcessingPhoto) {
      triggerToast('Processing photo evidence, please wait a moment...');
      return;
    }
    setSubmittingInspection(true);
    setInspPhotoUploadError(null);

    // Reuse same clientSyncId on retry so retried submits are 100% idempotent (zero duplicates!)
    const clientSyncId =
      activeInspPendingSyncIdRef.current ||
      `SYNC-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    activeInspPendingSyncIdRef.current = clientSyncId;

    const nowTs = capturedStampedPhoto?.capturedAt || photoMeta?.capturedAt || Date.now();
    const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const capturedDay = capturedStampedPhoto?.dayOfWeek || photoMeta?.dayOfWeek || dayNames[new Date(nowTs).getDay()];

    const pendingPhotoIds: string[] = [];
    let preUploadedPhotoUrl: string | null = null;

    try {
      // 1. Check if background pre-upload already finished (or finishes within 2.5s); otherwise queue Blob in IndexedDB
      if (capturedStampedPhoto) {
        if (capturedStampedPhoto.preUploadedUrl) {
          preUploadedPhotoUrl = capturedStampedPhoto.preUploadedUrl;
        } else if (navigator.onLine && capturedStampedPhoto.preUploadPromise) {
          const preRes = await Promise.race([
            capturedStampedPhoto.preUploadPromise.catch(() => null),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
          ]);
          if (preRes?.storageUrl) {
            preUploadedPhotoUrl = preRes.storageUrl;
          }
        }

        if (!preUploadedPhotoUrl) {
          pendingPhotoIds.push(capturedStampedPhoto.clientPhotoId);
          await enqueuePhotoUpload({
            clientPhotoId: capturedStampedPhoto.clientPhotoId,
            parentSyncId: clientSyncId,
            targetType: 'INSPECTION',
            targetId: activeAssetInspection.id,
            buildingId: selectedBuilding.id,
            equipmentId: activeAssetInspection.id,
            folder: 'inspections',
            blob: capturedStampedPhoto.blob,
            bytes: capturedStampedPhoto.bytes,
            contentType: capturedStampedPhoto.contentType,
            sizeBytes: capturedStampedPhoto.sizeBytes,
            originalSizeBytes: capturedStampedPhoto.originalSizeBytes,
            originalMimeType: capturedStampedPhoto.originalMimeType,
            sha256: capturedStampedPhoto.sha256,
            exif: capturedStampedPhoto.exif,
            width: capturedStampedPhoto.width,
            height: capturedStampedPhoto.height,
            capturedAt: capturedStampedPhoto.capturedAt,
            dayOfWeek: capturedStampedPhoto.dayOfWeek,
            latitude: capturedStampedPhoto.latitude,
            longitude: capturedStampedPhoto.longitude,
            gpsAccuracy: capturedStampedPhoto.gpsAccuracy,
            gpsSource: capturedStampedPhoto.gpsSource,
            caption: remarks.trim() || 'Field Inspection Photo',
            category: 'GAUGE',
            status: 'PENDING',
            attempts: 0,
            createdAt: nowTs,
          });
        }
      }

      // 2. Enqueue lightweight COMPLETE_INSPECTION (using preUploadedPhotoUrl immediately when ready, else pendingPhotoIds)
      const preUploadedRecords =
        preUploadedPhotoUrl && capturedStampedPhoto
          ? [
              {
                clientPhotoId: capturedStampedPhoto.clientPhotoId,
                photoUrl: preUploadedPhotoUrl,
                category: 'GAUGE',
                caption: remarks.trim() || 'Field Inspection Photo',
                capturedAt: capturedStampedPhoto.capturedAt,
                dayOfWeek: capturedStampedPhoto.dayOfWeek,
                latitude: capturedStampedPhoto.latitude,
                longitude: capturedStampedPhoto.longitude,
                gpsAccuracy: capturedStampedPhoto.gpsAccuracy,
                gpsSource: capturedStampedPhoto.gpsSource,
              },
            ]
          : undefined;

      const inspectionPayload = {
        clientSyncId,
        buildingId: selectedBuilding.id,
        equipmentId: activeAssetInspection.id,
        status: inspStatus,
        checklist: {
          pressure: pressureReading || (inspStatus === 'PASSED' ? 'NORMAL' : 'LOW'),
          condition: inspStatus === 'PASSED' ? 'GOOD' : 'NEEDS_ATTENTION',
          issues: selectedIssues,
        },
        remarks: remarks.trim(),
        pendingPhotoIds,
        ...(preUploadedPhotoUrl
          ? {
              photoUrl: preUploadedPhotoUrl,
              photos: [preUploadedPhotoUrl],
              photoRecords: preUploadedRecords,
            }
          : {}),
        technicianSignature: signatureDataUrl || undefined,
        latitude: capturedStampedPhoto?.latitude ?? photoMeta?.latitude ?? gpsLocation?.latitude ?? null,
        longitude: capturedStampedPhoto?.longitude ?? photoMeta?.longitude ?? gpsLocation?.longitude ?? null,
        gpsAccuracy: capturedStampedPhoto?.gpsAccuracy ?? photoMeta?.gpsAccuracy ?? gpsLocation?.accuracy ?? null,
        gpsSource:
          capturedStampedPhoto?.gpsSource ||
          photoMeta?.gpsSource ||
          (gpsStatus === 'BASEMENT_CACHED' ? 'BASEMENT_CACHED' : 'LIVE'),
        capturedAt: nowTs,
        dayOfWeek: capturedDay,
        technicianName: userProfile?.fullName || 'Field Technician',
        issueChips: selectedIssues,
        createdAt: nowTs,
      };

      const outboxItem: OutboxItem = {
        clientSyncId,
        actionType: 'COMPLETE_INSPECTION',
        payload: inspectionPayload,
        createdAt: nowTs,
        attempts: 0,
        status: 'PENDING',
      };
      await enqueueOutboxItem(outboxItem);
      await refreshSyncSnapshot();
      await refreshOutboxCounts();

      // Offline-first: persist local history + optimistic task state immediately, then sync automatically in the background
      const localHistoryEntry = {
        id: clientSyncId,
        source: 'INSPECTION',
        date: new Date(nowTs).toISOString(),
        building: {
          id: selectedBuilding.id,
          name: selectedBuilding.name,
          address: selectedBuilding.address,
        },
        assetTag: activeAssetInspection.qrCode || activeAssetInspection.id,
        equipmentType: activeAssetInspection.type || 'Fire Unit',
        floorZone: activeAssetInspection.floorZone || 'Main Zone',
        result: inspStatus,
        remarks: remarks.trim(),
        photos: capturedPhotoUrl
          ? [
              {
                id: `local-photo-${clientSyncId}`,
                photoUrl: capturedPhotoUrl,
                caption: remarks.trim() || null,
                capturedAt: new Date(nowTs).toISOString(),
                dayOfWeek: capturedDay,
                latitude: inspectionPayload.latitude,
                longitude: inspectionPayload.longitude,
                gpsAccuracy: inspectionPayload.gpsAccuracy,
                gpsSource: inspectionPayload.gpsSource,
              },
            ]
          : [],
        syncStatus: 'PENDING',
      };

      const nextHistory = [localHistoryEntry, ...historyList.filter((h) => h.id !== clientSyncId)];
      setHistoryList(nextHistory);
      await setLocalCache('technician_history', nextHistory).catch(() => {});

      const nextTasks = taskList.map((item) =>
        item.equipmentId === activeAssetInspection.id
          ? { ...item, status: 'COMPLETED', completedAt: new Date(nowTs).toISOString() }
          : item
      );
      setTaskList(nextTasks);
      await setLocalCache('technician_tasks_v2', nextTasks).catch(() => {});

      // Snappy close: wait at most 2.5s for online sync confirmation (pre-uploaded photos finish in <400ms),
      // otherwise close cleanly and let AutoSyncEngine complete in the background.
      if (navigator.onLine) {
        const syncOutcome = await Promise.race([
          runBackgroundSync({ force: true, targetSyncId: clientSyncId }),
          new Promise<'TIMEOUT'>((resolve) => setTimeout(() => resolve('TIMEOUT'), 2500)),
        ]);

        if (syncOutcome !== 'TIMEOUT' && syncOutcome) {
          if (syncOutcome.authRequired) {
            setSessionExpiredAlert(true);
            const authErr = 'Session expired. Sign in to upload your photo and finish saving.';
            setInspPhotoUploadError(authErr);
            triggerToast(authErr);
            return;
          }
          const firstErr = syncOutcome.errors?.[0] || '';
          const isNetworkIssue = !firstErr || /network|offline|timeout|fetch|aborted|dropped/i.test(firstErr);
          if (!syncOutcome.success && syncOutcome.syncedCount === 0 && !isNetworkIssue) {
            setInspPhotoUploadError(firstErr);
            triggerToast(firstErr);
            return;
          }
          activeInspPendingSyncIdRef.current = null;
          closeInspectionModal();
          triggerToast('Inspection submitted');
          if (syncOutcome.syncedCount > 0 || syncOutcome.uploadedPhotosCount > 0) {
            void loadDashboardData();
          } else {
            requestBackgroundSync({ force: false, debounceMs: 150 });
          }
          return;
        }
      }

      activeInspPendingSyncIdRef.current = null;
      closeInspectionModal();

      if (navigator.onLine) {
        triggerToast('Inspection submitted');
        requestBackgroundSync({ force: false, debounceMs: 50 });
      } else {
        triggerToast(t.offlineSavedToast);
      }
    } catch (err: any) {
      console.error('Failed to submit inspection:', err);
      const errMsg = err?.message || 'Error saving inspection. Please try again.';
      setInspPhotoUploadError(errMsg);
      triggerToast(errMsg);
    } finally {
      setSubmittingInspection(false);
    }
  };

  const closeInspectionModal = () => {
    setActiveAssetInspection(null);
    setCapturedPhotoUrl(null);
    setCapturedStampedPhoto(null);
    setInspPhotoUploadError(null);
    activeInspPendingSyncIdRef.current = null;
    setPhotoMeta(null);
    setPhotoStampConfirmed(false);
    setRemarks('');
    setSelectedIssues([]);
  };

  // ----------------------------------------------------------------------------------
  // 10. TASK STATUS ACTION HANDLER (Offline-First Outbox -> Automatic Background Sync)
  // ----------------------------------------------------------------------------------
  const handleTaskStatusChange = async (task: any, newStatus: string) => {
    if (!agencySubscriptionActive) {
      triggerToast('Your agency subscription is currently inactive. Ask your agency admin to renew before updating tasks.');
      return;
    }
    const prevTasks = taskList;
    try {
      const nextTasks = prevTasks.map((item) =>
        item.id === task.id ? { ...item, status: newStatus } : item
      );
      setTaskList(nextTasks);
      await setLocalCache('technician_tasks_v2', nextTasks).catch(() => {});

      if (!task.id.startsWith('AMC-')) {
        const clientSyncId = `SYNC-WO-${task.id}-${Date.now()}`;
        const outboxItem: OutboxItem = {
          clientSyncId,
          actionType: 'UPDATE_STATUS',
          payload: { workOrderId: task.id, status: newStatus },
          createdAt: Date.now(),
          attempts: 0,
          status: 'PENDING',
        };
        await enqueueOutboxItem(outboxItem);
        await refreshSyncSnapshot();
        await refreshOutboxCounts();

        if (navigator.onLine) {
          requestBackgroundSync({ force: false, debounceMs: 50 });
        }
      }
    } catch (err: any) {
      setTaskList(prevTasks);
      await setLocalCache('technician_tasks_v2', prevTasks).catch(() => {});
      triggerToast(err?.message || 'Could not update task status');
    }
  };

  // Shared GPS/timestamp photo processor for Assigned-Task completion (reuses stampAndNormalizeEvidencePhoto)
  const stampTaskPhotoFile = useCallback(
    async (file: File, task: any): Promise<StampedEvidencePhoto | null> => {
      try {
        setTaskPhotoUploadError(null);
        activeTaskPendingSyncIdRef.current = null;
        const bldgName = task?.building?.name || task?.buildingName || 'VigilAMC Task';
        const coords = gpsLocation || lastKnownGpsRef.current;
        const isBasement = gpsLocation?.isBasementCached || gpsStatus === 'BASEMENT_CACHED';
        const stamped = await stampAndNormalizeEvidencePhoto({
          file,
          buildingName: bldgName,
          subjectLabel: task?.title || 'Assigned Task',
          formattedDateTime: formatLocalizedDateTime(new Date(), currentLang),
          gps: coords,
          isBasementCached: isBasement,
        });
        // Start uploading immediately in the background so tapping Submit finishes near-instantly
        void startPreUploadEvidencePhoto(stamped, 'tasks');
        return stamped;
      } catch (err: any) {
        console.warn('Task photo stamping error:', err);
        const errMsg = err?.message || 'Error capturing photo. Please try again.';
        setTaskPhotoUploadError(errMsg);
        triggerToast(errMsg);
        return null;
      }
    },
    [currentLang, gpsLocation, gpsStatus]
  );

  // Offline-first, upload-first, idempotent Assigned-Task completion with action_taken + confirmed photo
  const handleSubmitTaskCompletion = useCallback(
    async (payload: TaskSubmitPayload): Promise<boolean> => {
      if (!activeTaskDetail || submittingTaskCompletion) return false;
      if (!agencySubscriptionActive) {
        triggerToast('Your agency subscription is currently inactive. Ask your agency admin to renew before completing tasks.');
        return false;
      }
      if (payload.actionTaken === 'OTHER' && payload.notes.trim().length < 4) {
        triggerToast(taskT.actionOtherRemarksRequired);
        return false;
      }

      setSubmittingTaskCompletion(true);
      setTaskPhotoUploadError(null);
      const prevTasks = taskList;
      const nowTs = payload.stampedPhoto?.capturedAt || Date.now();
      const completedAtIso = new Date(nowTs).toISOString();
      const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

      // Reuse same clientSyncId on retry so retried submits are 100% idempotent (zero duplicates!)
      const clientSyncId =
        activeTaskPendingSyncIdRef.current ||
        `WO-COMPLETE-${activeTaskDetail.id}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;
      activeTaskPendingSyncIdRef.current = clientSyncId;

      const pendingPhotoIds: string[] = [];
      let preUploadedPhotoUrl: string | null = null;

      try {
        // 1. Use already-finished background pre-upload when ready (or wait up to 2.5s), else queue Blob into IndexedDB
        if (payload.stampedPhoto) {
          if (payload.stampedPhoto.preUploadedUrl) {
            preUploadedPhotoUrl = payload.stampedPhoto.preUploadedUrl;
          } else if (navigator.onLine && payload.stampedPhoto.preUploadPromise) {
            const preRes = await Promise.race([
              payload.stampedPhoto.preUploadPromise.catch(() => null),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
            ]);
            if (preRes?.storageUrl) {
              preUploadedPhotoUrl = preRes.storageUrl;
            }
          }

          if (!preUploadedPhotoUrl) {
            pendingPhotoIds.push(payload.stampedPhoto.clientPhotoId);
            await enqueuePhotoUpload({
              clientPhotoId: payload.stampedPhoto.clientPhotoId,
              parentSyncId: clientSyncId,
              targetType: 'WORK_ORDER',
              targetId: activeTaskDetail.id,
              buildingId: activeTaskDetail.buildingId || activeTaskDetail.building?.id,
              equipmentId: activeTaskDetail.equipmentId || undefined,
              folder: 'tasks',
              blob: payload.stampedPhoto.blob,
              bytes: payload.stampedPhoto.bytes,
              contentType: payload.stampedPhoto.contentType,
              sizeBytes: payload.stampedPhoto.sizeBytes,
              originalSizeBytes: payload.stampedPhoto.originalSizeBytes,
              originalMimeType: payload.stampedPhoto.originalMimeType,
              sha256: payload.stampedPhoto.sha256,
              exif: payload.stampedPhoto.exif,
              width: payload.stampedPhoto.width,
              height: payload.stampedPhoto.height,
              capturedAt: payload.stampedPhoto.capturedAt,
              dayOfWeek: payload.stampedPhoto.dayOfWeek,
              latitude: payload.stampedPhoto.latitude,
              longitude: payload.stampedPhoto.longitude,
              gpsAccuracy: payload.stampedPhoto.gpsAccuracy,
              gpsSource: payload.stampedPhoto.gpsSource,
              caption: payload.notes.trim() || activeTaskDetail.title || 'Task Photo',
              category: 'TASK_COMPLETION',
              status: 'PENDING',
              attempts: 0,
              createdAt: nowTs,
            });
          }
        }

        const preUploadedTaskRecords =
          preUploadedPhotoUrl && payload.stampedPhoto
            ? [
                {
                  clientPhotoId: payload.stampedPhoto.clientPhotoId,
                  photoUrl: preUploadedPhotoUrl,
                  category: 'TASK_COMPLETION',
                  caption: payload.notes.trim() || activeTaskDetail.title || 'Task Photo',
                  capturedAt: payload.stampedPhoto.capturedAt,
                  dayOfWeek: payload.stampedPhoto.dayOfWeek,
                  latitude: payload.stampedPhoto.latitude,
                  longitude: payload.stampedPhoto.longitude,
                  gpsAccuracy: payload.stampedPhoto.gpsAccuracy,
                  gpsSource: payload.stampedPhoto.gpsSource,
                },
              ]
            : undefined;

        // 2. Enqueue COMPLETE_WORK_ORDER (with confirmed preUploadedPhotoUrl when ready, else pendingPhotoIds)
        const outboxItem: OutboxItem = {
          clientSyncId,
          actionType: 'COMPLETE_WORK_ORDER',
          payload: {
            workOrderId: activeTaskDetail.id,
            status: 'COMPLETED',
            actionTaken: payload.actionTaken,
            notes: payload.notes.trim() || null,
            completedAt: completedAtIso,
            capturedAt: nowTs,
            dayOfWeek: payload.stampedPhoto?.dayOfWeek || dayNames[new Date(nowTs).getDay()],
            pendingPhotoIds,
            ...(preUploadedPhotoUrl
              ? {
                  photoUrl: preUploadedPhotoUrl,
                  photos: [preUploadedPhotoUrl],
                  photoRecords: preUploadedTaskRecords,
                }
              : {}),
            latitude: payload.stampedPhoto?.latitude ?? gpsLocation?.latitude ?? lastKnownGpsRef.current?.latitude ?? null,
            longitude: payload.stampedPhoto?.longitude ?? gpsLocation?.longitude ?? lastKnownGpsRef.current?.longitude ?? null,
            gpsAccuracy: payload.stampedPhoto?.gpsAccuracy ?? gpsLocation?.accuracy ?? lastKnownGpsRef.current?.accuracy ?? null,
            gpsSource: payload.stampedPhoto?.gpsSource || (gpsStatus === 'BASEMENT_CACHED' ? 'BASEMENT_CACHED' : 'LIVE'),
          },
          createdAt: nowTs,
          attempts: 0,
          status: 'PENDING',
          technicianId: userProfile?.id,
        };

        await enqueueOutboxItem(outboxItem);
        await refreshSyncSnapshot();
        await refreshOutboxCounts();

        // Offline-first: immediately persist local task completion & pending history entry; background sync drains automatically
        const nextTasks = prevTasks.map((item: any) =>
          item.id === activeTaskDetail.id
            ? {
                ...item,
                status: 'COMPLETED',
                actionTaken: payload.actionTaken,
                notes: payload.notes.trim() || item.notes || null,
                completedAt: completedAtIso,
                localSyncStatus: 'PENDING',
              }
            : item
        );
        setTaskList(nextTasks);
        await setLocalCache('technician_tasks_v2', nextTasks).catch(() => {});

        const localTaskHistoryEntry = {
          id: clientSyncId,
          workOrderId: activeTaskDetail.id,
          source: 'WORK_ORDER',
          date: completedAtIso,
          building: {
            id: activeTaskDetail.building?.id || activeTaskDetail.buildingId || '',
            name: activeTaskDetail.building?.name || activeTaskDetail.buildingName || 'Assigned Site',
            address: activeTaskDetail.building?.address || '',
          },
          assetTag: activeTaskDetail.equipment?.qrCode || activeTaskDetail.equipmentId || 'Work Order',
          equipmentType: activeTaskDetail.title || 'Work Order',
          floorZone:
            activeTaskDetail.equipment?.floor ||
            activeTaskDetail.equipment?.location ||
            'General',
          result: 'COMPLETED',
          actionTaken: payload.actionTaken,
          remarks: payload.notes.trim(),
          photos: payload.stampedPhoto
            ? [
                {
                  id: `local-photo-${payload.stampedPhoto.clientPhotoId}`,
                  photoUrl: payload.stampedPhoto.previewUrl,
                  caption: payload.notes.trim() || activeTaskDetail.title || 'Task Photo',
                  capturedAt: completedAtIso,
                  dayOfWeek: payload.stampedPhoto.dayOfWeek,
                  latitude: payload.stampedPhoto.latitude,
                  longitude: payload.stampedPhoto.longitude,
                  gpsAccuracy: payload.stampedPhoto.gpsAccuracy,
                  gpsSource: payload.stampedPhoto.gpsSource,
                },
              ]
            : [],
          syncStatus: 'PENDING',
        };
        const nextHistory = [
          localTaskHistoryEntry,
          ...historyList.filter(
            (h: any) => h.id !== clientSyncId && h.workOrderId !== activeTaskDetail.id
          ),
        ];
        setHistoryList(nextHistory);
        await setLocalCache('technician_history', nextHistory).catch(() => {});

        // Snappy close: wait at most 2.5s for online sync confirmation (pre-uploaded photos finish in <400ms),
        // otherwise close immediately and let AutoSyncEngine finish cleanly in the background.
        if (navigator.onLine) {
          const syncOutcome = await Promise.race([
            runBackgroundSync({ force: true, targetSyncId: clientSyncId }),
            new Promise<'TIMEOUT'>((resolve) => setTimeout(() => resolve('TIMEOUT'), 2500)),
          ]);

          if (syncOutcome !== 'TIMEOUT' && syncOutcome) {
            if (syncOutcome.authRequired) {
              setSessionExpiredAlert(true);
              const authErr = 'Session expired. Sign in to upload your photo and submit this task.';
              setTaskPhotoUploadError(authErr);
              triggerToast(authErr);
              return false;
            }
            const firstErr = syncOutcome.errors?.[0] || '';
            const isNetworkIssue = !firstErr || /network|offline|timeout|fetch|aborted|dropped/i.test(firstErr);
            if (!syncOutcome.success && syncOutcome.syncedCount === 0 && !isNetworkIssue) {
              setTaskPhotoUploadError(firstErr);
              triggerToast(firstErr);
              return false;
            }
            activeTaskPendingSyncIdRef.current = null;
            setTaskPhotoUploadError(null);
            setShowTaskSubmitModal(false);
            triggerToast(taskT.taskSubmittedToast);
            if (syncOutcome.syncedCount > 0 || syncOutcome.uploadedPhotosCount > 0) {
              void loadDashboardData();
            } else {
              requestBackgroundSync({ force: false, debounceMs: 150 });
            }
            return true;
          }
        }

        activeTaskPendingSyncIdRef.current = null;
        setTaskPhotoUploadError(null);
        setShowTaskSubmitModal(false);

        if (navigator.onLine) {
          triggerToast(taskT.taskSubmittedToast);
          requestBackgroundSync({ force: false, debounceMs: 50 });
        } else {
          triggerToast(t.offlineSavedToast);
        }
        return true;
      } catch (err: any) {
        setTaskList(prevTasks);
        const errMsg = err?.message || 'Error saving task completion. Please try again.';
        setTaskPhotoUploadError(errMsg);
        triggerToast(errMsg);
        return false;
      } finally {
        setSubmittingTaskCompletion(false);
      }
    },
    [
      activeTaskDetail,
      agencySubscriptionActive,
      submittingTaskCompletion,
      taskList,
      historyList,
      gpsLocation,
      gpsStatus,
      userProfile?.id,
      refreshOutboxCounts,
      loadDashboardData,
      t.offlineSavedToast,
      taskT.actionOtherRemarksRequired,
      taskT.taskSubmittedToast,
    ]
  );

  // Guard Signature Pad Draw Handlers
  const startDrawingSig = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    setIsDrawingSignature(true);
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const drawSig = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawingSignature) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1C1917';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawingSig = () => {
    setIsDrawingSignature(false);
    if (sigCanvasRef.current) {
      // Section 2.1: Compress signature to WebP <= 60KB
      const sigWebP = compressSignatureToBudget(sigCanvasRef.current, 60 * 1024);
      setSignatureDataUrl(sigWebP);
    }
  };

  const clearSignature = () => {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureDataUrl(null);
  };

  const handleSubmitGuardSignoff = async () => {
    if (!selectedBuilding || !signatureDataUrl) return;
    const clientSyncId = `SIG-${Date.now()}`;
    const payload = {
      buildingId: selectedBuilding.id,
      status: 'PASSED',
      customerName: guardName || 'Site Security Guard',
      customerDesignation: guardDesignation,
      customerSignature: signatureDataUrl,
      latitude: gpsLocation?.latitude,
      longitude: gpsLocation?.longitude,
      gpsAccuracy: gpsLocation?.accuracy,
    };

    await enqueueOutboxItem({
      clientSyncId,
      actionType: 'COMPLETE_INSPECTION',
      payload,
      createdAt: Date.now(),
      attempts: 0,
      status: 'PENDING',
    });
    await refreshOutboxCounts();

    triggerToast('✍️ Site Guard sign-off submitted!');
    setShowSignatureModal(false);
    clearSignature();
    if (navigator.onLine) handleTriggerSync({ force: true });
  };

  // ----------------------------------------------------------------------------------
  // COMPUTED TASK LIST COUNTERS (LIVE CLIENT-SIDE CALENDAR MATH)
  // ----------------------------------------------------------------------------------
  const getLiveTaskDue = useCallback((task: any) => {
    if (task?.dueDate) {
      const chip = dueChip(task.dueDate);
      return {
        state: chip.state === 'NONE' ? 'OK' : chip.state,
        diff: chip.diff ?? 0,
        label: chip.label,
      };
    }
    const fallbackState = task?.dueState === 'EXPIRED' ? 'EXPIRED' : task?.dueState === 'DUE_SOON' ? 'DUE_SOON' : 'OK';
    const fallbackDiff = typeof task?.diffDays === 'number' ? task.diffDays : 0;
    return {
      state: fallbackState,
      diff: fallbackDiff,
      label: fallbackState === 'EXPIRED' ? `${fallbackDiff < 0 ? fallbackDiff : -1}d overdue` : 'Scheduled',
    };
  }, []);

  const activeTasks = useMemo(
    () => taskList.filter((t) => t.status !== 'CANCELLED' && t.status !== 'COMPLETED'),
    [taskList]
  );
  const overdueTasksCount = useMemo(
    () => activeTasks.filter((t) => getLiveTaskDue(t).state === 'EXPIRED').length,
    [activeTasks, getLiveTaskDue]
  );
  const dueSoonTasksCount = useMemo(
    () => activeTasks.filter((t) => getLiveTaskDue(t).state === 'DUE_SOON').length,
    [activeTasks, getLiveTaskDue]
  );
  const upcomingTasksCount = useMemo(
    () => activeTasks.filter((t) => getLiveTaskDue(t).state === 'OK').length,
    [activeTasks, getLiveTaskDue]
  );

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'OVERDUE') return activeTasks.filter((t) => getLiveTaskDue(t).state === 'EXPIRED');
    if (taskFilter === 'DUE_SOON') return activeTasks.filter((t) => getLiveTaskDue(t).state === 'DUE_SOON');
    if (taskFilter === 'OK') return activeTasks.filter((t) => getLiveTaskDue(t).state === 'OK');
    return taskList; // Show all (including completed at bottom)
  }, [taskList, activeTasks, taskFilter, getLiveTaskDue]);

  const filteredAndSortedTasks = useMemo(() => {
    return [...activeTasks].sort((a: any, b: any) => {
      const rank = (state: string) => (state === 'EXPIRED' ? 0 : state === 'DUE_SOON' ? 1 : 2);
      const dA = getLiveTaskDue(a);
      const dB = getLiveTaskDue(b);
      const rA = rank(dA.state);
      const rB = rank(dB.state);
      if (rA !== rB) return rA - rB;
      return dA.diff - dB.diff;
    });
  }, [activeTasks, getLiveTaskDue]);

  // ----------------------------------------------------------------------------------
  // COMPUTED HISTORY LIST
  // ----------------------------------------------------------------------------------
  const filteredHistory = useMemo(() => {
    const s = historySearch.trim().toLowerCase();
    const todayStr = todayCalendarDateString();
    let minDateStr = '';
    if (historyDateRange === 'week') minDateStr = addCalendarDays(todayStr, -7);
    if (historyDateRange === 'month') minDateStr = addCalendarMonths(todayStr, -1);

    return historyList.filter((item) => {
      if (minDateStr) {
        const itemDateStr = fromDbDate(item.date);
        if (calendarDayDiff(itemDateStr, minDateStr) < 0) return false;
      }
      if (historyResultFilter !== 'ALL' && item.result !== historyResultFilter) return false;
      if (s) {
        const bName = (item.building?.name || '').toLowerCase();
        const tag = (item.assetTag || '').toLowerCase();
        const rem = (item.remarks || '').toLowerCase();
        if (!bName.includes(s) && !tag.includes(s) && !rem.includes(s)) return false;
      }
      return true;
    });
  }, [historyList, historySearch, historyDateRange, historyResultFilter]);

  const assignedBuildingsList = useMemo(
    () => (Array.isArray(dashboardData?.assignedBuildings) ? dashboardData.assignedBuildings : []),
    [dashboardData]
  );

  const siteGroups = useMemo(
    () => buildSiteGroups(assignedBuildingsList, taskList, sessionNewTaskIds, getLiveTaskDue),
    [assignedBuildingsList, taskList, sessionNewTaskIds, getLiveTaskDue]
  );

  const selectedSite = useMemo(
    () => (selectedSiteId ? siteGroups.find((g) => g.id === selectedSiteId) || null : null),
    [selectedSiteId, siteGroups]
  );

  // ----------------------------------------------------------------------------------
  // RENDER SCREEN 1: FULL SCREEN IN-APP LOGIN (If not authenticated)
  // ----------------------------------------------------------------------------------
  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#FFF8F2] text-[#1C1917] p-4 sm:p-6 max-w-3xl mx-auto space-y-4 w-full overflow-x-hidden">
        {/* Instant Skeleton Header */}
        <header className="flex items-center justify-between p-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#EA580C]/15 animate-pulse" />
            <div className="space-y-1.5">
              <div className="w-24 h-4 bg-stone-200 rounded animate-pulse" />
              <div className="w-32 h-3 bg-stone-100 rounded animate-pulse" />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="w-9 h-9 rounded-full bg-stone-200 animate-pulse" />
            <div className="w-9 h-9 rounded-full bg-stone-200 animate-pulse" />
          </div>
        </header>
        {/* Skeleton Sync Pill */}
        <div className="h-9 bg-white/80 border border-[#FED7AA] rounded-xl animate-pulse" />
        {/* Skeleton Hero Card */}
        <div className="h-28 bg-stone-900/10 rounded-3xl border border-stone-200/50 animate-pulse" />
        {/* Skeleton Grid */}
        <div className="grid grid-cols-2 gap-3">
          <div className="h-20 bg-white border border-[#FED7AA] rounded-2xl animate-pulse" />
          <div className="h-20 bg-white border border-[#FED7AA] rounded-2xl animate-pulse" />
        </div>
        {/* Skeleton Card List */}
        <div className="space-y-2 pt-1">
          <div className="h-16 bg-white border border-[#FED7AA] rounded-2xl animate-pulse" />
          <div className="h-16 bg-white border border-[#FED7AA] rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (!userProfile) {
    return (
      <div
        className="relative min-h-screen bg-[#FFF8F2] text-[#1C1917] flex flex-col justify-center px-4 py-8 overflow-hidden w-full max-w-full"
        style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8F2 42%, #FFE8D6 100%)' }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90vw] max-w-[420px] h-[360px] rounded-full overflow-hidden"
          style={{
            background:
              'radial-gradient(circle, rgba(232, 89, 12, 0.22) 0%, rgba(255, 140, 66, 0.15) 48%, rgba(255, 248, 242, 0) 74%)',
            filter: 'blur(85px)',
          }}
        />

        <div className="relative z-10 max-w-md w-full mx-auto space-y-6">
          {/* Wrong-Origin Warning Banner on Login */}
          {isWrongOrigin && (
            <div data-testid="wrong-origin-banner" className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-xs shadow-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold">{t.wrongOriginNotice || 'Please reopen from the app icon or use the app link'}</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    {wrongOriginPreserving
                      ? (t.wrongOriginFlushing || 'Preserving saved records...')
                      : `Opened on ${typeof window !== 'undefined' ? window.location.origin : ''}. Field data and session belong to the installed app.`}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href="https://www.vigilamc.com/technician"
                  className="px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-xs shadow-xs inline-flex items-center gap-1.5 active:scale-95 transition-all"
                >
                  <span>{t.wrongOriginOpenApp || 'Open Field App'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={exportOutboxAndLogs}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs shadow-xs inline-flex items-center gap-1.5 active:scale-95 transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.wrongOriginExportOutbox || 'Export Outbox & Logs'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Brand Header */}

          <div className="text-center space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-tile-192.png"
              alt="VigilAMC Logo"
              width={48}
              height={48}
              className="w-12 h-12 object-cover mx-auto rounded-xl shadow-md"
            />
            <h1 className="text-2xl font-black tracking-tight text-slate-900">VigilAMC Field Operations</h1>
            <p className="text-xs text-slate-600 font-medium">{t.welcomeBack} • Pan-India Fire AMC Platform</p>
          </div>

          {/* Offline Notice if Disconnected */}
          {!isOnline && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 text-xs text-amber-900 flex items-start gap-2 shadow-xs">
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{t.offlineLoginWarning}</span>
            </div>
          )}

          {/* Login Card */}
          <div className="glass-panel rounded-3xl p-6 sm:p-8 space-y-5 shadow-xl">
            <div className="border-b border-[#FED7AA] pb-3">
              <h2 className="text-base font-bold text-slate-900">Mobile / Staff ID Sign In</h2>
              <p className="text-xs text-slate-500">Enter your 10-digit Phone, Staff ID, or Admin Email + PIN</p>
            </div>

            {loginError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span className="font-semibold">{loginError}</span>
              </div>
            )}

            <form onSubmit={handleInAppLogin} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-bold uppercase tracking-wider mb-1.5 text-[11px]">
                  Mobile / Staff ID / Email *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="e.g. 9876543210 or TECH-101"
                    className="w-full pl-10 pr-3 py-3 bg-white border border-slate-300 rounded-xl text-slate-900 text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C2410C] focus:border-[#C2410C] font-mono shadow-sm min-h-[48px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold uppercase tracking-wider mb-1.5 text-[11px]">
                  6-Digit Login PIN / Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full pl-10 pr-10 py-3 bg-white border border-slate-300 rounded-xl text-slate-900 text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C2410C] focus:border-[#C2410C] font-mono tracking-widest shadow-sm min-h-[48px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="btn-flame w-full min-h-[52px] py-3.5 bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-sm rounded-2xl shadow-md transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loginLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Enter Field App</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Language Bottom Sheet on Login */}
        {showLanguageSheet && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white border border-[#FED7AA] rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#FED7AA] pb-3">
                <div className="flex items-center gap-2">
                  <Globe className="w-5 h-5 text-[#C2410C]" />
                  <h3 className="text-base font-bold text-slate-900">{t.chooseLanguage}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLanguageSheet(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto">
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => handleSelectLanguage(lang.code)}
                    className={`min-h-[50px] p-3 rounded-2xl text-left border flex flex-col justify-center transition-all ${
                      currentLang === lang.code
                        ? 'bg-[#FFF0E6] border-[#C2410C] shadow-xs ring-2 ring-[#C2410C]/20'
                        : 'bg-white border-slate-200 hover:border-[#FED7AA]'
                    }`}
                  >
                    <span className="text-sm font-bold text-slate-900">{lang.nativeName}</span>
                    <span className="text-[10px] text-slate-500 font-medium">{lang.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ----------------------------------------------------------------------------------
  // RENDER SCREEN 2: STANDALONE TECHNICIAN APP SHELL
  // ----------------------------------------------------------------------------------
  const assignedBuildings = assignedBuildingsList;

  const totalPendingSyncItems = pendingSyncCount + pendingPhotoCount;

  return (
    <div className="relative min-h-screen bg-[#FDF2EB] text-[#1F1916] flex flex-col justify-between selection:bg-[#D94E1F]/20 w-full max-w-full overflow-x-clip">
      {/* Toast Alert */}
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#1F1916] text-white px-5 py-3 rounded-2xl shadow-lg flex items-center gap-2 text-base font-bold">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Main Responsive Container (scales cleanly across mobile and desktop) */}
      <div
        className="max-w-3xl w-full mx-auto flex-1 flex flex-col pb-24 overflow-x-clip md:border-x md:border-[#E8D5C8] bg-[#FDF2EB]"
        onTouchStart={(e) => {
          if (typeof window !== 'undefined' && window.scrollY === 0) {
            touchStartYRef.current = e.touches[0].clientY;
          } else {
            touchStartYRef.current = 0;
          }
        }}
        onTouchMove={(e) => {
          if (touchStartYRef.current > 0 && typeof window !== 'undefined' && window.scrollY === 0) {
            const currentY = e.touches[0].clientY;
            const diff = currentY - touchStartYRef.current;
            if (diff > 0) {
              setPullY(Math.min(diff * 0.45, 80));
            }
          }
        }}
        onTouchEnd={async () => {
          if (pullY > 45 && !isPullRefreshing) {
            setIsPullRefreshing(true);
            setPullY(45);
            try {
              await loadDashboardData();
            } finally {
              setTimeout(() => {
                setIsPullRefreshing(false);
                setPullY(0);
              }, 400);
            }
          } else {
            setPullY(0);
          }
          touchStartYRef.current = 0;
        }}
      >
        {pullY > 0 && (
          <div
            className="flex items-center justify-center gap-2 py-2 text-xs font-bold text-[#EA580C] bg-[#FFF0E6] border-b border-[#FED7AA] transition-all"
            style={{ height: `${pullY}px`, overflow: 'hidden' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPullRefreshing ? 'animate-spin' : ''}`} />
            <span>{isPullRefreshing ? (t.syncing || 'Refreshing...') : 'Pull down to refresh'}</span>
          </div>
        )}
        {/* =========================================================================
            GLOBAL TOP HEADER (Redesigned: Brand Logo, Auto-Sync Pill, Notification Center — No Manual Sync Button)
        ========================================================================= */}
        <TechnicianHeader
          agencyName={userProfile?.agencyName}
          backLabel={
            activeTab === 'SITES' && activeTaskDetail
              ? taskT.taskBackToTasks
              : activeTab === 'SITES' && selectedSite
              ? 'Back to My Sites'
              : undefined
          }
          onBack={
            activeTab === 'SITES' && activeTaskDetail
              ? () => setActiveTaskDetailId(null)
              : activeTab === 'SITES' && selectedSite
              ? () => {
                  setSelectedSiteId(null);
                  setSelectedBuilding(null);
                }
              : undefined
          }
          showAdminLink={Boolean(isAdminTester && webPurchaseAllowed)}
          syncStatus={{
            isOnline,
            isSyncing,
            pendingCount: totalPendingSyncItems,
            failedCount: failedPhotoCount + failedSyncCount,
          }}
          onOpenSyncDetails={async () => {
            const logs = await getSyncDiagnosticLogs();
            setDiagnosticLogs(logs);
            setShowSyncDiagnostics(true);
          }}
          unreadNotificationsCount={notifications.filter((n: any) => !n.isRead).length}
          onOpenNotifications={() => setShowNotificationsDrawer(true)}
        >

          {/* Section 2 [A] & 4.3: Session Expired Alert with Re-Auth */}
          {sessionExpiredAlert && (
            <div className="px-3.5 py-3 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-900 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <p className="font-bold text-xs">Session expired</p>
                  <p className="text-[11px] text-amber-800">
                    Sign in to send your {pendingSyncCount} saved field items.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUserProfile(null)}
                className="px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-xs shrink-0 shadow-xs active:scale-95 transition-all"
              >
                Sign In
              </button>
            </div>
          )}

          {/* Honest Per-Photo Upload Failure Cards (neutral/FIRE styling — never status red #DC2626) */}
          {queuedPhotos.some((p) => p.status === 'FAILED') && (
            <div data-testid="tech-failed-photos-strip" className="space-y-2">
              {queuedPhotos
                .filter((p) => p.status === 'FAILED')
                .map((p) => (
                  <div
                    key={p.clientPhotoId}
                    data-testid={`failed-photo-card-${p.clientPhotoId}`}
                    className="p-3 rounded-2xl bg-[#FFF8F2] border border-[#EA580C]/45 text-[#1C1917] flex items-center justify-between gap-3 shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white border border-[#FED7AA] flex items-center justify-center shrink-0 text-[#C2410C]">
                        <Camera className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#9A3412] truncate">
                          {p.integrityError ? 'Photo unreadable — please retake' : photoT.uploadFailedRetry}
                        </p>
                        <p className="text-[11px] text-[#44403C] truncate">
                          {p.caption || p.folder} · {p.lastError || 'Tap Retry'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.integrityError && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteQueuedPhoto(p.clientPhotoId).catch(() => {});
                            await refreshOutboxCounts();
                            triggerToast('Corrupted photo removed from queue');
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-[#FED7AA] text-[#44403C] hover:text-[#1C1917] font-bold text-xs"
                        >
                          Remove
                        </button>
                      )}
                      {!p.integrityError && (
                        <button
                          type="button"
                          data-testid={`retry-queued-photo-${p.clientPhotoId}`}
                          disabled={isSyncing}
                          onClick={async () => {
                            setIsSyncing(true);
                            try {
                              const res = await retryQueuedPhotoUpload(p.clientPhotoId);
                              await refreshOutboxCounts();
                              if (res.uploadedPhotosCount > 0 && res.failedPhotosCount === 0) {
                                triggerToast(photoT.photoUploadedConfirmed);
                                await loadDashboardData();
                              } else {
                                triggerToast(res.errors?.[0] || photoT.uploadFailedRetry);
                              }
                            } finally {
                              setIsSyncing(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-extrabold text-xs disabled:opacity-50"
                        >
                          {photoT.retryUpload}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* Honest Recovery Note for Older Completed Records Missing Photos (no local copy left) */}
          {unrecoverablePhotosCount > 0 && !unrecoverableNoteDismissed && (
            <div
              data-testid="unrecoverable-photos-note"
              className="px-3.5 py-2.5 rounded-2xl bg-[#FFF8F2] border border-[#FED7AA] text-[#1C1917] flex items-center justify-between gap-2 shadow-xs text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Info className="w-4 h-4 text-[#C2410C] shrink-0" />
                <span className="font-semibold text-[#44403C] leading-snug">
                  {formatPhotoTemplate(photoT.unrecoverablePhotosNote, unrecoverablePhotosCount)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setUnrecoverableNoteDismissed(true)}
                aria-label={photoT.dismissNote}
                className="p-1.5 rounded-lg text-[#57534E] hover:text-[#1C1917] hover:bg-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Section 4.5: Failed Sync Attention Strip with Expandable Error Details */}
          {failedSyncCount > 0 && (
            <div className="space-y-2">
              <div className="px-3 py-2 rounded-xl bg-[#FFF8F2] border border-[#EA580C]/45 text-[11px] text-[#9A3412] flex items-center justify-between gap-2 shadow-xs">
                <span className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#C2410C] shrink-0" />
                  <span>{t.syncFailed.replace('{n}', String(failedSyncCount))}</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFailedDetails((prev) => !prev)}
                    className="font-bold text-[10px] text-[#9A3412] underline hover:text-[#1C1917] flex items-center gap-0.5"
                  >
                    <span>{showFailedDetails ? 'Hide' : 'Details'}</span>
                    {showFailedDetails ? (
                      <ChevronUp className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => handleTriggerSync({ force: true })}
                    className="px-2.5 py-1 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-[10px] active:scale-95 motion-safe:transition-all"
                  >
                    {t.retry}
                  </button>
                </div>
              </div>

              {/* Expandable Per-Item Failure Cards (§4.5) */}
              {showFailedDetails && (
                <div className="glass-panel p-3 rounded-2xl border border-red-200 bg-white/95 space-y-2 shadow-xs text-xs">
                  <div className="flex items-center justify-between pb-1 border-b border-red-100">
                    <span className="font-bold text-[11px] text-slate-800">
                      Sync Outbox Queue ({failedItemsList.length} failed)
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const logs = await getSyncDiagnosticLogs();
                        setDiagnosticLogs(logs);
                        setShowSyncDiagnostics(true);
                      }}
                      className="text-[10px] text-[#EA580C] hover:text-[#C2410C] font-bold underline"
                    >
                      View Diagnostics Log
                    </button>
                  </div>

                  {failedItemsList.length === 0 ? (
                    <p className="text-[11px] text-slate-500 py-1">No failed items in outbox.</p>
                  ) : (
                    failedItemsList.map((item) => (
                      <div
                        key={item.clientSyncId}
                        className="p-2.5 rounded-xl bg-red-50/70 border border-red-100 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-white text-slate-800 border border-slate-200">
                            {item.actionType}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(item.createdAt).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {/* Error Message + HTTP Status (§4.5) */}
                        <div className="text-[11px] text-red-900 font-medium break-words">
                          <span className="font-bold">Error: </span>
                          <span>{item.lastError || 'Unknown processing error'}</span>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-red-100/60 text-[10px]">
                          <span className="text-slate-500 font-mono">
                            {item.httpStatus ? `HTTP ${item.httpStatus}` : 'Net Dropped'} • {item.attempts}{' '}
                            {item.attempts === 1 ? 'try' : 'tries'}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                if (
                                  window.confirm(
                                    'Discard this unsynced item permanently? This cannot be undone.'
                                  )
                                ) {
                                  await discardOutboxItem(item.clientSyncId);
                                  await refreshOutboxCounts();
                                  triggerToast('Item discarded');
                                }
                              }}
                              className="text-slate-500 hover:text-red-700 underline text-[10px] font-semibold"
                            >
                              Discard
                            </button>
                            <button
                              type="button"
                              disabled={isSyncing}
                              onClick={() =>
                                handleTriggerSync({ force: true, targetSyncId: item.clientSyncId })
                              }
                              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[10px] active:scale-95 transition-all"
                            >
                              Retry
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Wrong-Origin Warning Banner */}
          {isWrongOrigin && (
            <div data-testid="wrong-origin-banner" className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-xs shadow-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold">{t.wrongOriginNotice || 'Please reopen from the app icon or use the app link'}</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    {wrongOriginPreserving
                      ? (t.wrongOriginFlushing || 'Preserving saved records...')
                      : `Opened on ${typeof window !== 'undefined' ? window.location.origin : ''}. Field data and session belong to the installed app.`}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href="https://www.vigilamc.com/technician"
                  className="px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-xs inline-flex items-center gap-1 shadow-xs active:scale-95 transition-all"
                >
                  <span>{t.wrongOriginOpenApp || 'Open Field App'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={exportOutboxAndLogs}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs inline-flex items-center gap-1 shadow-xs active:scale-95 transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.wrongOriginExportOutbox || 'Export Outbox & Logs'}</span>
                </button>
                {pendingSyncCount > 0 && (
                  <span className="text-[10px] text-amber-700 font-bold">
                    {pendingSyncCount} saved items preserved
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Agency Subscription Inactive / Paused Banner */}
          {!agencySubscriptionActive && (
            <div
              data-testid="tech-subscription-inactive-banner"
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 flex items-start gap-2.5 shadow-xs text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold text-[#991B1B]">
                  Agency subscription {agencySubscriptionStatus.toLowerCase().replace(/_/g, ' ')} ({agencyPlanName} plan)
                </p>
                <p className="text-[11px] text-rose-800 mt-0.5 leading-snug">
                  New field inspections, photo uploads, and task updates are paused until your agency administrator renews the VigilAMC plan.
                </p>
              </div>
            </div>
          )}

          {/* Visible Tasks Load Failure Retry Banner */}
          {tasksFetchError && (
            <div data-testid="tasks-fetch-error-banner" className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex items-center justify-between gap-2 shadow-xs text-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="font-bold">{t.tasksLoadFailed || "Couldn't load tasks"}</span>
              </div>
              <button
                type="button"
                onClick={() => loadDashboardData()}
                className="px-2.5 py-1 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-[11px] shrink-0 active:scale-95 transition-all"
              >
                {t.retryLoading || 'Retry'}
              </button>
            </div>
          )}

          {/* Incoming Chat Message Banner Toast (any screen, fade/translate <=150ms, prefers-reduced-motion safe) */}
          {incomingMsgBanner && (
            <div
              data-testid="tech-incoming-message-banner"
              role="status"
              className="px-3 py-2.5 rounded-xl bg-[#FFF0E6] border border-[#EA580C]/40 text-xs text-[#1C1917] flex items-center justify-between gap-2 shadow-sm motion-safe:transition-all motion-safe:duration-150"
            >
              <Link
                href={
                  incomingMsgBanner.dmKey
                    ? `/technician/messages?dmKey=${encodeURIComponent(incomingMsgBanner.dmKey)}`
                    : '/technician/messages'
                }
                onClick={() => setIncomingMsgBanner(null)}
                className="flex items-center gap-2.5 min-w-0 flex-1"
              >
                <span className="w-7 h-7 rounded-full bg-[#EA580C] text-white flex items-center justify-center shrink-0">
                  <MessageSquare className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="font-extrabold text-[#9A3412] truncate">
                    {formatMsgTemplate(msgT.newMessageFrom, { name: incomingMsgBanner.senderName })}
                  </div>
                  <div className="text-[11px] font-medium text-[#44403C] truncate">
                    {incomingMsgBanner.preview}
                  </div>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => setIncomingMsgBanner(null)}
                className="p-1 text-[#9A3412] hover:text-[#1C1917] font-bold shrink-0"
                aria-label={t.close || 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </TechnicianHeader>

        {/* =========================================================================
            TAB 1: MY SITES (Grouped by Building + Unified Equipment Service & Site Checklist)
        ========================================================================= */}
        {activeTab === 'SITES' && activeTaskDetail && (
          <AssignedTaskDetailView
            task={activeTaskDetail}
            fallbackBuildingEquipments={[]}
            currentLang={currentLang}
            t={t}
            onBack={() => setActiveTaskDetailId(null)}
            onStartTask={(targetTask) => handleTaskStatusChange(targetTask, 'IN_PROGRESS')}
            onOpenSubmitModal={() => setShowTaskSubmitModal(true)}
          />
        )}

        {activeTab === 'SITES' && !activeTaskDetail && selectedSite && (
          <UnifiedSiteDetailView
            site={selectedSite}
            detailTab={siteDetailTab}
            onChangeDetailTab={setSiteDetailTab}
            activeFloorFilter={activeFloorFilter}
            onChangeFloorFilter={setActiveFloorFilter}
            sessionNewTaskIds={sessionNewTaskIds}
            currentLang={currentLang}
            t={t}
            taskT={taskT}
            getLiveTaskDue={getLiveTaskDue}
            onBack={() => {
              setSelectedSiteId(null);
              setSelectedBuilding(null);
            }}
            onOpenGuardSignoff={() => {
              setSelectedBuilding(selectedSite.buildingRef);
              setShowSignatureModal(true);
            }}
            onOpenWorkOrder={(task) => {
              const bldgId = task.building?.id || task.buildingId || selectedSite.id;
              if (bldgId) recordVisitStamp(bldgId, task.id);
              setActiveTaskDetailId(task.id);
            }}
            onStartWorkOrder={(task) => {
              handleTaskStatusChange(task, 'IN_PROGRESS');
            }}
            onInspectAsset={(asset) => {
              setSelectedBuilding(selectedSite.buildingRef);
              setActiveAssetInspection(asset);
              setInspStatus('PASSED');
              setSelectedIssues([]);
              setPressureReading('');
              setRemarks('');
              setCapturedPhotoUrl(null);
              setCapturedStampedPhoto(null);
              setPhotoMeta(null);
              setPhotoStampConfirmed(false);
            }}
          />
        )}

        {activeTab === 'SITES' && !activeTaskDetail && !selectedSite && (
          <MySitesHomeView
            userProfile={userProfile}
            gpsStatus={gpsStatus}
            gpsLocation={gpsLocation}
            onRequestLiveLocation={requestLiveLocation}
            isOnline={isOnline}
            cachedDataNotice={cachedDataNotice}
            tasksFetchError={tasksFetchError}
            onRetryLoad={() => loadDashboardData()}
            siteGroups={siteGroups}
            overdueTasksCount={overdueTasksCount}
            dueSoonTasksCount={dueSoonTasksCount}
            pendingSyncCount={pendingSyncCount + pendingPhotoCount}
            isSyncing={isSyncing}
            onOpenSyncDiagnostics={async () => {
              const logs = await getSyncDiagnosticLogs();
              setDiagnosticLogs(logs);
              setShowSyncDiagnostics(true);
            }}
            onOpenSite={(site: SiteGroup, initialTab = 'SERVICE') => {
              setSelectedSiteId(site.id);
              setSelectedBuilding(site.buildingRef);
              setSiteDetailTab(initialTab);
              setActiveFloorFilter('ALL');
              recordVisitStamp(site.id);
            }}
            t={t}
          />
        )}

        {/* =========================================================================
            TAB 2: HISTORY SCREEN
        ========================================================================= */}
        {activeTab === 'HISTORY' && (
          <div className="px-4 py-5 sm:px-6 sm:py-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 className="text-2xl font-bold text-[#1F1916]">History</h1>
                <p className="text-base text-[#5C524B] mt-0.5">Completed inspections and tasks</p>
              </div>
              <span className="px-3.5 py-1.5 rounded-full bg-white border border-[#E8D5C8] text-sm font-bold text-[#1F1916] tabular-nums shrink-0">
                {filteredHistory.length} Done
              </span>
            </div>

            {/* Full-Width Search Input with Voice Mic (zero text clipping) */}
            <div className="relative flex items-center">
              <Search
                className="w-5 h-5 text-[#5C524B] absolute left-4 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                data-testid="history-search-input"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search building or tag..."
                aria-label="Search building or tag"
                className="w-full pl-12 pr-14 py-3 bg-white border border-[#E8D5C8] rounded-2xl text-base text-[#1F1916] placeholder:text-[#5C524B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F] focus-visible:border-[#D94E1F] min-h-[54px]"
              />
              <button
                type="button"
                data-testid="history-voice-mic-btn"
                onClick={() => toggleSpeechRecognition('history')}
                className={`absolute right-1.5 w-12 h-12 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F] ${
                  isListeningMic
                    ? 'bg-[#DC2626] text-white'
                    : 'text-[#5C524B] hover:text-[#D94E1F] hover:bg-[#FDF2EB]'
                }`}
                title="Search by voice"
                aria-label="Search by voice"
              >
                {isListeningMic ? (
                  <MicOff className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Mic className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* 3 Equal-Width Pill Tabs (fit 100% on screen, zero horizontal scroll) */}
            <div
              role="tablist"
              aria-label="Filter history by date"
              data-testid="history-date-tabs"
              className="grid grid-cols-3 gap-2"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'week', label: 'This Week' },
                  { id: 'month', label: 'This Month' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={historyDateRange === tab.id}
                  data-testid={`history-tab-${tab.id}`}
                  onClick={() => {
                    setHistoryDateRange(tab.id);
                    setHistoryResultFilter('ALL');
                  }}
                  className={`min-h-[48px] px-2 py-2.5 rounded-full text-sm sm:text-base font-bold text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F] focus-visible:ring-offset-1 ${
                    historyDateRange === tab.id
                      ? 'bg-[#D94E1F] text-white'
                      : 'bg-white border border-[#E8D5C8] text-[#1F1916] hover:border-[#D94E1F]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* History Feed Cards */}
            {filteredHistory.length === 0 ? (
              <div className="bg-white border border-[#E8D5C8] rounded-2xl p-8 text-center space-y-3">
                <HistoryIcon className="w-10 h-10 text-[#5C524B] mx-auto" aria-hidden="true" />
                <h2 className="text-xl font-bold text-[#1F1916]">No Completed Work Found</h2>
                <p className="text-base text-[#5C524B]">
                  Your completed inspections and service tasks will appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {filteredHistory.map((item: any) => {
                  const dateStr = formatLocalizedDateTime(item.date, currentLang, 'Not scheduled');
                  const resultColor =
                    item.result === 'PASSED' || item.result === 'COMPLETED'
                      ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                      : item.result === 'FAILED'
                      ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                      : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
                  const resultLabel =
                    item.result === 'PASSED'
                      ? 'Passed'
                      : item.result === 'COMPLETED'
                      ? 'Completed'
                      : item.result === 'FAILED'
                      ? 'Failed'
                      : 'Service Needed';

                  const photos = item.photos || [];

                  return (
                    <article
                      key={item.id}
                      className="bg-white border border-[#E8D5C8] rounded-2xl p-5 space-y-3"
                    >
                      {/* Top Row: Status Pills */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm sm:text-base font-semibold text-[#5C524B] flex items-center gap-1.5 tabular-nums">
                          <Clock className="w-4 h-4 text-[#5C524B] shrink-0" aria-hidden="true" />
                          <span>{dateStr}</span>
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-3 py-1 rounded-full border text-sm font-bold ${resultColor}`}
                          >
                            {resultLabel}
                          </span>
                          {item.syncStatus === 'PENDING' ? (
                            <span className="px-3 py-1 rounded-full bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] text-sm font-bold">
                              Pending Sync
                            </span>
                          ) : (
                            <span className="px-3 py-1 rounded-full bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] text-sm font-bold inline-flex items-center gap-1">
                              <Check className="w-4 h-4" aria-hidden="true" />
                              <span>Saved</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Building & Asset Tag */}
                      <div className="space-y-1">
                        <h2 className="text-lg font-bold text-[#1F1916] leading-snug">
                          {item.building?.name || 'Assigned Building'}
                        </h2>
                        <p className="text-base font-bold text-[#D94E1F]">
                          Tag: {item.assetTag || 'Equipment'}
                        </p>
                        <p className="text-base text-[#5C524B] flex flex-wrap items-center gap-2">
                          <span>{item.floorZone || 'Main Zone'}</span>
                          {item.equipmentType && <span>({item.equipmentType})</span>}
                        </p>
                      </div>

                      {item.source === 'WORK_ORDER' && item.actionTaken && (
                        <div className="flex flex-wrap items-center gap-2 text-base">
                          <span className="font-bold text-[#1F1916]">Action:</span>
                          <span className="px-3 py-1 rounded-full bg-[#FDF2EB] text-[#D94E1F] border border-[#E8D5C8] font-bold text-sm">
                            {getActionTakenLabel(item.actionTaken, currentLang)}
                          </span>
                        </div>
                      )}

                      {item.remarks && (
                        <p className="text-base text-[#1F1916] bg-[#FDF2EB] p-3.5 rounded-xl border border-[#E8D5C8] leading-relaxed">
                          {item.remarks}
                        </p>
                      )}

                      {photos.length > 0 && (
                        <div className="pt-1">
                          <span className="text-sm font-bold text-[#5C524B] block mb-2">
                            Photos ({photos.length})
                          </span>
                          <div className="flex flex-wrap items-center gap-2.5">
                            {photos.map((p: any, idx: number) => (
                              <button
                                key={p.id || idx}
                                type="button"
                                onClick={() =>
                                  setActivePhotoViewer({
                                    ...p,
                                    buildingName: item.building?.name,
                                    assetTag: item.assetTag,
                                  })
                                }
                                className="relative rounded-xl overflow-hidden border border-[#E8D5C8] w-[72px] h-[72px] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F]"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={p.photoUrl}
                                  alt="Inspection photo"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* =========================================================================
            TAB 4: PROFILE SCREEN
        ========================================================================= */}
        {activeTab === 'PROFILE' && (
          <div className="px-4 py-5 sm:px-6 sm:py-6 space-y-5">
            {/* Profile Identity Card */}
            <div className="p-6 rounded-2xl bg-white border border-[#E8D5C8] space-y-5 text-center">
              <div className="w-20 h-20 mx-auto rounded-full bg-[#D94E1F] text-white flex items-center justify-center font-bold text-3xl">
                {userProfile?.fullName?.charAt(0).toUpperCase() || 'T'}
              </div>

              <div className="space-y-1">
                <h1 className="text-2xl font-bold text-[#1F1916]">
                  {userProfile?.fullName || 'Field Technician'}
                </h1>
                <p className="text-base font-bold text-[#D94E1F]">
                  {userProfile?.employeeId || userProfile?.email || 'Technician'}
                </p>
                <p className="text-base text-[#5C524B] font-medium">
                  {userProfile?.agencyName || 'Fire Safety Operations'}
                </p>
              </div>

              {/* 3 Clean Stat Boxes */}
              <div className="grid grid-cols-3 gap-2.5 pt-4 border-t border-[#F3E6DD]">
                <div className="p-3 rounded-xl bg-[#FDF2EB] border border-[#E8D5C8] text-center">
                  <span className="text-2xl font-bold text-[#1F1916] block leading-tight tabular-nums">
                    {historyList.length}
                  </span>
                  <span className="text-sm font-bold text-[#5C524B] mt-1 block leading-tight">
                    Inspections
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#FDF2EB] border border-[#E8D5C8] text-center">
                  <span className="text-2xl font-bold text-[#047857] block leading-tight tabular-nums">
                    {siteGroups.length}
                  </span>
                  <span className="text-sm font-bold text-[#5C524B] mt-1 block leading-tight">
                    Assigned Sites
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#FDF2EB] border border-[#E8D5C8] text-center">
                  <span
                    className={`text-lg sm:text-xl font-bold block leading-tight tabular-nums ${
                      totalPendingSyncItems === 0 ? 'text-[#047857]' : 'text-[#B45309]'
                    }`}
                  >
                    {totalPendingSyncItems === 0 ? 'Saved' : `${totalPendingSyncItems} Left`}
                  </span>
                  <span className="text-sm font-bold text-[#5C524B] mt-1 block leading-tight">
                    Sync Status
                  </span>
                </div>
              </div>
            </div>

            {/* Message Sound Toggle Card with Large Switch */}
            <div className="p-5 rounded-2xl bg-white border border-[#E8D5C8] flex items-center justify-between gap-4">
              <div className="min-w-0 text-left space-y-1">
                <div className="text-lg font-bold text-[#1F1916]">Message Sound</div>
                <div className="text-base text-[#5C524B]">
                  Play a sound when a new message arrives
                </div>
              </div>
              <label className="inline-flex items-center gap-3 cursor-pointer select-none shrink-0 min-h-[48px]">
                <span className="text-base font-bold text-[#1F1916] min-w-[28px] text-right">
                  {msgSoundOn ? 'On' : 'Off'}
                </span>
                <input
                  type="checkbox"
                  data-testid="tech-profile-sound-toggle"
                  checked={msgSoundOn}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setMsgSoundOn(next);
                    setMessageSoundEnabled('TECHNICIAN', next);
                  }}
                  className="sr-only peer"
                />
                <span className="w-16 h-9 rounded-full bg-[#D6CCC5] peer-checked:bg-[#D94E1F] peer-focus-visible:ring-2 peer-focus-visible:ring-[#D94E1F] peer-focus-visible:ring-offset-2 relative transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-7 after:h-7 after:rounded-full after:bg-white after:shadow-xs after:transition-transform peer-checked:after:translate-x-7" />
              </label>
            </div>

            {/* Helpful Actions */}
            <div className="bg-white rounded-2xl border border-[#E8D5C8] divide-y divide-[#F3E6DD]">
              <button
                type="button"
                data-testid="profile-sync-diagnostics-btn"
                onClick={async () => {
                  const logs = await getSyncDiagnosticLogs();
                  setDiagnosticLogs(logs);
                  setShowSyncDiagnostics(true);
                }}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-[#FDF2EB] transition-colors min-h-[56px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D94E1F]"
              >
                <div className="flex items-center gap-3 text-base font-bold text-[#1F1916]">
                  <Activity className="w-5 h-5 text-[#D94E1F] shrink-0" aria-hidden="true" />
                  <span>Sync Details</span>
                </div>
                <span className="text-base font-semibold text-[#5C524B] shrink-0">
                  {totalPendingSyncItems > 0 ? `${totalPendingSyncItems} Pending` : 'All Saved'}
                </span>
              </button>

              <button
                type="button"
                data-testid="profile-support-faq-btn"
                onClick={() => setShowSupportModal(true)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-[#FDF2EB] transition-colors min-h-[56px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D94E1F]"
              >
                <div className="flex items-center gap-3 text-base font-bold text-[#1F1916]">
                  <Headphones className="w-5 h-5 text-[#D94E1F] shrink-0" aria-hidden="true" />
                  <span>Help &amp; FAQ</span>
                </div>
                <ChevronRight className="w-5 h-5 text-[#5C524B] shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={async () => {
                  await loadDashboardData();
                }}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-[#FDF2EB] transition-colors min-h-[56px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D94E1F]"
              >
                <div className="flex items-center gap-3 text-base font-bold text-[#1F1916]">
                  <RefreshCw className="w-5 h-5 text-[#D94E1F] shrink-0" aria-hidden="true" />
                  <span>Refresh App Data</span>
                </div>
                <ChevronRight className="w-5 h-5 text-[#5C524B] shrink-0" aria-hidden="true" />
              </button>
            </div>

            {/* Help & Settings Guide Card */}
            <div
              data-testid="tech-settings-help-card"
              className="p-5 rounded-2xl bg-[#FDF2EB] border border-[#E8D5C8] space-y-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-[#E8D5C8] text-[#D94E1F] flex items-center justify-center shrink-0 mt-0.5">
                  <BookOpen className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h2 className="text-base font-bold text-[#1F1916]">
                    Technician Settings &amp; Troubleshooting Guide
                  </h2>
                  <p className="text-sm text-[#5C524B] leading-relaxed">
                    Learn how skill tags, shift hours, push alerts, GPS permissions, and offline sync work together. Opens in a new tab so your current session stays untouched.
                  </p>
                </div>
              </div>

              <a
                href="/help?from=technician#technician"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="tech-settings-guide-cta"
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#D94E1F] hover:bg-[#B83E14] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F] focus-visible:ring-offset-2"
              >
                <span>How Technician Settings Work &amp; Troubleshooting</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>

            {/* Clean Full-Width Log Out Button (replaces Danger Zone / Account Deletion) */}
            <button
              type="button"
              data-testid="profile-logout-btn"
              onClick={handleSignOut}
              className="w-full min-h-[56px] px-6 py-3.5 rounded-2xl bg-white hover:bg-[#FCE6D8] border-2 border-[#D94E1F] text-[#D94E1F] font-bold text-lg flex items-center justify-center gap-2.5 active:scale-[0.98] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F] focus-visible:ring-offset-2"
            >
              <LogOut className="w-5 h-5" aria-hidden="true" />
              <span>Log Out</span>
            </button>
          </div>
        )}

        {/* Fixed Mobile & Desktop 4-Tab Bottom Navigation Bar */}
        <TechnicianBottomNav
          activeTab={activeTab}
          overdueCount={overdueTasksCount}
          unreadMessagesCount={unreadMessagesCount}
          pendingSyncCount={pendingSyncCount + pendingPhotoCount}
          messagingLocked={messagingLocked}
          messagingLockLabel={!agencySubscriptionActive ? 'Locked' : 'Pro'}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            if (tab === 'SITES') {
              setActiveTaskDetailId(null);
            }
          }}
        />
      </div>

      {/* =========================================================================
          MODAL: 6-SECOND VISUAL CHECK SHEET (GIANT BUTTONS + DEFECT CHIPS + STAMPED CAMERA)
      ========================================================================= */}
      {activeAssetInspection && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col justify-end sm:justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="bg-white border border-[#FED7AA] rounded-t-3xl sm:rounded-3xl max-w-md w-full mx-auto p-5 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-[#FED7AA]">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#C2410C] block font-mono">
                  {activeAssetInspection.qrCode} • {activeAssetInspection.capacity}
                </span>
                <h3 className="text-base font-black text-slate-900">{activeAssetInspection.location}</h3>
              </div>
              <button
                type="button"
                onClick={closeInspectionModal}
                className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-800 min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            {/* Giant Side-by-Side Status Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setInspStatus('PASSED');
                  setSelectedIssues([]);
                }}
                className={`py-4 px-3 rounded-2xl font-black text-sm flex flex-col items-center justify-center gap-1.5 transition-all border-2 min-h-[58px] ${
                  inspStatus === 'PASSED'
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-md scale-[1.02]'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <CheckCircle2 className="w-6 h-6" />
                <span>🟢 {t.resultPassed}</span>
              </button>

              <button
                type="button"
                onClick={() => setInspStatus('FAILED')}
                className={`py-4 px-3 rounded-2xl font-black text-sm flex flex-col items-center justify-center gap-1.5 transition-all border-2 min-h-[58px] ${
                  inspStatus === 'FAILED'
                    ? 'bg-red-600 text-white border-red-500 shadow-md scale-[1.02]'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <AlertTriangle className="w-6 h-6" />
                <span>🔴 {t.resultFailed}</span>
              </button>
            </div>

            {/* Visual Defect Chips (Shown when DEFECT is chosen) */}
            {inspStatus === 'FAILED' && (
              <div className="space-y-2 p-3 bg-red-50/70 rounded-2xl border border-red-200">
                <span className="text-[11px] font-bold text-red-800 uppercase tracking-wide block">
                  {t.commonDefects}:
                </span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {COMMON_DEFECT_CHIPS.map((chip) => {
                    const isSel = selectedIssues.includes(chip.label);
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => {
                          if (isSel) {
                            setSelectedIssues((prev) => prev.filter((i) => i !== chip.label));
                          } else {
                            setSelectedIssues((prev) => [...prev, chip.label]);
                          }
                        }}
                        className={`min-h-[48px] p-2.5 rounded-xl border text-left font-bold flex items-center gap-2 transition-all ${
                          isSel
                            ? 'bg-[#FFF0E6] text-[#1C1917] border-2 border-[#C2410C] shadow-xs'
                            : 'bg-white text-[#1C1917] border-[#FED7AA]'
                        }`}
                      >
                        <span className="text-base">{chip.icon}</span>
                        <span className="truncate">{chip.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Feature E: Camera Photo with Stamped Day + Time + GPS */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-[#44403C] uppercase tracking-wider block">
                {t.capturePhoto} ({photoT.stampVerified})
              </span>

              {capturedPhotoUrl ? (
                <div
                  data-testid="insp-photo-card"
                  className="rounded-2xl overflow-hidden border border-[#FED7AA] bg-[#FFF8F2] shadow-xs"
                >
                  <div className="relative aspect-[16/10] w-full bg-[#1C1917]/5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={capturedPhotoUrl}
                      alt={photoT.photoEvidenceTitle}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2 right-2 flex items-center gap-1.5">
                      {photoStampConfirmed && (
                        <span className="px-2 py-1 bg-[#059669]/95 text-white rounded-lg text-[10px] font-bold flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          <span>{photoT.stampVerified}</span>
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={submittingInspection}
                        onClick={() => {
                          setCapturedPhotoUrl(null);
                          setCapturedStampedPhoto(null);
                          setInspPhotoUploadError(null);
                          activeInspPendingSyncIdRef.current = null;
                          setPhotoMeta(null);
                          setPhotoStampConfirmed(false);
                        }}
                        className="px-2.5 py-1 bg-[#1C1917]/85 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                      >
                        {t.retakePhoto}
                      </button>
                    </div>
                  </div>
                  {inspPhotoUploadError && (
                    <div
                      data-testid="insp-photo-upload-failed-card"
                      role="alert"
                      className="px-3 py-2.5 bg-[#FFF8F2] border-t border-[#EA580C]/40 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex items-center gap-2 text-xs text-[#9A3412] font-bold">
                        <AlertTriangle className="w-4 h-4 text-[#C2410C] shrink-0" />
                        <div className="min-w-0">
                          <span className="block">{photoT.uploadFailedRetry}</span>
                          <span className="block text-[11px] font-medium text-[#44403C] truncate">
                            {inspPhotoUploadError}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="insp-photo-retry-btn"
                        disabled={submittingInspection}
                        onClick={handleSubmitChecksheet}
                        className="px-3 py-1.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-extrabold shrink-0 disabled:opacity-50"
                      >
                        {photoT.retryUpload}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    data-testid="insp-photo-file-input"
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoCapture}
                    className="hidden"
                  />
                  <input
                    ref={galleryInputRef}
                    data-testid="insp-photo-gallery-input"
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoCapture}
                    className="hidden"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-testid="insp-capture-photo-btn"
                      disabled={isProcessingPhoto}
                      onClick={() => handleCameraTrigger('CAMERA')}
                      className="col-span-2 min-h-[52px] py-3.5 px-3 rounded-2xl bg-[#FFF8F2] border-2 border-dashed border-[#FED7AA] hover:border-[#C2410C] text-[#1C1917] font-bold text-xs flex items-center justify-center gap-2 motion-safe:transition-colors shadow-xs"
                    >
                      <Camera className="w-5 h-5 text-[#C2410C] shrink-0" />
                      <span className="truncate">{isProcessingPhoto ? t.stampingPhoto : t.capturePhoto}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="insp-gallery-photo-btn"
                      disabled={isProcessingPhoto}
                      onClick={() => handleCameraTrigger('GALLERY')}
                      className="min-h-[52px] py-3.5 px-2.5 rounded-2xl bg-white border border-[#FED7AA] hover:border-[#C2410C] text-[#9A3412] font-bold text-xs flex items-center justify-center shadow-xs"
                    >
                      <span>Gallery</span>
                    </button>
                  </div>
                  {inspPhotoUploadError && (
                    <div
                      data-testid="insp-photo-capture-error"
                      role="alert"
                      className="px-3 py-2.5 rounded-xl bg-[#FFF8F2] border border-[#EA580C]/50 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex items-start gap-2 text-xs text-[#9A3412] font-bold">
                        <AlertTriangle className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" />
                        <span className="break-words">{inspPhotoUploadError}</span>
                      </div>
                      <button
                        type="button"
                        disabled={isProcessingPhoto}
                        onClick={() => galleryInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-[11px] font-extrabold shrink-0"
                      >
                        Gallery
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Optional Voice Notes / Remarks (Feature 7.2) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">{t.remarksLabel}</span>
                <button
                  type="button"
                  onClick={() => toggleSpeechRecognition('remarks')}
                  className={`text-[11px] font-bold px-2 py-1 rounded-lg flex items-center gap-1 min-h-[36px] ${
                    isListeningMic
                      ? 'bg-red-500 text-white animate-pulse'
                      : 'bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]'
                  }`}
                >
                  {isListeningMic ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{isListeningMic ? 'Stop' : '🎤 Mic'}</span>
                </button>
              </div>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder={t.remarksPlaceholder}
                className="w-full px-3 py-3 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C2410C] min-h-[48px]"
              />
            </div>

            {/* Final Submit Button */}
            <button
              type="button"
              disabled={submittingInspection || isProcessingPhoto}
              onClick={handleSubmitChecksheet}
              className="w-full min-h-[52px] py-4 rounded-2xl bg-gradient-to-r from-[#0E9F6E] to-emerald-600 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-sm shadow-xl transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submittingInspection ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{t.submitting}</span>
                </>
              ) : (
                <>
                  <Check className="w-5 h-5" />
                  <span>
                    {t.submitInspection} ({inspStatus === 'PASSED' ? 'PASS' : 'DEFECT'})
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: ASSIGNED TASK COMPLETE / SUBMIT WITH ACTION-TAKEN OPTIONS
          (Task-scoped ONLY; Checklists unit-inspection modal above is UNTOUCHED)
      ========================================================================= */}
      {showTaskSubmitModal && activeTaskDetail && (
        <TaskCompleteSubmitModal
          task={activeTaskDetail}
          currentLang={currentLang}
          t={t}
          submitting={submittingTaskCompletion}
          uploadError={taskPhotoUploadError}
          onClose={() => {
            if (!submittingTaskCompletion) {
              setTaskPhotoUploadError(null);
              activeTaskPendingSyncIdRef.current = null;
              setShowTaskSubmitModal(false);
            }
          }}
          onCapturePhotoFile={(file) => stampTaskPhotoFile(file, activeTaskDetail)}
          onCapturePhotoNative={async (mode = 'CAMERA') => {
            const nativeFile = await capturePhotoNative(mode);
            return nativeFile ? stampTaskPhotoFile(nativeFile, activeTaskDetail) : null;
          }}
          isNativePlatform={isNativePlatform()}
          onSubmit={handleSubmitTaskCompletion}
        />
      )}

      {/* =========================================================================
          MODAL: FULL PHOTO VIEWER + STORED GEO-STAMP METADATA CARD (Feature 6.2)
      ========================================================================= */}
      {activePhotoViewer && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white border border-[#FED7AA] rounded-3xl max-w-md w-full overflow-hidden shadow-2xl space-y-3">
            {/* Header */}
            <div className="p-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                {t.photoMetadata}
              </h3>
              <button
                type="button"
                onClick={() => setActivePhotoViewer(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Stamped Photo */}
            <div className="relative bg-black px-2 py-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePhotoViewer.photoUrl}
                alt="Stamped inspection photo"
                className="w-full max-h-[48vh] object-contain mx-auto rounded-lg"
              />
            </div>

            {/* Stored Metadata Card (Section 6.2: Date · Day · Time · Lat, Lng · ±accuracy · building · asset tag) */}
            <div className="p-4 bg-[#FFF8F2] border-t border-[#FED7AA] space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-white p-2 rounded-xl border border-[#FED7AA]">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{t.dayOfWeek}</span>
                  <span className="font-extrabold text-slate-800">{activePhotoViewer.dayOfWeek || 'MON'}</span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-[#FED7AA]">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{t.captureTime}</span>
                  <span className="font-mono text-slate-800">
                    {activePhotoViewer.capturedAt
                      ? formatLocalizedDateTime(activePhotoViewer.capturedAt, currentLang)
                      : 'Verified'}
                  </span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-[#FED7AA]">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{t.gpsCoordinates}</span>
                  <span className="font-mono text-slate-800">
                    {activePhotoViewer.latitude
                      ? `${activePhotoViewer.latitude.toFixed(6)}, ${activePhotoViewer.longitude?.toFixed(6)}`
                      : 'Site Verified'}
                  </span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-[#FED7AA]">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{t.gpsSource}</span>
                  <span className="font-bold text-slate-800">
                    {activePhotoViewer.gpsSource || 'LIVE'} (±{activePhotoViewer.gpsAccuracy || 8}m)
                  </span>
                </div>
              </div>

              {activePhotoViewer.buildingName && (
                <div className="text-[11px] text-slate-600 flex items-center justify-between pt-1">
                  <span>{activePhotoViewer.buildingName}</span>
                  <span className="font-mono font-bold text-[#C2410C]">{activePhotoViewer.assetTag}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: GUARD FINGER TOUCH SIGNATURE PAD
      ========================================================================= */}
      {showSignatureModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#FED7AA] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#FED7AA] pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">{t.guardSignoff}</h3>
                <p className="text-xs text-slate-500">Site Facility Manager / Security Guard signs on glass</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSignatureModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-800"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">{t.guardNamePlaceholder}</label>
                <input
                  type="text"
                  value={guardName}
                  onChange={(e) => setGuardName(e.target.value)}
                  placeholder="e.g. Surender Singh (Head Security)"
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 min-h-[48px]"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-slate-700 font-bold">{t.drawSignatureHere}</label>
                  <button
                    type="button"
                    onClick={clearSignature}
                    className="text-[11px] text-[#C2410C] font-bold hover:underline"
                  >
                    {t.clearSignature}
                  </button>
                </div>
                <div className="bg-[#FFF8F2] border-2 border-[#1C1917] rounded-2xl overflow-hidden touch-none">
                  <canvas
                    ref={sigCanvasRef}
                    width={360}
                    height={160}
                    onMouseDown={startDrawingSig}
                    onMouseMove={drawSig}
                    onMouseUp={stopDrawingSig}
                    onTouchStart={startDrawingSig}
                    onTouchMove={drawSig}
                    onTouchEnd={stopDrawingSig}
                    className="w-full h-40 cursor-crosshair bg-white"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={!signatureDataUrl}
                onClick={handleSubmitGuardSignoff}
                className="btn-flame w-full min-h-[52px] py-3.5 rounded-2xl bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-black text-xs shadow-md transition-all flex items-center justify-center"
              >
                SIGN & LOCK • Submit Verified Site Sign-Off
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: SYNC DIAGNOSTICS BREADCRUMBS (Section 4.6)
      ========================================================================= */}
      {showSyncDiagnostics && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-[#FED7AA] rounded-t-3xl sm:rounded-3xl max-w-lg w-full p-5 space-y-4 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#FED7AA] pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-[#C2410C]" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">Sync Diagnostics</h3>
                  <p className="text-[11px] text-slate-500">Last 20 outbox drain attempts (audit trail)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSyncDiagnostics(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Extended Diagnostics Context: Origin, Session, Network, Tasks Fetch, Outbox */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono space-y-1 text-slate-700 shrink-0">
              <div className="flex justify-between">
                <span className="text-slate-500">Origin:</span>
                <span className="font-bold truncate max-w-[220px]">{typeof window !== 'undefined' ? window.location.origin : '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Session User:</span>
                <span className="font-bold">{userProfile?.employeeId || userProfile?.fullName || 'Not signed in'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Network / Mode:</span>
                <span className={`font-bold ${isOnline ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {isOnline ? 'Online' : 'Offline'} {cachedDataNotice ? '(Cached Data)' : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tasks Fetch:</span>
                <span className={`font-bold ${tasksFetchError ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {tasksFetchError ? 'Failed (offline/network/401)' : 'OK'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Outbox Queue:</span>
                <span className="font-bold">{pendingSyncCount} pending, {failedSyncCount} failed</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Push Status:</span>
                <span className={`font-bold ${isNativePlatform() && !nativePushStatus.available ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {isNativePlatform()
                    ? nativePushStatus.available
                      ? `Native FCM Active${nativePushStatus.token ? ` (${nativePushStatus.token.slice(0, 8)}…)` : ' (channel: vigilamc-tasks-v2)'}`
                      : (t.pushUnavailableNotice || 'Push notifications unavailable on this device')
                    : 'Web / PWA Mode (ready)'}
                </span>
              </div>
            </div>

            {isNativePlatform() && !nativePushStatus.available && (
              <div
                data-testid="push-unavailable-notice"
                className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center gap-2 shrink-0"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold">{t.pushUnavailableNotice || 'Push notifications unavailable on this device'}</p>
                  {nativePushStatus.disabledReason && (
                    <p className="text-[10px] font-mono text-amber-800 truncate">
                      [push] disabled: {nativePushStatus.disabledReason}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* OEM Background Battery & Notifications Checklist (Section 3) */}
            <div data-testid="oem-battery-checklist-card" className="p-3.5 rounded-2xl bg-[#FFF8F2] border border-[#FED7AA] space-y-2.5 text-xs shrink-0">
              <div className="flex items-start gap-2">
                <BellRing className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <h4 className="font-bold text-[#1C1917] text-xs">
                    {t.oemCardTitle || 'Notifications not arriving when phone is locked?'}
                  </h4>
                  <p className="text-[11px] text-[#78350F] mt-0.5">
                    {t.oemCardSubtitle || 'Indian phone brands (Xiaomi, Vivo, Oppo, Samsung) aggressively sleep background apps.'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 pl-6 text-[11px] text-slate-700">
                <div className="flex items-start gap-1.5">
                  <span className="font-bold text-[#C2410C] shrink-0">•</span>
                  <span>{t.oemAllDevices || "All phones: Set Battery to 'Unrestricted' and allow notification sound."}</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <span className="font-bold text-[#C2410C] shrink-0">•</span>
                  <span>{t.oemXiaomi || "Xiaomi / MIUI / Redmi: Turn on Autostart and set Battery Saver to 'No restrictions'."}</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <span className="font-bold text-[#C2410C] shrink-0">•</span>
                  <span>{t.oemOppoVivo || "Oppo / Realme / Vivo / OnePlus: Allow background activity and auto-launch in App Info."}</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <span className="font-bold text-[#C2410C] shrink-0">•</span>
                  <span>{t.oemSamsung || "Samsung: Remove VigilAMC from 'Sleeping apps' and add to 'Never sleeping apps'."}</span>
                </div>
              </div>

              <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const token = await syncNativePushToken();
                      if (token) {
                        triggerToast(`🔔 FCM Token active (${token.slice(0, 10)}...)`);
                      } else if (isNativePlatform()) {
                        triggerToast('⏳ Registering token with Firebase...');
                        registerNativePush()
                          .then((tok) => {
                            if (tok) {
                              triggerToast(`🔔 FCM Token registered: ${tok.slice(0, 10)}...`);
                            } else {
                              const st = getNativePushStatus();
                              if (!st.available) {
                                triggerToast(`⚠️ ${t.pushUnavailableNotice || 'Push notifications unavailable on this device'}`);
                              } else {
                                triggerToast('⚠️ Waiting for Google Play Services token');
                              }
                            }
                          })
                          .catch(() => {
                            triggerToast(`⚠️ ${t.pushUnavailableNotice || 'Push notifications unavailable on this device'}`);
                          });
                      } else {
                        triggerToast('ℹ️ Push tray notifications require the installed APK');
                      }
                    } catch {
                      triggerToast(`⚠️ ${t.pushUnavailableNotice || 'Push notifications unavailable on this device'}`);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#FED7AA] hover:border-[#EA580C] text-[#C2410C] font-bold text-[11px] shadow-2xs flex items-center gap-1.5 active:scale-95 transition-all"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Sync / Test FCM Token</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (typeof window !== 'undefined' && 'Notification' in window) {
                      try {
                        const perm = await Notification.requestPermission();
                        if (perm === 'granted') {
                          triggerToast('🔔 Notification permission active');
                        } else {
                          triggerToast('⚠️ Please allow notifications in phone settings');
                        }
                      } catch {
                        triggerToast('Settings: Android Settings → Apps → VigilAMC → Notifications');
                      }
                    } else {
                      triggerToast('Settings: Android Settings → Apps → VigilAMC → Notifications');
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#FED7AA] hover:border-[#EA580C] text-[#C2410C] font-bold text-[11px] shadow-2xs flex items-center gap-1.5 active:scale-95 transition-all"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>{t.openSettingsBtn || 'Open Notification Settings'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between shrink-0 text-xs">
              <span className="text-slate-500 font-mono text-[11px]">
                {diagnosticLogs.length} diagnostic records
              </span>
              <button
                type="button"
                onClick={() => {
                  const headerInfo = [
                    '--- VigilAMC Field Diagnostics ---',
                    `Timestamp: ${new Date().toISOString()}`,
                    `Origin: ${typeof window !== 'undefined' ? window.location.origin : '—'}`,
                    `User: ${userProfile?.employeeId || userProfile?.fullName || 'Anonymous'} (${userProfile?.id || '—'})`,
                    `Network: ${isOnline ? 'ONLINE' : 'OFFLINE'} | CachedData: ${cachedDataNotice}`,
                    `TasksFetch: ${tasksFetchError || 'OK'}`,
                    `Outbox: pending=${pendingSyncCount}, failed=${failedSyncCount}`,
                    `--- Sync Attempt Logs (${diagnosticLogs.length}) ---`,
                  ].join('\n');
                  const txt = headerInfo + '\n' + diagnosticLogs
                    .map(
                      (l) =>
                        `[${new Date(l.timestamp).toISOString()}] [${l.actionType}] [${l.status}] HTTP ${
                          l.httpStatus || 0
                        } - ${l.message} (${l.clientSyncId})`
                    )
                    .join('\n');
                  copyToClipboard(txt).then((ok) => {
                    if (ok) triggerToast('📋 Diagnostics copied to clipboard');
                  });
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                <span>Copy Logs</span>
              </button>
            </div>

            <div className="space-y-2 overflow-y-auto flex-1 pr-1">
              {diagnosticLogs.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs">
                  No sync attempts logged yet in this session.
                </div>
              ) : (
                diagnosticLogs.map((log, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      log.status === 'SYNCED'
                        ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                        : 'bg-red-50/60 border-red-200 text-red-950'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-white/80 border border-current/20">
                        {log.actionType}
                      </span>
                      <span className="text-slate-500 font-mono">
                        {new Date(log.timestamp).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="font-medium text-[11px] break-words">{log.message}</p>
                    <div className="flex items-center justify-between pt-0.5 text-[10px] text-slate-500 font-mono">
                      <span>HTTP {log.httpStatus || 0}</span>
                      <span className="truncate max-w-[200px]">{log.clientSyncId}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}


      {/* =========================================================================
          REFINED NOTIFICATION CENTER
      ========================================================================= */}
      <TechnicianNotificationCenter
        open={showNotificationsDrawer}
        onClose={() => setShowNotificationsDrawer(false)}
        notifications={notifications as TechnicianNotificationItem[]}
        isOnline={isOnline}
        currentLang={currentLang}
        onMarkRead={handleMarkNotificationRead}
        onPushGranted={() => triggerToast('Task alerts enabled')}
        onSelectNotification={(notif) => {
          if (notif.linkUrl?.includes('messages')) {
            setShowNotificationsDrawer(false);
            router.push('/technician/messages');
            return;
          }
          if (notif.linkUrl?.includes('tasks') || notif.title?.toLowerCase().includes('task')) {
            setShowNotificationsDrawer(false);
            setActiveTab('SITES');
          }
        }}
      />

      {/* =========================================================================
          SUPPORT & FAQ SHEET (Item 6: Real answers + mailto:vigilamc@gmail.com)
      ========================================================================= */}
      {showSupportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-[#FED7AA] rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 max-h-[90vh] flex flex-col shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#FED7AA] pb-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-purple-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">{t.faqTitle || 'Support & FAQ'}</h3>
                  <p className="text-[10px] text-slate-500">{t.faqSubtitle || 'Field troubleshooting & answers'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSupportModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* FAQ Accordion List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
              {[
                { q: t.faqQ1 || 'How does offline mode work?', a: t.faqA1 || 'All inspections and stamped photos are saved securely on your device. When your internet reconnects, they sync to the dashboard automatically.' },
                { q: t.faqQ2 || 'Why do photos require GPS stamps?', a: t.faqA2 || 'Auditors and building safety laws require timestamp and geo-location proof for verified AMC equipment inspection.' },
                { q: t.faqQ3 || 'What should I do if sync is pending?', a: 'Saved records and photos upload automatically in the background as soon as signal returns. No manual sync is needed.' },
                { q: t.faqQ4 || 'How do I change the app language?', a: t.faqA4 || 'Tap the navigation menu or the globe icon in the top header. You can pick between English and 9 Indian languages anytime.' },
                { q: t.faqQ5 || 'What is my security PIN used for?', a: t.faqA5 || 'Your 6-digit PIN is provided by your agency administrator for secure account identity verification and account management.' },
                { q: t.faqQ6 || 'Can I dictate inspection remarks by voice?', a: t.faqA6 || 'Yes! Tap the microphone icon beside Remarks during any inspection to speak in Hindi or your preferred language.' },
              ].map((faq, idx) => (
                <div key={idx} className="border border-[#FED7AA]/60 rounded-xl bg-[#FFF8F2]/60 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setActiveFaqIndex(activeFaqIndex === idx ? null : idx)}
                    className="w-full p-3 text-left font-bold text-slate-800 flex items-center justify-between gap-2 hover:bg-[#FFF0E6] transition-colors"
                  >
                    <span>{faq.q}</span>
                    {activeFaqIndex === idx ? (
                      <ChevronUp className="w-4 h-4 text-[#EA580C] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>
                  {activeFaqIndex === idx && (
                    <div className="px-3 pb-3 text-[11px] text-slate-600 leading-relaxed border-t border-[#FED7AA]/40 pt-2 bg-white">
                      {faq.a}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Contact Support Section */}
            <div className="pt-2 border-t border-[#FED7AA] space-y-2.5">
              <a
                href="/help?from=technician#technician"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFF8F2] hover:bg-[#FFF0E6] border border-[#FED7AA] text-[#9A3412] font-bold text-xs flex items-center justify-between gap-2 transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
                  <span>Open Full Help &amp; Settings Guide</span>
                </span>
                <ArrowRight className="w-4 h-4 text-[#C2410C] shrink-0" aria-hidden="true" />
              </a>

              <p className="text-[11px] font-bold text-slate-700">{t.contactSupport || 'Need Direct Assistance?'}</p>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="mailto:vigilamc@gmail.com?subject=Technician%20Support%20Request"
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                >
                  <Mail className="w-4 h-4" />
                  <span>Email Support</span>
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyToClipboard('vigilamc@gmail.com');
                    if (ok) {
                      triggerToast(t.emailCopiedToast || 'Email copied: vigilamc@gmail.com');
                    }
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-200 transition-colors"
                >
                  <Copy className="w-4 h-4" />
                  <span>{t.copyEmail || 'Copy Email'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          PROGRESS MODAL (Item 6: Real Field Metrics)
      ========================================================================= */}
      {showProgressModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-[#FED7AA] rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 max-h-[85vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#FED7AA] pb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">{t.progressTitle || "Today's Field Progress"}</h3>
                  <p className="text-[10px] text-slate-500">Live operational snapshot</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowProgressModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                <span className="text-xs font-bold text-emerald-800 uppercase block">{t.todayCompleted || 'Inspections Done'}</span>
                <span className="text-2xl font-black text-emerald-950 block mt-1">
                  {historyList.filter((h) => {
                    const d = safeParseDate(h.date);
                    return d ? d.toDateString() === new Date().toDateString() : false;
                  }).length}
                </span>
                <span className="text-xs text-emerald-700">Today</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                <span className="text-xs font-bold text-amber-800 uppercase block">{t.scheduledToday || 'Scheduled Tasks'}</span>
                <span className="text-2xl font-black text-amber-950 block mt-1">
                  {taskList.filter((t) => t.status !== 'COMPLETED').length}
                </span>
                <span className="text-xs text-amber-700">Remaining</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
                <span className="text-xs font-bold text-[#44403C] uppercase block">{t.passRate || 'Pass Rate'}</span>
                <span className="text-2xl font-black text-[#1C1917] block mt-1">
                  {(() => {
                    const todayInsp = historyList.filter((h) => {
                      const d = safeParseDate(h.date);
                      return d ? d.toDateString() === new Date().toDateString() : false;
                    });
                    if (todayInsp.length === 0) return '100%';
                    const passed = todayInsp.filter((h) => h.result === 'PASSED').length;
                    return Math.round((passed / todayInsp.length) * 100) + '%';
                  })()}
                </span>
                <span className="text-xs text-[#57534E]">Inspection health</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-orange-50 border border-orange-200">
                <span className="text-xs font-bold text-[#9A3412] uppercase block">{t.pendingOutbox || 'Outbox Queue'}</span>
                <span className="text-2xl font-black text-[#9A3412] block mt-1">
                  {pendingSyncCount + pendingPhotoCount}
                </span>
                <span className="text-xs text-[#9A3412] font-semibold">
                  {failedPhotoCount > 0
                    ? photoT.uploadFailedRetry
                    : pendingPhotoCount > 0
                    ? pendingPhotoCount === 1
                      ? photoT.photoPendingSingle
                      : formatPhotoTemplate(photoT.photosPending, pendingPhotoCount)
                    : pendingSyncCount === 0
                    ? t.syncAllSynced
                    : t.syncWaiting.replace('{n}', String(pendingSyncCount))}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-[#FED7AA] flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowProgressModal(false);
                  setActiveTab('SITES');
                }}
                className="flex-1 min-h-[44px] py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-sm flex items-center justify-center"
              >
                Open My Sites
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowProgressModal(false);
                  setActiveTab('HISTORY');
                }}
                className="flex-1 min-h-[44px] py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-[#1C1917] font-bold text-sm flex items-center justify-center border border-stone-200"
              >
                View History
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          SETTINGS SHEET (Item 6: Real Field Settings)
      ========================================================================= */}
      {showSettingsSheet && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-[#FED7AA] rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#FED7AA] pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-slate-700" />
                <h3 className="text-base font-bold text-slate-900">{t.settingsTitle || 'Field Settings'}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsSheet(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setShowSettingsSheet(false);
                  setShowLanguageSheet(true);
                }}
                className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 hover:border-[#FED7AA] flex items-center justify-between text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-[#EA580C]" />
                  <span>Language</span>
                </div>
                <span className="text-slate-500 font-mono text-[11px]">
                  {SUPPORTED_LANGUAGES.find((l) => l.code === currentLang)?.nativeName || 'English'} ›
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  requestLiveLocation();
                }}
                className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 hover:border-[#FED7AA] flex items-center justify-between text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Crosshair className="w-4 h-4 text-emerald-600" />
                  <span>{t.gpsRecalibrate || 'Recalibrate GPS'}</span>
                </div>
                <span className="text-slate-500 font-mono text-[11px]">
                  {gpsStatus === 'LOCKED' ? '±8m' : gpsStatus} ›
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSettingsSheet(false);
                  setShowSyncDiagnostics(true);
                }}
                className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 hover:border-[#FED7AA] flex items-center justify-between text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Activity className="w-4 h-4 text-[#EA580C]" />
                  <span>Offline Outbox & Diagnostics</span>
                </div>
                <span className="text-slate-500 font-mono text-[11px]">
                  {pendingSyncCount} queued ›
                </span>
              </button>

              {typeof window !== 'undefined' && 'Notification' in window && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const perm = await Notification.requestPermission();
                      if (perm === 'granted') {
                        triggerToast('Push notifications enabled!');
                      } else {
                        triggerToast('Notifications: ' + perm);
                      }
                    } catch {
                      triggerToast('Could not request notification permission');
                    }
                  }}
                  className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 hover:border-[#FED7AA] flex items-center justify-between text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <Bell className="w-4 h-4 text-[#EA580C]" />
                    <span>Push Notifications</span>
                  </div>
                  <span className="text-slate-500 font-mono text-[11px] capitalize">
                    {Notification.permission} ›
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  await loadDashboardData();
                }}
                className="w-full min-h-[48px] p-3 rounded-xl border border-slate-200 hover:border-[#FED7AA] flex items-center justify-between text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <RefreshCw className="w-4 h-4 text-[#EA580C]" />
                  <span>{t.refreshData || 'Refresh App Data'}</span>
                </div>
                <span className="text-slate-500 text-[11px]">Refresh ›</span>
              </button>

              <a
                href="/help?from=technician#technician"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] p-3 rounded-xl bg-[#FFF8F2] border border-[#FED7AA] hover:bg-[#FFF0E6] flex items-center justify-between text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 text-[#9A3412]">
                  <BookOpen className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
                  <span>How Technician Settings Work &amp; Troubleshooting</span>
                </div>
                <ArrowRight className="w-4 h-4 text-[#C2410C] shrink-0" aria-hidden="true" />
              </a>
            </div>

            <div className="pt-2 border-t border-slate-100 text-center">
              <span className="text-[10px] text-slate-400 font-mono">
                VigilAMC Field v1.0.6 (Build 7) • Play Release
              </span>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: LANGUAGE BOTTOM SHEET PICKER (Feature D)
      ========================================================================= */}
      {showLanguageSheet && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-[#FED7AA] rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#FED7AA] pb-3">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-[#C2410C]" />
                <h3 className="text-base font-bold text-slate-900">{t.chooseLanguage}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLanguageSheet(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto">
              {SUPPORTED_LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleSelectLanguage(lang.code)}
                  className={`min-h-[52px] p-3 rounded-2xl text-left border flex flex-col justify-center transition-all ${
                    currentLang === lang.code
                      ? 'bg-[#FFF0E6] border-[#C2410C] shadow-xs ring-2 ring-[#C2410C]/20'
                      : 'bg-white border-slate-200 hover:border-[#FED7AA]'
                  }`}
                >
                  <span className="text-sm font-bold text-slate-900">{lang.nativeName}</span>
                  <span className="text-[10px] text-slate-500 font-medium">{lang.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
