'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { directionsUrl, isIosApp } from '@/lib/native/nativeBridge';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crosshair,
  FileCheck2,
  Flame,
  History as HistoryIcon,
  Layers,
  MapPin,
  MessageSquare,
  Navigation,
  PenTool,
  Phone,
  RefreshCw,
  Search,
  User,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { dueChip, safeFormatDueDate } from '@/lib/dates';
import { getActionTakenLabel } from '@/lib/i18n/taskAction';
import type { SupportedLanguage, TranslationDictionary } from '@/lib/i18n/technician';
import type { TaskActionDictionary } from '@/lib/i18n/taskAction';

export type TechnicianBottomTab = 'SITES' | 'HISTORY' | 'PROFILE';

export interface SiteGroup {
  id: string;
  name: string;
  address: string;
  city?: string;
  state?: string;
  latitude?: number | null;
  longitude?: number | null;
  clientName?: string;
  clientPhone?: string;
  isBuildingAssigned: boolean;
  totalAssets: number;
  checkedCount: number;
  equipments: any[];
  tasks: any[];
  activeTasks: any[];
  overdueCount: number;
  dueSoonCount: number;
  upcomingCount: number;
  earliestDueDate: string | Date | null;
  hasNewSessionTask: boolean;
  buildingRef: any;
}

export function buildSiteGroups(
  assignedBuildings: any[],
  taskList: any[],
  sessionNewTaskIds: Set<string>,
  getLiveTaskDue: (task: any) => { state: string; diff: number; label: string }
): SiteGroup[] {
  const map = new Map<string, SiteGroup>();

  for (const b of assignedBuildings || []) {
    if (!b?.id) continue;
    map.set(b.id, {
      id: b.id,
      name: b.name || 'Assigned Facility',
      address: b.address || '',
      city: b.city || '',
      state: b.state || '',
      latitude: b.latitude ?? null,
      longitude: b.longitude ?? null,
      clientName: b.clientName || b.client?.name || '',
      clientPhone: b.clientPhone || b.client?.phone || '',
      isBuildingAssigned: true,
      totalAssets: Number(b.totalAssets ?? b.equipments?.length ?? 0),
      checkedCount: Number(b.checkedCount ?? 0),
      equipments: Array.isArray(b.equipments) ? b.equipments : [],
      tasks: [],
      activeTasks: [],
      overdueCount: 0,
      dueSoonCount: 0,
      upcomingCount: 0,
      earliestDueDate: null,
      hasNewSessionTask: false,
      buildingRef: b,
    });
  }

  for (const task of taskList || []) {
    // Completed/cancelled tasks belong in History, NEVER creating active site cards
    if (task.status === 'COMPLETED' || task.status === 'CANCELLED') continue;

    const bId = task.buildingId || task.building?.id;
    if (!bId) continue;

    if (!map.has(bId)) {
      // Directly assigned WorkOrder on a building NOT assigned in TechnicianBuildingAssignment:
      // NEVER expose the building's full equipment list or asset totals.
      map.set(bId, {
        id: bId,
        name: task.building?.name || task.buildingName || 'Assigned Task Site',
        address: task.building?.address || '',
        city: task.building?.city || '',
        state: task.building?.state || '',
        latitude: task.building?.latitude ?? null,
        longitude: task.building?.longitude ?? null,
        clientName: task.contactName || '',
        clientPhone: task.contactPhone || '',
        isBuildingAssigned: false,
        totalAssets: 0,
        checkedCount: 0,
        equipments: [],
        tasks: [],
        activeTasks: [],
        overdueCount: 0,
        dueSoonCount: 0,
        upcomingCount: 0,
        earliestDueDate: null,
        hasNewSessionTask: false,
        buildingRef: {
          id: bId,
          name: task.building?.name || task.buildingName || 'Assigned Task Site',
          address: task.building?.address || '',
          city: task.building?.city || '',
          state: task.building?.state || '',
          latitude: task.building?.latitude ?? null,
          longitude: task.building?.longitude ?? null,
          clientPhone: task.contactPhone || '',
          equipments: [],
        },
      });
    }

    const group = map.get(bId)!;
    group.tasks.push(task);

    if (sessionNewTaskIds.has(task.id)) {
      group.hasNewSessionTask = true;
    }

    if (task.status !== 'COMPLETED' && task.status !== 'CANCELLED') {
      group.activeTasks.push(task);
      const live = getLiveTaskDue(task);
      if (live.state === 'EXPIRED') group.overdueCount += 1;
      else if (live.state === 'DUE_SOON') group.dueSoonCount += 1;
      else group.upcomingCount += 1;

      if (task.dueDate) {
        const dt = new Date(task.dueDate);
        if (!isNaN(dt.getTime())) {
          const prevDt = group.earliestDueDate ? new Date(group.earliestDueDate) : null;
          if (!prevDt || isNaN(prevDt.getTime()) || dt.getTime() < prevDt.getTime()) {
            group.earliestDueDate = task.dueDate;
          }
        }
      }
    }
  }

  const groups = Array.from(map.values());

  // Sort tasks within each site: active overdue first, then due soon, then upcoming, completed last
  for (const g of groups) {
    g.tasks.sort((a, b) => {
      const aDone = a.status === 'COMPLETED' || a.status === 'CANCELLED';
      const bDone = b.status === 'COMPLETED' || b.status === 'CANCELLED';
      if (aDone !== bDone) return aDone ? 1 : -1;
      const rank = (s: string) => (s === 'EXPIRED' ? 0 : s === 'DUE_SOON' ? 1 : 2);
      const dA = getLiveTaskDue(a);
      const dB = getLiveTaskDue(b);
      if (rank(dA.state) !== rank(dB.state)) return rank(dA.state) - rank(dB.state);
      return dA.diff - dB.diff;
    });
  }

  // Sort sites: overdue sites first, then due soon, then sites with active tasks, then alphabetically
  groups.sort((a, b) => {
    if (a.overdueCount !== b.overdueCount) return b.overdueCount - a.overdueCount;
    if (a.dueSoonCount !== b.dueSoonCount) return b.dueSoonCount - a.dueSoonCount;
    if (a.activeTasks.length !== b.activeTasks.length) {
      return b.activeTasks.length - a.activeTasks.length;
    }
    return a.name.localeCompare(b.name);
  });

  return groups;
}

