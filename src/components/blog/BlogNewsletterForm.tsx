'use client';

import React, { useId, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Send } from 'lucide-react';

interface BlogNewsletterFormProps {
  source?: string;
}

export function BlogNewsletterForm({
  source = 'blog-article',
}: BlogNewsletterFormProps) {
  const inputId = useId();
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>(
    'idle'
  );
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const trimmed = email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmed || !emailRegex.test(trimmed)) {
      setStatus('error');
      setMessage('Please enter a valid work email address.');
      return;
    }

    setStatus('loading');
    setMessage(null);

    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmed,
          website: honeypot,
          source,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatus('error');
        setMessage(
          data.error || 'Could not complete subscription. Please try again.'
        );
        return;
      }

      setStatus('success');
      setMessage(data.message || 'Subscribed to VigilAMC Insights.');
      setEmail('');
    } catch {
      setStatus('error');
      setMessage('Network error while subscribing. Please try again.');
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
      <input
        type="hidden"
        hidden
        name="website"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
      />

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <label htmlFor={inputId} className="sr-only">
            Work email address
          </label>
          <input
            id={inputId}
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
            placeholder="you@agency-or-facility.in"
            disabled={status === 'loading'}
            className="lg-input w-full h-11 px-4 rounded-[15px] text-sm placeholder:text-[#78716C] disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          disabled={status === 'loading'}
          className="btn-flame h-11 px-5 rounded-[15px] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-70 cursor-pointer"
        >
          {status === 'loading' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Subscribing...</span>
            </>
          ) : (
            <>
              <span>Subscribe</span>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      <div aria-live="polite" className="min-h-[22px]">
        {status === 'success' && (
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
            <CheckCircle2
              className="w-3.5 h-3.5 text-emerald-600 shrink-0"
              aria-hidden="true"
            />
            <span>{message}</span>
          </p>
        )}

        {status === 'error' && (
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 bg-red-50 px-2.5 py-1 rounded-lg border border-red-200">
            <AlertCircle
              className="w-3.5 h-3.5 text-red-600 shrink-0"
              aria-hidden="true"
            />
            <span>{message}</span>
          </p>
        )}

        {status === 'idle' && (
          <p className="text-xs text-[#57534E]">
            Monthly BIS &amp; Fire NOC compliance notes. Unsubscribe anytime.
          </p>
        )}
      </div>
    </form>
  );
}
