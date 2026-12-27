'use client';

import React, { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Trash2, X } from 'lucide-react';
import { DashboardModalPortal } from '@/components/admin/DashboardModalPortal';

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
    <DashboardModalPortal>
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#1C1917]/35 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
    >
      <div className="glass-dialog w-full max-w-md rounded-3xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-[#FED7AA]/50 bg-white/55">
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
                className="font-display text-base font-bold text-[#1C1917]"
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
            className="p-1.5 rounded-xl text-[#44403C] hover:bg-white/80 hover:text-[#1C1917] transition-colors disabled:opacity-50 cursor-pointer"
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
                className="w-full rounded-xl border px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#64748B]"
              />
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="btn-liquid-secondary px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm(reason.trim() || undefined)}
              disabled={loading}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold shadow-xs transition-colors disabled:opacity-60 cursor-pointer ${confirmBtnClass}`}
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    </DashboardModalPortal>
  );
}
