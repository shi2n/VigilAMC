import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';

export interface RealtimeMessageRow {
  id: string;
  client_msg_id: string;
  organization_id: string;
  technician_id: string;
  sender_role: 'AGENCY' | 'TECHNICIAN';
  sender_id: string;
  recipient_role?: 'AGENCY' | 'TECHNICIAN';
  recipient_id?: string | null;
  dm_key?: string | null;
  sender_name?: string | null;
  body: string | null;
  attachment_url: string | null;
  attachment_kind: 'IMAGE' | null;
  read_at: string | null;
  created_at: string;
}

export type RealtimeChannelStatus =
  | 'SUBSCRIBED'
  | 'TIMED_OUT'
  | 'CLOSED'
  | 'CHANNEL_ERROR';

export interface MessagingSubscriptionHandle {
  channel: RealtimeChannel;
  unsubscribe: () => Promise<void>;
  isPollingFallbackActive: () => boolean;
}

export const REALTIME_POLL_FALLBACK_MS = 15_000;

interface BaseSubscribeOptions {
  supabase: SupabaseClient;
  onInsert?: (row: RealtimeMessageRow) => void;
  onUpdate?: (row: RealtimeMessageRow, oldRow?: Partial<RealtimeMessageRow>) => void;
  onPollFallback?: () => void | Promise<void>;
  onStatusChange?: (status: RealtimeChannelStatus, pollingActive: boolean) => void;
  pollIntervalMs?: number;
}

interface ChannelListener {
  onInsert?: (row: RealtimeMessageRow) => void;
  onUpdate?: (row: RealtimeMessageRow, oldRow?: Partial<RealtimeMessageRow>) => void;
  onPollFallback: () => void | Promise<void>;
  onStatusChange?: (status: RealtimeChannelStatus, pollingActive: boolean) => void;
}

interface ManagedChannelEntry {
  supabase: SupabaseClient;
  channel: RealtimeChannel;
  listeners: Set<ChannelListener>;
  pollTimer: ReturnType<typeof setInterval> | null;
  pollIntervalMs: number;
  lastStatus: RealtimeChannelStatus | null;
  disposed: boolean;
}

// Ref-counted channel registry keyed by channelName so multiple components
// (e.g. /dashboard sidebar badge + embedded AgencyMessagesPanel) can safely share
// the exact same Supabase Realtime channel without calling .on() after .subscribe().
const activeChannels = new Map<string, ManagedChannelEntry>();

