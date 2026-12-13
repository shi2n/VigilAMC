'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, MapPin, Sparkles } from 'lucide-react';
import { isValidPin, suggestFromPin } from '@/lib/jurisdiction/pin';
import {
  SUPPORTED_STATES,
  getStateRule,
  isSupportedStateCode,
  listCities,
} from '@/lib/jurisdiction/rules';
import type { SupportedStateCode } from '@/lib/jurisdiction/types';

export interface BuildingJurisdictionFormValue {
  address: string;
  pincode: string;
  stateCode: string; // 'MH' | 'DL' | ... | 'OTHER' | ''
  state: string;
  city: string;
  district: string;
  occupancyType: string;
  buildingHeight: string;
  fscNumber: string;
  fscDate: string;
  fscValidityDate: string;
  jurisdictionSource?: string;
  jurisdictionNeedsReview?: boolean;
}

interface BuildingJurisdictionFieldsProps {
  value: BuildingJurisdictionFormValue;
  onChange: (patch: Partial<BuildingJurisdictionFormValue>) => void;
  agencyServiceAreas?: Array<{ stateCode: string; cityName: string; isHq?: boolean }>;
  onAddStateToServiceAreas?: (stateCode: SupportedStateCode) => void;
}

export function BuildingJurisdictionFields({
  value,
  onChange,
  agencyServiceAreas = [],
  onAddStateToServiceAreas,
}: BuildingJurisdictionFieldsProps) {
  const [customCityMode, setCustomCityMode] = useState(false);
  const [conflictConfirmed, setConflictConfirmed] = useState(false);

  const selectedStateCode: SupportedStateCode | null = isSupportedStateCode(
    value.stateCode
  )
    ? (value.stateCode as SupportedStateCode)
    : null;

  const pinSuggestion = useMemo(() => {
    const clean = value.pincode.trim();
    if (clean.length !== 6) return null;
    return suggestFromPin(clean, selectedStateCode);
  }, [value.pincode, selectedStateCode]);

  const cityOptions = useMemo(() => {
    if (!selectedStateCode) return [];
    const fromAgency = agencyServiceAreas
      .filter((a) => a.stateCode === selectedStateCode)
      .map((a) => a.cityName);
    const fromSeed = listCities(selectedStateCode)
      .filter((c) => !c.free_text)
      .map((c) => c.name);
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const c of [...fromAgency, ...fromSeed]) {
      const k = c.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        combined.push(c);
      }
    }
    return combined;
  }, [selectedStateCode, agencyServiceAreas]);

  const agencyStatesSet = useMemo(
    () => new Set(agencyServiceAreas.map((a) => a.stateCode)),
    [agencyServiceAreas]
  );

  const isUnsupportedState = value.stateCode === 'OTHER';
  const isOutsideAgencyAreas =
    Boolean(selectedStateCode) &&
    agencyStatesSet.size > 0 &&
    !agencyStatesSet.has(selectedStateCode!);

  const hasPinStateConflict = Boolean(
    pinSuggestion?.stateCode &&
      selectedStateCode &&
      pinSuggestion.stateCode !== selectedStateCode
  );

  const showOneTapSuggest = Boolean(
    pinSuggestion?.stateCode &&
      (pinSuggestion.stateCode !== selectedStateCode ||
        (pinSuggestion.city &&
          pinSuggestion.city.toLowerCase() !== value.city.trim().toLowerCase()))
  );

  return (
    <div className="space-y-3" data-testid="building-jurisdiction-fields">
      {/* Address line */}
      <div>
        <label className="block text-[#1C1917] font-bold text-xs mb-1">
          Premises Address Line *
        </label>
        <input
          type="text"
          required
          placeholder="Plot / Sector / Road / Locality (e.g. Plot 12, Sector 62)"
          value={value.address}
          onChange={(e) => onChange({ address: e.target.value })}
          className="w-full min-h-[42px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
        />
      </div>

      {/* PIN + State */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            PIN Code (6 digits) *
          </label>
          <input
            type="text"
            required
            inputMode="numeric"
            maxLength={6}
            placeholder="e.g. 201301"
            value={value.pincode}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              setConflictConfirmed(false);
              onChange({ pincode: digits });
            }}
            className="w-full min-h-[42px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C] tabular-nums"
          />
          {value.pincode.length === 6 && !isValidPin(value.pincode) && (
            <p className="text-[11px] text-[#DC2626] mt-1">
              PIN must be 6 digits and cannot start with 0.
            </p>
          )}
        </div>

        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            State / UT *
          </label>
          <select
            required
            value={value.stateCode}
            onChange={(e) => {
              const nextCode = e.target.value;
              setConflictConfirmed(false);
              if (isSupportedStateCode(nextCode)) {
                const rule = getStateRule(nextCode)!;
                onChange({
                  stateCode: nextCode,
                  state: rule.name,
                  jurisdictionSource: 'USER_SELECTED',
                  jurisdictionNeedsReview: false,
                });
              } else if (nextCode === 'OTHER') {
                onChange({
                  stateCode: 'OTHER',
                  state: '',
                  jurisdictionSource: 'USER_SELECTED',
                  jurisdictionNeedsReview: true,
                });
              } else {
                onChange({ stateCode: '', state: '' });
              }
            }}
            className="w-full min-h-[42px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          >
            <option value="">Select state (7 supported)</option>
            {SUPPORTED_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
            <option value="OTHER">Other / Unsupported State (generic report only)</option>
          </select>
        </div>
      </div>

      {/* One-tap PIN suggestion */}
      {showOneTapSuggest && pinSuggestion?.stateCode && (
        <div className="p-2.5 rounded-xl bg-[#FFF8F2] border border-[#EA580C]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#1C1917] flex items-center gap-1.5 font-medium">
            <Sparkles className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
            PIN {value.pincode} suggests{' '}
            <strong>
              {pinSuggestion.city ? `${pinSuggestion.city}, ` : ''}
              {getStateRule(pinSuggestion.stateCode)?.name}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => {
              const rule = getStateRule(pinSuggestion.stateCode!)!;
              setCustomCityMode(false);
              setConflictConfirmed(false);
              onChange({
                stateCode: rule.code,
                state: rule.name,
                city: pinSuggestion.city || value.city,
                district: pinSuggestion.district || value.district,
                jurisdictionSource: 'PIN_SUGGESTED',
                jurisdictionNeedsReview: false,
              });
            }}
            className="px-2.5 py-1 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-[11px] cursor-pointer"
          >
            Use {pinSuggestion.city ? `${pinSuggestion.city}, ` : ''}
            {getStateRule(pinSuggestion.stateCode)?.name}?
          </button>
        </div>
      )}

      {/* PIN / State warnings & conflict confirmation */}
      {pinSuggestion && pinSuggestion.warnings.length > 0 && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-[#1C1917] space-y-1.5">
          {pinSuggestion.warnings.map((w, i) => (
            <p key={i} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
              <span>{w}</span>
            </p>
          ))}
          {hasPinStateConflict && (
            <label className="flex items-center gap-2 pt-1 font-semibold text-[#1C1917] cursor-pointer">
              <input
                type="checkbox"
                checked={conflictConfirmed}
                onChange={(e) => {
                  setConflictConfirmed(e.target.checked);
                  onChange({
                    jurisdictionSource: 'USER_SELECTED',
                    jurisdictionNeedsReview: true,
                  });
                }}
                className="rounded border-amber-500 text-[#EA580C] focus:ring-[#EA580C]"
              />
              <span>
                Keep {getStateRule(selectedStateCode)?.name} anyway (flag building for review)
              </span>
            </label>
          )}
        </div>
      )}

      {/* Unsupported state input & banner */}
      {isUnsupportedState && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2 text-xs">
          <p className="font-bold text-[#D97706] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            Unsupported state: reports will be generic service reports.
          </p>
          <input
            type="text"
            placeholder="Enter state name (e.g. Karnataka)"
            value={value.state}
            onChange={(e) =>
              onChange({
                state: e.target.value,
                jurisdictionNeedsReview: true,
              })
            }
            className="w-full min-h-[38px] px-3 py-1.5 text-xs text-[#1C1917] bg-white rounded-lg border border-amber-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
        </div>
      )}

      {/* Outside agency service areas prompt */}
      {isOutsideAgencyAreas && selectedStateCode && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#1C1917] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#D97706]" />
            {getStateRule(selectedStateCode)?.name} is not in your agency&apos;s service areas yet.
          </span>
          {onAddStateToServiceAreas && (
            <button
              type="button"
              onClick={() => onAddStateToServiceAreas(selectedStateCode)}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-400 text-[#1C1917] font-bold text-[11px] hover:bg-amber-100 cursor-pointer"
            >
              Add {getStateRule(selectedStateCode)?.name} to your service areas
            </button>
          )}
        </div>
      )}

      {/* City & District */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            City *
          </label>
          {selectedStateCode && !customCityMode && cityOptions.length > 0 ? (
            <select
              required
              value={cityOptions.includes(value.city) ? value.city : value.city ? '__OTHER__' : ''}
              onChange={(e) => {
                if (e.target.value === '__OTHER__') {
                  setCustomCityMode(true);
                  onChange({ city: '' });
                } else {
                  const seedCity = listCities(selectedStateCode).find(
                    (c) => c.name === e.target.value
                  );
                  onChange({
                    city: e.target.value,
                    ...(seedCity?.district ? { district: seedCity.district } : {}),
                  });
                }
              }}
              className="w-full min-h-[42px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
            >
              <option value="">Select city</option>
              {cityOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="__OTHER__">Other city...</option>
            </select>
          ) : (
            <div className="flex gap-1.5">
              <input
                type="text"
                required
                placeholder="Enter city name"
                value={value.city}
                onChange={(e) => onChange({ city: e.target.value })}
                className="flex-1 min-h-[42px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
              />
              {selectedStateCode && cityOptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCustomCityMode(false)}
                  className="px-2.5 text-[11px] font-bold text-[#EA580C] underline cursor-pointer"
                >
                  List
                </button>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            District <span className="font-normal text-stone-400">(optional)</span>
          </label>
          <input
            type="text"
            placeholder="e.g. Gautam Buddh Nagar"
            value={value.district}
            onChange={(e) => onChange({ district: e.target.value })}
            className="w-full min-h-[42px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
        </div>
      </div>

      {/* Occupancy, Height, FSC/NOC */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            Occupancy Type
          </label>
          <input
            type="text"
            placeholder="e.g. Business, Residential, Mercantile"
            value={value.occupancyType}
            onChange={(e) => onChange({ occupancyType: e.target.value })}
            className="w-full min-h-[40px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
        </div>
        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            Building Height (m)
          </label>
          <input
            type="text"
            placeholder="e.g. 24m"
            value={value.buildingHeight}
            onChange={(e) => onChange({ buildingHeight: e.target.value })}
            className="w-full min-h-[40px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            FSC / Fire NOC No.
          </label>
          <input
            type="text"
            placeholder="e.g. F6/DFS/MS/..."
            value={value.fscNumber}
            onChange={(e) => onChange({ fscNumber: e.target.value })}
            className="w-full min-h-[40px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
        </div>
        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            FSC Issue Date
          </label>
          <input
            type="date"
            value={value.fscDate}
            onChange={(e) => onChange({ fscDate: e.target.value })}
            className="w-full min-h-[40px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
        </div>
        <div>
          <label className="block text-[#1C1917] font-bold text-xs mb-1">
            FSC / NOC Valid To
          </label>
          <input
            type="date"
            value={value.fscValidityDate}
            onChange={(e) => onChange({ fscValidityDate: e.target.value })}
            className="w-full min-h-[40px] px-3 py-2 text-xs text-[#1C1917] bg-white rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
        </div>
      </div>

      {selectedStateCode && !hasPinStateConflict && (
        <div className="text-[11px] text-[#059669] flex items-center gap-1.5 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            Jurisdiction: {getStateRule(selectedStateCode)?.name} ({selectedStateCode}) —{' '}
            {getStateRule(selectedStateCode)?.report.title}
          </span>
        </div>
      )}
    </div>
  );
}
