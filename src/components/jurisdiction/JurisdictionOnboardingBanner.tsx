'use client';

import React, { useEffect, useState } from 'react';

export function JurisdictionOnboardingBanner() {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/agency/onboarding');
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) setMessage(json.error || 'Could not check headquarters state.');
          return;
        }
        const org = json.organization;
        if (org && !org.hqStateCode && !org.onboardingDismissedAt) {
          if (!cancelled) setVisible(true);
        }
      } catch (error: any) {
        if (!cancelled) setMessage(error?.message || 'Could not check headquarters state.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const dismiss = async () => {
    const res = await fetch('/api/agency/onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dismissOnboarding: true }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setMessage(json.error || 'Could not dismiss the reminder');
      return;
    }
    setVisible(false);
  };

  if (!visible && !message) return null;
  return (
    <div className="rounded-xl border border-[#FED7AA] bg-[#FFF8F2] px-4 py-3 text-xs text-[#1C1917] flex flex-wrap items-center justify-between gap-2">
      <div>
        {visible && <strong>Add your headquarters state and city. </strong>}
        {message || 'Reports stay on the current templates until you turn on the state engine in Settings.'}
      </div>
      <div className="flex gap-2">
        <a href="/dashboard?settings=jurisdiction" className="font-bold text-[#C2410C] underline">
          Settings
        </a>
        {visible && (
          <button type="button" onClick={dismiss} className="font-bold text-[#44403C]">
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}
