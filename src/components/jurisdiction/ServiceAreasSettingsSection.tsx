'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, MapPin, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { ServiceAreaPicker } from './ServiceAreaPicker';
import { getStateRule } from '@/lib/jurisdiction/rules';
import {
  STATES_REQUIRING_LICENCE,
  type ServiceAreaInput,
} from '@/lib/jurisdiction/service-areas';
import type { SupportedStateCode } from '@/lib/jurisdiction/types';
import { toDateInputString } from '@/lib/dates';

interface StateLicenceForm {
  stateCode: SupportedStateCode;
  licenseNumber: string;
  expiryDate: string;
  issuingAuthority: string;
}

interface ServiceAreasSettingsSectionProps {
  onSaved?: () => Promise<void> | void;
}

export function ServiceAreasSettingsSection({
  onSaved,
}: ServiceAreasSettingsSectionProps) {
  const [areas, setAreas] = useState<ServiceAreaInput[]>([]);
  const [buildingCounts, setBuildingCounts] = useState<Record<string, number>>({});
  const [licences, setLicences] = useState<Record<string, StateLicenceForm>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conflictBanner, setConflictBanner] = useState<{
    message: string;
    pendingAreas: ServiceAreaInput[];
  } | null>(null);

  const fetchAreas = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/admin/service-areas', { method: 'GET' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load service areas');
      }
      setAreas(
        Array.isArray(data.serviceAreas)
          ? data.serviceAreas.map((a: any) => ({
              stateCode: a.stateCode,
              cityName: a.cityName,
              isHq: Boolean(a.isHq),
            }))
          : []
      );
      setBuildingCounts(data.buildingCounts || {});

      const licMap: Record<string, StateLicenceForm> = {};
      for (const code of STATES_REQUIRING_LICENCE) {
        const found = Array.isArray(data.stateLicences)
          ? data.stateLicences.find((l: any) => l.stateCode === code)
          : null;
        licMap[code] = {
          stateCode: code,
          licenseNumber: found?.licenseNumber || '',
          expiryDate: found?.expiryDate ? toDateInputString(found.expiryDate) : '',
          issuingAuthority: found?.issuingAuthority || '',
        };
      }
      setLicences(licMap);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load service areas';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAreas();
  }, [fetchAreas]);

  const selectedLicenceStates = useMemo(() => {
    const selected = new Set(areas.map((a) => a.stateCode));
    return STATES_REQUIRING_LICENCE.filter((code) => selected.has(code));
  }, [areas]);

  const handleSave = async (forceRemoveWithBuildings = false) => {
    if (areas.length === 0) {
      toast.error('Please select at least 1 supported state and 1 city.');
      return;
    }

    const snapshotAreas = [...areas];
    setSaving(true);
    setConflictBanner(null);

    try {
      const stateLicencesPayload = selectedLicenceStates.map((code) => {
        const entry = licences[code];
        return {
          stateCode: code,
          licenseNumber: entry?.licenseNumber?.trim() || null,
          expiryDate: entry?.expiryDate?.trim() || null,
          issuingAuthority: entry?.issuingAuthority?.trim() || null,
        };
      });

      const res = await fetch('/api/admin/service-areas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceAreas: areas,
          stateLicences: stateLicencesPayload,
          forceRemoveWithBuildings,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 409) {
        setConflictBanner({
          message:
            data.error ||
            'Existing buildings still use a removed service area — keep area or move buildings first.',
          pendingAreas: areas,
        });
        toast.warning(data.error || 'Buildings still use a removed service area.');
        return;
      }

      if (!res.ok) {
        setAreas(snapshotAreas);
        toast.error(data.error || 'Failed to save service areas');
        await fetchAreas();
        return;
      }

      toast.success(
        `Service areas saved (${data.serviceAreas?.length ?? areas.length} cities; HQ: ${data.hq?.city}, ${data.hq?.state}).`
      );
      await fetchAreas();
      if (onSaved) await onSaved();
    } catch (err: unknown) {
      setAreas(snapshotAreas);
      const msg = err instanceof Error ? err.message : 'Network error saving service areas';
      toast.error(msg);
      await fetchAreas();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="glass-panel rounded-2xl p-5 border border-[#FED7AA]/70 space-y-4"
      data-testid="settings-service-areas"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-[#1C1917] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#EA580C]" />
            Service Areas &amp; State Licences
          </h3>
          <p className="text-xs text-[#44403C] mt-0.5">
            Choose the states and cities your agency services. HQ syncs with your agency profile.
          </p>
        </div>
        <button
          type="button"
          disabled={saving || loading}
          onClick={() => handleSave(false)}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          {saving ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span>{saving ? 'Saving...' : 'Save Service Areas'}</span>
        </button>
      </div>

      {loadError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-center justify-between gap-2">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={fetchAreas}
            className="font-bold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {conflictBanner && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-[#1C1917] space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">{conflictBanner.message}</p>
              <p className="text-[#44403C] mt-0.5">
                Buildings are never deleted when an area is removed. Keep the area, move buildings first, or confirm removal below.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-6">
            <button
              type="button"
              onClick={() => {
                setConflictBanner(null);
                fetchAreas();
              }}
              className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 text-xs font-bold text-[#1C1917] cursor-pointer"
            >
              Keep Area
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(true)}
              className="px-3 py-1.5 rounded-lg bg-[#D97706] hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
            >
              Confirm Removal (Keep Buildings)
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="h-28 rounded-xl bg-[#FFF8F2] animate-pulse" />
      ) : (
        <>
          <ServiceAreaPicker
            value={areas}
            onChange={(next) => {
              setConflictBanner(null);
              setAreas(next);
            }}
            buildingCounts={buildingCounts}
            disabled={saving}
            onBlockedRemove={(area, count) => {
              toast.warning(
                `${count} ${count === 1 ? 'building' : 'buildings'} in ${area.cityName} still use this area — move buildings first or save to confirm removal.`
              );
              setAreas((prev) => {
                const remaining = prev.filter(
                  (a) =>
                    !(
                      a.stateCode === area.stateCode &&
                      a.cityName.toLowerCase() === area.cityName.toLowerCase()
                    )
                );
                if (remaining.length > 0 && !remaining.some((r) => r.isHq)) {
                  remaining[0] = { ...remaining[0], isHq: true };
                }
                return remaining;
              });
            }}
          />

          {/* Per-state licence capture for MH, CH, UP */}
          {selectedLicenceStates.length > 0 && (
            <div className="pt-3 border-t border-stone-200 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#EA580C]" />
                <h4 className="text-xs font-bold text-[#1C1917] uppercase tracking-wider">
                  State Agency Licences (Needed for Statutory Output)
                </h4>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {selectedLicenceStates.map((code) => {
                  const rule = getStateRule(code);
                  const entry = licences[code] ?? {
                    stateCode: code,
                    licenseNumber: '',
                    expiryDate: '',
                    issuingAuthority: '',
                  };
                  return (
                    <div
                      key={code}
                      className="p-3 rounded-xl bg-white border border-stone-200 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#1C1917]">
                          {rule?.name} ({code})
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          Needed for statutory output
                        </span>
                      </div>
                      <input
                        type="text"
                        placeholder={
                          code === 'MH'
                            ? 'MFS Licence No. (e.g. MFS/LA/2026/...)'
                            : code === 'CH'
                              ? 'Chandigarh Licensed Agency No.'
                              : 'UP Qualified Agency Licence No.'
                        }
                        value={entry.licenseNumber}
                        onChange={(e) =>
                          setLicences((prev) => ({
                            ...prev,
                            [code]: { ...entry, licenseNumber: e.target.value },
                          }))
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 text-xs text-[#1C1917] bg-[#FFF8F2]/50 rounded-lg border border-stone-200 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-[#44403C] mb-0.5">
                            Valid To
                          </label>
                          <input
                            type="date"
                            value={entry.expiryDate}
                            onChange={(e) =>
                              setLicences((prev) => ({
                                ...prev,
                                [code]: { ...entry, expiryDate: e.target.value },
                              }))
                            }
                            className="w-full min-h-[36px] px-2.5 py-1 text-xs text-[#1C1917] bg-white rounded-lg border border-stone-200 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-[#44403C] mb-0.5">
                            Issuing Authority
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Directorate of Fire"
                            value={entry.issuingAuthority}
                            onChange={(e) =>
                              setLicences((prev) => ({
                                ...prev,
                                [code]: { ...entry, issuingAuthority: e.target.value },
                              }))
                            }
                            className="w-full min-h-[36px] px-2.5 py-1 text-xs text-[#1C1917] bg-white rounded-lg border border-stone-200 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
