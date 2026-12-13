'use client';

import React, { useMemo, useState } from 'react';
import { Building2, Check, MapPin, Plus, Star, X } from 'lucide-react';
import {
  SUPPORTED_STATES,
  getStateRule,
  listCities,
} from '@/lib/jurisdiction/rules';
import {
  getShortReportLabel,
  type ServiceAreaInput,
} from '@/lib/jurisdiction/service-areas';
import type { SupportedStateCode } from '@/lib/jurisdiction/types';

export interface ServiceAreaPickerProps {
  value: ServiceAreaInput[];
  onChange: (next: ServiceAreaInput[]) => void;
  disabled?: boolean;
  /** Optional map of "STATE::city" -> building count, to show badges/warnings before removal */
  buildingCounts?: Record<string, number>;
  /** Optional callback when user attempts to remove an area that has buildings */
  onBlockedRemove?: (area: ServiceAreaInput, buildingCount: number) => void;
  compact?: boolean;
}

const FREE_TEXT_REGEX = /^[A-Za-z][A-Za-z\s\-()]{0,58}[A-Za-z)]$/;

export function ServiceAreaPicker({
  value,
  onChange,
  disabled = false,
  buildingCounts,
  onBlockedRemove,
  compact = false,
}: ServiceAreaPickerProps) {
  const [expandedStates, setExpandedStates] = useState<SupportedStateCode[]>(() => {
    const unique = Array.from(new Set(value.map((v) => v.stateCode)));
    return unique;
  });
  const [otherDrafts, setOtherDrafts] = useState<Record<string, string>>({});
  const [otherErrors, setOtherErrors] = useState<Record<string, string>>({});

  const selectedStateSet = useMemo(() => {
    const set = new Set<SupportedStateCode>(expandedStates);
    for (const v of value) set.add(v.stateCode);
    return set;
  }, [expandedStates, value]);

  const countForArea = (stateCode: SupportedStateCode, cityName: string) => {
    if (!buildingCounts) return 0;
    return (
      buildingCounts[`${stateCode}::${cityName.toLowerCase()}`] ??
      buildingCounts[`${stateCode}::${cityName}`] ??
      0
    );
  };

  const countForState = (stateCode: SupportedStateCode) => {
    if (!buildingCounts) return 0;
    return value
      .filter((a) => a.stateCode === stateCode)
      .reduce((sum, a) => sum + countForArea(a.stateCode, a.cityName), 0);
  };

  const ensureOneHq = (items: ServiceAreaInput[]): ServiceAreaInput[] => {
    if (items.length === 0) return [];
    const hasHq = items.some((i) => i.isHq);
    if (hasHq) return items;
    return items.map((item, idx) => ({ ...item, isHq: idx === 0 }));
  };

  const toggleState = (stateCode: SupportedStateCode) => {
    if (disabled) return;
    if (selectedStateSet.has(stateCode)) {
      // Check if any city in this state has buildings
      const stCount = countForState(stateCode);
      if (stCount > 0 && onBlockedRemove) {
        const firstWithBuildings = value.find(
          (a) => a.stateCode === stateCode && countForArea(a.stateCode, a.cityName) > 0
        );
        if (firstWithBuildings) {
          onBlockedRemove(firstWithBuildings, stCount);
          return;
        }
      }
      setExpandedStates((prev) => prev.filter((s) => s !== stateCode));
      const remaining = value.filter((v) => v.stateCode !== stateCode);
      onChange(ensureOneHq(remaining));
    } else {
      setExpandedStates((prev) => [...prev, stateCode]);
      // Auto-select the first priority city (or sole city like Chandigarh) for convenience
      const cities = listCities(stateCode).filter((c) => !c.free_text);
      const defaultCity = cities[0]?.name;
      if (defaultCity) {
        const next: ServiceAreaInput[] = [
          ...value,
          {
            stateCode,
            cityName: defaultCity,
            isHq: value.length === 0,
          },
        ];
        onChange(ensureOneHq(next));
      }
    }
  };

  const toggleCity = (stateCode: SupportedStateCode, cityName: string) => {
    if (disabled) return;
    const exists = value.find(
      (v) =>
        v.stateCode === stateCode &&
        v.cityName.toLowerCase() === cityName.toLowerCase()
    );
    if (exists) {
      const cnt = countForArea(stateCode, cityName);
      if (cnt > 0 && onBlockedRemove) {
        onBlockedRemove(exists, cnt);
        return;
      }
      const next = value.filter(
        (v) =>
          !(
            v.stateCode === stateCode &&
            v.cityName.toLowerCase() === cityName.toLowerCase()
          )
      );
      onChange(ensureOneHq(next));
    } else {
      const next: ServiceAreaInput[] = [
        ...value,
        { stateCode, cityName, isHq: value.length === 0 },
      ];
      onChange(ensureOneHq(next));
    }
  };

  const setHq = (stateCode: SupportedStateCode, cityName: string) => {
    if (disabled) return;
    const next = value.map((v) => ({
      ...v,
      isHq:
        v.stateCode === stateCode &&
        v.cityName.toLowerCase() === cityName.toLowerCase(),
    }));
    onChange(next);
  };

  const addOtherCity = (stateCode: SupportedStateCode) => {
    if (disabled) return;
    const raw = (otherDrafts[stateCode] ?? '').trim();
    if (raw.length < 2 || raw.length > 60 || !FREE_TEXT_REGEX.test(raw)) {
      setOtherErrors((prev) => ({
        ...prev,
        [stateCode]: 'Enter 2–60 letters, spaces, or hyphens.',
      }));
      return;
    }
    const already = value.some(
      (v) =>
        v.stateCode === stateCode &&
        v.cityName.toLowerCase() === raw.toLowerCase()
    );
    if (already) {
      setOtherErrors((prev) => ({ ...prev, [stateCode]: 'City already added.' }));
      return;
    }
    setOtherErrors((prev) => ({ ...prev, [stateCode]: '' }));
    setOtherDrafts((prev) => ({ ...prev, [stateCode]: '' }));
    const next: ServiceAreaInput[] = [
      ...value,
      { stateCode, cityName: raw, isHq: value.length === 0 },
    ];
    onChange(ensureOneHq(next));
  };

  const selectedStatesOrdered = SUPPORTED_STATES.filter((s) =>
    selectedStateSet.has(s.code)
  );

  return (
    <div className="space-y-3" data-testid="service-area-picker">
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-bold text-[#1C1917] uppercase tracking-wider flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
            Operating States (7 Supported Jurisdictions) *
          </span>
          <span className="text-[11px] font-medium text-[#44403C]">
            {value.length} {value.length === 1 ? 'city' : 'cities'} selected
          </span>
        </div>

        <div
          className={`grid ${
            compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
          } gap-2`}
        >
          {SUPPORTED_STATES.map((state) => {
            const isSelected = selectedStateSet.has(state.code);
            const stateCitiesCount = value.filter(
              (v) => v.stateCode === state.code
            ).length;
            const reportLabel = getShortReportLabel(state.code);

            return (
              <button
                key={state.code}
                type="button"
                disabled={disabled}
                onClick={() => toggleState(state.code)}
                data-testid={`state-chip-${state.code}`}
                className={`min-h-[52px] text-left px-3 py-2 rounded-xl border transition-all flex items-start gap-2.5 focus:outline-none focus:ring-2 focus:ring-[#EA580C] focus:ring-offset-1 ${
                  isSelected
                    ? 'bg-[#FFF8F2] border-[#EA580C] text-[#1C1917] shadow-sm'
                    : 'bg-white border-stone-200 text-[#44403C] hover:border-[#FF8C42]'
                } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
              >
                <span
                  className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                    isSelected
                      ? 'bg-[#EA580C] border-[#EA580C] text-white'
                      : 'bg-white border-stone-300'
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-1">
                    <span className="text-sm font-bold text-[#1C1917] truncate">
                      {state.name}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-100 text-[#44403C]">
                      {state.code}
                    </span>
                  </span>
                  <span className="block text-[11px] text-[#44403C] truncate mt-0.5">
                    {state.name} — {reportLabel}
                    {stateCitiesCount > 0 ? ` · ${stateCitiesCount} selected` : ''}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* City selection per selected state */}
      {selectedStatesOrdered.length > 0 && (
        <div className="space-y-2.5">
          {selectedStatesOrdered.map((state) => {
            const cities = listCities(state.code);
            const namedCities = cities.filter((c) => !c.free_text);
            const allowOther = cities.some((c) => c.free_text);
            const stateSelected = value.filter((v) => v.stateCode === state.code);
            const customCities = stateSelected.filter(
              (s) =>
                !namedCities.some(
                  (nc) => nc.name.toLowerCase() === s.cityName.toLowerCase()
                )
            );

            return (
              <div
                key={state.code}
                className="p-3 rounded-xl bg-[#FFF8F2]/80 border border-[#EA580C]/25 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1C1917] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#EA580C]" />
                    Cities in {state.name}
                  </span>
                  <span className="text-[11px] text-[#44403C]">
                    Tap a city to select · tap ★ for HQ
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {namedCities.map((city) => {
                    const match = stateSelected.find(
                      (s) => s.cityName.toLowerCase() === city.name.toLowerCase()
                    );
                    const isPicked = Boolean(match);
                    const isHq = Boolean(match?.isHq);
                    const bldCount = countForArea(state.code, city.name);

                    return (
                      <div
                        key={city.name}
                        className={`inline-flex items-center rounded-lg border text-xs font-semibold transition-all ${
                          isPicked
                            ? 'bg-[#EA580C] border-[#C2410C] text-white'
                            : 'bg-white border-stone-200 text-[#1C1917] hover:border-[#FF8C42]'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleCity(state.code, city.name)}
                          className="min-h-[36px] px-2.5 py-1 flex items-center gap-1.5 cursor-pointer"
                        >
                          {isPicked && <Check className="w-3 h-3" />}
                          <span>{city.name}</span>
                          {bldCount > 0 && (
                            <span
                              className={`text-[10px] px-1 rounded ${
                                isPicked
                                  ? 'bg-white/20 text-white'
                                  : 'bg-stone-100 text-[#44403C]'
                              }`}
                            >
                              {bldCount}
                            </span>
                          )}
                        </button>
                        {isPicked && (
                          <button
                            type="button"
                            disabled={disabled}
                            title={isHq ? 'Headquarters (HQ)' : 'Set as HQ'}
                            onClick={() => setHq(state.code, city.name)}
                            className={`min-h-[36px] px-2 border-l border-white/25 flex items-center cursor-pointer ${
                              isHq ? 'text-amber-200' : 'text-white/70 hover:text-white'
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${isHq ? 'fill-amber-200' : ''}`}
                            />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {customCities.map((custom) => {
                    const bldCount = countForArea(state.code, custom.cityName);
                    return (
                      <div
                        key={custom.cityName}
                        className="inline-flex items-center rounded-lg border bg-[#EA580C] border-[#C2410C] text-white text-xs font-semibold"
                      >
                        <span className="px-2.5 py-1 flex items-center gap-1">
                          {custom.cityName}
                          {bldCount > 0 && (
                            <span className="text-[10px] px-1 rounded bg-white/20">
                              {bldCount}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={disabled}
                          title={custom.isHq ? 'Headquarters (HQ)' : 'Set as HQ'}
                          onClick={() => setHq(state.code, custom.cityName)}
                          className={`min-h-[36px] px-1.5 border-l border-white/25 cursor-pointer ${
                            custom.isHq ? 'text-amber-200' : 'text-white/70 hover:text-white'
                          }`}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${custom.isHq ? 'fill-amber-200' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          title="Remove city"
                          onClick={() => toggleCity(state.code, custom.cityName)}
                          className="min-h-[36px] px-1.5 border-l border-white/25 text-white/80 hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {allowOther && (
                  <div className="pt-1">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        disabled={disabled}
                        placeholder={`Other city in ${state.name}`}
                        value={otherDrafts[state.code] ?? ''}
                        onChange={(e) => {
                          setOtherDrafts((prev) => ({
                            ...prev,
                            [state.code]: e.target.value,
                          }));
                          if (otherErrors[state.code]) {
                            setOtherErrors((prev) => ({ ...prev, [state.code]: '' }));
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addOtherCity(state.code);
                          }
                        }}
                        className="flex-1 min-h-[38px] px-3 py-1.5 text-xs text-[#1C1917] bg-white rounded-lg border border-stone-200 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                      />
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => addOtherCity(state.code)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </div>
                    {otherErrors[state.code] && (
                      <p className="text-[11px] text-[#DC2626] mt-1">
                        {otherErrors[state.code]}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* HQ summary pill */}
      {value.length > 0 && (() => {
        const hq = value.find((v) => v.isHq) ?? value[0];
        const hqState = getStateRule(hq.stateCode);
        return (
          <div className="text-xs text-[#44403C] bg-white border border-stone-200 rounded-lg px-3 py-2 flex items-center gap-2">
            <Star className="w-3.5 h-3.5 text-[#EA580C] fill-[#EA580C] shrink-0" />
            <span>
              <strong className="text-[#1C1917]">HQ:</strong> {hq.cityName},{' '}
              {hqState?.name ?? hq.stateCode}
            </span>
          </div>
        );
      })()}
    </div>
  );
}
