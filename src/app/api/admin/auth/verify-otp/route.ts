import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { db } from '@/lib/db';
import { verifyPin } from '@/lib/techSession';
import {
  extractClientIp,
  handleSuperAdminError,
  setSuperAdminSessionCookie,
  signSuperAdminSessionToken,
  SUPER_ADMIN_DEFAULT_TTL_SECONDS,
  SUPER_ADMIN_EXTENDED_TTL_SECONDS,
  SUPER_ADMIN_NO_STORE_HEADERS,
  SUPABASE_OTP_SENTINEL,
} from '@/lib/superAdminAuth';
import { superAdminVerifyOtpSchema } from '@/lib/superAdminValidation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import {
  createTrustedDeviceSession,
  NATIVE_ACCESS_TOKEN_TTL_SECONDS,
} from '@/lib/superAdminDeviceSessions';

export const dynamic = 'force-dynamic';

const MAX_OTP_ATTEMPTS = 5;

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

async function verifySupabaseEmailOtp(email: string, otp: string): Promise<boolean> {
  const supabase = getServerSupabasePublicClient();
  const types: Array<'email' | 'magiclink'> = ['email', 'magiclink'];
  for (const type of types) {
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token: otp,
      type,
    });
    if (!error && (data?.user || data?.session)) {
      return true;
    }
  }
  return false;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const { challengeId, otp, trustBrowser } = superAdminVerifyOtpSchema.parse(body);
    const ipAddress = extractClientIp(request);

    const isNativeIosClient =
      request.headers.get('x-vigilamc-client') === 'ios-super-admin';
    const rememberDevice =
      typeof body?.rememberDevice === 'boolean' ? body.rememberDevice : trustBrowser;
    const deviceId =
      typeof body?.deviceId === 'string' && body.deviceId.trim().length > 0
        ? body.deviceId.trim().slice(0, 128)
        : `ios-${challengeId.slice(0, 12)}`;
    const deviceName =
      typeof body?.deviceName === 'string' && body.deviceName.trim().length > 0
        ? body.deviceName.trim().slice(0, 120)
        : 'iPhone';

    const challenge = await (db as any).superAdminOtpChallenge.findUnique({
      where: { id: challengeId },
      include: {
        credential: {
          select: {
            id: true,
            username: true,
            displayName: true,
            otpEmail: true,
            isActive: true,
          },
        },
      },
    });

    if (!challenge || !challenge.credential || !challenge.credential.isActive) {
      return NextResponse.json(
        {
          error: 'Verification session is invalid. Please sign in again.',
          code: 'CHALLENGE_INVALID',
        },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (challenge.consumedAt) {
      return NextResponse.json(
        {
          error: 'This verification code was already used. Tap Resend OTP to get a fresh code.',
          code: 'CHALLENGE_USED',
        },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (new Date(challenge.expiresAt).getTime() <= Date.now()) {
      return NextResponse.json(
        {
          error: 'Verification code expired. Tap Resend OTP to receive a new code.',
          code: 'OTP_EXPIRED',
        },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (Number(challenge.attempts || 0) >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json(
        {
          error: 'Too many invalid codes entered. Please sign in again.',
          code: 'OTP_LOCKED',
        },
        { status: 429, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const isMatch =
      challenge.otpHash === SUPABASE_OTP_SENTINEL
        ? await verifySupabaseEmailOtp(challenge.credential.otpEmail, otp)
        : verifyPin(otp, challenge.otpHash);

    if (!isMatch) {
      await (db as any).superAdminOtpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: Number(challenge.attempts || 0) + 1 },
      });
      return NextResponse.json(
        { error: 'Incorrect verification code. Please check your email and try again.', code: 'INVALID_OTP' },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // Atomic single-use OTP consumption (prevents duplicate/concurrent submission races)
    const now = new Date();
    const claimed = await (db as any).superAdminOtpChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
      },
      data: { consumedAt: now },
    });

    if (!claimed || claimed.count !== 1) {
      return NextResponse.json(
        {
          error: 'This verification code was already used. Tap Resend OTP to get a fresh code.',
          code: 'CHALLENGE_USED',
        },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    await (db as any).superAdminCredential.update({
      where: { id: challenge.credential.id },
      data: { lastLoginAt: now },
    });

    // Preserve exact web cookie behavior (12h / 24h); use 15-minute short-lived access token + 90-day rotating refresh token for native iOS
    const webTtlSeconds = trustBrowser
      ? SUPER_ADMIN_EXTENDED_TTL_SECONDS
      : SUPER_ADMIN_DEFAULT_TTL_SECONDS;
    const accessTtlSeconds = isNativeIosClient
      ? NATIVE_ACCESS_TOKEN_TTL_SECONDS
      : webTtlSeconds;

    const accessToken = signSuperAdminSessionToken(
      {
        credentialId: challenge.credential.id,
        username: challenge.credential.username,
      },
      accessTtlSeconds
    );
    const accessExpiresAtIso = new Date(Date.now() + accessTtlSeconds * 1000).toISOString();

    let trustedDevice: {
      sessionId: string;
      refreshToken: string;
      expiresAt: Date;
    } | null = null;

    if (isNativeIosClient && rememberDevice) {
      trustedDevice = await createTrustedDeviceSession({
        credentialId: challenge.credential.id,
        deviceId,
        deviceName,
        ipAddress,
      });
    }

    await writeAdminAuditLog({
      adminId: challenge.credential.id,
      adminEmail: challenge.credential.username,
      action: 'SUPER_ADMIN_LOGIN',
      targetType: 'SESSION',
      targetId: trustedDevice?.sessionId || challenge.credential.id,
      ipAddress,
      actionDetails: {
        username: challenge.credential.username,
        client: isNativeIosClient ? 'ios-super-admin' : 'web',
        rememberDevice: Boolean(trustedDevice),
        deviceName: isNativeIosClient ? deviceName : undefined,
        method:
          challenge.otpHash === SUPABASE_OTP_SENTINEL
            ? 'USERNAME_PASSWORD_SUPABASE_OTP'
            : 'USERNAME_PASSWORD_EMAIL_OTP',
      },
    });

    const response = NextResponse.json(
      {
        success: true,
        message: 'Authenticated successfully.',
        ...(isNativeIosClient
          ? {
              accessToken,
              accessTokenExpiresAt: accessExpiresAtIso,
              sessionToken: accessToken, // Backward-compatible alias
              expiresAt: accessExpiresAtIso,
              refreshToken: trustedDevice?.refreshToken ?? null,
              refreshTokenExpiresAt: trustedDevice?.expiresAt.toISOString() ?? null,
              deviceSessionId: trustedDevice?.sessionId ?? null,
              admin: {
                id: challenge.credential.id,
                username: challenge.credential.username,
                fullName: challenge.credential.displayName || 'Super Admin',
                role: 'SUPER_ADMIN',
              },
            }
          : {}),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );

    setSuperAdminSessionCookie(response, accessToken, webTtlSeconds);
    return response;
  } catch (error) {
    return handleSuperAdminError(error, 'OTP verification failed.');
  }
}
