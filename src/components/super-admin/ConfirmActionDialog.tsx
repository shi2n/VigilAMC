'use client';

import React, { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Trash2, X } from 'lucide-react';

export interface ConfirmActionDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  variant?: 'approve' | 'danger' | 'warning';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  loading?: boolean;
  errorMessage?: string | null;
  onCancel: () => void;
  onConfirm: (reason?: string) => void | Promise<void>;
}

export function ConfirmActionDialog({
  open,
  title,
  description,
  confirmLabel,
  variant = 'warning',
  requireReason = false,
  reasonLabel = 'Reason (optional)',
  reasonPlaceholder = 'Add a note for the audit log...',
  loading = false,
  errorMessage = null,
  onCancel,
  onConfirm,
}: ConfirmActionDialogProps) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
    }
  }, [open]);

  if (!open) return null;

  const iconWrapClass =
    variant === 'approve'
      ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
      : variant === 'danger'
      ? 'bg-red-50 border-red-200 text-[#DC2626]'
      : 'bg-[#FFF0E6] border-[#FED7AA] text-[#EA580C]';

  const confirmBtnClass =
    variant === 'approve'
      ? 'bg-[#059669] hover:bg-emerald-700 text-white'
      : variant === 'danger'
      ? 'bg-[#DC2626] hover:bg-red-700 text-white'
      : 'bg-[#EA580C] hover:bg-[#C2410C] text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1917]/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-[#FED7AA] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-[#1C1917]/10 bg-[#FFF8F2]">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconWrapClass}`}
            >
              {variant === 'approve' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : variant === 'danger' ? (
                <Trash2 className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3
                id="confirm-action-title"
                className="text-base font-bold text-[#1C1917]"
              >
                {title}
              </h3>
              <p className="text-xs text-[#44403C] mt-1 leading-relaxed">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="p-1.5 rounded-lg text-[#44403C] hover:bg-white hover:text-[#1C1917] transition-colors disabled:opacity-50"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {requireReason && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1917]">
                {reasonLabel}
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonPlaceholder}
                disabled={loading}
                className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:border-[#EA580C]"
              />
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[#44403C] bg-white border border-[#1C1917]/15 hover:bg-[#FFF8F2] transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm(reason.trim() || undefined)}
              disabled={loading}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold shadow-xs transition-colors disabled:opacity-60 ${confirmBtnClass}`}
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
