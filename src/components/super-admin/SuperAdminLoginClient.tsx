'use client';

import React, { useState, useEffect } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  KeyRound,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';

export function SuperAdminLoginClient() {
  const [step, setStep] = useState<'CREDENTIALS' | 'OTP'>('CREDENTIALS');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [challengeId, setChallengeId] = useState('');
  const [otp, setOtp] = useState('');
  const [trustBrowser, setTrustBrowser] = useState(true);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const requestOtpChallenge = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      const msg = 'Enter your username and password.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success || !json.challengeId) {
        throw new Error(json.error || 'Authentication failed.');
      }

      setChallengeId(json.challengeId);
      setOtp('');
      setStep('OTP');
      setResendCooldown(60);
      const notice =
        json.message ||
        'A 6-digit verification code has been sent to the registered owner inbox.';
      setStatusMsg(notice);
      toast.success(notice);
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify credentials.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestOtpChallenge();
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanOtp = otp.replace(/\D/g, '').slice(0, 8);
    if (cleanOtp.length < 6 || cleanOtp.length > 8) {
      const msg = 'Enter the 6 to 8 digit verification code.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          otp: cleanOtp,
          trustBrowser,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Invalid verification code.');
      }

      toast.success('Verified. Opening Super Admin Control Plane...');
      window.location.href = '/super-admin';
    } catch (err: any) {
      const msg = err?.message || 'OTP verification failed.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 dashboard-liquid-canvas dashboard-liquid-glass text-[#1C1917]">
      <main className="w-full max-w-md flex flex-col gap-6">
        {/* Brand Mark */}
        <div className="flex flex-col items-center gap-2 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.jpg"
            alt="VigilAMC logo"
            className="w-12 h-12 rounded-2xl object-cover border border-[#FED7AA] shadow-sm"
          />
          <div className="flex items-center gap-2">
            <span className="font-display text-xl font-bold text-[#1C1917] tracking-tight">
              VigilAMC
            </span>
            <span className="font-mono text-[11px] font-bold text-[#C2410C] bg-[#FFF0E6] border border-[#FED7AA] px-2.5 py-0.5 rounded-full">
              SUPER ADMIN
            </span>
          </div>
          <p className="text-sm text-[#44403C]">
            Internal platform control plane
          </p>
        </div>

        {/* Auth Card */}
        <section className="glass-panel-dense rounded-3xl p-6 sm:p-8 flex flex-col gap-5">
          <header className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-2xl font-bold text-[#1C1917]">
                {step === 'CREDENTIALS' ? 'Sign in' : 'Verify 2FA Code'}
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FFF0E6]/90 border border-[#FED7AA] text-[#C2410C]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#EA580C]" />
                Step {step === 'CREDENTIALS' ? '1' : '2'} of 2
              </span>
            </div>
            <p className="text-xs text-[#44403C]">
              {step === 'CREDENTIALS'
                ? 'Owner access only. All sessions require 2-step verification and are audit logged.'
                : 'Enter the 6-digit verification code sent to the registered owner inbox.'}
            </p>
          </header>

          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-[#B91C1C]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && !errorMsg && (
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-[#047857]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}

          {step === 'CREDENTIALS' ? (
            <form onSubmit={handleCredentialsSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="sa-username"
                  className="text-xs font-semibold text-[#18181B]"
                >
                  Username
                </label>
                <input
                  id="sa-username"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter admin username"
                  disabled={loading}
                  className="px-3.5 py-2.5 rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="sa-password"
                  className="text-xs font-semibold text-[#18181B]"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="sa-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    disabled={loading}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center rounded text-[#52525B] hover:text-[#18181B]"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-flame mt-2 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>Continue &amp; Send OTP</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleOtpSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="sa-otp"
                  className="text-xs font-semibold text-[#18181B]"
                >
                  Verification Code
                </label>
                <input
                  id="sa-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  maxLength={8}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="Enter code from inbox"
                  disabled={loading}
                  className="px-3.5 py-3 rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] font-mono text-lg font-bold text-center text-[#18181B] tracking-[0.35em] tabular-nums placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
                />
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer pt-1 select-none">
                <input
                  type="checkbox"
                  checked={trustBrowser}
                  onChange={(e) => setTrustBrowser(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#C84B11]"
                />
                <span className="text-xs text-[#52525B]">
                  Keep this browser signed in for 24 hours
                </span>
              </label>

              <button
                type="submit"
                disabled={loading || otp.length < 6}
                className="btn-flame mt-1 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Verify &amp; Enter Control Plane</span>
              </button>

              <div className="flex items-center justify-between pt-2 border-t border-[#E4DDD4]">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setStep('CREDENTIALS');
                    setOtp('');
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#52525B] hover:text-[#18181B]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>

                <button
                  type="button"
                  disabled={loading || resendCooldown > 0}
                  onClick={requestOtpChallenge}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#C84B11] hover:underline disabled:opacity-50 disabled:no-underline"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {resendCooldown > 0
                    ? `Resend in ${resendCooldown}s`
                    : 'Resend Code'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Security Footer */}
        <footer className="flex items-center justify-center gap-2 text-center">
          <span
            role="status"
            aria-label="Protected endpoint"
            className="inline-block w-2 h-2 rounded-full bg-[#15803D]"
          />
          <span className="text-xs text-[#52525B]">
            2FA protected · All access attempts are logged
          </span>
        </footer>
      </main>
    </div>
  );
}