function attachManagedChannel(params: {
  supabase: SupabaseClient;
  channelName: string;
  filter: string;
  onInsert?: (row: RealtimeMessageRow) => void;
  onUpdate?: (row: RealtimeMessageRow, oldRow?: Partial<RealtimeMessageRow>) => void;
  onPollFallback: () => void | Promise<void>;
  onStatusChange?: (status: RealtimeChannelStatus, pollingActive: boolean) => void;
  pollIntervalMs: number;
}): MessagingSubscriptionHandle {
  const listener: ChannelListener = {
    onInsert: params.onInsert,
    onUpdate: params.onUpdate,
    onPollFallback: params.onPollFallback,
    onStatusChange: params.onStatusChange,
  };

  let entry = activeChannels.get(params.channelName);

  // If an existing live entry exists for this channelName, multiplex onto it cleanly
  if (entry && !entry.disposed) {
    entry.listeners.add(listener);
    if (entry.lastStatus) {
      listener.onStatusChange?.(entry.lastStatus, entry.pollTimer !== null);
    }
    const existingEntry = entry;
    return {
      channel: existingEntry.channel,
      isPollingFallbackActive: () => existingEntry.pollTimer !== null,
      unsubscribe: async () => {
        existingEntry.listeners.delete(listener);
        if (existingEntry.listeners.size === 0 && !existingEntry.disposed) {
          existingEntry.disposed = true;
          if (existingEntry.pollTimer) {
            clearInterval(existingEntry.pollTimer);
            existingEntry.pollTimer = null;
          }
          activeChannels.delete(params.channelName);
          await existingEntry.supabase.removeChannel(existingEntry.channel).catch(() => null);
        }
      },
    };
  }

  // Defensive cleanup: if Supabase client already holds a stale/subscribed channel with
  // the same topic (e.g. React StrictMode remount), remove it before creating a fresh one.
  const existingOnClient = params.supabase
    .getChannels?.()
    .find((ch: any) => ch?.topic === `realtime:${params.channelName}`);
  if (existingOnClient) {
    try {
      void params.supabase.removeChannel(existingOnClient);
    } catch {
      // Ignore cleanup errors
    }
  }

  const listeners = new Set<ChannelListener>([listener]);
  const channel = params.supabase.channel(params.channelName);

  entry = {
    supabase: params.supabase,
    channel,
    listeners,
    pollTimer: null,
    pollIntervalMs: params.pollIntervalMs,
    lastStatus: null,
    disposed: false,
  };
  activeChannels.set(params.channelName, entry);

  const currentEntry = entry;

  const runPollFallback = () => {
    if (currentEntry.disposed) return;
    for (const l of Array.from(currentEntry.listeners)) {
      Promise.resolve(l.onPollFallback()).catch(() => null);
    }
  };

  const startPolling = () => {
    if (currentEntry.disposed || currentEntry.pollTimer) return;
    runPollFallback();
    currentEntry.pollTimer = setInterval(() => {
      runPollFallback();
    }, currentEntry.pollIntervalMs);
  };

  const stopPolling = () => {
    if (currentEntry.pollTimer) {
      clearInterval(currentEntry.pollTimer);
      currentEntry.pollTimer = null;
    }
  };

  const dispatchInsert = (row: RealtimeMessageRow) => {
    if (currentEntry.disposed) return;
    for (const l of Array.from(currentEntry.listeners)) {
      try {
        l.onInsert?.(row);
      } catch {
        // Isolate listener errors
      }
    }
  };

  const dispatchUpdate = (row: RealtimeMessageRow, oldRow?: Partial<RealtimeMessageRow>) => {
    if (currentEntry.disposed) return;
    for (const l of Array.from(currentEntry.listeners)) {
      try {
        l.onUpdate?.(row, oldRow);
      } catch {
        // Isolate listener errors
      }
    }
  };

  try {
    channel
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: params.filter,
        },
        (payload: any) => {
          if (payload?.new) {
            dispatchInsert(payload.new as RealtimeMessageRow);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: params.filter,
        },
        (payload: any) => {
          if (payload?.new) {
            dispatchUpdate(
              payload.new as RealtimeMessageRow,
              payload.old as Partial<RealtimeMessageRow> | undefined
            );
          }
        }
      )
      .on('broadcast', { event: 'message_insert' }, (msg: any) => {
        const row = msg?.payload as (RealtimeMessageRow & { sync_only?: boolean }) | undefined;
        if (!row) return;
        // SECURITY: Treat broadcast events as untrusted sync hints; fetch authoritative content
        // over authenticated HTTP API instead of rendering unverified broadcast bodies directly.
        if (row.sync_only || (!row.body && !row.attachment_url)) {
          Promise.resolve(params.onPollFallback()).catch(() => null);
          return;
        }
        Promise.resolve(params.onPollFallback()).catch(() => null);
      })
      .on('broadcast', { event: 'message_read' }, (msg: any) => {
        const info = msg?.payload as
          | {
              technician_id?: string;
              organization_id?: string;
              read_at?: string;
              sender_role?: 'AGENCY' | 'TECHNICIAN';
              ids?: string[];
            }
          | undefined;
        if (!info) return;
        const ids = Array.isArray(info.ids) ? info.ids : [];
        for (const id of ids) {
          dispatchUpdate({
            id,
            client_msg_id: '',
            organization_id: info.organization_id || '',
            technician_id: info.technician_id || '',
            sender_role: info.sender_role || 'AGENCY',
            sender_id: '',
            body: null,
            attachment_url: null,
            attachment_kind: null,
            read_at: info.read_at || new Date().toISOString(),
            created_at: info.read_at || new Date().toISOString(),
          });
        }
      })
      .subscribe((status) => {
        if (currentEntry.disposed) return;
        const typedStatus = status as RealtimeChannelStatus;
        currentEntry.lastStatus = typedStatus;
        if (typedStatus === 'SUBSCRIBED') {
          stopPolling();
        } else if (
          typedStatus === 'CHANNEL_ERROR' ||
          typedStatus === 'TIMED_OUT' ||
          typedStatus === 'CLOSED'
        ) {
          startPolling();
        }
        for (const l of Array.from(currentEntry.listeners)) {
          try {
            l.onStatusChange?.(typedStatus, currentEntry.pollTimer !== null);
          } catch {
            // Isolate listener errors
          }
        }
      });
  } catch (err) {
    console.warn('[messagingRealtime] Channel subscribe failed, falling back to polling:', err);
    startPolling();
  }

  return {
    channel,
    isPollingFallbackActive: () => currentEntry.pollTimer !== null,
    unsubscribe: async () => {
      currentEntry.listeners.delete(listener);
      if (currentEntry.listeners.size === 0 && !currentEntry.disposed) {
        currentEntry.disposed = true;
        stopPolling();
        activeChannels.delete(params.channelName);
        await params.supabase.removeChannel(channel).catch(() => null);
      }
    },
  };
}

/**
 * Per-technician thread channel (postgres_changes on messages WHERE technician_id=...).
 * Automatically falls back to polling GET /api/messages?technicianId=... every 15s if socket drops.
 */
export function subscribeToTechnicianThread(
  options: BaseSubscribeOptions & { technicianId: string }
): MessagingSubscriptionHandle {
  const pollIntervalMs = options.pollIntervalMs ?? REALTIME_POLL_FALLBACK_MS;
  const fallback =
    options.onPollFallback ??
    (async () => {
      await fetch(`/api/messages?technicianId=${encodeURIComponent(options.technicianId)}`, {
        cache: 'no-store',
      });
    });

  return attachManagedChannel({
    supabase: options.supabase,
    channelName: `messages:tech:${options.technicianId}`,
    filter: `technician_id=eq.${options.technicianId}`,
    onInsert: options.onInsert,
    onUpdate: options.onUpdate,
    onPollFallback: fallback,
    onStatusChange: options.onStatusChange,
    pollIntervalMs,
  });
}

/**
 * Agency-wide channel (postgres_changes on all messages in organization).
 * Automatically falls back to polling GET /api/messages/unread every 15s if socket drops.
 */
export function subscribeToAgencyMessages(
  options: BaseSubscribeOptions & { organizationId: string }
): MessagingSubscriptionHandle {
  const pollIntervalMs = options.pollIntervalMs ?? REALTIME_POLL_FALLBACK_MS;
  const fallback =
    options.onPollFallback ??
    (async () => {
      await fetch('/api/messages/unread', { cache: 'no-store' });
    });

  return attachManagedChannel({
    supabase: options.supabase,
    channelName: `messages:agency:${options.organizationId}`,
    filter: `organization_id=eq.${options.organizationId}`,
    onInsert: options.onInsert,
    onUpdate: options.onUpdate,
    onPollFallback: fallback,
    onStatusChange: options.onStatusChange,
    pollIntervalMs,
  });
}
