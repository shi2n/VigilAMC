'use client';

import React from 'react';
import { listStateOptions, suggestStateFromPin } from '@/lib/jurisdiction/catalog';

const STATES = listStateOptions();

export function SiteJurisdictionFields({
  value,
  onChange,
}: {
  value: Record<string, any>;
  onChange: (next: Record<string, any>) => void;
}) {
  const set = (patch: Record<string, any>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-3 md:col-span-2" data-testid="site-jurisdiction-fields">
      <div className="text-xs font-bold text-[#1C1917]">Site, occupancy and approval</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Field label="Address line" value={value.address || ''} onChange={(address) => set({ address })} />
        <Field label="Locality" value={value.locality || ''} onChange={(locality) => set({ locality })} />
        <Field label="City" value={value.city || ''} onChange={(city) => set({ city })} />
        <Field label="District" value={value.district || ''} onChange={(district) => set({ district })} />
        <label className="block text-[11px] font-bold text-[#1C1917]">
          PIN
          <input
            value={value.pin || ''}
            inputMode="numeric"
            maxLength={6}
            onChange={(event) => {
              const pin = event.target.value.replace(/\D/g, '').slice(0, 6);
              const suggested = pin.length === 6 ? suggestStateFromPin(pin) : null;
              set({ pin, stateCode: value.stateCode || suggested || '' });
            }}
            className="mt-1 w-full rounded-lg border border-[#FED7AA] bg-white px-2 py-2 text-sm"
          />
        </label>
        <label className="block text-[11px] font-bold text-[#1C1917]">
          State
          <select
            data-testid="site-state-select"
            value={value.stateCode || ''}
            onChange={(event) => {
              const stateCode = event.target.value;
              const named = STATES.find((state) => state.code === stateCode);
              set({ stateCode, state: named?.name || value.state });
            }}
            className="mt-1 w-full rounded-lg border border-[#FED7AA] bg-white px-2 py-2 text-sm"
          >
            <option value="">Select</option>
            {STATES.map((state) => (
              <option key={state.code} value={state.code}>
                {state.name}
                {state.launchBlocked ? ' (disabled)' : ''}
              </option>
            ))}
          </select>
        </label>
        <Field label="Occupancy group" value={value.occupancyGroup || ''} onChange={(occupancyGroup) => set({ occupancyGroup })} placeholder="A–J, e.g. E" />
        <Field label="Occupancy sub-division" value={value.occupancySubdivision || ''} onChange={(occupancySubdivision) => set({ occupancySubdivision })} placeholder="e.g. E-1" />
        <Field label="Height (m)" value={value.heightM ?? ''} onChange={(heightM) => set({ heightM })} />
        <Field label="Floors" value={value.floors ?? ''} onChange={(floors) => set({ floors })} />
        <Field label="Basements" value={value.basements ?? ''} onChange={(basements) => set({ basements })} />
        <Field label="Built-up area (sqm)" value={value.builtUpAreaSqm ?? ''} onChange={(builtUpAreaSqm) => set({ builtUpAreaSqm })} />
        <Field label="Risk category" value={value.riskCategory || ''} onChange={(riskCategory) => set({ riskCategory })} placeholder="HIGH / MODERATE / LOW" />
        <Field label="Owner or occupier" value={value.ownerName || ''} onChange={(ownerName) => set({ ownerName })} />
        <Field label="Owner phone" value={value.ownerPhone || ''} onChange={(ownerPhone) => set({ ownerPhone })} />
        <Field label="Fire NOC / FSC number" value={value.fscNumber || value.fireNocNumber || ''} onChange={(fscNumber) => set({ fscNumber, fireNocNumber: fscNumber })} />
        <Field label="Issuing authority" value={value.nocAuthority || ''} onChange={(nocAuthority) => set({ nocAuthority })} />
        <Field label="Issue date" type="date" value={value.fireNocIssueDate || ''} onChange={(fireNocIssueDate) => set({ fireNocIssueDate })} />
        <Field label="Valid to" type="date" value={value.fireNocExpiryDate || ''} onChange={(fireNocExpiryDate) => set({ fireNocExpiryDate })} />
        <Field label="Provisional approval no." value={value.provisionalApprovalNo || ''} onChange={(provisionalApprovalNo) => set({ provisionalApprovalNo })} />
        <Field label="Final approval no." value={value.finalApprovalNo || ''} onChange={(finalApprovalNo) => set({ finalApprovalNo })} />
        <Field label="AMC order ref" value={value.amcOrderRef || ''} onChange={(amcOrderRef) => set({ amcOrderRef })} />
        <Field label="AMC from" type="date" value={value.amcFrom || ''} onChange={(amcFrom) => set({ amcFrom })} />
        <Field label="AMC to" type="date" value={value.amcTo || ''} onChange={(amcTo) => set({ amcTo })} />
        <Field label="Systems covered" value={Array.isArray(value.amcSystems) ? value.amcSystems.join(', ') : value.amcSystems || ''} onChange={(amcSystems) => set({ amcSystems })} />
        <Field label="FSO name" value={value.fsoName || ''} onChange={(fsoName) => set({ fsoName })} />
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label className="block text-[11px] font-bold text-[#1C1917]">
      {label}
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-lg border border-[#FED7AA] bg-white px-2 py-2 text-sm font-medium"
      />
    </label>
  );
}
