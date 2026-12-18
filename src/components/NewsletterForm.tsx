'use client';

import React, { useState } from 'react';
import { Send, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const form = e.currentTarget;
    const formData = new FormData(form);
    const formEmail = (formData.get('email') as string) || email;
    const formHp = (formData.get('website') as string) || honeypot;
    const trimmed = formEmail.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmed || !emailRegex.test(trimmed)) {
      setStatus('error');
      setMessage("That email didn't work. Please check it and try again.");
      return;
    }

    setStatus('loading');
    setMessage(null);

    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: trimmed,
          website: formHp, // Honeypot field
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatus('error');
        setMessage(data.error || "That email didn't work. Please check it and try again.");
        return;
      }

      setStatus('success');
      setMessage(data.message || "✓ You're subscribed!");
      setEmail('');
    } catch (err) {
      setStatus('error');
      setMessage("That email didn't work. Please check it and try again.");
    }
  };

  return (
    <div className="w-full">
      <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
        {/* Hidden Honeypot Input for anti-bot protection */}
        <input
          type="hidden"
          hidden
          name="website"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="newsletter-email" className="sr-only">
              Email address
            </label>
            <input
              id="newsletter-email"
              type="email"
              name="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (status === 'error') {
                  setStatus('idle');
                  setMessage(null);
                }
              }}
              placeholder="Enter your work email"
              disabled={status === 'loading'}
              className="lg-input w-full h-11 px-3.5 rounded-[14px] bg-white border border-[#44403C]/25 text-[#1C1917] placeholder:text-[#57534E]/70 text-sm transition-all disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={status === 'loading'}
            className="btn-flame h-11 w-full sm:w-auto px-5 rounded-[15px] text-white text-sm font-bold flex items-center justify-center gap-2 shrink-0 disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] cursor-pointer"
          >
            {status === 'loading' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" aria-hidden="true" />
                <span>Subscribing...</span>
              </>
            ) : (
              <>
                <span>Subscribe</span>
                <Send className="w-3.5 h-3.5 text-white" aria-hidden="true" />
              </>
            )}
          </button>
        </div>

        {/* Accessible Inline Status Alert */}
        <div aria-live="polite" className="min-h-[22px]">
          {status === 'success' && (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>{message || "✓ You're subscribed!"}</span>
            </p>
          )}

          {status === 'error' && (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 bg-red-50 px-2.5 py-1 rounded-lg border border-red-200">
              <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
              <span>{message || "That email didn't work. Please check it and try again."}</span>
            </p>
          )}

          {status === 'idle' && (
            <p className="text-[12px] text-[#57534E] leading-relaxed">
              Monthly compliance tips &amp; product updates. No spam, unsubscribe anytime.
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
