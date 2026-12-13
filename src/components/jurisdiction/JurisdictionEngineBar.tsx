'use client';

import React, { useState } from 'react';

export function JurisdictionEngineBar({
  engine,
  isAdmin,
  siteId,
  clientId,
  onChanged,
  onNotify,
}: {
  engine: any;
  isAdmin: boolean;
  siteId: string;
  clientId?: string | null;
  onChanged: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [bulk, setBulk] = useState(false);
  if (!engine?.enabled) return null;

  const saveOverride = async () => {
    if (!reason.trim()) {
      onNotify('An override reason is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/sites/${encodeURIComponent(siteId)}/jurisdiction-override`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stateCode, reason }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save the override');
      setOpen(false);
      setReason('');
      onNotify('Jurisdiction override saved.');
      onChanged();
    } catch (error: any) {
      onNotify(error?.message || 'Could not save the override', 'error');
    } finally {
      setSaving(false);
    }
  };

  const generateAll = async () => {
    if (!clientId) {
      onNotify('This site is not linked to a client.', 'error');
      return;
    }
    setBulk(true);
    try {
      const res = await fetch(`/api/clients/${encodeURIComponent(clientId)}/reports/bulk`, { method: 'POST' });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        const missing = Array.isArray(json.summary)
          ? json.summary
              .filter((row: any) => row.status !== 'generated')
              .map((row: any) => `${row.site}: ${row.status}`)
              .join('; ')
          : '';
        throw new Error(missing || json.error || 'Bulk generation failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'site-reports.zip';
      link.click();
      URL.revokeObjectURL(url);
      onNotify('Downloaded one report per site.');
    } catch (error: any) {
      onNotify(error?.message || 'Bulk generation failed', 'error');
    } finally {
      setBulk(false);
    }
  };

  return (
    <div className="space-y-2 min-w-0" data-testid="jurisdiction-engine-bar">
      <div
        data-testid="jurisdiction-chip"
        className="inline-flex max-w-full items-center rounded-full border border-[#FED7AA] bg-[#FFF8F2] px-3 py-1 text-[11px] font-bold text-[#1C1917]"
      >
        <span className="truncate">{engine.chipLabel}</span>
      </div>
      {engine.statutoryTextOmitted && (
        <div className="text-[11px] font-semibold text-[#9A3412]">
          TODO_VERIFY — statutory wording is not loaded, so this copy is the maintenance record.
        </div>
      )}
      {engine.launchBlocked && (
        <div className="text-[11px] font-semibold text-[#9A3412]">This state stays disabled until the rule text is verified.</div>
      )}
      {engine.blocked && (
        <ul className="text-[11px] text-[#1C1917] space-y-1 bg-white border border-[#FED7AA] rounded-lg p-2" data-testid="jurisdiction-checklist">
          {(engine.missing || []).map((item: any) => (
            <li key={item.field}>
              <a className="underline text-[#C2410C] font-semibold" href={item.fixLink}>
                {item.message}
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {isAdmin && (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="px-2.5 py-1 rounded-lg border border-[#FED7AA] bg-white text-[11px] font-bold"
          >
            Override
          </button>
        )}
        {clientId && (
          <button
            type="button"
            disabled={bulk}
            onClick={generateAll}
            className="px-2.5 py-1 rounded-lg bg-[#EA580C] text-white text-[11px] font-bold disabled:opacity-60"
          >
            {bulk ? 'Generating…' : 'Generate for all sites'}
          </button>
        )}
      </div>
      {open && isAdmin && (
        <div className="rounded-lg border border-[#FED7AA] bg-white p-2 space-y-2">
          <label className="block text-[11px] font-bold">
            State
            <input
              value={stateCode}
              onChange={(event) => setStateCode(event.target.value.toUpperCase())}
              placeholder="MH"
              className="mt-1 w-full rounded border border-[#FED7AA] px-2 py-1"
            />
          </label>
          <label className="block text-[11px] font-bold">
            Reason
            <textarea
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="mt-1 w-full rounded border border-[#FED7AA] px-2 py-1"
            />
          </label>
          <button type="button" disabled={saving} onClick={saveOverride} className="px-3 py-1 rounded bg-[#1C1917] text-white text-[11px] font-bold">
            {saving ? 'Saving…' : 'Save override'}
          </button>
        </div>
      )}
    </div>
  );
}
