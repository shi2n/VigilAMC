'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Bell, Loader2 } from 'lucide-react';

export interface TechnicianHeaderSyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
}

interface TechnicianHeaderProps {
  agencyName?: string | null;
  backLabel?: string;
  onBack?: () => void;
  showAdminLink?: boolean;
  syncStatus: TechnicianHeaderSyncStatus;
  onOpenSyncDetails?: () => void;
  unreadNotificationsCount: number;
  onOpenNotifications: () => void;
  children?: React.ReactNode;
}

/**
 * Unified, single-row Field App Header:
 * - Official VigilAMC V-Flame brand logo lockup (replaces generic flame icon)
 * - Non-collapsing responsive layout (`min-w-0`, `truncate`, `whitespace-nowrap`) so text never wraps awkwardly
 * - Automatic background sync indicator pill (zero manual "Sync Now" button)
 * - Refined Notification Center button with numeric unread badge
 */
export function TechnicianHeader({
  agencyName,
  backLabel,
  onBack,
  showAdminLink = false,
  syncStatus,
  onOpenSyncDetails,
  unreadNotificationsCount,
  onOpenNotifications,
  children,
}: TechnicianHeaderProps) {
  const { isOnline, isSyncing, pendingCount, failedCount } = syncStatus;

  let pillTestId = 'sync-pill-all-synced';
  let pillTone = 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]';
  let dotTone = 'bg-[#10B981]';
  let pillLabel = 'Synced';

  if (!isOnline) {
    pillTestId = 'sync-pill-offline';
    pillTone = 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]';
    dotTone = 'bg-[#D97706]';
    pillLabel = pendingCount > 0 ? `Offline · ${pendingCount}` : 'Offline';
  } else if (isSyncing) {
    pillTestId = 'sync-pill-syncing';
    pillTone = 'bg-[#FFF4EC] border-[#FED7AA] text-[#C2410C]';
    dotTone = 'bg-[#EA580C]';
    pillLabel = pendingCount > 0 ? `Syncing ${pendingCount}` : 'Syncing';
  } else if (failedCount > 0) {
    pillTestId = 'sync-pill-photo-failed';
    pillTone = 'bg-[#FFF4EC] border-[#EA580C]/50 text-[#9A3412]';
    dotTone = 'bg-[#EA580C]';
    pillLabel = `${failedCount} retry`;
  } else if (pendingCount > 0) {
    pillTestId = 'sync-pill-records-pending';
    pillTone = 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]';
    dotTone = 'bg-[#D97706]';
    pillLabel = `${pendingCount} queued`;
  }

  const trimmedAgency = agencyName?.trim() || '';

  return (
    <header
      data-testid="tech-global-header"
      className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E8D5C8] px-3.5 sm:px-5 py-2.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2.5 min-h-[44px] min-w-0">
        {/* Left: Optional Back button + Official Brand Logo Lockup */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="w-10 h-10 rounded-xl bg-[#FFF8F2] border border-[#E8D5C8] text-[#1C1917] hover:border-[#EA580C] flex items-center justify-center shrink-0 active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
              aria-label={backLabel || 'Go back'}
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
          ) : null}

          <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-tile-192.png"
              alt="VigilAMC"
              width={36}
              height={36}
              className="w-9 h-9 rounded-xl object-cover shrink-0 shadow-xs ring-1 ring-[#1C1917]/10"
            />
            <div className="min-w-0 flex-1 overflow-hidden">
              <div className="font-display font-bold text-[17px] leading-tight tracking-[-0.02em] text-[#1C1917] whitespace-nowrap">
                Vigil<span className="text-[#C2410C]">AMC</span>
              </div>
              {trimmedAgency ? (
                <p
                  title={trimmedAgency}
                  className="text-xs text-[#5C524B] font-medium truncate leading-tight mt-0.5"
                >
                  {trimmedAgency}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        {/* Right: Auto-Sync Status Indicator + Optional Admin Link + Notification Center */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="tech-sync-status-pill"
            onClick={onOpenSyncDetails}
            disabled={!onOpenSyncDetails}
            title={
              !isOnline
                ? 'Offline mode active. Changes sync automatically when connected.'
                : isSyncing
                ? 'Syncing saved records automatically in the background.'
                : pendingCount > 0
                ? 'Queued items will sync automatically in the background.'
                : 'All records saved and synced automatically.'
            }
            className={`inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] ${pillTone} ${
              onOpenSyncDetails ? 'cursor-pointer hover:brightness-95' : 'cursor-default'
            }`}
          >
            {isSyncing && isOnline ? (
              <Loader2 className="w-3.5 h-3.5 text-[#EA580C] motion-safe:animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <span className={`w-2 h-2 rounded-full shrink-0 ${dotTone}`} aria-hidden="true" />
            )}
            <span data-testid={pillTestId} className="tabular-nums leading-none">
              {pillLabel}
            </span>
          </button>

          {showAdminLink && (
            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center h-9 px-2.5 sm:px-3 rounded-xl bg-[#FFF8F2] text-[#C2410C] border border-[#E8D5C8] hover:border-[#EA580C] text-xs font-bold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
            >
              Admin
            </Link>
          )}

          <button
            type="button"
            data-testid="tech-header-notifications-btn"
            onClick={onOpenNotifications}
            className="relative w-10 h-10 rounded-xl bg-[#FFF8F2] border border-[#E8D5C8] text-[#1C1917] hover:border-[#EA580C] flex items-center justify-center shrink-0 active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
            title={
              unreadNotificationsCount > 0
                ? `${unreadNotificationsCount} unread notifications`
                : 'Notifications'
            }
            aria-label={
              unreadNotificationsCount > 0
                ? `Notifications (${unreadNotificationsCount} unread)`
                : 'Notifications'
            }
          >
            <Bell className="w-5 h-5 text-[#C2410C]" aria-hidden="true" />
            {unreadNotificationsCount > 0 && (
              <span
                data-testid="tech-header-notifications-badge"
                className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EA580C] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white tabular-nums leading-none"
              >
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Contextual banners (e.g. photo upload progress, session expired, incoming chat alert) */}
      {children}
    </header>
  );
}
