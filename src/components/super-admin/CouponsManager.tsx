'use client';

import React, { useState, useMemo } from 'react';
import {
  Ticket,
  Gift,
  Tag,
  Trash2,
  Copy,
  Check,
  Download,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AdminCouponRow,
  OverviewMetrics,
  downloadTextFile,
  formatAdminDate,
} from './types';
import { todayCalendarDateString } from '@/lib/dates';
import { StitchSwitch } from './StitchSwitch';
import { ConfirmActionDialog } from './ConfirmActionDialog';

interface CouponsManagerProps {
  coupons: AdminCouponRow[];
  metrics: OverviewMetrics | null;
  loading: boolean;
  error: string | null;
  globalSearch: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onOpenCreateModal: () => void;
  onRefresh: () => Promise<void>;
}

export function CouponsManager({
  coupons,
  metrics,
  loading,
  error,
  globalSearch,
  getAuthHeaders,
  onOpenCreateModal,
  onRefresh,
}: CouponsManagerProps) {
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'PAUSED'>('ALL');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCouponRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const counts = useMemo(() => {
    let active = 0;
    let paused = 0;
    for (const c of coupons) {
      if (c.effectiveStatus === 'ACTIVE') active += 1;
      else paused += 1;
    }
    return { all: coupons.length, active, paused };
  }, [coupons]);

  const filteredCoupons = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return coupons.filter((c) => {
      if (filter === 'ACTIVE' && c.effectiveStatus !== 'ACTIVE') return false;
      if (filter === 'PAUSED' && c.effectiveStatus === 'ACTIVE') return false;
      if (q && !c.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [coupons, filter, globalSearch]);

  const handleToggleActive = async (coupon: AdminCouponRow) => {
    setTogglingId(coupon.id);
    try {
      const headers = await getAuthHeaders();
      const nextActive = !coupon.isActive;
      const res = await fetch(`/api/admin/coupons/${encodeURIComponent(coupon.id)}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to toggle coupon status.');
      }
      toast.success(`Coupon "${coupon.code}" ${nextActive ? 'enabled' : 'paused'}.`);
      await onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update coupon status.');
      await onRefresh();
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/coupons/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to delete coupon.');
      }
      toast.success(json.message || `Coupon "${deleteTarget.code}" deleted.`);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err: any) {
      const msg = err?.message || 'Could not delete coupon.';
      setDeleteError(msg);
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyCode = async (coupon: AdminCouponRow) => {
    try {
      await navigator.clipboard.writeText(coupon.code);
      setCopiedId(coupon.id);
      toast.success(`Copied ${coupon.code}`);
      setTimeout(() => setCopiedId((prev) => (prev === coupon.id ? null : prev)), 1500);
    } catch {
      toast.error('Clipboard copy unavailable.');
    }
  };

  const formatCouponDiscountSummary = (c: AdminCouponRow) => {
    const fmt = (val: number) =>
      c.discountType === 'PERCENTAGE'
        ? `${val}%`
        : `₹${val.toLocaleString('en-IN')}`;
    const cycle = (c.applicableCycle || 'BOTH').toUpperCase();
    if (cycle === 'MONTHLY') return `${fmt(c.discountValue)} off`;
    if (cycle === 'YEARLY') return `${fmt(c.yearlyDiscountValue ?? c.discountValue)} off`;
    if (c.yearlyDiscountValue !== null && c.yearlyDiscountValue !== undefined && c.yearlyDiscountValue !== c.discountValue) {
      return `Mo: ${fmt(c.discountValue)} · Yr: ${fmt(c.yearlyDiscountValue)}`;
    }
    return `${fmt(c.discountValue)} off`;
  };

  const formatCycleBadge = (cycle?: string) => {
    const c = (cycle || 'BOTH').toUpperCase();
    if (c === 'MONTHLY') return { label: 'Monthly only', cls: 'bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]' };
    if (c === 'YEARLY') return { label: 'Yearly only', cls: 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]' };
    return { label: 'Monthly & Yearly', cls: 'bg-white/75 text-[#44403C] border border-[#FED7AA]/70' };
  };

  const handleExportCsv = () => {
    const header = 'Code,DiscountType,MonthlyDiscount,YearlyDiscount,ApplicableCycle,UsedCount,MaxUses,Status,ExpiresAt\n';
    const rows = filteredCoupons
      .map(
        (c) =>
          `"${c.code}","${c.discountType}",${c.discountValue},${c.yearlyDiscountValue ?? c.discountValue},"${
            c.applicableCycle || 'BOTH'
          }",${c.usedCount},${c.maxUses ?? 'Unlimited'},"${c.effectiveStatus}","${c.expiresAt || ''}"`
      )
      .join('\n');
    downloadTextFile(
      `vigilamc-coupons-${todayCalendarDateString()}.csv`,
      header + rows,
      'text/csv;charset=utf-8'
    );
    toast.success(`Exported ${filteredCoupons.length} coupon records (CSV).`);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page Title Row */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold text-[#1C1917] tracking-tight">
            Promo Coupons &amp; Free Demo Codes
          </h1>
          <p className="text-sm text-[#44403C]">
            Issue 100% free demo codes or percentage/fixed discounts, manage usage caps, and track live checkout redemptions.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="btn-liquid-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#EA580C]" />
          Export Redemptions
        </button>
      </section>

      {/* Coupon KPI Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#44403C]">Active Codes</h2>
            <Ticket className="w-5 h-5 text-[#EA580C]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
              {metrics?.activeCoupons ?? counts.active}
            </p>
            <span className="text-xs font-semibold text-[#44403C] tabular-nums">
              {metrics?.pausedCoupons ?? counts.paused} paused
            </span>
          </div>
          <p className="text-xs text-[#44403C]">Live on vigilamc.com /pricing checkout</p>
        </article>

        <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#44403C]">Total Redemptions</h2>
            <Gift className="w-5 h-5 text-[#EA580C]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
              {metrics?.totalCouponRedemptions ?? 0}
            </p>
            <span className="text-xs font-bold text-[#059669]">Verified</span>
          </div>
          <p className="text-xs text-[#44403C]">Tracked via atomic public.coupons counter</p>
        </article>

        <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#44403C]">Total Issued Codes</h2>
            <Tag className="w-5 h-5 text-[#EA580C]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
              {coupons.length}
            </p>
            <span className="text-xs font-semibold text-[#44403C]">All time</span>
          </div>
          <p className="text-xs text-[#44403C]">100% free demo &amp; discount codes</p>
        </article>
      </section>

      {error && (
        <div className="rounded-2xl bg-[#FEF2F2]/90 border border-[#FECACA] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B91C1C]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-xl bg-white border border-[#FECACA] text-xs font-bold text-[#B91C1C] cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Coupons Table */}
      <section className="lg-table-shell rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#FED7AA]/50 bg-white/45 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                filter === 'ALL' ? 'lg-chip-active' : 'lg-chip'
              }`}
            >
              All ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setFilter('ACTIVE')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                filter === 'ACTIVE' ? 'lg-chip-active' : 'lg-chip'
              }`}
            >
              Active ({counts.active})
            </button>
            <button
              type="button"
              onClick={() => setFilter('PAUSED')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                filter === 'PAUSED' ? 'lg-chip-active' : 'lg-chip'
              }`}
            >
              Paused / Expired ({counts.paused})
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenCreateModal}
            className="btn-flame px-3.5 py-1.5 rounded-xl text-white text-xs font-bold cursor-pointer"
          >
            New Code
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#FFF8F2]/75 border-b border-[#FED7AA]/45">
              <tr className="text-xs font-semibold text-[#44403C]">
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Discount</th>
                <th className="px-4 py-3">Cycle</th>
                <th className="px-4 py-3">Used</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Expires</th>
                <th className="px-4 py-3">Active</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FED7AA]/35 text-sm">
              {loading && coupons.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    Loading coupons...
                  </td>
                </tr>
              ) : filteredCoupons.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    No coupons found. Click &ldquo;New Code&rdquo; to issue a free demo or promo code.
                  </td>
                </tr>
              ) : (
                filteredCoupons.map((c) => {
                  const cycleBadge = formatCycleBadge(c.applicableCycle);
                  return (
                  <tr key={c.id} className="hover:bg-white/60 transition-colors">
                    <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#1C1917]">
                      {c.code}
                    </td>
                    <td className="px-4 py-3.5 text-sm font-semibold text-[#1C1917] tabular-nums whitespace-nowrap">
                      {formatCouponDiscountSummary(c)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${cycleBadge.cls}`}>
                        {cycleBadge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-sm text-[#44403C] tabular-nums">
                      {c.usedCount} / {c.maxUses ?? '∞'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          c.effectiveStatus === 'ACTIVE'
                            ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                            : c.effectiveStatus === 'INACTIVE'
                            ? 'bg-[#FFF8F2] text-[#44403C] border border-[#FED7AA]'
                            : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                        }`}
                      >
                        {c.effectiveStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#44403C] tabular-nums">
                      {formatAdminDate(c.expiresAt, 'No expiry')}
                    </td>
                    <td className="px-4 py-3.5">
                      <StitchSwitch
                        checked={c.isActive}
                        disabled={togglingId === c.id}
                        ariaLabel={`Toggle coupon ${c.code}`}
                        onToggle={() => handleToggleActive(c)}
                      />
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyCode(c)}
                          className="btn-liquid-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          {copiedId === c.id ? (
                            <Check className="w-3.5 h-3.5 text-[#059669]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[#EA580C]" />
                          )}
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(c);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/75 border border-[#FECACA] text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                          aria-label={`Delete coupon ${c.code}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmActionDialog
        open={Boolean(deleteTarget)}
        title={`Delete coupon "${deleteTarget?.code || ''}"?`}
        description="This permanently revokes and removes the coupon from checkout validation. This action is logged in the immutable audit trail."
        confirmLabel="Permanently Delete"
        variant="danger"
        loading={deleting}
        errorMessage={deleteError}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
