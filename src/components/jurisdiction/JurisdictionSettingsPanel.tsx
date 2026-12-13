'use client';

import React, { useEffect, useState } from 'react';
import { AgencyJurisdictionFields, type AgencyJurisdictionValue } from './AgencyJurisdictionFields';

const EMPTY: AgencyJurisdictionValue = {
  hqStateCode: '',
  city: '',
  hqDistrict: '',
  hqPin: '',
  gstin: '',
  operatingStates: [],
};

export function JurisdictionSettingsPanel({ showToast }: { showToast: (message: string) => void }) {
  const [value, setValue] = useState<AgencyJurisdictionValue>(EMPTY);
  const [flag, setFlag] = useState(false);
  const [licenceNo, setLicenceNo] = useState('');
  const [licenceState, setLicenceState] = useState('MH');
  const [licenceValidTo, setLicenceValidTo] = useState('');
  const [signatoryName, setSignatoryName] = useState('');
  const [states, setStates] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetch('/api/agency/onboarding');
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load jurisdiction settings');
      const org = json.organization || {};
      setFlag(Boolean(org.jurisdictionEngineV2));
      setValue({
        hqStateCode: org.hqStateCode || '',
        city: org.hqCity || '',
        hqDistrict: org.hqDistrict || '',
        hqPin: org.hqPin || '',
        gstin: org.gstin || '',
        operatingStates: (json.operatingStates || []).map((row: any) => row.stateCode),
      });
      setStates(json.states || []);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load jurisdiction settings');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const save = async (patch: Record<string, unknown> = {}) => {
    try {
      const res = await fetch('/api/agency/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...value, hqCity: value.city, jurisdictionEngineV2: flag, ...patch }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save');
      showToast('Jurisdiction profile saved');
      await load();
    } catch (err: any) {
      showToast(err?.message || 'Could not save');
      setError(err?.message || 'Could not save');
    }
  };

  const addLicence = async () => {
    const res = await fetch('/api/agency/licences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stateCode: licenceState, licenceNo, validTo: licenceValidTo }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(json.error || 'Could not save the licence');
      return;
    }
    setLicenceNo('');
    showToast('Licence saved');
  };

  const addSignatory = async () => {
    const res = await fetch('/api/agency/signatories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: signatoryName, designation: 'Authorised signatory' }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(json.error || 'Could not save the signatory');
      return;
    }
    setSignatoryName('');
    showToast('Signatory saved');
  };

  return (
    <div id="jurisdiction-settings" className="space-y-3 rounded-2xl border border-[#FED7AA] bg-white/80 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-[#1C1917]">State jurisdiction engine</h3>
        <label className="text-[11px] font-bold flex items-center gap-2">
          <input
            type="checkbox"
            checked={flag}
            onChange={(event) => {
              setFlag(event.target.checked);
              save({ jurisdictionEngineV2: event.target.checked });
            }}
          />
          jurisdiction_engine_v2
        </label>
      </div>
      <p className="text-[11px] text-[#44403C]">
        Off by default. Existing reports stay on the current templates until you turn this on for the agency.
      </p>
      {error && <div className="text-[11px] font-semibold text-[#9A3412]">{error}</div>}
      <AgencyJurisdictionFields value={value} onChange={setValue} />
      <button type="button" onClick={() => save()} className="px-3 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-bold">
        Save headquarters
      </button>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <input value={licenceState} onChange={(event) => setLicenceState(event.target.value.toUpperCase())} placeholder="State code" className="rounded-lg border border-[#FED7AA] px-2 py-2 text-xs" />
        <input value={licenceNo} onChange={(event) => setLicenceNo(event.target.value)} placeholder="Licence number" className="rounded-lg border border-[#FED7AA] px-2 py-2 text-xs" />
        <input type="date" value={licenceValidTo} onChange={(event) => setLicenceValidTo(event.target.value)} className="rounded-lg border border-[#FED7AA] px-2 py-2 text-xs" />
      </div>
      <button type="button" onClick={addLicence} className="px-3 py-2 rounded-lg border border-[#FED7AA] text-xs font-bold">
        Add state licence
      </button>
      <div className="flex gap-2">
        <input value={signatoryName} onChange={(event) => setSignatoryName(event.target.value)} placeholder="Signatory name" className="flex-1 rounded-lg border border-[#FED7AA] px-2 py-2 text-xs" />
        <button type="button" onClick={addSignatory} className="px-3 py-2 rounded-lg border border-[#FED7AA] text-xs font-bold">
          Add signatory
        </button>
      </div>
      <div className="text-[11px] text-[#44403C] space-y-1">
        {states
          .filter((state) => state.todoVerify?.length || state.launchBlocked)
          .map((state) => (
            <div key={state.code}>
              <strong>{state.name}</strong>
              {state.launchBlocked ? ' — disabled' : ''}
              {state.todoVerify?.length ? ` — TODO_VERIFY: ${state.todoVerify.join('; ')}` : ''}
            </div>
          ))}
      </div>
    </div>
  );
}
