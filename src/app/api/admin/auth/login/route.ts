import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { db } from '@/lib/db';
import { hashPin, verifyPin } from '@/lib/techSession';
import { sendEmail } from '@/lib/email';
import {
  extractClientIp,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
  SUPABASE_OTP_SENTINEL,
} from '@/lib/superAdminAuth';
import { superAdminLoginSchema } from '@/lib/superAdminValidation';

export const dynamic = 'force-dynamic';

const MAX_FAILED_PASSWORD_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const OTP_TTL_SECONDS = 10 * 60; // 10 minutes

function getServerSupabasePublicClient() {
  const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const supabaseUrl =
    envUrl && !envUrl.includes('hkjaaqpfkpflifqekztk')
      ? envUrl
      : 'https://hgsgboleolmgrggzodxa.supabase.co';

  const envKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    '';
  const supabaseKey =
    envKey && !envUrl.includes('hkjaaqpfkpflifqekztk')
      ? envKey
      : 'sb_publishable_r6t5us-FRTOa2Pogh7XBEg_gEvUQ4he';

  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function dispatchSuperAdminOtpEmail(
  recipientEmail: string,
  otpCode: string,
  ipAddress: string | null
): Promise<{ sent: boolean; mode: 'CUSTOM' | 'SUPABASE' | 'NONE'; error?: string }> {
  const subject = 'VigilAMC Control Plane Verification Code';
  const text = [
    'VigilAMC Super Admin Sign-In Verification',
    '',
    `Your one-time verification code is: ${otpCode}`,
    '',
    'This code expires in 10 minutes and can only be used once.',
    ipAddress ? `Request IP: ${ipAddress}` : '',
    '',
    'If you did not initiate this login, ignore this email and rotate your Super Admin password immediately.',
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#FDFBF7; padding:28px; color:#18181B;">
      <div style="max-width:460px; margin:0 auto; background:#FFFFFF; border:1px solid #E4DDD4; border-radius:12px; padding:28px;">
        <p style="margin:0 0 8px; font-size:11px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#C84B11;">VigilAMC Control Plane</p>
        <h1 style="margin:0 0 12px; font-size:20px; font-weight:700; color:#18181B;">Super Admin Verification Code</h1>
        <p style="margin:0 0 20px; font-size:14px; line-height:1.5; color:#52525B;">
          Enter this code to finish signing in. It expires in 10 minutes.
        </p>
        <div style="background:#FAF7F2; border:1px solid #E4DDD4; border-radius:10px; padding:18px; text-align:center; margin-bottom:20px;">
          <span style="font-family: 'Courier New', monospace; font-size:32px; font-weight:700; letter-spacing:0.28em; color:#18181B;">${otpCode}</span>
        </div>
        <p style="margin:0; font-size:12px; color:#71717A;">
          ${ipAddress ? `Request IP: ${ipAddress}<br/>` : ''}If you did not request this code, rotate your password immediately.
        </p>
      </div>
    </div>
  `;

  // 1. Primary: Zoho SMTP via existing VigilAMC email service
  const smtpResult = await sendEmail({
    to: recipientEmail,
    subject,
    text,
    html,
  });

  if (smtpResult.success && !smtpResult.isDevSimulation) {
    return { sent: true, mode: 'CUSTOM' };
  }

  // 2. Fallback: Resend API if configured
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    const senders = [
      (process.env.RESEND_FROM_EMAIL || '').trim(),
      'VigilAMC Security <no-reply@vigilamc.com>',
      'VigilAMC Security <onboarding@resend.dev>',
    ].filter(Boolean);

    for (const fromAddr of senders) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromAddr,
            to: [recipientEmail],
            subject,
            text,
            html,
          }),
        });
        if (res.ok) {
          return { sent: true, mode: 'CUSTOM' };
        }
      } catch (resendErr) {
        console.error('[SuperAdmin OTP Resend Fallback Error]:', resendErr);
      }
    }
  }

  // 3. Guaranteed Production Fallback: Supabase Auth Email OTP (already live & delivering on /login)
  try {
    const supabase = getServerSupabasePublicClient();
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: recipientEmail,
      options: {
        shouldCreateUser: false,
      },
    });
    if (!otpError) {
      return { sent: true, mode: 'SUPABASE' };
    }
    console.error('[SuperAdmin OTP Supabase Fallback Error]:', otpError.message);
  } catch (sbErr) {
    console.error('[SuperAdmin OTP Supabase Exception]:', sbErr);
  }

  return {
    sent: false,
    mode: 'NONE',
    error: smtpResult.message || 'Unable to deliver verification code right now.',
  };
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const { username, password } = superAdminLoginSchema.parse(body);
    const ipAddress = extractClientIp(request);

    const credential = await (db as any).superAdminCredential.findUnique({
      where: { username },
    });

    if (!credential || !credential.isActive) {
      return NextResponse.json(
        { error: 'Invalid username or password.', code: 'INVALID_CREDENTIALS' },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (
      credential.lockedUntil &&
      new Date(credential.lockedUntil).getTime() > Date.now()
    ) {
      return NextResponse.json(
        {
          error: 'Account temporarily locked after repeated failed attempts. Try again in 15 minutes.',
          code: 'LOCKED',
        },
        { status: 429, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const passwordValid = verifyPin(password, credential.passwordHash);
    if (!passwordValid) {
      const nextFailures = Number(credential.failedAttempts || 0) + 1;
      const shouldLock = nextFailures >= MAX_FAILED_PASSWORD_ATTEMPTS;
      await (db as any).superAdminCredential.update({
        where: { id: credential.id },
        data: {
          failedAttempts: nextFailures,
          lockedUntil: shouldLock
            ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
            : null,
        },
      });
      return NextResponse.json(
        { error: 'Invalid username or password.', code: 'INVALID_CREDENTIALS' },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // Reset failure counter & invalidate prior open challenges
    const now = new Date();
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(now.getTime() + OTP_TTL_SECONDS * 1000);

    await Promise.all([
      (db as any).superAdminCredential.update({
        where: { id: credential.id },
        data: { failedAttempts: 0, lockedUntil: null },
      }),
      (db as any).superAdminOtpChallenge.updateMany({
        where: { credentialId: credential.id, consumedAt: null },
        data: { consumedAt: now },
      }),
    ]);

    const delivery = await dispatchSuperAdminOtpEmail(
      credential.otpEmail,
      otpCode,
      ipAddress
    );

    if (!delivery.sent) {
      return NextResponse.json(
        {
          error: 'Could not dispatch verification code right now. Please try again in a moment.',
          code: 'OTP_DELIVERY_FAILED',
        },
        { status: 503, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const storedOtpHash =
      delivery.mode === 'SUPABASE' ? SUPABASE_OTP_SENTINEL : hashPin(otpCode);

    const challenge = await (db as any).superAdminOtpChallenge.create({
      data: {
        credentialId: credential.id,
        otpHash: storedOtpHash,
        expiresAt,
        ipAddress,
      },
      select: { id: true },
    });

    // SECURITY: Never return, hint, or mask credential.otpEmail in the response
    return NextResponse.json(
      {
        success: true,
        challengeId: challenge.id,
        expiresInSeconds: OTP_TTL_SECONDS,
        message: 'A verification code has been sent to the registered owner inbox.',
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Authentication failed.');
  }
}
