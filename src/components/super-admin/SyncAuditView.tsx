'use client';

import React, { useState, useMemo } from 'react';
import { DashboardModalPortal } from '@/components/admin/DashboardModalPortal';
import {
  Cloud,
  AlertCircle,
  History,
  RefreshCw,
  Loader2,
  X,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AdminAuditLogRow,
  OverviewMetrics,
  SyncQueueRow,
  downloadTextFile,
  formatAdminDateTime,
  formatIstTime,
} from './types';
import { todayCalendarDateString } from '@/lib/dates';

interface SyncAuditViewProps {
  metrics: OverviewMetrics | null;
  auditLogs: AdminAuditLogRow[];
  syncItems: SyncQueueRow[];
  loading: boolean;
  error: string | null;
  globalSearch: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
}

type LogFilter = 'ALL' | 'ERROR' | 'BILLING' | 'ADMIN' | 'COUPON';

interface UnifiedEventRow {
  id: string;
  kind: 'SYNC_ERROR' | 'SYNC_PENDING' | 'BILLING' | 'ADMIN' | 'COUPON';
  timestamp: string;
  code: string;
  actor: string;
  context: string;
  payload: Record<string, any>;
}

export function SyncAuditView({
  metrics,
  auditLogs,
  syncItems,
  loading,
  error,
  globalSearch,
  getAuthHeaders,
  onRefresh,
}: SyncAuditViewProps) {
  const [filter, setFilter] = useState<LogFilter>('ALL');
  const [retrying, setRetrying] = useState(false);
  const [inspected, setInspected] = useState<UnifiedEventRow | null>(null);

  const unifiedRows = useMemo<UnifiedEventRow[]>(() => {
    const syncRows: UnifiedEventRow[] = syncItems.map((s) => ({
      id: `sync_${s.id}`,
      kind: s.status === 'FAILED' ? 'SYNC_ERROR' : 'SYNC_PENDING',
      timestamp: s.createdAt,
      code: s.status === 'FAILED' ? `SYNC_FAILED_${s.actionType}` : `SYNC_PENDING_${s.actionType}`,
      actor: `Tech · ${s.technicianName}`,
      context: `${s.organizationName} · ${s.errorMessage || 'Queued offline technician sync item'}`,
      payload: s,
    }));

    const auditRows: UnifiedEventRow[] = auditLogs.map((log) => {
      const isBilling = log.action === 'CHANGE_SUBSCRIPTION';
      const isCoupon = log.action.includes('COUPON');
      const details = log.actionDetails || {};
      const summary = details.targetEmail
        ? `${details.targetEmail}${details.newPlan ? ` -> ${details.newPlan}` : ''}${
            details.newStatus ? ` (${details.newStatus})` : ''
          }`
        : details.code
        ? `Coupon ${details.code}`
        : details.organizationName
        ? `${details.organizationName} feature flags`
        : `${log.targetType} ${log.targetId}`;

      return {
        id: `audit_${log.id}`,
        kind: isBilling ? 'BILLING' : isCoupon ? 'COUPON' : 'ADMIN',
        timestamp: log.timestamp,
        code: log.action,
        actor: log.adminEmail || log.adminId,
        context: summary,
        payload: {
          id: log.id,
          action: log.action,
          adminEmail: log.adminEmail,
          targetType: log.targetType,
          targetId: log.targetId,
          ipAddress: log.ipAddress,
          timestamp: log.timestamp,
          details: log.actionDetails,
        },
      };
    });

    return [...syncRows, ...auditRows].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [auditLogs, syncItems]);

  const counts = useMemo(() => {
    let errors = 0;
    let billing = 0;
    let admin = 0;
    let coupons = 0;
    for (const r of unifiedRows) {
      if (r.kind === 'SYNC_ERROR' || r.kind === 'SYNC_PENDING') errors += 1;
      else if (r.kind === 'BILLING') billing += 1;
      else if (r.kind === 'COUPON') coupons += 1;
      else admin += 1;
    }
    return { all: unifiedRows.length, errors, billing, admin, coupons };
  }, [unifiedRows]);

  const filteredRows = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (filter === 'ERROR' && row.kind !== 'SYNC_ERROR' && row.kind !== 'SYNC_PENDING') return false;
      if (filter === 'BILLING' && row.kind !== 'BILLING') return false;
      if (filter === 'ADMIN' && row.kind !== 'ADMIN') return false;
      if (filter === 'COUPON' && row.kind !== 'COUPON') return false;
      if (q) {
        const hay = `${row.code} ${row.actor} ${row.context}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedRows, filter, globalSearch]);

  const failedSyncCount = metrics?.syncHealth?.failedCount ?? 0;

  const handleRetryFailed = async () => {
    if (failedSyncCount === 0) {
      toast.info('No failed sync jobs in queue.');
      return;
    }
    setRetrying(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/sync/retry', {
        method: 'POST',
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to retry sync jobs.');
      }
      toast.success(json.message || 'Queued failed sync jobs for retry.');
      await onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'Could not retry failed syncs.');
    } finally {
      setRetrying(false);
    }
  };

  const handleExportJson = () => {
    downloadTextFile(
      `vigilamc-audit-logs-${todayCalendarDateString()}.json`,
      JSON.stringify(filteredRows, null, 2),
      'application/json'
    );
    toast.success(`Exported ${filteredRows.length} audit & sync events (JSON).`);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page Title Row */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold text-[#1C1917] tracking-tight">
            Sync Health &amp; Audit Logs
          </h1>
          <p className="text-sm text-[#44403C]">
            Monitor offline technician sync retries and immutable Super Admin mutations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="btn-liquid-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#EA580C]" />
            Export JSON
          </button>
          <button
            type="button"
            disabled={retrying || failedSyncCount === 0}
            onClick={handleRetryFailed}
            className="btn-flame inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {retrying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Retry Failed ({failedSyncCount})
          </button>
        </div>
      </section>

      {/* Health KPI Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#44403C]">Offline Sync Rate (24h)</h2>
            <Cloud className="w-5 h-5 text-[#EA580C]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
              {metrics?.syncHealth?.syncRatePct ?? 100}%
            </p>
            <span className="text-xs font-bold text-[#059669] tabular-nums">
              {metrics?.syncHealth?.synced24h ?? 0} synced
            </span>
          </div>
          <p className="text-xs text-[#44403C]">
            GPS-stamped technician inspections &amp; repairs
          </p>
        </article>

        <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#44403C]">Active Sync Errors</h2>
            <AlertCircle className="w-5 h-5 text-[#EA580C]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
              {failedSyncCount}
            </p>
            <span
              className={`text-xs font-bold ${
                failedSyncCount > 0 ? 'text-[#DC2626]' : 'text-[#059669]'
              }`}
            >
              {failedSyncCount > 0 ? 'Action Needed' : 'All Clear'}
            </span>
          </div>
          <p className="text-xs text-[#44403C]">
            {metrics?.syncHealth?.pendingCount ?? 0} queued pending retries
          </p>
        </article>

        <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#44403C]">Admin Events (24h)</h2>
            <History className="w-5 h-5 text-[#EA580C]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
              {metrics?.adminEvents24h ?? 0}
            </p>
            <span className="text-xs font-semibold text-[#44403C]">Verified</span>
          </div>
          <p className="text-xs text-[#44403C]">Access, plans, flags, and coupons</p>
        </article>
      </section>

      {error && (
        <div className="rounded-2xl bg-[#FEF2F2]/90 border border-[#FECACA] p-4 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#B91C1C]">{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-xl bg-white border border-[#FECACA] text-xs font-bold text-[#B91C1C] cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filterable Event Table */}
      <section className="lg-table-shell rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#FED7AA]/50 bg-white/45 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                ['ALL', `All Events (${counts.all})`],
                ['ERROR', `Sync Queue (${counts.errors})`],
                ['BILLING', `Billing & Plans (${counts.billing})`],
                ['ADMIN', `Access & Flags (${counts.admin})`],
                ['COUPON', `Coupons (${counts.coupons})`],
              ] as Array<[LogFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  filter === key ? 'lg-chip-active' : 'lg-chip'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-xs text-[#44403C] tabular-nums">IST (UTC+05:30)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#FFF8F2]/75 border-b border-[#FED7AA]/45">
              <tr className="text-xs font-semibold text-[#44403C]">
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Event Code</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Agency &amp; Context</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FED7AA]/35 text-sm">
              {loading && unifiedRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    Loading sync &amp; audit events...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    No events match this filter yet.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const badgeClass =
                    row.kind === 'SYNC_ERROR' || row.code.includes('SUSPEND') || row.code.includes('DELETE')
                      ? 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                      : row.code.includes('IMPERSONATE')
                      ? 'bg-[#FFF0E6] text-[#9A3412] border border-[#EA580C]/50'
                      : row.code.includes('APPROVE') || row.code.includes('CREATE')
                      ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                      : row.kind === 'SYNC_PENDING'
                      ? 'bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]'
                      : 'bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]';

                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-white/60 transition-colors"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs text-[#44403C] whitespace-nowrap tabular-nums">
                        {formatIstTime(row.timestamp)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-block font-mono text-xs px-2 py-0.5 rounded-md font-semibold ${badgeClass}`}
                        >
                          {row.code}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#44403C] whitespace-nowrap">
                        {row.actor}
                      </td>
                      <td className="px-4 py-3.5 text-sm text-[#1C1917] max-w-md truncate">
                        {row.context}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspected(row)}
                          className="btn-liquid-secondary px-3 py-1 rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Event Inspector Modal */}
      {inspected && (
        <DashboardModalPortal>
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#1C1917]/35 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Inspect event payload"
        >
          <div className="glass-dialog w-full max-w-xl rounded-3xl overflow-hidden">
            <div className="px-5 py-4 bg-white/55 border-b border-[#FED7AA]/50 flex items-center justify-between gap-3">
              <div>
                <span className="font-mono text-xs font-bold text-[#EA580C]">
                  {inspected.code}
                </span>
                <p className="text-xs text-[#44403C] mt-0.5">
                  {inspected.actor} · {formatAdminDateTime(inspected.timestamp)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspected(null)}
                className="p-1.5 rounded-xl text-[#44403C] hover:bg-white/80 hover:text-[#1C1917] cursor-pointer"
                aria-label="Close inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-sm font-semibold text-[#1C1917]">{inspected.context}</p>
              <pre className="p-4 rounded-xl bg-[#FFF8F2]/85 border border-[#FED7AA]/60 text-xs font-mono text-[#1C1917] overflow-x-auto max-h-80">
                {JSON.stringify(inspected.payload, null, 2)}
              </pre>
            </div>
          </div>
        </div>
        </DashboardModalPortal>
      )}
    </div>
  );
}
