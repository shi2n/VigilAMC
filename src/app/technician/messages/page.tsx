'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Building2,
  Lock,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { TechnicianBottomNav } from '@/components/technician/SiteCardsAndDetail';
import { TechnicianHeader } from '@/components/technician/TechnicianHeader';
import {
  TechnicianNotificationCenter,
  TechnicianNotificationItem,
} from '@/components/technician/TechnicianNotificationCenter';
import {
  onBackgroundSyncComplete,
  requestBackgroundSync,
  subscribeSyncEngine,
} from '@/lib/offline/autoSyncEngine';
import type { SupportedLanguage } from '@/lib/i18n/technician';
import { createClient } from '@/lib/supabase/client';
import {
  formatMsgTemplate,
  getMessagingContactsDictionary,
  getMessagingDictionary,
  getMessagingSoundDictionary,
} from '@/lib/i18n/messaging';
import { subscribeToTechnicianThread } from '@/lib/messagingRealtime';
import { onMessageReceived } from '@/lib/messagingHooks';
import {
  ensureMessageSoundHookRegistered,
  isMessageSoundEnabled,
  setMessageSoundEnabled,
} from '@/lib/messagingSound';
import {
  drainOutbox,
  enqueueOutboxItem,
  getLocalCache,
  getOutboxCount,
  getPendingMessageOutboxItems,
  resetOutboxItemForRetry,
  setLocalCache,
} from '@/lib/offline/techOutbox';
import {
  ChatBubble,
  ChatEmptyIllustration,
  ChatMessageItem,
  ChatSkeleton,
  CompressedChatPhoto,
  PaperPlaneIcon,
  PaperclipIcon,
  compressChatPhotoToJpeg,
  formatDateDivider,
  formatTimeShort,
  getInitials,
  getLocalDayKey,
  uploadChatPhotoViaSignedUrl,
} from '@/components/messaging/ChatPrimitives';

const CONTACTS_CACHE_KEY = 'vigil_tech_chat_contacts_v1';
const threadCacheKey = (dmKey: string) => `vigil_tech_chat_thread_${dmKey}`;

interface TechContactItem {
  kind: 'OFFICE' | 'TECHNICIAN';
  target: string; // 'office' | 'technician:<id>'
  dmKey: string;
  id: string; // 'office' | '<techId>'
  name: string;
  employeeId: string | null;
  pinned: boolean;
  unreadCount: number;
  lastMessage: {
    id: string;
    senderRole: 'AGENCY' | 'TECHNICIAN';
    senderId: string;
    body: string | null;
    attachmentKind: 'IMAGE' | null;
    readAt: string | null;
    createdAt: string;
  } | null;
}

function getTechAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const token = localStorage.getItem('vigil_tech_token');
    if (token) return { Authorization: `Bearer ${token}` };
  } catch {}
  return {};
}

function readDmKeyFromLocation(): string {
  if (typeof window === 'undefined') return '';
  try {
    const sp = new URLSearchParams(window.location.search);
    return (sp.get('dmKey') || '').trim();
  } catch {
    return '';
  }
}

