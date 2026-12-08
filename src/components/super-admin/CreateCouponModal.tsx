'use client';

import React, { useState, useEffect } from 'react';
import { Loader2, Ticket, X } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18181B]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-coupon-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-[#E4DDD4] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#E4DDD4] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#C84B11] text-white flex items-center justify-center">
              <Ticket className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="create-coupon-modal-title"
                className="text-base font-bold text-[#18181B]"
              >
                Create Promo Coupon
              </h2>
              <p className="text-xs text-[#52525B]">
                Live immediately on vigilamc.com checkout validation.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#52525B] hover:bg-white hover:text-[#18181B] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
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
                placeholder="FIRE25PRO"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm font-mono font-semibold uppercase text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Discount Type
              </label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as 'PERCENTAGE' | 'FIXED')}
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm font-medium text-[#18181B] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              >
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED">Fixed Amount (₹ INR)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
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
                placeholder={discountType === 'PERCENTAGE' ? '25' : '500'}
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm font-medium text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Max Redemptions (optional)
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                placeholder="Unlimited"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm font-medium text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Expiration Date (optional)
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm text-[#18181B] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <label className="inline-flex items-center gap-2.5 pt-4 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded accent-[#C84B11]"
              />
              <span className="text-sm font-medium text-[#18181B]">
                Activate code immediately
              </span>
            </label>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-[#FFDAD6] px-3.5 py-2.5 text-xs font-semibold text-[#93000A]">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E4DDD4]">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-white border border-[#E4DDD4] text-xs font-semibold text-[#18181B] hover:bg-[#FAF7F2] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C84B11] hover:bg-[#9F390A] text-white text-xs font-semibold transition-colors disabled:opacity-60"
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
