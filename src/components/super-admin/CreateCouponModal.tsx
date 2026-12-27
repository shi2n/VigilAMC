'use client';

import React, { useState, useEffect } from 'react';
import { Loader2, Sparkles, Ticket, X } from 'lucide-react';
import { toast } from 'sonner';

interface CreateCouponModalProps {
  open: boolean;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
}

export function CreateCouponModal({
  open,
  getAuthHeaders,
  onClose,
  onCreated,
}: CreateCouponModalProps) {
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanCode = code.trim().toUpperCase();
    const numericVal = Number(discountValue);

    if (!/^[A-Z0-9_-]{3,32}$/.test(cleanCode)) {
      const msg = 'Code must be 3 to 32 uppercase letters, numbers, hyphens, or underscores.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      const msg = 'Discount value must be greater than 0.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    if (discountType === 'PERCENTAGE' && numericVal > 100) {
      const msg = 'Percentage discount cannot exceed 100%.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/coupons', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleanCode,
          discountType,
          discountValue: numericVal,
          maxUses: maxUses.trim() ? Number(maxUses.trim()) : null,
          expiresAt: expiresAt
            ? new Date(`${expiresAt}T23:59:59.000Z`).toISOString()
            : null,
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
      await Promise.resolve(onCreated());
      onClose();
    } catch (err: any) {
      const msg = err?.message || 'Could not create coupon.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1917]/35 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-coupon-modal-title"
    >
      <div className="glass-dialog w-full max-w-lg rounded-3xl overflow-hidden">
        <div className="px-6 py-4 bg-white/55 border-b border-[#FED7AA]/55 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#C2410C] text-white flex items-center justify-center shadow-xs">
              <Ticket className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="create-coupon-modal-title"
                className="font-display text-base font-bold text-[#1C1917]"
              >
                Create Promo / Free Demo Coupon
              </h2>
              <p className="text-xs text-[#44403C]">
                Live immediately on vigilamc.com /pricing checkout.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-xl text-[#44403C] hover:bg-white/80 hover:text-[#1C1917] transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Quick 100% Free Demo Preset */}
          <div className="rounded-xl bg-[#FFF8F2]/85 border border-[#FED7AA]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#44403C] font-medium">
              Need a 1-month ₹0 free demo code?
            </span>
            <button
              type="button"
              onClick={() => {
                if (!code.trim()) setCode('DEMO100');
                setDiscountType('PERCENTAGE');
                setDiscountValue('100');
                if (!maxUses.trim()) setMaxUses('10');
                setIsActive(true);
              }}
              className="lg-chip-active inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-[#EA580C]" />
              Fill 100% Free Demo Preset
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                Coupon Code
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                }
                placeholder="DEMO100"
                className="w-full rounded-xl border px-3 py-2 text-sm font-mono font-bold uppercase text-[#1C1917] placeholder:text-[#64748B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                Discount Type
              </label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as 'PERCENTAGE' | 'FIXED')}
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#1C1917]"
              >
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED">Fixed Amount (₹ INR)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                {discountType === 'PERCENTAGE' ? 'Discount (%)' : 'Discount Amount (₹)'}
              </label>
              <input
                type="number"
                required
                min="1"
                max={discountType === 'PERCENTAGE' ? '100' : '1000000'}
                step="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                placeholder={discountType === 'PERCENTAGE' ? '100' : '500'}
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#1C1917] placeholder:text-[#64748B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                Max Redemptions (optional)
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                placeholder="Unlimited"
                className="w-full rounded-xl border px-3 py-2 text-sm font-medium text-[#1C1917] placeholder:text-[#64748B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                Expiration Date (optional)
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm text-[#1C1917]"
              />
            </div>

            <label className="inline-flex items-center gap-2.5 pt-4 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded accent-[#EA580C]"
              />
              <span className="text-sm font-semibold text-[#1C1917]">
                Activate code immediately
              </span>
            </label>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#FED7AA]/50">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="btn-liquid-secondary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-flame inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Create Coupon
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
