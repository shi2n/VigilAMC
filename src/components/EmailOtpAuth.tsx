'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import type { Session, User } from '@supabase/supabase-js';
import {
  Mail,
  KeyRound,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { isIosApp, useWebPurchaseAllowed } from '@/lib/native/nativeBridge';
import { OtpCodeInput } from '@/components/OtpCodeInput';

export type EmailOtpStep = 'email' | 'otp';

export interface EmailOtpAuthProps {
  /** Invoked when OTP verification creates a Supabase session */
  onSuccess?: (session: Session, user: User | null) => void | Promise<void>;
  /** Optional prefilled email address */
  initialEmail?: string;
  /** Optional status message shown upon successful OTP verification */
  successMessage?: string;
  /** Allow creating a new account if the email does not exist (defaults to false for login safety) */
  shouldCreateUser?: boolean;
  /** Render without outer card chrome when embedded inside another card */
  embedded?: boolean;
  /** Optional container className */
  className?: string;
}

const MIN_OTP_LENGTH = 6;
const MAX_OTP_LENGTH = 8;
const RESEND_COOLDOWN_SECONDS = 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function formatOtpError(err: unknown, shouldCreateUser: boolean): string {
  const rawMessage = err instanceof Error && err.message ? err.message : '';
  const lower = rawMessage.toLowerCase();
  if (
    !shouldCreateUser &&
    (lower.includes('signups not allowed') || lower.includes('user not found'))
  ) {
    if (isIosApp()) {
      return 'No VigilAMC account found for this email. Ask your agency administrator for access.';
    }
    return 'No VigilAMC account found for this email. Switch to Register Agency to create an account.';
  }
  return rawMessage || 'Could not send verification code. Check your email and try again.';
}

export function EmailOtpAuth({
  onSuccess,
  initialEmail = '',
  successMessage,
  shouldCreateUser = false,
  embedded = false,
  className = '',
}: EmailOtpAuthProps) {
  const router = useRouter();
  const webPurchaseAllowed = useWebPurchaseAllowed();
  const [step, setStep] = useState<EmailOtpStep>('email');
  const [emailInput, setEmailInput] = useState<string>(initialEmail);
  const [normalizedEmail, setNormalizedEmail] = useState<string>('');
  const [token, setToken] = useState<string>('');
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);
  const [sendingOtp, setSendingOtp] = useState<boolean>(false);
  const [verifyingOtp, setVerifyingOtp] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;

    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    if (step === 'email') {
      emailInputRef.current?.focus();
    }
  }, [step]);

  const handleSendOtp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const cleanEmail = normalizeEmail(emailInput);
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      const msg = 'Enter a valid work email address.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    if (!isSupabaseConfigured) {
      const msg = 'Authentication service is not configured. Contact support.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setSendingOtp(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser,
        },
      });

      if (error) {
        throw error;
      }

      setEmailInput(cleanEmail);
      setNormalizedEmail(cleanEmail);
      setToken('');
      setStep('otp');
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      const sentMsg = `Verification code sent to ${cleanEmail}. Check your inbox.`;
      setStatusMessage(sentMsg);
      toast.success(sentMsg);
    } catch (err: unknown) {
      const msg = formatOtpError(err, shouldCreateUser);
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSendingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldownSeconds > 0 || sendingOtp || verifyingOtp || !normalizedEmail) {
      return;
    }

    const cleanEmail = normalizeEmail(normalizedEmail);
    if (!cleanEmail) {
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setSendingOtp(true);

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser,
        },
      });

      if (error) {
        throw error;
      }

      setToken('');
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      const resentMsg = `New verification code sent to ${cleanEmail}. Use this latest code.`;
      setStatusMessage(resentMsg);
      toast.success(resentMsg);
    } catch (err: unknown) {
      const msg = formatOtpError(err, shouldCreateUser);
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const cleanToken = token.replace(/\D/g, '').slice(0, MAX_OTP_LENGTH);
    if (cleanToken.length < MIN_OTP_LENGTH || cleanToken.length > MAX_OTP_LENGTH) {
      const msg = 'Enter the full 6 to 8 digit verification code from your email.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    const cleanEmail = normalizeEmail(normalizedEmail);
    if (!cleanEmail) {
      const msg = 'Email address is missing. Go back and enter your email.';
      setErrorMessage(msg);
      toast.error(msg);
      setStep('email');
      return;
    }

    setVerifyingOtp(true);
    try {
      let verifyResult = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });

      if (verifyResult.error) {
        const lowerErr = (verifyResult.error.message || '').toLowerCase();
        if (lowerErr.includes('expired') || lowerErr.includes('invalid')) {
          const fallbackTypes: Array<'signup' | 'magiclink'> = ['signup', 'magiclink'];
          for (const fallbackType of fallbackTypes) {
            const retry = await supabase.auth.verifyOtp({
              email: cleanEmail,
              token: cleanToken,
              type: fallbackType,
            });
            if (!retry.error && retry.data?.session) {
              verifyResult = retry;
              break;
            }
          }
        }
      }

      const { data, error } = verifyResult;

      if (error) {
        throw error;
      }

      if (!data.session) {
        throw new Error(
          'Code verified, but no active session was returned. Request a new code and try again.'
        );
      }

      setStatusMessage(
        successMessage ??
          (onSuccess
            ? 'Email verified. Continuing to workspace...'
            : 'Email verified. Redirecting to your dashboard...')
      );
      toast.success('Email verified.');

      if (onSuccess) {
        await onSuccess(data.session, data.user ?? data.session.user ?? null);
      } else {
        router.push('/dashboard');
      }
    } catch (err: unknown) {
      const rawMsg = err instanceof Error && err.message ? err.message : '';
      const lowerMsg = rawMsg.toLowerCase();
      const msg =
        lowerMsg.includes('expired') || lowerMsg.includes('invalid')
          ? 'This code is invalid or has been replaced by a newer email. Enter the latest code from your most recent VigilAMC email, or click Resend Code.'
          : rawMsg ||
            'Invalid or expired code. Enter all digits from your latest email or request a new code.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleChangeEmail = () => {
    setStep('email');
    setToken('');
    setCooldownSeconds(0);
    setErrorMessage(null);
    setStatusMessage(null);
    if (normalizedEmail) {
      setEmailInput(normalizedEmail);
    }
  };

  const isBusy = sendingOtp || verifyingOtp;

  const content = (
    <div className="space-y-4">
      {!embedded && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#09090B] border border-[#27272A] text-[#F97316] text-[11px] font-bold tracking-wider uppercase">
            <KeyRound className="w-3 h-3" />
            <span>Email OTP</span>
          </div>
          <h2 className="text-xl font-extrabold text-[#1C1917] tracking-tight">
            {step === 'email' ? 'Sign in with a verification code' : 'Enter your verification code'}
          </h2>
          <p className="text-xs sm:text-sm text-[#44403C] leading-snug">
            {step === 'email'
              ? 'We will email a one-time verification code to your registered address.'
              : `Enter the verification code sent to ${normalizedEmail}.`}
          </p>
        </div>
      )}

      {/* Status badge strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {step !== 'email' && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#09090B] border border-[#27272A] text-white text-[11px] font-bold tracking-wide uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F97316]" />
            Verification Code Sent
          </span>
        )}
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#09090B] border border-[#EA580C]/40 text-[#F97316] text-[11px] font-semibold">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{shouldCreateUser ? 'Email Verified' : 'Registered Accounts Only'}</span>
        </span>
      </div>

      {/* Accessible error and status banners */}
      {errorMessage && (
        <div
          role="alert"
          aria-live="polite"
          data-testid="email-otp-error"
          className="p-3 bg-[#09090B] border border-[#DC2626] text-white text-xs rounded-xl flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-[#F87171] mt-0.5" />
          <span className="leading-snug">{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="email-otp-status"
          className="p-3 bg-[#09090B] border border-[#F97316]/60 text-white text-xs rounded-xl flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#F97316] mt-0.5" />
          <span className="leading-snug">{statusMessage}</span>
        </div>
      )}

      {step === 'email' ? (
        <form onSubmit={handleSendOtp} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="email-otp-address"
              className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
            >
              Work Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#F97316] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={emailInputRef}
                id="email-otp-address"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                disabled={isBusy}
                placeholder="name@company.com"
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm text-white bg-[#09090B] rounded-xl border border-[#27272A] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/35 disabled:opacity-60 transition-all placeholder:text-[#71717A]"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[#57534E]">
              {shouldCreateUser
                ? 'We will send a verification code to this email.'
                : webPurchaseAllowed
                  ? 'Enter the email registered to your VigilAMC account. New accounts are created under Register Agency.'
                  : 'Enter the email registered to your VigilAMC account.'}
            </p>
          </div>

          <button
            type="submit"
            disabled={isBusy || !emailInput.trim()}
            data-testid="send-email-otp-btn"
            className="w-full min-h-[44px] h-11 sm:h-12 bg-[#EA580C] hover:bg-[#F97316] active:bg-[#C2410C] disabled:opacity-60 text-white font-bold text-sm rounded-xl shadow-md shadow-[#EA580C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#F97316]"
          >
            {sendingOtp ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Sending Code...</span>
              </>
            ) : (
              <>
                <span>Send Verification OTP</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4" noValidate>
          {/* Confirmed email pill + Change email button */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-[#27272A]">
            <div className="flex items-center gap-2 min-w-0">
              <Mail className="w-4 h-4 text-[#F97316] shrink-0" />
              <span
                className="text-xs font-semibold text-white truncate"
                title={normalizedEmail}
              >
                {normalizedEmail}
              </span>
            </div>
            <button
              type="button"
              onClick={handleChangeEmail}
              disabled={isBusy}
              data-testid="change-email-btn"
              className="shrink-0 inline-flex items-center gap-1 text-xs font-bold text-[#F97316] hover:text-[#FB923C] hover:underline disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] rounded px-1 py-0.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Change email</span>
            </button>
          </div>

          {/* 6 to 8 digit OTP input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="email-otp-code"
                className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider"
              >
                Email Verification Code
              </label>
              <span className="text-[11px] font-mono font-semibold text-[#EA580C]">
                6–8 digits
              </span>
            </div>
            <OtpCodeInput
              id="email-otp-code"
              value={token}
              onChange={(nextVal) => {
                setToken(nextVal);
                if (errorMessage) setErrorMessage(null);
              }}
              minLength={MIN_OTP_LENGTH}
              maxLength={MAX_OTP_LENGTH}
              autoFocus
              disabled={verifyingOtp}
              ariaLabel="Email verification code (6 to 8 digits)"
              testIdPrefix="email-otp-digit"
            />
            <p className="mt-1.5 text-[11px] text-[#57534E]">
              Paste or type the full verification code from VigilAMC (6 or 8 digits). Check spam if it does not arrive within a minute.
            </p>
          </div>

          {/* Verify OTP CTA */}
          <button
            type="submit"
            disabled={isBusy || token.length < MIN_OTP_LENGTH || token.length > MAX_OTP_LENGTH}
            data-testid="verify-email-otp-btn"
            className="w-full min-h-[44px] h-11 sm:h-12 bg-[#EA580C] hover:bg-[#F97316] active:bg-[#C2410C] disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md shadow-[#EA580C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#F97316]"
          >
            {verifyingOtp ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Verifying Code...</span>
              </>
            ) : (
              <>
                <span>Verify &amp; Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          {/* Resend cooldown row */}
          <div className="flex items-center justify-between pt-1 text-xs">
            <span className="text-[#57534E]">Did not receive the code?</span>
            <button
              type="button"
              onClick={handleResendOtp}
              disabled={cooldownSeconds > 0 || isBusy}
              data-testid="resend-email-otp-btn"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#09090B] border border-[#27272A] font-bold text-[#F97316] hover:border-[#F97316] disabled:text-[#71717A] disabled:border-[#27272A] disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] cursor-pointer transition-colors"
            >
              {sendingOtp ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Resending...</span>
                </>
              ) : cooldownSeconds > 0 ? (
                <>
                  <Clock className="w-3.5 h-3.5" />
                  <span>Resend in {cooldownSeconds}s</span>
                </>
              ) : (
                <span>Resend Code</span>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );

  if (embedded) {
    return <div className={className}>{content}</div>;
  }

  return (
    <div
      className={`w-full max-w-md bg-white/95 backdrop-blur-xl border border-[#DCE7F2] rounded-3xl p-5 sm:p-6 shadow-xl shadow-stone-900/5 ${className}`}
    >
      {content}
    </div>
  );
}

export default EmailOtpAuth;