function getDueCountSummary(site: SiteGroup): string {
  const dueCount = site.activeTasks.length;
  if (dueCount === 0) return 'All equipment up to date';
  if (dueCount === 1) return '1 Extinguisher / Task Due';
  return `${dueCount} Extinguishers / Tasks Due`;
}

function mapDestination(site: {
  latitude?: number | null;
  longitude?: number | null;
  address?: string;
  name?: string;
}): string {
  if (site.latitude && site.longitude) return `${site.latitude},${site.longitude}`;
  return site.address || site.name || '';
}

interface MySitesHomeViewProps {
  userProfile: any;
  gpsStatus: 'LOCKING' | 'LOCKED' | 'BASEMENT_CACHED' | 'DENIED';
  gpsLocation: { accuracy?: number } | null;
  onRequestLiveLocation: () => void;
  isOnline: boolean;
  cachedDataNotice: boolean;
  tasksFetchError: string | null;
  onRetryLoad: () => void;
  siteGroups: SiteGroup[];
  overdueTasksCount: number;
  dueSoonTasksCount: number;
  pendingSyncCount: number;
  isSyncing: boolean;
  onOpenSyncDiagnostics: () => void;
  onOpenSite: (site: SiteGroup, initialTab?: 'SERVICE' | 'CHECKLIST') => void;
  t: TranslationDictionary;
}

