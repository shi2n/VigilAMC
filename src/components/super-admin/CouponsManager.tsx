'use client';

import React, { useState } from 'react';
import {
  Ticket,
  Plus,
  Trash2,
  Copy,
  Check,
  Loader2,
  Power,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { AdminCouponRow, formatAdminDate } from './types';
import { ConfirmActionDialog } from './ConfirmActionDialog';

interface CouponsManagerProps {
  coupons: AdminCouponRow[];
  loading: boolean;
  error: string | null;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
}

export function CouponsManager({
  coupons,
  loading,
  error,
  getAuthHeaders,
  onRefresh,
}: CouponsManagerProps) {
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [creating, setCreating] = useState(false);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCouponRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    const numericValue = Number(discountValue);

    if (!/^[A-Z0-9_-]{3,32}$/.test(cleanCode)) {
      toast.error('Coupon code must be 3-32 uppercase letters, numbers, hyphens, or underscores.');
      return;
    }
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      toast.error('Enter a discount value greater than 0.');
      return;
    }
    if (discountType === 'PERCENTAGE' && numericValue > 100) {
      toast.error('Percentage discount cannot exceed 100%.');
      return;
    }

    setCreating(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/coupons', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleanCode,
          discountType,
          discountValue: numericValue,
          maxUses: maxUses.trim() ? Number(maxUses.trim()) : null,
          expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59.000Z`).toISOString() : null,
          isActive,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to create coupon.');
      }
      toast.success(json.message || `Coupon ${cleanCode} created.`);
      setCode('');
      setDiscountValue('');
      setMaxUses('');
      setExpiresAt('');
      setIsActive(true);
      await onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'Could not create coupon.');
    } finally {
      setCreating(false);
    }
  };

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
      toast.success(
        `Coupon "${coupon.code}" ${nextActive ? 'activated' : 'deactivated'}.`
      );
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
      toast.success(json.message || `Coupon "${deleteTarget.code}" permanently deleted.`);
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
      toast.error('Clipboard copy unavailable in this browser.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Coupon Card */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl bg-white border border-[#FED7AA] p-5 sm:p-6 shadow-xs space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FFF0E6] border border-[#FED7AA] text-[#EA580C] flex items-center justify-center">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1C1917]">
                Create Promo or Discount Code
              </h3>
              <p className="text-xs text-[#44403C]">
                Codes sync directly with live checkout validation in PostgreSQL.
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 rounded accent-[#EA580C]"
            />
            <span className="text-xs font-semibold text-[#1C1917]">Active immediately</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#44403C] mb-1">
              Code (Uppercase)
            </label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
              placeholder="LAUNCH25"
              maxLength={32}
              className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-mono font-bold uppercase text-[#1C1917] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#44403C] mb-1">
              Discount Type
            </label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as 'PERCENTAGE' | 'FIXED')}
              className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
            >
              <option value="PERCENTAGE">PERCENTAGE (%)</option>
              <option value="FIXED">FIXED (₹ INR)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#44403C] mb-1">
              {discountType === 'PERCENTAGE' ? 'Discount (%)' : 'Discount (₹)'}
            </label>
            <input
              type="number"
              required
              min="1"
              max={discountType === 'PERCENTAGE' ? '100' : '1000000'}
              step="0.01"
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              placeholder={discountType === 'PERCENTAGE' ? '25' : '500'}
              className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#44403C] mb-1">
              Max Uses (optional)
            </label>
            <input
              type="number"
              min="1"
              step="1"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Unlimited"
              className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#44403C] mb-1">
              Expires At (optional)
            </label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-medium text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-60"
          >
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Create Coupon
          </button>
        </div>
      </form>

      {/* Error Banner */}
      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-[#DC2626]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Coupons Table */}
      <div className="rounded-2xl bg-white border border-[#1C1917]/10 shadow-xs overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1C1917]/10 bg-[#FFF8F2]/60">
          <div className="flex items-center gap-2">
            <Ticket className="w-4 h-4 text-[#EA580C]" />
            <h3 className="text-sm font-bold text-[#1C1917]">
              Active &amp; Archived Coupons ({coupons.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#1C1917]/15 hover:bg-[#FFF0E6] text-xs font-semibold text-[#1C1917] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1C1917]/10 bg-[#FFF8F2]/40 text-[11px] uppercase tracking-wider font-bold text-[#44403C]">
                <th className="px-5 py-3">Code</th>
                <th className="px-5 py-3">Discount</th>
                <th className="px-5 py-3">Usage</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Expires</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C1917]/10 text-xs">
              {loading && coupons.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[#64748B]">
                    Loading coupons...
                  </td>
                </tr>
              ) : coupons.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[#64748B]">
                    No coupons created yet. Use the form above to issue your first promo code.
                  </td>
                </tr>
              ) : (
                coupons.map((c) => {
                  const pct =
                    c.maxUses && c.maxUses > 0
                      ? Math.min(100, Math.round((c.usedCount / c.maxUses) * 100))
                      : null;

                  return (
                    <tr key={c.id} className="hover:bg-[#FFF8F2]/50 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#1C1917] bg-[#FFF0E6] border border-[#FED7AA] px-2.5 py-1 rounded-lg">
                            {c.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(c)}
                            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#EA580C] hover:bg-[#FFF0E6] transition-colors"
                            aria-label={`Copy ${c.code}`}
                          >
                            {copiedId === c.id ? (
                              <Check className="w-3.5 h-3.5 text-[#059669]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-bold text-[#1C1917] tabular-nums">
                        {c.discountType === 'PERCENTAGE'
                          ? `${c.discountValue}% OFF`
                          : `₹${c.discountValue.toLocaleString('en-IN')} OFF`}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="space-y-1 min-w-[110px]">
                          <div className="font-semibold text-[#1C1917] tabular-nums">
                            {c.usedCount} / {c.maxUses ?? 'Unlimited'}
                          </div>
                          {pct !== null && (
                            <div className="h-1.5 w-24 rounded-full bg-[#1C1917]/10 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  pct >= 100 ? 'bg-[#DC2626]' : 'bg-[#EA580C]'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            c.effectiveStatus === 'ACTIVE'
                              ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                              : c.effectiveStatus === 'INACTIVE'
                              ? 'bg-slate-100 text-[#64748B] border-slate-200'
                              : 'bg-red-50 text-[#DC2626] border-red-200'
                          }`}
                        >
                          {c.effectiveStatus}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-[#44403C]">
                        {formatAdminDate(c.expiresAt, 'No expiry set')}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={togglingId === c.id}
                            onClick={() => handleToggleActive(c)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors disabled:opacity-50 ${
                              c.isActive
                                ? 'bg-amber-50 text-[#D97706] border-amber-200 hover:bg-amber-100'
                                : 'bg-emerald-50 text-[#059669] border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {togglingId === c.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Power className="w-3 h-3" />
                            )}
                            {c.isActive ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(c);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 text-[#DC2626] border border-red-200 hover:bg-[#DC2626] hover:text-white text-[11px] font-bold transition-colors"
                            aria-label={`Delete coupon ${c.code}`}
                          >
                            <Trash2 className="w-3 h-3" />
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
      </div>

      <ConfirmActionDialog
        open={Boolean(deleteTarget)}
        title={`Delete coupon "${deleteTarget?.code || ''}"?`}
        description="This permanently revokes and removes the coupon from checkout validation. Existing invoices are unaffected, and this action is recorded in the audit log."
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
