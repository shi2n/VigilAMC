'use client';

import React from 'react';
import { listStateOptions, stateFromGstin } from '@/lib/jurisdiction/catalog';

export interface AgencyJurisdictionValue {
  hqStateCode: string;
  city: string;
  hqDistrict: string;
  hqPin: string;
  gstin: string;
  operatingStates: string[];
}

const STATES = listStateOptions();

export function AgencyJurisdictionFields({
  value,
  onChange,
}: {
  value: AgencyJurisdictionValue;
  onChange: (next: AgencyJurisdictionValue) => void;
}) {
  const set = (patch: Partial<AgencyJurisdictionValue>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-3 rounded-xl border border-[#FED7AA] bg-[#FFF8F2] p-3" data-testid="agency-jurisdiction-fields">
      <div>
        <div className="text-xs font-bold text-[#1C1917]">Headquarters and operating states</div>
        <p className="text-[11px] text-[#44403C] mt-0.5">
          Reports follow each client site. These states are where your agency is allowed to work.
        </p>
      </div>
      <label className="block text-[11px] font-bold text-[#1C1917]">
        HQ state
        <select
          required
          data-testid="hq-state-select"
          value={value.hqStateCode}
          onChange={(event) => {
            const hqStateCode = event.target.value;
            const operating = value.operatingStates.includes(hqStateCode)
              ? value.operatingStates
              : [hqStateCode, ...value.operatingStates.filter(Boolean)];
            set({ hqStateCode, operatingStates: hqStateCode ? operating : value.operatingStates });
          }}
          className="mt-1 w-full min-h-[40px] rounded-lg border border-[#FED7AA] bg-white px-2 text-sm"
        >
          <option value="">Select state or UT</option>
          {STATES.map((state) => (
            <option key={state.code} value={state.code}>
              {state.name}
              {state.launchBlocked ? ' — disabled until verified' : ` — ${state.groupBadge}`}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="block text-[11px] font-bold text-[#1C1917]">
          HQ city
          <input
            value={value.city}
            onChange={(event) => set({ city: event.target.value })}
            placeholder="City"
            className="mt-1 w-full min-h-[40px] rounded-lg border border-[#FED7AA] bg-white px-2 text-sm font-medium"
          />
        </label>
        <label className="block text-[11px] font-bold text-[#1C1917]">
          District
          <input
            value={value.hqDistrict}
            onChange={(event) => set({ hqDistrict: event.target.value })}
            className="mt-1 w-full min-h-[40px] rounded-lg border border-[#FED7AA] bg-white px-2 text-sm font-medium"
          />
        </label>
        <label className="block text-[11px] font-bold text-[#1C1917]">
          PIN
          <input
            inputMode="numeric"
            maxLength={6}
            value={value.hqPin}
            onChange={(event) => set({ hqPin: event.target.value.replace(/\D/g, '').slice(0, 6) })}
            className="mt-1 w-full min-h-[40px] rounded-lg border border-[#FED7AA] bg-white px-2 text-sm font-medium"
          />
        </label>
        <label className="block text-[11px] font-bold text-[#1C1917]">
          GSTIN <span className="font-normal text-[#78716C]">optional</span>
          <input
            value={value.gstin}
            onChange={(event) => {
              const gstin = event.target.value.toUpperCase();
              const fromGst = stateFromGstin(gstin);
              set({
                gstin,
                hqStateCode: value.hqStateCode || fromGst || '',
                operatingStates:
                  !value.hqStateCode && fromGst ? Array.from(new Set([fromGst, ...value.operatingStates])) : value.operatingStates,
              });
            }}
            placeholder="27AAAAA0000A1Z5"
            className="mt-1 w-full min-h-[40px] rounded-lg border border-[#FED7AA] bg-white px-2 text-sm font-medium"
          />
        </label>
      </div>
      <div>
        <div className="text-[11px] font-bold text-[#1C1917] mb-1">Operating states</div>
        <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1">
          {STATES.map((state) => {
            const checked = value.operatingStates.includes(state.code);
            return (
              <label key={state.code} className="flex items-start gap-2 text-[11px] text-[#1C1917]">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={checked}
                  onChange={() => {
                    const operatingStates = checked
                      ? value.operatingStates.filter((code) => code !== state.code)
                      : [...value.operatingStates, state.code];
                    set({ operatingStates });
                  }}
                />
                <span>
                  {state.name}
                  <span className="block text-[10px] text-[#78716C]">
                    {state.launchBlocked ? 'Disabled until verified' : state.groupBadge}
                    {state.todoVerify.length > 0 ? ' · TODO_VERIFY' : ''}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