export default function TechnicianMessagesPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [currentLang, setCurrentLang] = useState<string>('en');
  const msgT = useMemo(() => getMessagingDictionary(currentLang), [currentLang]);
  const soundT = useMemo(() => getMessagingSoundDictionary(currentLang), [currentLang]);
  const contactT = useMemo(() => getMessagingContactsDictionary(currentLang), [currentLang]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const [agencyName, setAgencyName] = useState<string>('');
  const [technicianId, setTechnicianId] = useState<string>('');
  const [peerChatEnabled, setPeerChatEnabled] = useState<boolean>(false);
  const [contacts, setContacts] = useState<TechContactItem[]>([]);
  const [contactsLoading, setContactsLoading] = useState<boolean>(true);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [messagingLockedInfo, setMessagingLockedInfo] = useState<{
    code: string;
    message: string;
    planName?: string;
    effectiveStatus?: string;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pendingSyncTotal, setPendingSyncTotal] = useState<number>(0);
  const [failedSyncTotal, setFailedSyncTotal] = useState<number>(0);
  const [isSyncingNow, setIsSyncingNow] = useState<boolean>(false);
  const [notifications, setNotifications] = useState<TechnicianNotificationItem[]>([]);
  const [showNotificationsCenter, setShowNotificationsCenter] = useState<boolean>(false);

  const [activeDmKey, setActiveDmKey] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [queuedMessages, setQueuedMessages] = useState<ChatMessageItem[]>([]);
  const [threadLoading, setThreadLoading] = useState<boolean>(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(false);

  const [composerText, setComposerText] = useState<string>('');
  const [pendingPhoto, setPendingPhoto] = useState<CompressedChatPhoto | null>(null);
  const [offlinePhotoNotice, setOfflinePhotoNotice] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lightbox, setLightbox] = useState<{ url: string; caption?: string | null } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const activeDmKeyRef = useRef<string | null>(null);
  const contactsRef = useRef<TechContactItem[]>([]);

  useEffect(() => {
    activeDmKeyRef.current = activeDmKey;
  }, [activeDmKey]);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);

  const activeContact = useMemo(
    () => (activeDmKey ? contacts.find((c) => c.dmKey === activeDmKey) || null : null),
    [contacts, activeDmKey]
  );

  // Initialize language, sound hook, online state
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    ensureMessageSoundHookRegistered();
    setSoundEnabled(isMessageSoundEnabled('TECHNICIAN'));
    try {
      const savedLang = localStorage.getItem('vigil_preferred_lang');
      if (savedLang) setCurrentLang(savedLang);
    } catch {}
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
  }, []);

  const refreshQueuedFromOutbox = useCallback(async (techId?: string, dmKey?: string | null) => {
    if (!dmKey) {
      setQueuedMessages([]);
      return;
    }
    const pending = await getPendingMessageOutboxItems(techId, dmKey);
    const mapped: ChatMessageItem[] = pending.map((item) => ({
      id: `local-${item.clientSyncId}`,
      clientMsgId: item.clientSyncId,
      technicianId: item.technicianId || techId || '',
      senderRole: 'TECHNICIAN',
      senderId: techId || item.technicianId || '',
      dmKey,
      body: item.payload?.body ?? null,
      attachmentUrl: null,
      attachmentSignedUrl: null,
      attachmentKind: null,
      readAt: null,
      createdAt: new Date(item.createdAt).toISOString(),
      localStatus: item.status === 'FAILED' ? 'FAILED' : 'QUEUED',
      localError: item.lastError,
    }));
    setQueuedMessages(mapped);
  }, []);

  const markRead = useCallback(async (dmKey: string) => {
    if (!dmKey || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      await fetch('/api/messages/read', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getTechAuthHeaders(),
        },
        body: JSON.stringify({ dmKey }),
      });
      setContacts((prev) =>
        prev.map((c) => (c.dmKey === dmKey ? { ...c, unreadCount: 0 } : c))
      );
    } catch {
      // Non-fatal
    }
  }, []);

  const loadContacts = useCallback(
    async (silent = false) => {
      if (!silent) {
        setContactsLoading(true);
        setContactsError(null);
      }

      if (!silent) {
        const cached = await getLocalCache<{
          agencyName?: string;
          technicianId?: string;
          peerChatEnabled?: boolean;
          contacts?: TechContactItem[];
        }>(CONTACTS_CACHE_KEY);
        if (cached?.data) {
          if (cached.data.agencyName) setAgencyName(cached.data.agencyName);
          if (cached.data.technicianId) setTechnicianId(cached.data.technicianId);
          const cachedPeerAllowed = Boolean(cached.data.peerChatEnabled);
          setPeerChatEnabled(cachedPeerAllowed);
          if (Array.isArray(cached.data.contacts)) {
            setContacts(
              cachedPeerAllowed
                ? cached.data.contacts
                : cached.data.contacts.filter((c) => c.kind === 'OFFICE')
            );
          }
        }
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setContactsLoading(false);
        return;
      }

      try {
        const res = await fetch('/api/messages/contacts', {
          credentials: 'include',
          cache: 'no-store',
          headers: getTechAuthHeaders(),
        });
        if (res.status === 401) {
          router.replace('/technician');
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (res.status === 403) {
          setMessagingLockedInfo({
            code: json?.code || 'PLAN_FEATURE_LOCKED',
            message:
              json?.error ||
              'In-App Messaging requires an active Pro or Max plan. Please contact your agency administrator.',
            planName: json?.planName,
            effectiveStatus: json?.effectiveStatus,
          });
          setContacts([]);
          setContactsError(null);
          return;
        }
        if (!res.ok) {
          throw new Error(json?.error || msgT.loadFailed);
        }
        setMessagingLockedInfo(null);

        const resolvedOrg = json.organizationName || '';
        const resolvedTechId = json.technicianId || '';
        const resolvedPeerEnabled = Boolean(json.peerChatEnabled);
        const rawList: TechContactItem[] = Array.isArray(json.contacts) ? json.contacts : [];
        const list = resolvedPeerEnabled
          ? rawList
          : rawList.filter((c) => c.kind === 'OFFICE');

        if (resolvedOrg) setAgencyName(resolvedOrg);
        if (resolvedTechId) setTechnicianId(resolvedTechId);
        setPeerChatEnabled(resolvedPeerEnabled);
        setContacts(list);
        setContactsError(null);

        await setLocalCache(CONTACTS_CACHE_KEY, {
          agencyName: resolvedOrg,
          technicianId: resolvedTechId,
          peerChatEnabled: resolvedPeerEnabled,
          contacts: list,
        }).catch(() => null);

        // Refresh pending outbox count for the global status bar
        getOutboxCount()
          .then((counts) => setPendingSyncTotal((counts?.pending || 0) + (counts?.failed || 0)))
          .catch(() => null);

        // Deep-link support (?dmKey=...) or desktop auto-select Office
        const urlDmKey = readDmKeyFromLocation();
        if (urlDmKey && list.some((c) => c.dmKey === urlDmKey)) {
          setActiveDmKey((prev) => prev || urlDmKey);
        } else if (
          typeof window !== 'undefined' &&
          window.innerWidth >= 768 &&
          list.length > 0
        ) {
          setActiveDmKey((prev) => prev || list[0].dmKey);
        }
      } catch (err: any) {
        const message = err?.message || msgT.loadFailed;
        setContactsError(message);
        if (!silent) toast.error(message);
      } finally {
        setContactsLoading(false);
      }
    },
    [router, msgT.loadFailed]
  );

  const loadThread = useCallback(
    async (dmKey: string, cursor?: string | null, silent = false) => {
      if (!dmKey) return;
      if (!cursor && !silent) {
        setThreadLoading(true);
        setThreadError(null);
      }

      if (!cursor && !silent) {
        const cached = await getLocalCache<{ messages?: ChatMessageItem[] }>(
          threadCacheKey(dmKey)
        );
        if (cached?.data && Array.isArray(cached.data.messages)) {
          setMessages(cached.data.messages);
        } else {
          setMessages([]);
        }
        await refreshQueuedFromOutbox(technicianId || undefined, dmKey);
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setThreadLoading(false);
        return;
      }

      try {
        const params = new URLSearchParams({ dmKey, limit: '50' });
        if (cursor) params.set('cursor', cursor);

        const res = await fetch(`/api/messages?${params.toString()}`, {
          credentials: 'include',
          cache: 'no-store',
          headers: getTechAuthHeaders(),
        });
        if (res.status === 401) {
          router.replace('/technician');
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (res.status === 403) {
          setMessagingLockedInfo({
            code: json?.code || 'PLAN_FEATURE_LOCKED',
            message:
              json?.error ||
              'In-App Messaging requires an active Pro or Max plan. Please contact your agency administrator.',
            planName: json?.planName,
            effectiveStatus: json?.effectiveStatus,
          });
          setContacts([]);
          setContactsError(null);
          return;
        }
        if (!res.ok) {
          throw new Error(json?.error || msgT.loadFailed);
        }
        setMessagingLockedInfo(null);

        const incoming: ChatMessageItem[] = Array.isArray(json.messages) ? json.messages : [];
        if (cursor) {
          setMessages((prev) => [...incoming, ...prev]);
        } else {
          setMessages(incoming);
          await setLocalCache(threadCacheKey(dmKey), { messages: incoming }).catch(() => null);
          setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'auto' }), 30);
        }
        setNextCursor(json.nextCursor || null);
        setHasMore(Boolean(json.hasMore));
        setThreadError(null);

        await markRead(dmKey);
        await refreshQueuedFromOutbox(technicianId || undefined, dmKey);
      } catch (err: any) {
        const message = err?.message || msgT.loadFailed;
        setThreadError(message);
        if (!silent) toast.error(message);
      } finally {
        setThreadLoading(false);
      }
    },
    [technicianId, router, markRead, refreshQueuedFromOutbox, msgT.loadFailed]
  );

  // Initial contacts load
  useEffect(() => {
    loadContacts(false);
  }, [loadContacts]);

  // Load thread whenever activeDmKey changes
  useEffect(() => {
    if (!activeDmKey) {
      setMessages([]);
      setQueuedMessages([]);
      setNextCursor(null);
      setHasMore(false);
      return;
    }
    loadThread(activeDmKey, null, false);
  }, [activeDmKey, loadThread]);

  // Subscribe to singleton AutoSyncEngine + refresh active chat thread on automatic background sync
  useEffect(() => {
    const unsubState = subscribeSyncEngine((snap) => {
      setIsOnline(snap.isOnline);
      setIsSyncingNow(snap.isSyncing);
      setPendingSyncTotal(snap.totalPending);
      setFailedSyncTotal(snap.failedRecords + snap.failedPhotos);
      if (snap.isOnline) {
        setOfflinePhotoNotice(false);
      }
    });

    const unsubComplete = onBackgroundSyncComplete(async (res) => {
      const currentDm = activeDmKeyRef.current;
      await refreshQueuedFromOutbox(technicianId || undefined, currentDm);
      if (res.syncedCount > 0) {
        await loadContacts(true);
        if (currentDm) {
          await loadThread(currentDm, null, true);
        }
      }
    });

    const handleOutboxSynced = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as {
        clientMsgId?: string;
        message?: ChatMessageItem;
      };
      if (!detail?.clientMsgId) return;
      setQueuedMessages((prev) => prev.filter((m) => m.clientMsgId !== detail.clientMsgId));
      if (detail.message) {
        const syncedMsg = detail.message;
        const msgDmKey = syncedMsg.dmKey || (technicianId ? `office__${technicianId}` : '');
        if (msgDmKey === activeDmKeyRef.current) {
          setMessages((prev) => {
            if (
              prev.some(
                (m) => m.id === syncedMsg.id || m.clientMsgId === syncedMsg.clientMsgId
              )
            ) {
              return prev;
            }
            return [...prev, syncedMsg];
          });
        }
        loadContacts(true);
      }
    };

    window.addEventListener('vigil:message-outbox-synced', handleOutboxSynced);

    return () => {
      unsubState();
      unsubComplete();
      window.removeEventListener('vigil:message-outbox-synced', handleOutboxSynced);
    };
  }, [technicianId, refreshQueuedFromOutbox, loadContacts, loadThread]);

  // Realtime subscription on technician channel (receives Office + Tech<->Tech DMs)
  useEffect(() => {
    if (!technicianId) return;
    const handle = subscribeToTechnicianThread({
      supabase,
      technicianId,
      onInsert: (row) => {
        const rowDmKey = row.dm_key || `office__${row.technician_id}`;
        const isOwn = row.sender_id === technicianId;
        const isCurrentThread = activeDmKeyRef.current === rowDmKey;

        const matchingContact = contactsRef.current.find((c) => c.dmKey === rowDmKey);
        const senderName =
          row.sender_name ||
          matchingContact?.name ||
          (row.sender_role === 'AGENCY' ? agencyName || msgT.agencyOffice : contactT.colleagueLabel);

        // Update contact preview & unread count immediately
        setContacts((prev) => {
          const updated = prev.map((c) => {
            if (c.dmKey !== rowDmKey) return c;
            return {
              ...c,
              unreadCount: !isOwn && !isCurrentThread ? c.unreadCount + 1 : c.unreadCount,
              lastMessage: {
                id: row.id,
                senderRole: row.sender_role,
                senderId: row.sender_id,
                body: row.body,
                attachmentKind: row.attachment_kind,
                readAt: row.read_at,
                createdAt: row.created_at,
              },
            };
          });
          // Keep Office pinned first, sort peers by latest message desc
          const pinned = updated.filter((c) => c.pinned);
          const peers = updated
            .filter((c) => !c.pinned)
            .sort((a, b) => {
              const aT = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
              const bT = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
              if (bT !== aT) return bT - aT;
              return a.name.localeCompare(b.name);
            });
          return [...pinned, ...peers];
        });

        if (!isOwn) {
          const preview = (row.body || msgT.photoLabel).slice(0, 80);
          onMessageReceived({
            surface: 'TECHNICIAN',
            messageId: row.id,
            technicianId: row.technician_id,
            senderRole: row.sender_role,
            senderId: row.sender_id,
            dmKey: rowDmKey,
            isOwn: false,
            senderName,
            preview,
            hasImage: row.attachment_kind === 'IMAGE',
            createdAt: row.created_at,
          });

          if (isCurrentThread) {
            markRead(rowDmKey);
          } else {
            toast(formatMsgTemplate(msgT.newMessageFrom, { name: senderName }), {
              description: preview,
              action: {
                label: msgT.openChat,
                onClick: () => setActiveDmKey(rowDmKey),
              },
            });
          }
        }

        if (isCurrentThread) {
          if (row.attachment_kind === 'IMAGE') {
            loadThread(rowDmKey, null, true);
            return;
          }

          setMessages((prev) => {
            if (prev.some((m) => m.id === row.id || m.clientMsgId === row.client_msg_id)) {
              return prev;
            }
            return [
              ...prev,
              {
                id: row.id,
                clientMsgId: row.client_msg_id,
                organizationId: row.organization_id,
                technicianId: row.technician_id,
                senderRole: row.sender_role,
                senderId: row.sender_id,
                recipientRole: row.recipient_role,
                recipientId: row.recipient_id ?? null,
                dmKey: rowDmKey,
                body: row.body,
                attachmentUrl: row.attachment_url,
                attachmentSignedUrl: null,
                attachmentKind: row.attachment_kind,
                readAt: row.read_at,
                createdAt: row.created_at,
              },
            ];
          });
          setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
        }
      },
      onUpdate: (row) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === row.id || (row.client_msg_id && m.clientMsgId === row.client_msg_id)
              ? { ...m, readAt: row.read_at }
              : m
          )
        );
      },
      onPollFallback: () => {
        loadContacts(true);
        if (activeDmKeyRef.current) {
          loadThread(activeDmKeyRef.current, null, true);
        }
      },
    });

    return () => {
      handle.unsubscribe().catch(() => null);
    };
  }, [
    technicianId,
    supabase,
    agencyName,
    msgT.agencyOffice,
    msgT.photoLabel,
    msgT.newMessageFrom,
    msgT.openChat,
    contactT.colleagueLabel,
    markRead,
    loadContacts,
    loadThread,
  ]);

  const handleSelectContact = (contact: TechContactItem) => {
    setActiveDmKey(contact.dmKey);
    setComposerText('');
    if (pendingPhoto?.previewUrl) URL.revokeObjectURL(pendingPhoto.previewUrl);
    setPendingPhoto(null);
    setOfflinePhotoNotice(false);
    // Keep URL clean / shareable for back navigation
    if (typeof window !== 'undefined') {
      const nextUrl = `/technician/messages?dmKey=${encodeURIComponent(contact.dmKey)}`;
      window.history.replaceState(null, '', nextUrl);
    }
  };

  const handleBackToContacts = () => {
    setActiveDmKey(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/technician/messages');
    }
  };

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isOnline) {
      setOfflinePhotoNotice(true);
      toast.info(msgT.offlinePhotoHint);
      return;
    }
    try {
      const compressed = await compressChatPhotoToJpeg(file);
      if (pendingPhoto?.previewUrl) URL.revokeObjectURL(pendingPhoto.previewUrl);
      setPendingPhoto(compressed);
      setOfflinePhotoNotice(false);
    } catch (err: any) {
      if (err?.message === 'PHOTO_TOO_LARGE') {
        toast.error(msgT.photoTooLarge);
      } else {
        toast.error(err?.message || msgT.sendFailed);
      }
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (sending || !activeContact) return;
    const trimmed = composerText.trim();
    if (!trimmed && !pendingPhoto) return;

    // Photos are strictly online-only
    if (pendingPhoto && !isOnline) {
      setOfflinePhotoNotice(true);
      toast.info(msgT.offlinePhotoHint);
      return;
    }

    const clientMsgId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const dmKey = activeContact.dmKey;
    const target = activeContact.target;
    const recipientId = activeContact.kind === 'TECHNICIAN' ? activeContact.id : undefined;

    // OFFLINE-FIRST TEXT PATH -> persist to IndexedDB outbox first, then sync automatically in background
    if (trimmed && !pendingPhoto) {
      setComposerText('');
      try {
        await enqueueOutboxItem({
          clientSyncId: clientMsgId,
          actionType: 'SEND_MESSAGE',
          payload: {
            target,
            dmKey,
            recipientId,
            technicianId: technicianId || undefined,
            body: trimmed,
          },
          createdAt: Date.now(),
          attempts: 0,
          status: 'PENDING',
          technicianId: technicianId || undefined,
        });
        await refreshQueuedFromOutbox(technicianId || undefined, dmKey);
        setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
        if (navigator.onLine) {
          requestBackgroundSync({ force: false, debounceMs: 50 });
        }
      } catch (err: any) {
        setComposerText(trimmed);
        toast.error(err?.message || msgT.sendFailed);
      }
      return;
    }

    setSending(true);
    const photoToSend = pendingPhoto;
    const textToSend = trimmed;
    setComposerText('');
    setPendingPhoto(null);

    try {
      const headers = getTechAuthHeaders();
      let imageRef: string | null = null;

      if (photoToSend) {
        const uploaded = await uploadChatPhotoViaSignedUrl({
          compressed: photoToSend,
          technicianId: technicianId || undefined,
          authHeaders: headers,
        });
        imageRef = uploaded.path;
      }

      const res = await fetch('/api/messages', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          target,
          dmKey,
          recipientId,
          technicianId: technicianId || undefined,
          body: textToSend || null,
          imageRef,
          clientMsgId,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || msgT.sendFailed);
      }

      if (photoToSend?.previewUrl) {
        URL.revokeObjectURL(photoToSend.previewUrl);
      }

      if (json.message) {
        const sentMsg: ChatMessageItem = json.message;
        setMessages((prev) => {
          if (
            prev.some(
              (m) => m.id === sentMsg.id || m.clientMsgId === sentMsg.clientMsgId
            )
          ) {
            return prev;
          }
          return [...prev, sentMsg];
        });
        setContacts((prev) =>
          prev.map((c) =>
            c.dmKey === dmKey
              ? {
                  ...c,
                  lastMessage: {
                    id: sentMsg.id,
                    senderRole: sentMsg.senderRole,
                    senderId: sentMsg.senderId,
                    body: sentMsg.body,
                    attachmentKind: sentMsg.attachmentKind,
                    readAt: sentMsg.readAt,
                    createdAt: sentMsg.createdAt,
                  },
                }
              : c
          )
        );
        setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
      }
    } catch (err: any) {
      if (!photoToSend && (err?.name === 'TypeError' || !navigator.onLine)) {
        await enqueueOutboxItem({
          clientSyncId: clientMsgId,
          actionType: 'SEND_MESSAGE',
          payload: {
            target,
            dmKey,
            recipientId,
            technicianId: technicianId || undefined,
            body: textToSend,
          },
          createdAt: new Date(nowIso).getTime(),
          attempts: 0,
          status: 'PENDING',
          technicianId: technicianId || undefined,
        }).catch(() => null);
        await refreshQueuedFromOutbox(technicianId || undefined, dmKey);
      } else {
        setComposerText(textToSend);
        if (photoToSend) setPendingPhoto(photoToSend);
        toast.error(err?.message || msgT.sendFailed);
      }
    } finally {
      setSending(false);
    }
  };

  const handleRetryQueued = async (msg: ChatMessageItem) => {
    await resetOutboxItemForRetry(msg.clientMsgId);
    await drainOutbox({ force: true, targetSyncId: msg.clientMsgId }).catch(() => null);
    await refreshQueuedFromOutbox(technicianId || undefined, activeDmKey);
  };

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.employeeId && c.employeeId.toLowerCase().includes(q)) ||
        (c.kind === 'OFFICE' &&
          (contactT.officeLabel.toLowerCase().includes(q) || 'office agency'.includes(q)))
    );
  }, [contacts, searchQuery, contactT.officeLabel]);

  const combinedMessages = useMemo(() => {
    const serverIds = new Set(messages.map((m) => m.clientMsgId));
    const uniqueQueued = queuedMessages.filter((q) => !serverIds.has(q.clientMsgId));
    return [...messages, ...uniqueQueued].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [messages, queuedMessages]);

  const totalUnreadMessages = useMemo(
    () => contacts.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [contacts]
  );

  // Load cached + live notifications for the shared Notification Center
  useEffect(() => {
    let active = true;
    getLocalCache<TechnicianNotificationItem[]>('technician_notifications_v2')
      .then((cached) => {
        if (active && Array.isArray(cached?.data)) {
          setNotifications(cached.data);
        }
      })
      .catch(() => null);

    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    fetch('/api/technician/notifications', {
      credentials: 'include',
      cache: 'no-store',
      headers: getTechAuthHeaders(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data?.notifications)
          ? data.notifications.map((n: any) => ({
              ...n,
              isRead: n.read ?? n.isRead ?? false,
            }))
          : [];
        setNotifications(list);
        void setLocalCache('technician_notifications_v2', list).catch(() => {});
      })
      .catch(() => null);

    return () => {
      active = false;
    };
  }, []);

  const handleMarkNotificationRead = useCallback(
    async (id?: string) => {
      const prevNotifs = notifications;
      const nextNotifs = id
        ? prevNotifs.map((n) => (n.id === id ? { ...n, isRead: true } : n))
        : prevNotifs.map((n) => ({ ...n, isRead: true }));
      setNotifications(nextNotifs);
      await setLocalCache('technician_notifications_v2', nextNotifs).catch(() => {});

      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const res = await fetch('/api/technician/notifications', {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...getTechAuthHeaders(),
          },
          body: JSON.stringify(id ? { id } : { markAllRead: true, markAll: true }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setNotifications(prevNotifs);
          await setLocalCache('technician_notifications_v2', prevNotifs).catch(() => {});
          toast.error(errData.error || 'Could not update notification status');
        }
      } catch (err: any) {
        setNotifications(prevNotifs);
        await setLocalCache('technician_notifications_v2', prevNotifs).catch(() => {});
        toast.error(err?.message || 'Could not update notification status');
      }
    },
    [notifications]
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  return (
    <div className="h-[100dvh] w-full bg-[#FDF2EB] text-[#1F1916] flex flex-col overflow-x-clip">
      <div className="max-w-3xl w-full mx-auto flex-1 min-h-0 flex flex-col pb-[76px] md:border-x md:border-[#E8D5C8] bg-[#FDF2EB]">
        {/* GLOBAL TOP HEADER (Redesigned: Brand Logo, Auto-Sync Pill, Notification Center — No Manual Sync Button) */}
        <TechnicianHeader
          agencyName={agencyName}
          syncStatus={{
            isOnline,
            isSyncing: isSyncingNow,
            pendingCount: pendingSyncTotal,
            failedCount: failedSyncTotal,
          }}
          unreadNotificationsCount={unreadNotificationsCount}
          onOpenNotifications={() => setShowNotificationsCenter(true)}
        />

        {/* MESSAGES WORKSPACE */}
        <div className="flex flex-1 min-h-0 w-full">
          {/* LEFT PANE: OFFICIAL AGENCY OFFICE (and peers ONLY if enabled by agency permissions) */}
          <aside
            data-testid="tech-contacts-pane"
            className={`${
              activeDmKey ? 'hidden md:flex' : 'flex'
            } flex-col w-full md:w-[300px] shrink-0 md:border-r md:border-[#E8D5C8] bg-[#FDF2EB] h-full`}
          >
            <div className="px-4 pt-5 pb-3 shrink-0">
              <h1
                data-testid="tech-messages-header-title"
                className="text-2xl font-bold text-[#1F1916]"
              >
                Messages
              </h1>
              <p className="text-base text-[#5C524B] mt-0.5">
                {peerChatEnabled ? 'Agency office and team' : 'Official agency office chat'}
              </p>
            </div>

            {/* Search Input (ONLY shown if agency enabled peer contacts) */}
            {peerChatEnabled && contacts.length > 1 && (
              <div className="px-4 pb-3 shrink-0">
                <div className="relative">
                  <Search
                    className="w-5 h-5 text-[#5C524B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    data-testid="tech-contacts-search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search chats..."
                    aria-label="Search chats"
                    className="w-full min-h-[48px] pl-12 pr-4 rounded-2xl border border-[#E8D5C8] bg-white text-base text-[#1F1916] placeholder:text-[#5C524B] focus-visible:outline-none focus-visible:border-[#D94E1F] focus-visible:ring-2 focus-visible:ring-[#D94E1F]/25"
                  />
                </div>
              </div>
            )}

            {/* Thread List */}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 space-y-3">
              {contactsLoading && contacts.length === 0 ? (
                <div className="space-y-3" aria-busy="true">
                  <div className="p-4 rounded-2xl bg-white border border-[#E8D5C8] flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-full bg-[#FDF2EB] shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-36 rounded bg-[#FDF2EB]" />
                      <div className="h-3.5 w-48 rounded bg-[#FDF2EB]" />
                    </div>
                  </div>
                </div>
              ) : messagingLockedInfo ? (
                <div
                  data-testid="tech-messages-plan-locked"
                  className="p-6 rounded-2xl bg-white border border-[#FED7AA] text-center space-y-4 shadow-xs"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#FFF0E6] border border-[#FED7AA] text-[#C2410C] mx-auto flex items-center justify-center">
                    <Lock className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-extrabold text-[#1F1916]">
                      {messagingLockedInfo.code === 'SUBSCRIPTION_INACTIVE'
                        ? 'Agency Subscription Inactive'
                        : 'In-App Messaging Requires Pro or Max'}
                    </h2>
                    <p className="text-sm text-[#5C524B] leading-relaxed">
                      {messagingLockedInfo.message}
                    </p>
                  </div>
                  <Link
                    href="/technician?tab=SITES"
                    className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D94E1F] hover:bg-[#B83E14] text-white text-sm font-bold transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Back to My Sites</span>
                  </Link>
                </div>
              ) : contactsError && contacts.length === 0 ? (
                <div className="p-6 rounded-2xl bg-white border border-[#E8D5C8] text-center space-y-3">
                  <p className="text-base font-bold text-[#DC2626]">{contactsError}</p>
                  <button
                    type="button"
                    onClick={() => loadContacts(false)}
                    className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D94E1F] text-white text-base font-bold"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                </div>
              ) : filteredContacts.length === 0 ? (
                <div className="p-6 rounded-2xl bg-white border border-[#E8D5C8] text-center text-base font-semibold text-[#5C524B]">
                  No chats found
                </div>
              ) : (
                filteredContacts.map((contact) => {
                  const isSelected = activeDmKey === contact.dmKey;
                  const previewText = contact.lastMessage
                    ? contact.lastMessage.body ||
                      (contact.lastMessage.attachmentKind === 'IMAGE'
                        ? 'Photo'
                        : 'Tap to open chat')
                    : 'Tap to message your agency office';

                  return (
                    <button
                      key={contact.dmKey}
                      type="button"
                      data-testid={
                        contact.kind === 'OFFICE'
                          ? 'contact-row-office'
                          : `contact-row-tech-${contact.id}`
                      }
                      onClick={() => handleSelectContact(contact)}
                      className={`w-full p-4 min-h-[84px] rounded-2xl border flex items-center gap-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F] ${
                        isSelected
                          ? 'bg-white border-[#D94E1F] ring-2 ring-[#D94E1F]/20'
                          : 'bg-white border-[#E8D5C8] hover:border-[#D94E1F]'
                      }`}
                    >
                      {contact.kind === 'OFFICE' ? (
                        <div className="w-12 h-12 rounded-full bg-[#D94E1F] text-white flex items-center justify-center shrink-0">
                          <Building2 className="w-6 h-6" aria-hidden="true" />
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-[#FDF2EB] border border-[#E8D5C8] text-[#D94E1F] font-bold text-base flex items-center justify-center shrink-0">
                          {getInitials(contact.name)}
                        </div>
                      )}

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-lg font-bold text-[#1F1916] truncate">
                            {contact.name}
                          </span>
                          {contact.lastMessage && (
                            <span className="text-xs font-semibold text-[#5C524B] shrink-0 tabular-nums">
                              {formatTimeShort(contact.lastMessage.createdAt, currentLang)}
                            </span>
                          )}
                        </div>

                        {contact.pinned && (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#FDF2EB] border border-[#E8D5C8] text-[#D94E1F] text-xs font-bold">
                            Agency Office
                          </span>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <p className="text-base font-medium text-[#5C524B] truncate">
                            {previewText}
                          </p>
                          {contact.unreadCount > 0 && (
                            <span
                              data-testid={`contact-unread-${contact.id}`}
                              className="min-w-[24px] h-6 px-2 rounded-full bg-[#D94E1F] text-white text-sm font-bold inline-flex items-center justify-center shrink-0 tabular-nums"
                            >
                              {contact.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* RIGHT PANE: ACTIVE CHAT THREAD */}
          <section
            data-testid="tech-thread-pane"
            className={`${
              activeDmKey ? 'flex' : 'hidden md:flex'
            } flex-col flex-1 min-w-0 bg-[#FDF2EB] h-full`}
          >
            {!activeContact ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <ChatEmptyIllustration className="w-16 h-16" />
                <h2 className="text-xl font-bold text-[#1F1916]">Agency Office Chat</h2>
                <p className="text-base text-[#5C524B] max-w-xs">
                  Select your agency office thread to view and send messages.
                </p>
              </div>
            ) : (
              <>
                {/* Thread Sub-Header */}
                <div className="shrink-0 border-b border-[#E8D5C8] px-4 py-3 flex items-center gap-3 bg-white">
                  <button
                    type="button"
                    data-testid="tech-thread-back"
                    onClick={handleBackToContacts}
                    className="md:hidden w-12 h-12 rounded-xl bg-[#FDF2EB] border border-[#E8D5C8] flex items-center justify-center text-[#1F1916] hover:border-[#D94E1F] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F]"
                    aria-label="Back to messages list"
                  >
                    <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                  </button>

                  {activeContact.kind === 'OFFICE' ? (
                    <div className="w-11 h-11 rounded-full bg-[#D94E1F] text-white flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" aria-hidden="true" />
                    </div>
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-[#FDF2EB] border border-[#E8D5C8] text-[#D94E1F] font-bold text-base flex items-center justify-center shrink-0">
                      {getInitials(activeContact.name)}
                    </div>
                  )}

                  <div className="min-w-0">
                    <h2
                      data-testid="tech-thread-title"
                      className="text-lg font-bold text-[#1F1916] truncate"
                    >
                      {activeContact.name}
                    </h2>
                    <p className="text-sm font-semibold text-[#5C524B] truncate flex items-center gap-1">
                      {activeContact.kind === 'TECHNICIAN' && (
                        <Lock className="w-3.5 h-3.5 text-[#5C524B] shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {activeContact.kind === 'OFFICE' ? 'Official Agency Office' : 'Direct Chat'}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Offline Banner */}
                {!isOnline && (
                  <div
                    data-testid="tech-messages-offline-banner"
                    className="shrink-0 px-4 py-2.5 bg-[#FFFBEB] border-b border-[#FDE68A] text-sm font-bold text-[#B45309]"
                  >
                    You are offline. Text messages will send once you are back online.
                  </div>
                )}

                {/* Thread Scroll Area */}
                <main className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3 bg-[#FDF2EB]">
                  {threadLoading ? (
                    <ChatSkeleton />
                  ) : threadError && combinedMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                      <p className="text-base font-bold text-[#DC2626]">{threadError}</p>
                      <button
                        type="button"
                        onClick={() => loadThread(activeContact.dmKey, null, false)}
                        className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D94E1F] text-white text-base font-bold"
                      >
                        <RefreshCw className="w-4 h-4" aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    </div>
                  ) : combinedMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                      <ChatEmptyIllustration className="w-16 h-16" />
                      <h3 className="text-lg font-bold text-[#1F1916]">No messages yet</h3>
                      <p className="text-base text-[#5C524B] max-w-xs">
                        Send a message below to contact your agency office.
                      </p>
                    </div>
                  ) : (
                    <>
                      {hasMore && nextCursor && (
                        <div className="flex justify-center pb-2">
                          <button
                            type="button"
                            onClick={() => loadThread(activeContact.dmKey, nextCursor, false)}
                            className="min-h-[48px] px-4 py-2 rounded-full border border-[#E8D5C8] bg-white text-base font-bold text-[#1F1916] hover:border-[#D94E1F] hover:text-[#D94E1F]"
                          >
                            Load Older Messages
                          </button>
                        </div>
                      )}

                      {combinedMessages.map((msg, idx) => {
                        const prev = idx > 0 ? combinedMessages[idx - 1] : null;
                        const showDateDivider =
                          !prev || getLocalDayKey(prev.createdAt) !== getLocalDayKey(msg.createdAt);

                        const isOwnMessage = technicianId
                          ? msg.senderId === technicianId
                          : msg.senderRole === 'TECHNICIAN';

                        return (
                          <React.Fragment key={msg.id || msg.clientMsgId}>
                            {showDateDivider && (
                              <div className="flex justify-center py-1">
                                <span className="px-3.5 py-1 rounded-full bg-white border border-[#E8D5C8] text-[#5C524B] text-sm font-bold">
                                  {formatDateDivider(msg.createdAt, msgT, currentLang)}
                                </span>
                              </div>
                            )}
                            <ChatBubble
                              message={msg}
                              isOwn={isOwnMessage}
                              lang={currentLang}
                              t={msgT}
                              onRetry={handleRetryQueued}
                              onOpenImage={(url, caption) => setLightbox({ url, caption })}
                            />
                          </React.Fragment>
                        );
                      })}
                      <div ref={scrollEndRef} />
                    </>
                  )}
                </main>

                {/* Offline Photo Hint */}
                {offlinePhotoNotice && !isOnline && (
                  <div
                    data-testid="offline-photo-hint"
                    role="status"
                    className="shrink-0 px-4 py-2.5 bg-[#FFFBEB] border-t border-[#FDE68A] flex items-center justify-between gap-2 text-sm font-bold text-[#B45309]"
                  >
                    <span>Photos can only be sent when you are online.</span>
                    <button
                      type="button"
                      onClick={() => setOfflinePhotoNotice(false)}
                      className="p-2 rounded-lg text-[#B45309]"
                      aria-label="Dismiss"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {/* Pending Photo Preview */}
                {pendingPhoto && (
                  <div
                    data-testid="tech-photo-preview"
                    className="shrink-0 px-4 py-2.5 bg-white border-t border-[#E8D5C8] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={pendingPhoto.previewUrl}
                        alt="Selected photo"
                        width={48}
                        height={48}
                        className="w-12 h-12 rounded-xl object-cover border border-[#E8D5C8] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1F1916] truncate">
                          {pendingPhoto.file.name}
                        </div>
                        <div className="text-xs font-medium text-[#5C524B]">
                          {Math.max(1, Math.round(pendingPhoto.sizeBytes / 1024))} KB
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(pendingPhoto.previewUrl);
                        setPendingPhoto(null);
                      }}
                      className="w-12 h-12 rounded-xl text-[#5C524B] hover:bg-[#FDF2EB] hover:text-[#D94E1F] flex items-center justify-center"
                      aria-label="Remove photo"
                    >
                      <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {/* Composer (generous 48px+ touch targets) */}
                <form
                  onSubmit={handleSend}
                  className="min-h-[72px] shrink-0 border-t border-[#E8D5C8] px-3 py-2 flex items-center gap-2 bg-white"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleSelectPhoto}
                    className="hidden"
                    data-testid="tech-photo-input"
                  />

                  <button
                    type="button"
                    data-testid="tech-attach-btn"
                    onClick={() => {
                      if (!isOnline) {
                        setOfflinePhotoNotice(true);
                        return;
                      }
                      fileInputRef.current?.click();
                    }}
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-[#5C524B] hover:bg-[#FDF2EB] hover:text-[#D94E1F] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F]"
                    aria-label="Attach photo"
                    title="Attach photo"
                  >
                    <PaperclipIcon className="w-5 h-5" />
                  </button>

                  <input
                    type="text"
                    data-testid="tech-composer-input"
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    maxLength={2000}
                    placeholder={pendingPhoto ? 'Add a caption...' : 'Type a message...'}
                    aria-label={pendingPhoto ? 'Add a caption' : 'Type a message'}
                    className="flex-1 min-h-[48px] px-4 rounded-2xl border border-[#E8D5C8] bg-[#FDF2EB] text-base text-[#1F1916] placeholder:text-[#5C524B] focus-visible:outline-none focus-visible:border-[#D94E1F] focus-visible:ring-2 focus-visible:ring-[#D94E1F]/25"
                  />

                  <button
                    type="submit"
                    data-testid="tech-send-btn"
                    disabled={sending || (!composerText.trim() && !pendingPhoto)}
                    className="w-12 h-12 rounded-xl bg-[#D94E1F] hover:bg-[#B83E14] disabled:opacity-45 text-white flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F] focus-visible:ring-offset-2"
                    aria-label="Send message"
                    title="Send message"
                  >
                    <PaperPlaneIcon className="w-5 h-5" />
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      </div>

      {/* Persistent 4-Tab Bottom Navigation Bar (Messages active) */}
      <TechnicianBottomNav
        activeTab="MESSAGES"
        unreadMessagesCount={messagingLockedInfo ? 0 : totalUnreadMessages}
        pendingSyncCount={pendingSyncTotal}
        messagingLocked={Boolean(messagingLockedInfo)}
        messagingLockLabel={
          messagingLockedInfo?.code === 'SUBSCRIPTION_INACTIVE' ? 'Locked' : 'Pro'
        }
      />

      {/* Refined Notification Center */}
      <TechnicianNotificationCenter
        open={showNotificationsCenter}
        onClose={() => setShowNotificationsCenter(false)}
        notifications={notifications}
        isOnline={isOnline}
        currentLang={currentLang as SupportedLanguage}
        onMarkRead={handleMarkNotificationRead}
        onPushGranted={() => toast.success('Task alerts enabled')}
        onSelectNotification={(notif) => {
          setShowNotificationsCenter(false);
          if (!notif.linkUrl?.includes('messages')) {
            router.push('/technician');
          }
        }}
      />

      {/* Photo Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-[#1F1916]/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-lg w-full bg-white rounded-2xl overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              className="absolute top-3 right-3 w-12 h-12 rounded-full bg-white text-[#1F1916] flex items-center justify-center shadow"
              aria-label="Close"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightbox.url}
              alt={lightbox.caption || 'Photo'}
              className="w-full max-h-[75vh] object-contain bg-[#FDF2EB]"
            />
            {lightbox.caption && (
              <p className="p-4 text-base text-[#1F1916]">{lightbox.caption}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
