'use client';

import React, { useState } from 'react';
import { MapPin, RefreshCw, X } from 'lucide-react';
import { DashboardModalPortal } from '@/components/admin/DashboardModalPortal';
import { ServiceAreaPicker } from '@/components/jurisdiction/ServiceAreaPicker';
import type { ServiceAreaInput } from '@/lib/jurisdiction/service-areas';

export interface ServiceAreaOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (areas: ServiceAreaInput[]) => void;
  showToast: (msg: string) => void;
}

export function ServiceAreaOnboardingModal({
  isOpen,
  onClose,
  onSaved,
  showToast,
}: ServiceAreaOnboardingModalProps) {
  const [selectedAreas, setSelectedAreas] = useState<ServiceAreaInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSave = async () => {
    if (selectedAreas.length === 0) {
      setError('Select at least 1 operating state and 1 city to continue.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const res = await fetch('/api/admin/service-areas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceAreas: selectedAreas }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || 'Failed to save operating states. Please try again.';
        setError(msg);
        showToast(msg);
        return;
      }

      const savedList: ServiceAreaInput[] = Array.isArray(json.serviceAreas)
        ? json.serviceAreas
        : selectedAreas;
      showToast('Operating states & cities saved.');
      onSaved(savedList);
      onClose();
    } catch {
      const msg = 'Network error while saving operating states. Please try again.';
      setError(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardModalPortal>
    <div
      className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-area-onboarding-title"
      data-testid="service-area-onboarding-modal"
    >
      <div className="glass-dialog rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-4 my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="lg-icon-well w-9 h-9 rounded-xl flex items-center justify-center text-[#EA580C] shrink-0">
              <MapPin className="w-5 h-5" />
            </span>
            <div>
              <h2
                id="service-area-onboarding-title"
                className="text-lg font-extrabold text-[#1C1917]"
              >
                Select Your Operating States
              </h2>
              <p className="text-xs text-[#44403C]">
                Choose where your AMC agency operates so compliance forms match your state rules.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Skip for now"
            className="p-1.5 rounded-xl text-[#64748B] hover:text-[#1C1917] hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ServiceAreaPicker
          value={selectedAreas}
          onChange={(next) => {
            setSelectedAreas(next);
            if (error) setError(null);
          }}
          disabled={saving}
          compact
        />

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="btn-liquid-secondary px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            Set up later
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || selectedAreas.length === 0}
            className="btn-flame px-5 py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-55 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {saving ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <span>Save Operating States</span>
            )}
          </button>
        </div>
      </div>
    </div>
    </DashboardModalPortal>
  );
}
