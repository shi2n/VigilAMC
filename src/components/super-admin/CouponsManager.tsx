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

  const handleExportCsv = () => {
    const header = 'Code,DiscountType,DiscountValue,UsedCount,MaxUses,Status,ExpiresAt\n';
    const rows = filteredCoupons
      .map(
        (c) =>
          `"${c.code}","${c.discountType}",${c.discountValue},${c.usedCount},${
            c.maxUses ?? 'Unlimited'
          },"${c.effectiveStatus}","${c.expiresAt || ''}"`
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
          <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">
            Promo Coupons &amp; Discounts
          </h1>
          <p className="text-sm text-[#52525B]">
            Issue discount codes, manage usage caps, and track live checkout redemptions.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-[#E4DDD4] hover:bg-[#FAF7F2] text-xs font-semibold text-[#18181B] transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Export Redemptions
        </button>
      </section>

      {/* Coupon KPI Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <article className="bg-white border border-[#E4DDD4] rounded-xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#52525B]">Active Codes</h2>
            <Ticket className="w-5 h-5 text-[#71717A]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">
              {metrics?.activeCoupons ?? counts.active}
            </p>
            <span className="text-xs font-medium text-[#52525B] tabular-nums">
              {metrics?.pausedCoupons ?? counts.paused} paused
            </span>
          </div>
          <p className="text-xs text-[#52525B]">Live on vigilamc.com checkout</p>
        </article>

        <article className="bg-white border border-[#E4DDD4] rounded-xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#52525B]">Total Redemptions</h2>
            <Gift className="w-5 h-5 text-[#71717A]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">
              {metrics?.totalCouponRedemptions ?? 0}
            </p>
            <span className="text-xs font-semibold text-[#15803D]">Verified</span>
          </div>
          <p className="text-xs text-[#52525B]">Tracked via public.coupons usage counter</p>
        </article>

        <article className="bg-white border border-[#E4DDD4] rounded-xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#52525B]">Total Issued Codes</h2>
            <Tag className="w-5 h-5 text-[#71717A]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">
              {coupons.length}
            </p>
            <span className="text-xs font-medium text-[#52525B]">All time</span>
          </div>
          <p className="text-xs text-[#52525B]">Percentage &amp; fixed INR promo codes</p>
        </article>
      </section>

      {error && (
        <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/20 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#93000A]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-lg bg-white text-xs font-semibold text-[#93000A]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Coupons Table */}
      <section className="bg-white border border-[#E4DDD4] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4DDD4] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filter === 'ALL'
                  ? 'bg-[#C84B11] text-white'
                  : 'bg-[#FAF7F2] text-[#52525B] hover:bg-[#F7F0E8]'
              }`}
            >
              All ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setFilter('ACTIVE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filter === 'ACTIVE'
                  ? 'bg-[#C84B11] text-white'
                  : 'bg-[#FAF7F2] text-[#52525B] hover:bg-[#F7F0E8]'
              }`}
            >
              Active ({counts.active})
            </button>
            <button
              type="button"
              onClick={() => setFilter('PAUSED')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filter === 'PAUSED'
                  ? 'bg-[#C84B11] text-white'
                  : 'bg-[#FAF7F2] text-[#52525B] hover:bg-[#F7F0E8]'
              }`}
            >
              Paused / Expired ({counts.paused})
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenCreateModal}
            className="px-3.5 py-1.5 rounded-lg bg-white border border-[#E4DDD4] hover:bg-[#FAF7F2] text-xs font-semibold text-[#18181B] transition-colors"
          >
            New Code
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#FAF7F2] border-b border-[#E4DDD4]">
              <tr className="text-xs font-semibold text-[#52525B]">
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Discount</th>
                <th className="px-4 py-3">Used</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Expires</th>
                <th className="px-4 py-3">Active</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD4] text-sm">
              {loading && coupons.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#71717A]">
                    Loading coupons...
                  </td>
                </tr>
              ) : filteredCoupons.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#71717A]">
                    No coupons found. Click &ldquo;Create Coupon&rdquo; to issue a promo code.
                  </td>
                </tr>
              ) : (
                filteredCoupons.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAF7F2] transition-colors">
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[#18181B]">
                      {c.code}
                    </td>
                    <td className="px-4 py-3.5 text-sm font-medium text-[#18181B] tabular-nums">
                      {c.discountType === 'PERCENTAGE'
                        ? `${c.discountValue}% off`
                        : `₹${c.discountValue.toLocaleString('en-IN')} off`}
                    </td>
                    <td className="px-4 py-3.5 text-sm text-[#52525B] tabular-nums">
                      {c.usedCount} / {c.maxUses ?? '∞'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          c.effectiveStatus === 'ACTIVE'
                            ? 'bg-[#DCFCE7] text-[#14532D]'
                            : c.effectiveStatus === 'INACTIVE'
                            ? 'bg-[#F7F0E8] text-[#52525B]'
                            : 'bg-[#FFDAD6] text-[#93000A]'
                        }`}
                      >
                        {c.effectiveStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#52525B] tabular-nums">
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E4DDD4] text-xs font-semibold text-[#18181B] hover:bg-[#F7F0E8] transition-colors"
                        >
                          {copiedId === c.id ? (
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(c);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E4DDD4] text-xs font-semibold text-[#BA1A1A] hover:bg-[#FFDAD6] transition-colors"
                          aria-label={`Delete coupon ${c.code}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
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
