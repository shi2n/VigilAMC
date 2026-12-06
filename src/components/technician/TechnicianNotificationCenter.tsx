'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCheck,
  ClipboardCheck,
  MessageSquare,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { formatLocalizedTime, SupportedLanguage } from '@/lib/i18n/technician';

export interface TechnicianNotificationItem {
  id: string;
  title: string;
  message: string;
  type?: string | null;
  linkUrl?: string | null;
  createdAt: string | Date;
  isRead: boolean;
}

interface TechnicianNotificationCenterProps {
  open: boolean;
  onClose: () => void;
  notifications: TechnicianNotificationItem[];
  isOnline: boolean;
  currentLang?: SupportedLanguage;
  onMarkRead: (id?: string) => Promise<void> | void;
  onSelectNotification?: (notif: TechnicianNotificationItem) => void;
  onPushGranted?: () => void;
}

function formatRelativeTime(
  rawDate: string | Date,
  lang: SupportedLanguage = 'en'
): string {
  const dt = new Date(rawDate);
  if (isNaN(dt.getTime())) return '';
  const diffMs = Date.now() - dt.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatLocalizedTime(dt, lang, '');
}

function getNotificationCategory(notif: TechnicianNotificationItem): 'ALERT' | 'MESSAGE' | 'TASK' | 'SYSTEM' {
  const haystack = `${notif.type || ''} ${notif.title || ''} ${notif.message || ''}`.toLowerCase();
  if (/overdue|urgent|expired|defect|failed|alert|warning/.test(haystack)) return 'ALERT';
  if (/message|chat|reply|office/.test(haystack)) return 'MESSAGE';
  if (/task|work order|assigned|inspection|schedule|amc/.test(haystack)) return 'TASK';
  return 'SYSTEM';
}

export function TechnicianNotificationCenter({
  open,
  onClose,
  notifications,
  isOnline,
  currentLang = 'en',
  onMarkRead,
  onSelectNotification,
  onPushGranted,
}: TechnicianNotificationCenterProps) {
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [markingAll, setMarkingAll] = useState(false);
  const [pushDismissed, setPushDismissed] = useState(false);
  const [pushPermission, setPushPermission] = useState<string>('default');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPushPermission(Notification.permission);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const visibleNotifications = useMemo(
    () => (filter === 'UNREAD' ? notifications.filter((n) => !n.isRead) : notifications),
    [notifications, filter]
  );

  if (!open) return null;

  const handleMarkAll = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await onMarkRead();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleRequestPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await Notification.requestPermission();
      setPushPermission(res);
      if (res === 'granted') {
        onPushGranted?.();
      }
    } catch {
      // Permission prompt unavailable in this WebView
    }
  };

  return (
    <div
      data-testid="tech-notification-center"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      className="fixed inset-0 z-50 flex items-end sm:items-start sm:justify-end bg-[#1C1917]/40 backdrop-blur-[2px] sm:pt-16 sm:pr-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:w-[400px] max-h-[84vh] sm:max-h-[76vh] bg-white border border-[#E8D5C8] rounded-t-3xl sm:rounded-2xl shadow-[0_24px_60px_-20px_rgba(28,25,23,0.28)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[#E8D5C8] bg-[#FFF8F2]/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#FFF0E6] border border-[#FED7AA] text-[#C2410C] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#1C1917] whitespace-nowrap">
                  Notifications
                </h2>
                {unreadCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#EA580C] text-white text-[11px] font-bold tabular-nums">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAll}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#C2410C] hover:bg-[#FFF0E6] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="w-8 h-8 rounded-lg text-[#5C524B] hover:text-[#1C1917] hover:bg-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Filter Bar + Offline Note */}
        {(notifications.length > 0 || !isOnline) && (
          <div className="px-4 py-2 border-b border-[#F3E5DA] bg-white flex items-center justify-between gap-2 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-xl bg-[#FDF2EB] border border-[#E8D5C8]">
              <button
                type="button"
                onClick={() => setFilter('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === 'ALL'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#5C524B] hover:text-[#1C1917]'
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('UNREAD')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === 'UNREAD'
                    ? 'bg-white text-[#C2410C] shadow-xs'
                    : 'text-[#5C524B] hover:text-[#1C1917]'
                }`}
              >
                Unread ({unreadCount})
              </button>
            </div>

            {!isOnline && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B45309] whitespace-nowrap">
                <WifiOff className="w-3 h-3" aria-hidden="true" />
                <span>Saved offline</span>
              </span>
            )}
          </div>
        )}

        {/* Notification Feed */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-white">
          {typeof window !== 'undefined' &&
            'Notification' in window &&
            pushPermission === 'default' &&
            !pushDismissed && (
              <div className="p-3 rounded-xl bg-[#FFF8F2] border border-[#FED7AA] flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <BellRing className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#1C1917]">Turn on task alerts</p>
                    <p className="text-[11px] text-[#5C524B] leading-snug">
                      Receive alerts when new inspections or repairs are assigned.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleRequestPush}
                    className="px-2.5 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    Enable
                  </button>
                  <button
                    type="button"
                    onClick={() => setPushDismissed(true)}
                    aria-label="Dismiss push prompt"
                    className="p-1 text-[#5C524B] hover:text-[#1C1917]"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

          {visibleNotifications.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-[#FFF8F2] border border-[#E8D5C8] text-[#9A3412] flex items-center justify-center mx-auto">
                <Bell className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-[#1C1917]">
                {filter === 'UNREAD' ? 'All caught up' : 'No alerts yet'}
              </p>
              <p className="text-xs text-[#5C524B] max-w-[260px] mx-auto leading-relaxed">
                {filter === 'UNREAD'
                  ? 'You have read all current notifications.'
                  : 'Task assignments, schedule updates, and messages from your office appear here.'}
              </p>
            </div>
          ) : (
            visibleNotifications.map((notif) => {
              const cat = getNotificationCategory(notif);
              const Icon =
                cat === 'ALERT'
                  ? AlertTriangle
                  : cat === 'MESSAGE'
                  ? MessageSquare
                  : cat === 'TASK'
                  ? ClipboardCheck
                  : ShieldCheck;
              const iconBg =
                cat === 'ALERT'
                  ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                  : cat === 'MESSAGE'
                  ? 'bg-[#FFF0E6] text-[#C2410C] border-[#FED7AA]'
                  : cat === 'TASK'
                  ? 'bg-[#FFF8F2] text-[#EA580C] border-[#FED7AA]'
                  : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]';

              return (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => {
                    if (!notif.isRead) {
                      void onMarkRead(notif.id);
                    }
                    onSelectNotification?.(notif);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start gap-3 relative overflow-hidden ${
                    notif.isRead
                      ? 'bg-white border-[#EFE6DF] hover:border-[#E8D5C8]'
                      : 'bg-[#FFF8F2] border-[#FED7AA] hover:border-[#EA580C]/60'
                  }`}
                >
                  {!notif.isRead && (
                    <span
                      className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#EA580C]"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${iconBg}`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-xs leading-snug break-words ${
                          notif.isRead ? 'font-semibold text-[#44403C]' : 'font-bold text-[#1C1917]'
                        }`}
                      >
                        {notif.title}
                      </span>
                      <span className="text-[11px] text-[#5C524B] whitespace-nowrap shrink-0 tabular-nums">
                        {formatRelativeTime(notif.createdAt, currentLang)}
                      </span>
                    </div>
                    <p className="text-xs text-[#44403C] leading-relaxed break-words line-clamp-3">
                      {notif.message}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
