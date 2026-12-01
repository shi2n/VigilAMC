'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  RefreshCw,
  KeyRound,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { supabase as implicitSupabase } from '@/lib/supabase';
import { OtpCodeInput } from '@/components/OtpCodeInput';

type RecoveryStep = 'email' | 'verify_otp' | 'new_password';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 60;

function ResetPasswordContent() {
  const router = useRouter();

  const [step, setStep] = useState<RecoveryStep>('email');
  const [emailInput, setEmailInput] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [activeClientType, setActiveClientType] = useState<'ssr' | 'implicit'>('implicit');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    let isMounted = true;
    const ssrSupabase = createClient();

    async function initRecovery() {
      try {
        if (typeof window === 'undefined') return;

        const searchParams = new URLSearchParams(window.location.search);
        const hashString = window.location.hash.startsWith('#')
          ? window.location.hash.substring(1)
          : window.location.hash;
        const hashParams = new URLSearchParams(hashString);

        const prefillEmail = searchParams.get('email')?.trim().toLowerCase() || '';
        if (prefillEmail && isMounted) {
          setEmailInput(prefillEmail);
        }

        const errorDesc =
          searchParams.get('error_description') ||
          hashParams.get('error_description') ||
          searchParams.get('error') ||
          hashParams.get('error');

        if (errorDesc) {
          if (isMounted) {
            setErrorMsg(
              decodeURIComponent(errorDesc).replace(/\+/g, ' ') ||
                'That recovery link expired. Request a 6-digit recovery code below.'
            );
            setStep('email');
            setCheckingSession(false);
          }
          return;
        }

        // 1. Handle implicit hash tokens if user arrived from an older recovery link
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { data, error } = await ssrSupabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (!error && data?.session) {
            await implicitSupabase.auth
              .setSession({ access_token: accessToken, refresh_token: refreshToken })
              .catch(() => null);
            try {
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
            } catch {
              // ignore history API errors
            }
            if (isMounted) {
              setActiveClientType('ssr');
              setUserEmail(data.session.user.email || '');
              setStep('new_password');
              setCheckingSession(false);
            }
            return;
          }

          if (error && isMounted) {
            setErrorMsg(
              error.message ||
                'That recovery link expired. Enter your email to receive a 6-digit recovery code.'
            );
            setStep('email');
            setCheckingSession(false);
            return;
          }
        }

        // 2. Handle token_hash query param (?token_hash=...&type=recovery)
        const tokenHash = searchParams.get('token_hash');
        if (tokenHash) {
          const typeParam = (searchParams.get('type') || 'recovery') as 'recovery' | 'email';
          const { data, error } = await ssrSupabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: typeParam,
          });
          if (error) {
            if (isMounted) {
              setErrorMsg(
                error.message ||
                  'That recovery link expired. Enter your email to receive a 6-digit recovery code.'
              );
              setStep('email');
              setCheckingSession(false);
            }
            return;
          }
          if (data?.session && isMounted) {
            setActiveClientType('ssr');
            setUserEmail(data.session.user.email || '');
            setStep('new_password');
            setCheckingSession(false);
            return;
          }
        }

        // 3. Handle PKCE code exchange (?code=...)
        const code = searchParams.get('code');
        if (code) {
          const { data, error } = await ssrSupabase.auth.exchangeCodeForSession(code);
          if (error) {
            if (isMounted) {
              setErrorMsg(
                'That recovery link could not be verified here. Request a 6-digit recovery code below.'
              );
              setStep('email');
              setCheckingSession(false);
            }
            return;
          }
          if (data?.session && isMounted) {
            setActiveClientType('ssr');
            setUserEmail(data.session.user.email || '');
            setStep('new_password');
            setCheckingSession(false);
            return;
          }
        }

        // 4. Check existing active recovery session
        const {
          data: { session: ssrSession },
        } = await ssrSupabase.auth.getSession();

        if (ssrSession?.user && isMounted) {
          setActiveClientType('ssr');
          setUserEmail(ssrSession.user.email || '');
          setStep('new_password');
          setCheckingSession(false);
          return;
        }

        const {
          data: { session: implicitSession },
        } = await implicitSupabase.auth.getSession();

        if (implicitSession?.user && isMounted) {
          setActiveClientType('implicit');
          setUserEmail(implicitSession.user.email || '');
          setStep('new_password');
          setCheckingSession(false);
          return;
        }

        if (isMounted) {
          setStep('email');
          setCheckingSession(false);
        }
      } catch (err: any) {
        if (isMounted) {
          setErrorMsg(err?.message || 'Unable to verify recovery session. Request a 6-digit code below.');
          setStep('email');
          setCheckingSession(false);
        }
      }
    }

    initRecovery();

    const {
      data: { subscription },
    } = ssrSupabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (event === 'PASSWORD_RECOVERY' && session?.user) {
        setActiveClientType('ssr');
        setUserEmail(session.user.email || '');
        setStep('new_password');
        setCheckingSession(false);
        setErrorMsg(null);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleSendRecoveryOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      const msg = 'Enter a valid registered email address.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const { error } = await implicitSupabase.auth.resetPasswordForEmail(cleanEmail);
      if (error) {
        throw error;
      }

      setEmailInput(cleanEmail);
      setUserEmail(cleanEmail);
      setOtpCode('');
      setStep('verify_otp');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      const sentMsg = `6-digit recovery code sent to ${cleanEmail}. Check your inbox.`;
      setSuccessMsg(sentMsg);
      toast.success(`Recovery code sent to ${cleanEmail}.`);
    } catch (err: any) {
      const msg = err?.message || 'Could not send 6-digit recovery code. Try again.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResendRecoveryOtp = async () => {
    if (resendCooldown > 0 || resendingOtp || loading || !userEmail) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setResendingOtp(true);

    try {
      const cleanEmail = userEmail.trim().toLowerCase();
      const { error } = await implicitSupabase.auth.resetPasswordForEmail(cleanEmail);
      if (error) throw error;

      setOtpCode('');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      const resentMsg = `New 6-digit recovery code sent to ${cleanEmail}. Use this latest code.`;
      setSuccessMsg(resentMsg);
      toast.success('New recovery code sent.');
    } catch (err: any) {
      const msg = err?.message || 'Could not resend recovery code. Try again.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setResendingOtp(false);
    }
  };

  const handleVerifyRecoveryOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanCode = otpCode.replace(/\D/g, '').slice(0, 8);
    if (cleanCode.length < 6 || cleanCode.length > 8) {
      const msg = 'Enter the full 6 to 8 digit recovery code from your email.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    const cleanEmail = userEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setStep('email');
      const msg = 'Email address is missing. Re-enter your email.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await implicitSupabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'recovery',
      });

      if (error) {
        throw error;
      }

      if (!data?.session) {
        throw new Error('Code verified, but no active recovery session was returned. Request a new code.');
      }

      setActiveClientType('implicit');
      setPassword('');
      setConfirmPassword('');
      setStep('new_password');
      const okMsg = '6-digit code verified. Enter your new password below.';
      setSuccessMsg(okMsg);
      toast.success('Code verified. Set your new password.');
    } catch (err: any) {
      const msg = err?.message || 'Invalid or expired 6-digit code. Check your latest email or resend.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (password.length < 6) {
      const msg = 'Password must be at least 6 characters long.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (password !== confirmPassword) {
      const msg = 'Passwords do not match. Re-enter both fields.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const cleanPassword = password.trim();
      const targetClient = activeClientType === 'implicit' ? implicitSupabase : createClient();

      const { error } = await targetClient.auth.updateUser({
        password: cleanPassword,
      });

      if (error) {
        throw error;
      }

      // Sign out temporary recovery session so user signs in cleanly with new password
      await Promise.allSettled([createClient().auth.signOut(), implicitSupabase.auth.signOut()]);

      setIsSuccess(true);
      const okMsg = 'Your password has been updated. Redirecting to sign in...';
      setSuccessMsg(okMsg);
      toast.success('Password updated.');

      setTimeout(() => {
        router.push('/login?reset=success');
      }, 2000);
    } catch (err: any) {
      const msg = err?.message || 'Could not update password. Your recovery session may have expired.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#FFF8F2]">
      <div className="max-w-md w-full bg-white/95 backdrop-blur-xl border border-[#DCE7F2] rounded-3xl p-6 sm:p-8 shadow-xl shadow-stone-900/5 space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <Link
            href="/"
            className="inline-block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] rounded-xl group"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-tile-192.png"
              alt="VigilAMC Logo"
              width={64}
              height={64}
              className="w-16 h-16 object-cover mx-auto rounded-xl shadow-md transition-transform duration-200 group-hover:scale-105"
            />
          </Link>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#09090B] text-[#F97316] text-xs font-bold border border-[#27272A]">
            <KeyRound className="w-3.5 h-3.5" />
            <span>
              {isSuccess
                ? 'Password Updated'
                : step === 'email'
                  ? 'Step 1 of 3 · Request Recovery Code'
                  : step === 'verify_otp'
                    ? 'Step 2 of 3 · Verify Recovery Code'
                    : 'Step 3 of 3 · Set New Password'}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#1C1917] tracking-tight">
            {step === 'verify_otp' ? 'Enter Recovery Code' : 'Reset Your Password'}
          </h1>
          <p className="text-xs text-[#44403C]">
            {step === 'email' && 'Enter your registered email to receive a recovery code.'}
            {step === 'verify_otp' && (
              <span>
                Enter the recovery code sent to <strong className="text-[#1C1917]">{userEmail}</strong>.
              </span>
            )}
            {step === 'new_password' &&
              (userEmail ? (
                <span>
                  Updating password for <strong className="text-[#1C1917]">{userEmail}</strong>
                </span>
              ) : (
                <span>Choose a new password for your VigilAMC workspace.</span>
              ))}
          </p>
        </div>

        {/* Checking Session */}
        {checkingSession && (
          <div className="py-10 text-center space-y-3">
            <RefreshCw className="w-8 h-8 animate-spin text-[#EA580C] mx-auto" />
            <p className="text-sm font-semibold text-[#1C1917]">Checking recovery session...</p>
            <p className="text-xs text-[#57534E]">Connecting to VigilAMC Auth</p>
          </div>
        )}

        {/* Success state */}
        {!checkingSession && isSuccess && (
          <div className="py-6 text-center space-y-4">
            <div className="w-16 h-16 bg-[#09090B] text-[#F97316] rounded-full flex items-center justify-center mx-auto shadow-md border border-[#F97316]/50">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h3 className="text-xl font-bold text-[#1C1917]">Password Updated</h3>
            <p className="text-xs sm:text-sm text-[#44403C] leading-relaxed max-w-sm mx-auto">
              Your password has been updated. Sign in to your VigilAMC agency workspace with your new credentials.
            </p>
            <div className="pt-2">
              <Link
                href="/login?reset=success"
                className="w-full min-h-[44px] py-3 px-4 bg-[#EA580C] hover:bg-[#F97316] active:bg-[#C2410C] text-white font-bold text-xs rounded-xl shadow-md shadow-[#EA580C]/25 transition-all flex items-center justify-center gap-2"
              >
                <span>Proceed to Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}

        {/* Banners */}
        {!checkingSession && !isSuccess && errorMsg && (
          <div
            role="alert"
            aria-live="polite"
            className="p-3.5 bg-[#09090B] border border-[#DC2626] text-white text-xs rounded-xl flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-[#F87171] mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {!checkingSession && !isSuccess && successMsg && (
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 bg-[#09090B] border border-[#F97316]/60 text-white text-xs rounded-xl flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#F97316] mt-0.5" />
            <span className="leading-relaxed">{successMsg}</span>
          </div>
        )}

        {/* Step 1: Request 6-digit recovery OTP */}
        {!checkingSession && !isSuccess && step === 'email' && (
          <form onSubmit={handleSendRecoveryOtp} className="space-y-4" data-testid="reset-email-form" noValidate>
            <div>
              <label
                htmlFor="reset-page-email"
                className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
              >
                Registered Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#F97316] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reset-page-email"
                  type="email"
                  required
                  autoComplete="email"
                  autoFocus
                  placeholder="your.email@agency.com"
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm text-white bg-[#09090B] rounded-xl border border-[#27272A] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/35 placeholder:text-[#71717A]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !emailInput.trim()}
              data-testid="reset-send-otp-btn"
              className="w-full min-h-[44px] py-3 bg-[#EA580C] hover:bg-[#F97316] active:bg-[#C2410C] disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md shadow-[#EA580C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Sending Code...</span>
                </>
              ) : (
                <>
                  <span>Send Recovery Code</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <Link
                href="/login"
                className="text-[#57534E] hover:text-[#1C1917] font-semibold"
              >
                &larr; Back to Sign In
              </Link>
              <Link
                href="/login?mode=otp"
                className="font-bold text-[#EA580C] hover:text-[#C2410C] hover:underline"
              >
                Sign in with Email OTP
              </Link>
            </div>
          </form>
        )}

        {/* Step 2: Verify 6-digit recovery OTP */}
        {!checkingSession && !isSuccess && step === 'verify_otp' && (
          <form onSubmit={handleVerifyRecoveryOtp} className="space-y-4" data-testid="reset-otp-form" noValidate>
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-[#27272A]">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="w-4 h-4 text-[#F97316] shrink-0" />
                <span className="text-xs font-semibold text-white truncate" title={userEmail}>
                  {userEmail}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setOtpCode('');
                  setResendCooldown(0);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                disabled={loading}
                className="shrink-0 inline-flex items-center gap-1 text-xs font-bold text-[#F97316] hover:text-[#FB923C] hover:underline disabled:opacity-50 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Change email</span>
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="reset-page-otp"
                  className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider"
                >
                  Recovery Verification Code
                </label>
                <span className="text-[11px] font-mono font-semibold text-[#EA580C]">
                  6–8 digits
                </span>
              </div>
              <OtpCodeInput
                id="reset-page-otp"
                value={otpCode}
                onChange={(nextVal) => {
                  setOtpCode(nextVal);
                  if (errorMsg) setErrorMsg(null);
                }}
                minLength={6}
                maxLength={8}
                autoFocus
                disabled={loading}
                ariaLabel="Password recovery code (6 to 8 digits)"
                testIdPrefix="reset-otp-digit"
              />
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length < 6 || otpCode.length > 8}
              data-testid="reset-verify-otp-btn"
              className="w-full min-h-[44px] py-3 bg-[#EA580C] hover:bg-[#F97316] active:bg-[#C2410C] disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md shadow-[#EA580C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Verifying Code...</span>
                </>
              ) : (
                <>
                  <span>Verify Code &amp; Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <Link
                href="/login"
                className="text-[#57534E] hover:text-[#1C1917] font-semibold"
              >
                &larr; Back to Sign In
              </Link>
              <button
                type="button"
                onClick={handleResendRecoveryOtp}
                disabled={resendCooldown > 0 || resendingOtp || loading}
                data-testid="reset-resend-otp-btn"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#09090B] border border-[#27272A] font-bold text-[#F97316] hover:border-[#F97316] disabled:text-[#71717A] disabled:border-[#27272A] disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                {resendingOtp ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Resending...</span>
                  </>
                ) : resendCooldown > 0 ? (
                  <>
                    <Clock className="w-3.5 h-3.5" />
                    <span>Resend in {resendCooldown}s</span>
                  </>
                ) : (
                  <span>Resend Code</span>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Set New Password */}
        {!checkingSession && !isSuccess && step === 'new_password' && (
          <form onSubmit={handleUpdatePassword} className="space-y-4" data-testid="reset-password-form">
            {userEmail && (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-[#F97316]/60">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[#F97316] shrink-0" />
                  <span className="text-xs font-semibold text-white truncate" title={userEmail}>
                    {userEmail}
                  </span>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EA580C]/20 border border-[#F97316]/50 text-[#F97316] text-[10px] font-bold uppercase tracking-wider">
                  Verified
                </span>
              </div>
            )}

            <div>
              <label
                htmlFor="new-password"
                className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
              >
                New Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#F97316] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoFocus
                  autoComplete="new-password"
                  placeholder="Minimum 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-10 py-2.5 text-sm text-white bg-[#09090B] rounded-xl border border-[#27272A] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/35 placeholder:text-[#71717A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white p-1 rounded-lg cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-[#57534E] mt-1">Must contain at least 6 characters.</p>
            </div>

            <div>
              <label
                htmlFor="confirm-new-password"
                className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
              >
                Confirm New Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#F97316] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="confirm-new-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-10 py-2.5 text-sm text-white bg-[#09090B] rounded-xl border border-[#27272A] focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/35 placeholder:text-[#71717A]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white p-1 rounded-lg cursor-pointer"
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || password.length < 6 || confirmPassword.length < 6}
              data-testid="save-new-password-btn"
              className="w-full min-h-[44px] py-3 bg-[#EA580C] hover:bg-[#F97316] active:bg-[#C2410C] disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md shadow-[#EA580C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <>
                  <span>Save New Password</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* Security Notice */}
        <div className="pt-2 border-t border-[#DCE7F2]/80 flex items-center justify-center gap-1.5 text-[#57534E] text-xs">
          <ShieldCheck className="w-4 h-4 text-[#059669]" />
          <span>Secured with encrypted VigilAMC Authentication</span>
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center p-4 bg-[#FFF8F2]">
          <div className="text-center space-y-3">
            <RefreshCw className="w-8 h-8 animate-spin text-[#EA580C] mx-auto" />
            <p className="text-sm font-semibold text-[#1C1917]">Loading security portal...</p>
          </div>
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