export function MySitesHomeView({
  userProfile,
  gpsStatus,
  gpsLocation,
  onRequestLiveLocation,
  isOnline,
  cachedDataNotice,
  tasksFetchError,
  onRetryLoad,
  siteGroups,
  overdueTasksCount,
  dueSoonTasksCount,
  pendingSyncCount,
  isSyncing,
  onOpenSyncDiagnostics,
  onOpenSite,
  t,
}: MySitesHomeViewProps) {
  const [siteFilter, setSiteFilter] = useState<'ALL' | 'OVERDUE' | 'DUE_SOON' | 'CLEAR'>('ALL');
  const [siteSearch, setSiteSearch] = useState('');

  const filteredSites = useMemo(() => {
    const q = siteSearch.trim().toLowerCase();
    return siteGroups.filter((site) => {
      if (siteFilter === 'OVERDUE' && site.overdueCount === 0) return false;
      if (siteFilter === 'DUE_SOON' && site.dueSoonCount === 0) return false;
      if (siteFilter === 'CLEAR' && site.activeTasks.length > 0) return false;
      if (q) {
        const hay = `${site.name} ${site.address} ${site.city || ''} ${site.clientName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [siteGroups, siteFilter, siteSearch]);

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* GPS Pre-Prompt when denied */}
      {gpsStatus === 'DENIED' && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <MapPin className="w-5 h-5 text-[#EA580C] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm leading-snug font-medium">
              VigilAMC uses your location to verify site visits and stamp inspection photos while the app is open.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestLiveLocation}
            className="px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-xs shrink-0 shadow-xs active:scale-95 min-h-[40px]"
          >
            Enable GPS
          </button>
        </div>
      )}

      {/* Compact Welcome Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1C1917] via-[#292524] to-[#C2410C] p-5 sm:p-6 text-white shadow-md border border-[#EA580C]/20">
        <Flame className="w-28 h-28 text-white/10 absolute -right-4 -bottom-4 rotate-12 pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-stone-300 font-medium">Welcome back,</span>
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              {userProfile?.fullName?.split(' ')[0] || 'Technician'}
            </h1>
            <p className="text-xs sm:text-sm text-orange-100/90">
              {siteGroups.length === 0
                ? 'No sites assigned yet'
                : `${siteGroups.length} assigned ${siteGroups.length === 1 ? 'site' : 'sites'} · ${overdueTasksCount + dueSoonTasksCount} due`}
            </p>
          </div>

          <button
            type="button"
            onClick={onRequestLiveLocation}
            className={`self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono font-bold transition-colors border ${
              gpsStatus === 'LOCKED'
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                : gpsStatus === 'BASEMENT_CACHED'
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                : 'bg-rose-500/25 text-rose-200 border-rose-400/40'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>
              {gpsStatus === 'LOCKED'
                ? `GPS ±${gpsLocation?.accuracy || 8}m`
                : gpsStatus === 'BASEMENT_CACHED'
                ? 'GPS cached'
                : 'Enable GPS'}
            </span>
          </button>
        </div>
      </div>

      {/* Three Actionable Stat Cards */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <button
          type="button"
          onClick={() => setSiteFilter((prev) => (prev === 'OVERDUE' ? 'ALL' : 'OVERDUE'))}
          className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-colors flex flex-col justify-between min-h-[88px] ${
            siteFilter === 'OVERDUE'
              ? 'bg-red-50 border-[#DC2626] ring-2 ring-[#DC2626]/20'
              : 'bg-white border-[#FED7AA] hover:border-[#DC2626]/60 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
            <span className="text-xs font-bold text-[#DC2626]">Filter</span>
          </div>
          <div className="mt-2">
            <span className="text-2xl font-black text-[#DC2626] block leading-none tabular-nums">
              {overdueTasksCount}
            </span>
            <span className="text-xs font-bold text-[#44403C] block mt-1">
              {t.overdue || 'Overdue'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSiteFilter((prev) => (prev === 'DUE_SOON' ? 'ALL' : 'DUE_SOON'))}
          className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-colors flex flex-col justify-between min-h-[88px] ${
            siteFilter === 'DUE_SOON'
              ? 'bg-amber-50 border-[#D97706] ring-2 ring-[#D97706]/20'
              : 'bg-white border-[#FED7AA] hover:border-[#D97706]/60 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <Clock className="w-4 h-4 text-[#D97706]" />
            <span className="text-xs font-bold text-[#D97706]">Filter</span>
          </div>
          <div className="mt-2">
            <span className="text-2xl font-black text-[#D97706] block leading-none tabular-nums">
              {dueSoonTasksCount}
            </span>
            <span className="text-xs font-bold text-[#44403C] block mt-1">
              Due Soon
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenSyncDiagnostics}
          className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#FED7AA] hover:border-[#EA580C] shadow-xs text-left transition-colors flex flex-col justify-between min-h-[88px]"
        >
          <div className="flex items-center justify-between">
            <RefreshCw className={`w-4 h-4 text-[#EA580C] ${isSyncing ? 'animate-spin' : ''}`} />
            <ChevronRight className="w-4 h-4 text-[#78716C]" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-black text-[#1C1917] block leading-none tabular-nums">
              {pendingSyncCount}
            </span>
            <span className="text-xs font-bold text-[#44403C] block mt-1">
              To Sync
            </span>
          </div>
        </button>
      </div>

      {/* Section Header + Filter Pills */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-5 bg-[#EA580C] rounded-full block" />
            <h2 className="font-display font-black text-base sm:text-lg text-[#1C1917]">
              My Assigned Sites
            </h2>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#FFF0E6] border border-[#FED7AA] text-xs font-extrabold text-[#9A3412]">
            {filteredSites.length} {filteredSites.length === 1 ? 'Building' : 'Buildings'}
          </span>
        </div>

        {/* Search + Quick Filters */}
        {siteGroups.length > 0 && (
          <div className="flex flex-col sm:flex-row gap-2.5">
            {siteGroups.length > 2 && (
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={siteSearch}
                  onChange={(e) => setSiteSearch(e.target.value)}
                  placeholder="Search assigned buildings..."
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-white border border-[#FED7AA] text-sm text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:border-[#EA580C] min-h-[44px]"
                />
              </div>
            )}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
              {(
                [
                  { id: 'ALL', label: 'All Sites' },
                  { id: 'OVERDUE', label: 'Overdue' },
                  { id: 'DUE_SOON', label: 'Due Soon' },
                  { id: 'CLEAR', label: 'Up to Date' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSiteFilter(f.id)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                    siteFilter === f.id
                      ? 'bg-[#C2410C] text-white shadow-xs'
                      : 'bg-white border border-[#FED7AA] text-[#44403C] hover:border-[#EA580C]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Offline Chip */}
      {(!isOnline || cachedDataNotice) && (
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-100 border border-stone-200 text-[#44403C] text-xs font-bold">
          <WifiOff className="w-3.5 h-3.5 text-[#57534E]" />
          <span>{t.offlineSavedDataChip || 'Offline · showing saved data'}</span>
        </div>
      )}

      {/* Building Cards Grouped List */}
      {filteredSites.length === 0 ? (
        tasksFetchError && siteGroups.length === 0 ? (
          <div
            data-testid="home-tasks-fetch-error"
            className="p-8 text-center space-y-3 bg-amber-50/80 border border-amber-200 rounded-3xl"
          >
            <AlertTriangle className="w-9 h-9 text-amber-600 mx-auto" />
            <h3 className="text-base font-bold text-amber-950">
              {t.tasksLoadFailed || "Couldn't load your assigned sites"}
            </h3>
            <p className="text-sm text-amber-800">
              Check your connection and tap retry to refresh your site list.
            </p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-sm shadow-xs min-h-[44px]"
            >
              {t.retryLoading || 'Retry'}
            </button>
          </div>
        ) : siteGroups.length === 0 ? (
          <div
            data-testid="tech-no-assigned-sites"
            className="glass-panel rounded-3xl p-8 text-center space-y-3 border border-[#FED7AA] bg-white"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FFF0E6] border border-[#FED7AA] flex items-center justify-center mx-auto text-[#C2410C]">
              <Building2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-extrabold text-[#1C1917]">No Sites Assigned Yet</h3>
            <p className="text-sm text-[#44403C] max-w-md mx-auto">
              You only see buildings assigned to your account. Ask your agency administrator to assign your sites.
            </p>
          </div>
        ) : (
          <div className="glass-panel rounded-3xl p-8 text-center space-y-2.5 border border-[#FED7AA] bg-white">
            <CheckCircle2 className="w-9 h-9 text-[#059669] mx-auto" />
            <h3 className="text-base font-bold text-[#1C1917]">No sites match this filter</h3>
            <button
              type="button"
              onClick={() => {
                setSiteFilter('ALL');
                setSiteSearch('');
              }}
              className="px-4 py-2 rounded-xl bg-[#FFF0E6] text-[#9A3412] border border-[#FED7AA] text-xs font-bold"
            >
              Show All Assigned Sites
            </button>
          </div>
        )
      ) : (
        <div
          data-testid="tech-grouped-sites-grid"
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {filteredSites.map((site) => {
            const percentChecked =
              site.totalAssets > 0
                ? Math.min(100, Math.round((site.checkedCount / site.totalAssets) * 100))
                : 0;
            const mapsUrl = directionsUrl(mapDestination(site));
            const hasOverdue = site.overdueCount > 0;
            const hasDueSoon = site.dueSoonCount > 0;
            const dueSummary = getDueCountSummary(site);

            return (
              <div
                key={site.id}
                data-testid={`site-group-card-${site.id}`}
                className={`rounded-3xl bg-white p-4 sm:p-5 space-y-3.5 shadow-xs border transition-colors flex flex-col justify-between ${
                  hasOverdue
                    ? 'border-[#DC2626]/40 border-l-4 border-l-[#DC2626]'
                    : hasDueSoon
                    ? 'border-[#D97706]/45 border-l-4 border-l-[#D97706]'
                    : 'border-[#FED7AA] hover:border-[#EA580C]/60'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Row: Building Name & Status Pill */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA] flex items-center justify-center shrink-0 mt-0.5">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-extrabold text-[#1C1917] leading-snug break-words">
                            {site.name}
                          </h3>
                          {site.hasNewSessionTask && (
                            <span className="px-2 py-0.5 rounded-full bg-[#EA580C] text-white font-black text-xs uppercase tracking-wider shrink-0">
                              NEW
                            </span>
                          )}
                        </div>
                        {site.address && (
                          <p className="text-xs text-[#44403C] flex items-start gap-1 mt-1 leading-snug">
                            <MapPin className="w-3.5 h-3.5 text-[#78716C] shrink-0 mt-0.5" />
                            <span className="line-clamp-2">{site.address}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Grouped Due Summary Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
                        hasOverdue
                          ? 'bg-red-50 text-[#DC2626] border-red-200'
                          : hasDueSoon
                          ? 'bg-amber-50 text-[#92400E] border-amber-300'
                          : site.activeTasks.length > 0
                          ? 'bg-[#FFF0E6] text-[#9A3412] border-[#FED7AA]'
                          : 'bg-emerald-50 text-[#047857] border-emerald-200'
                      }`}
                    >
                      {hasOverdue ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      ) : site.activeTasks.length > 0 ? (
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{dueSummary}</span>
                    </span>

                    {site.overdueCount > 0 && (
                      <span className="text-xs font-extrabold text-[#DC2626] tabular-nums">
                        {site.overdueCount} overdue
                      </span>
                    )}
                  </div>

                  {/* Next Due Date + Progress Bar (Only show unit count/progress for explicitly assigned buildings) */}
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    <div className="flex items-center justify-between text-xs text-[#44403C] gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                        <span>
                          Next Due: {safeFormatDueDate(site.earliestDueDate, 'Not scheduled')}
                        </span>
                      </span>
                      {site.isBuildingAssigned ? (
                        <span className="font-bold text-[#9A3412] tabular-nums shrink-0">
                          {site.totalAssets} Units
                        </span>
                      ) : (
                        <span className="font-bold text-[#9A3412] tabular-nums shrink-0">
                          Assigned Tasks Only
                        </span>
                      )}
                    </div>

                    {site.isBuildingAssigned && site.totalAssets > 0 && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-[#57534E] font-semibold tabular-nums">
                          <span>
                            Checklist: {site.checkedCount} / {site.totalAssets}
                          </span>
                          <span className="text-[#C2410C] font-bold">{percentChecked}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#EA580C] to-[#FF8C42] rounded-full transition-all duration-300"
                            style={{ width: `${percentChecked}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Primary Actions */}
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    data-testid={`open-site-btn-${site.id}`}
                    onClick={() =>
                      onOpenSite(site, site.activeTasks.length > 0 ? 'SERVICE' : 'CHECKLIST')
                    }
                    className="btn-flame flex-1 min-h-[46px] py-2.5 px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-extrabold text-sm shadow-xs flex items-center justify-center gap-2 active:scale-[0.98] transition-colors"
                  >
                    <span>Open Site</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Navigate to ${site.name}`}
                    className="min-h-[46px] min-w-[46px] px-3 rounded-xl bg-white hover:bg-[#FFF8F2] border border-[#FED7AA] text-[#1C1917] font-bold text-xs flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Navigation className="w-4 h-4 text-[#C2410C]" />
                    <span className="hidden sm:inline">{isIosApp() ? 'Apple Maps' : 'Maps'}</span>
                  </a>

                  {site.clientPhone && (
                    <a
                      href={`tel:${site.clientPhone}`}
                      aria-label={`Call ${site.name}`}
                      className="min-h-[46px] min-w-[46px] px-3 rounded-xl bg-white hover:bg-[#FFF8F2] border border-[#FED7AA] text-[#1C1917] font-bold text-xs flex items-center justify-center shrink-0"
                    >
                      <Phone className="w-4 h-4 text-[#C2410C]" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface UnifiedSiteDetailViewProps {
  site: SiteGroup;
  detailTab: 'SERVICE' | 'CHECKLIST';
  onChangeDetailTab: (tab: 'SERVICE' | 'CHECKLIST') => void;
  activeFloorFilter: string;
  onChangeFloorFilter: (floor: string) => void;
  sessionNewTaskIds: Set<string>;
  currentLang: SupportedLanguage;
  t: TranslationDictionary;
  taskT: TaskActionDictionary;
  getLiveTaskDue: (task: any) => { state: string; diff: number; label: string };
  onBack: () => void;
  onOpenGuardSignoff: () => void;
  onOpenWorkOrder: (task: any) => void;
  onStartWorkOrder: (task: any) => void;
  onInspectAsset: (asset: any) => void;
}

export function UnifiedSiteDetailView({
  site,
  detailTab,
  onChangeDetailTab,
  activeFloorFilter,
  onChangeFloorFilter,
  sessionNewTaskIds,
  currentLang,
  t,
  taskT,
  getLiveTaskDue,
  onBack,
  onOpenGuardSignoff,
  onOpenWorkOrder,
  onStartWorkOrder,
  onInspectAsset,
}: UnifiedSiteDetailViewProps) {
  const [serviceFilter, setServiceFilter] = useState<'ACTIVE' | 'OVERDUE' | 'ALL'>('ACTIVE');

  const availableFloors = useMemo(
    () =>
      Array.from(
        new Set((site.equipments || []).map((eq: any) => eq.floorZone).filter(Boolean))
      ) as string[],
    [site.equipments]
  );

  const filteredAssets = useMemo(() => {
    const list = site.equipments || [];
    if (activeFloorFilter === 'ALL') return list;
    return list.filter((eq: any) => eq.floorZone === activeFloorFilter);
  }, [site.equipments, activeFloorFilter]);

  const filteredTasks = useMemo(() => {
    if (serviceFilter === 'OVERDUE') {
      return site.activeTasks.filter((task) => getLiveTaskDue(task).state === 'EXPIRED');
    }
    if (serviceFilter === 'ACTIVE') {
      return site.activeTasks;
    }
    return site.tasks;
  }, [site.tasks, site.activeTasks, serviceFilter, getLiveTaskDue]);

  const mapsUrl = directionsUrl(mapDestination(site));

  return (
    <div data-testid="unified-site-detail-view" className="p-4 sm:p-6 space-y-4">
      {/* Top Bar: Back + Site Quick Info */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          data-testid="site-detail-back-btn"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#FED7AA] text-[#1C1917] font-bold text-sm hover:border-[#EA580C] transition-colors shadow-xs"
        >
          <ArrowLeft className="w-4 h-4 text-[#C2410C]" />
          <span>My Sites</span>
        </button>

        <div className="flex items-center gap-2">
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#FED7AA] hover:border-[#EA580C] text-[#1C1917] font-bold text-xs flex items-center gap-1.5 shadow-xs"
          >
            <Navigation className="w-4 h-4 text-[#C2410C]" />
            <span>{isIosApp() ? 'Apple Maps' : 'Navigate'}</span>
          </a>
          {site.clientPhone && (
            <a
              href={`tel:${site.clientPhone}`}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#FED7AA] hover:border-[#EA580C] text-[#1C1917] font-bold text-xs flex items-center gap-1.5 shadow-xs"
            >
              <Phone className="w-4 h-4 text-[#C2410C]" />
              <span>Call</span>
            </a>
          )}
          <button
            type="button"
            onClick={onOpenGuardSignoff}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs"
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Guard Sign-Off</span>
          </button>
        </div>
      </div>

      {/* Building Identity Card */}
      <div className="bg-white border border-[#FED7AA] rounded-2xl p-4 sm:p-5 shadow-xs space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-black text-[#1C1917] leading-snug">{site.name}</h2>
            {site.address && (
              <p className="text-xs sm:text-sm text-[#44403C] flex items-start gap-1.5 mt-1">
                <MapPin className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" />
                <span>{site.address}</span>
              </p>
            )}
          </div>
          {site.isBuildingAssigned ? (
            <span className="px-3 py-1 rounded-full bg-[#FFF0E6] border border-[#FED7AA] text-xs font-extrabold text-[#9A3412] shrink-0">
              {site.checkedCount} / {site.totalAssets} Checked
            </span>
          ) : (
            <span className="px-3 py-1 rounded-full bg-[#FFF0E6] border border-[#FED7AA] text-xs font-extrabold text-[#9A3412] shrink-0">
              {site.activeTasks.length} Assigned {site.activeTasks.length === 1 ? 'Task' : 'Tasks'}
            </span>
          )}
        </div>
      </div>

      {/* Unified 2-Tab Switcher: Show Site Checklist ONLY if the agency owner assigned this building */}
      {site.isBuildingAssigned ? (
        <div
          role="tablist"
          aria-label="Site workflow sections"
          className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-white border border-[#FED7AA] shadow-xs"
        >
          <button
            type="button"
            role="tab"
            data-testid="site-tab-service"
            aria-selected={detailTab === 'SERVICE'}
            onClick={() => onChangeDetailTab('SERVICE')}
            className={`min-h-[46px] px-3 py-2.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-colors ${
              detailTab === 'SERVICE'
                ? 'bg-[#C2410C] text-white shadow-xs'
                : 'text-[#44403C] hover:bg-[#FFF8F2]'
            }`}
          >
            <Wrench className="w-4 h-4 shrink-0" />
            <span>Equipment Service</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                detailTab === 'SERVICE'
                  ? 'bg-white/20 text-white'
                  : site.overdueCount > 0
                  ? 'bg-red-100 text-[#DC2626]'
                  : 'bg-[#FFF0E6] text-[#9A3412]'
              }`}
            >
              {site.activeTasks.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="site-tab-checklist"
            aria-selected={detailTab === 'CHECKLIST'}
            onClick={() => onChangeDetailTab('CHECKLIST')}
            className={`min-h-[46px] px-3 py-2.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-colors ${
              detailTab === 'CHECKLIST'
                ? 'bg-[#C2410C] text-white shadow-xs'
                : 'text-[#44403C] hover:bg-[#FFF8F2]'
            }`}
          >
            <FileCheck2 className="w-4 h-4 shrink-0" />
            <span>Site Checklist</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                detailTab === 'CHECKLIST'
                  ? 'bg-white/20 text-white'
                  : 'bg-stone-100 text-[#44403C]'
              }`}
            >
              {site.equipments.length}
            </span>
          </button>
        </div>
      ) : null}

      {/* TAB A: EQUIPMENT SERVICE (Always shown when building is task-only, or when SERVICE tab is active) */}
      {(detailTab === 'SERVICE' || !site.isBuildingAssigned) && (
        <div data-testid="site-service-panel" className="space-y-3.5">
          {site.tasks.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
              {(
                [
                  { id: 'ACTIVE', label: `Due (${site.activeTasks.length})` },
                  { id: 'OVERDUE', label: `Overdue (${site.overdueCount})` },
                  { id: 'ALL', label: `All (${site.tasks.length})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setServiceFilter(pill.id)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                    serviceFilter === pill.id
                      ? 'bg-[#1C1917] text-white'
                      : 'bg-white border border-[#FED7AA] text-[#44403C] hover:border-[#EA580C]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}

          {filteredTasks.length === 0 ? (
            <div className="bg-white border border-[#FED7AA] rounded-3xl p-8 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-[#059669] mx-auto" />
              <h3 className="text-base font-extrabold text-[#1C1917]">
                No pending service tasks for this site
              </h3>
              <p className="text-sm text-[#44403C]">
                {site.isBuildingAssigned
                  ? 'Switch to the Site Checklist tab to inspect fire assets at this assigned building.'
                  : 'All tasks assigned to you for this building are complete.'}
              </p>
              {site.isBuildingAssigned && (
                <button
                  type="button"
                  onClick={() => onChangeDetailTab('CHECKLIST')}
                  className="px-4 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-sm min-h-[44px]"
                >
                  Open Site Checklist
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredTasks.map((task: any) => {
                const isCompleted = task.status === 'COMPLETED';
                const isCancelled = task.status === 'CANCELLED';
                const liveDue = getLiveTaskDue(task);
                const formattedDue = safeFormatDueDate(task.dueDate, 'No due date');

                const dueBadgeText =
                  formattedDue === 'No due date'
                    ? 'Not scheduled'
                    : liveDue.diff < 0
                    ? `${Math.abs(liveDue.diff)}d overdue`
                    : liveDue.diff === 0
                    ? 'Due today'
                    : liveDue.diff === 1
                    ? 'Due tomorrow'
                    : liveDue.state === 'DUE_SOON'
                    ? `Due in ${liveDue.diff}d`
                    : `Due ${formattedDue}`;

                const dueBadgeStyle =
                  formattedDue === 'No due date'
                    ? 'bg-stone-100 text-[#44403C] border-stone-200'
                    : liveDue.state === 'EXPIRED'
                    ? 'bg-red-50 text-[#DC2626] border-red-200'
                    : liveDue.state === 'DUE_SOON'
                    ? 'bg-amber-50 text-[#92400E] border-amber-300'
                    : 'bg-emerald-50 text-[#047857] border-emerald-200';

                return (
                  <div
                    key={task.id}
                    data-testid={`site-task-card-${task.id}`}
                    className={`bg-white border border-[#FED7AA] rounded-2xl p-4 space-y-3 shadow-xs flex flex-col justify-between ${
                      isCancelled ? 'opacity-50 line-through' : ''
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className="text-sm sm:text-base font-extrabold text-[#1C1917] leading-snug">
                              {task.title}
                            </h4>
                            {sessionNewTaskIds.has(task.id) && (
                              <span className="px-2 py-0.5 rounded-full bg-[#EA580C] text-white font-black text-xs uppercase shrink-0">
                                NEW
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-[#57534E] mt-1 font-semibold">
                            <Layers className="w-3.5 h-3.5 text-[#C2410C] shrink-0" />
                            <span className="truncate">{task.floorZone || 'General Zone'}</span>
                            {task.equipment?.qrCode && (
                              <span className="font-mono text-[#9A3412]">
                                · {task.equipment.qrCode}
                              </span>
                            )}
                          </div>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-full border text-xs font-extrabold tabular-nums shrink-0 ${dueBadgeStyle}`}
                        >
                          {dueBadgeText}
                        </span>
                      </div>

                      {task.description && (
                        <p className="text-xs sm:text-sm text-[#44403C] line-clamp-2 leading-relaxed">
                          {task.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-[#44403C] font-semibold tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-[#78716C]" />
                          <span>Due: {formattedDue}</span>
                        </span>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold font-mono uppercase ${
                              isCompleted
                                ? 'bg-emerald-100 text-[#047857]'
                                : task.status === 'IN_PROGRESS'
                                ? 'bg-amber-100 text-[#92400E]'
                                : 'bg-[#FFF0E6] text-[#9A3412]'
                            }`}
                          >
                            {task.status}
                          </span>
                          {task.source === 'WORK_ORDER' && task.actionTaken && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FEE6E0] text-[#9A3412] border border-[#EA580C]/30 text-xs font-extrabold">
                              {getActionTakenLabel(task.actionTaken, currentLang)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="pt-1">
                      {task.source === 'WORK_ORDER' ? (
                        task.status !== 'IN_PROGRESS' && !isCompleted ? (
                          <button
                            type="button"
                            data-testid={`open-task-detail-btn-${task.id}`}
                            onClick={() => {
                              onStartWorkOrder(task);
                              onOpenWorkOrder(task);
                            }}
                            className="btn-flame w-full min-h-[48px] py-2.5 px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-extrabold text-sm shadow-xs flex items-center justify-center gap-2 active:scale-[0.98]"
                          >
                            <Flame className="w-4 h-4" />
                            <span>{t.startTask || 'Start Task'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`open-task-detail-btn-${task.id}`}
                            onClick={() => onOpenWorkOrder(task)}
                            className="btn-flame w-full min-h-[48px] py-2.5 px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-extrabold text-sm shadow-xs flex items-center justify-center gap-2 active:scale-[0.98]"
                          >
                            <FileCheck2 className="w-4 h-4" />
                            <span>{taskT.taskOpenDetails || 'Open Task Details'}</span>
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const fullAsset =
                              site.equipments.find((eq: any) => eq.id === task.equipmentId) ||
                              task.equipment;
                            if (fullAsset) {
                              onInspectAsset(fullAsset);
                            } else {
                              onChangeDetailTab('CHECKLIST');
                            }
                          }}
                          className="w-full min-h-[48px] py-2.5 px-4 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white font-extrabold text-sm shadow-xs flex items-center justify-center gap-2 active:scale-[0.98]"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Inspect &amp; Mark Serviced</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB B: SITE CHECKLIST (ONLY for buildings explicitly assigned by the agency owner) */}
      {site.isBuildingAssigned && detailTab === 'CHECKLIST' && (
        <div data-testid="site-checklist-panel" className="space-y-4">
          {/* Floor / Zone Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => onChangeFloorFilter('ALL')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                activeFloorFilter === 'ALL'
                  ? 'bg-[#C2410C] text-white shadow-xs'
                  : 'bg-white border border-[#FED7AA] text-[#44403C]'
              }`}
            >
              All Units ({site.equipments.length})
            </button>
            {availableFloors.map((fl) => (
              <button
                key={fl}
                type="button"
                onClick={() => onChangeFloorFilter(fl)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                  activeFloorFilter === fl
                    ? 'bg-[#C2410C] text-white shadow-xs'
                    : 'bg-white border border-[#FED7AA] text-[#44403C]'
                }`}
              >
                {fl}
              </button>
            ))}
          </div>

          {filteredAssets.length === 0 ? (
            <div className="bg-white border border-[#FED7AA] rounded-3xl p-8 text-center space-y-2">
              <Building2 className="w-9 h-9 text-[#78716C] mx-auto" />
              <h3 className="text-base font-bold text-[#1C1917]">No fire assets in this zone</h3>
              <p className="text-sm text-[#44403C]">
                Select another floor or ask your admin to register assets for this site.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredAssets.map((asset: any) => {
                const isChecked = asset.isCheckedToday || asset.isCheckedCycle;
                const chip = dueChip(asset.nextDueDate);
                const formattedDue = safeFormatDueDate(asset.nextDueDate, 'No due date');

                return (
                  <div
                    key={asset.id}
                    className="bg-white border border-[#FED7AA] rounded-2xl p-4 space-y-3 hover:border-[#EA580C]/60 transition-colors shadow-xs flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-base font-black text-[#1C1917]">
                              {asset.qrCode || asset.id}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-[#FFF0E6] text-[#9A3412] border border-[#FED7AA]">
                              {asset.capacity || asset.type || 'Fire Unit'}
                            </span>
                          </div>
                          <p className="text-sm text-[#44403C] font-medium truncate">
                            {asset.location || 'Location not set'}
                          </p>
                        </div>

                        {isChecked ? (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-[#047857] border border-emerald-200 text-xs font-extrabold flex items-center gap-1 shrink-0">
                            <Check className="w-3.5 h-3.5" />
                            <span>DONE</span>
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-[#92400E] border border-amber-300 text-xs font-extrabold shrink-0">
                            PENDING
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-stone-100 tabular-nums">
                        <span className="text-[#57534E] font-semibold">
                          Due: <strong className="text-[#1C1917]">{formattedDue}</strong>
                        </span>
                        {chip.state !== 'NONE' && (
                          <span
                            className={`font-extrabold ${
                              chip.state === 'EXPIRED'
                                ? 'text-[#DC2626]'
                                : chip.state === 'DUE_SOON'
                                ? 'text-[#D97706]'
                                : 'text-[#059669]'
                            }`}
                          >
                            {chip.label}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectAsset(asset)}
                      className="btn-flame w-full min-h-[48px] py-3 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-extrabold text-sm flex items-center justify-between px-4 transition-colors active:scale-[0.98]"
                    >
                      <span>Mark Serviced · 6-Sec Check</span>
                      <ChevronRight className="w-4 h-4 text-white" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface TechnicianBottomNavProps {
  activeTab: TechnicianBottomTab;
  overdueCount: number;
  unreadMessagesCount: number;
  pendingSyncCount: number;
  onSelectTab: (tab: TechnicianBottomTab) => void;
}

export function TechnicianBottomNav({
  activeTab,
  overdueCount,
  unreadMessagesCount,
  pendingSyncCount,
  onSelectTab,
}: TechnicianBottomNavProps) {
  return (
    <nav
      aria-label="Technician navigation"
      data-testid="tech-bottom-nav"
      className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#FED7AA] shadow-[0_-4px_20px_-10px_rgba(28,25,23,0.16)]"
    >
      <div className="max-w-3xl mx-auto grid grid-cols-4 px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        {/* 1. My Sites (Home) */}
        <button
          type="button"
          data-testid="bottom-nav-sites"
          onClick={() => onSelectTab('SITES')}
          className={`min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 transition-colors relative ${
            activeTab === 'SITES'
              ? 'text-[#C2410C] bg-[#FFF0E6] font-extrabold'
              : 'text-[#57534E] hover:text-[#1C1917] font-semibold'
          }`}
        >
          <div className="relative">
            <Building2 className="w-5 h-5" />
            {overdueCount > 0 && (
              <span className="absolute -top-1.5 -right-3 min-w-[20px] h-[20px] px-1 rounded-full bg-[#DC2626] text-white text-xs leading-[20px] font-extrabold text-center">
                {overdueCount > 99 ? '99+' : overdueCount}
              </span>
            )}
          </div>
          <span className="text-xs leading-none">My Sites</span>
        </button>

        {/* 2. History */}
        <button
          type="button"
          data-testid="bottom-nav-history"
          onClick={() => onSelectTab('HISTORY')}
          className={`min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 transition-colors ${
            activeTab === 'HISTORY'
              ? 'text-[#C2410C] bg-[#FFF0E6] font-extrabold'
              : 'text-[#57534E] hover:text-[#1C1917] font-semibold'
          }`}
        >
          <HistoryIcon className="w-5 h-5" />
          <span className="text-xs leading-none">History</span>
        </button>

        {/* 3. Messages */}
        <Link
          href="/technician/messages"
          data-testid="bottom-nav-messages"
          className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[#57534E] hover:text-[#C2410C] font-semibold transition-colors relative"
        >
          <div className="relative">
            <MessageSquare className="w-5 h-5" />
            {unreadMessagesCount > 0 && (
              <span
                data-testid="bottom-nav-messages-badge"
                className="absolute -top-1.5 -right-3 min-w-[20px] h-[20px] px-1 rounded-full bg-[#C2410C] text-white text-xs leading-[20px] font-extrabold text-center"
              >
                {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
              </span>
            )}
          </div>
          <span className="text-xs leading-none">Messages</span>
        </Link>

        {/* 4. Profile */}
        <button
          type="button"
          data-testid="bottom-nav-profile"
          onClick={() => onSelectTab('PROFILE')}
          className={`min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 transition-colors relative ${
            activeTab === 'PROFILE'
              ? 'text-[#C2410C] bg-[#FFF0E6] font-extrabold'
              : 'text-[#57534E] hover:text-[#1C1917] font-semibold'
          }`}
        >
          <div className="relative">
            <User className="w-5 h-5" />
            {pendingSyncCount > 0 && (
              <span className="absolute -top-1 -right-2 w-2.5 h-2.5 rounded-full bg-[#EA580C] ring-2 ring-white" />
            )}
          </div>
          <span className="text-xs leading-none">Profile</span>
        </button>
      </div>
    </nav>
  );
}
