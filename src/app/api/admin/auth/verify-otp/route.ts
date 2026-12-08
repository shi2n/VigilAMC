import { NextResponse } from 'next/server';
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
} from '@/lib/superAdminAuth';
import { superAdminVerifyOtpSchema } from '@/lib/superAdminValidation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

const MAX_OTP_ATTEMPTS = 5;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const { challengeId, otp, trustBrowser } = superAdminVerifyOtpSchema.parse(body);
    const ipAddress = extractClientIp(request);

    const challenge = await (db as any).superAdminOtpChallenge.findUnique({
      where: { id: challengeId },
      include: {
        credential: {
          select: {
            id: true,
            username: true,
            displayName: true,
            isActive: true,
          },
        },
      },
    });

    if (
      !challenge ||
      !challenge.credential ||
      !challenge.credential.isActive ||
      challenge.consumedAt
    ) {
      return NextResponse.json(
        {
          error: 'Verification session is invalid or already used. Please sign in again.',
          code: 'CHALLENGE_INVALID',
        },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (new Date(challenge.expiresAt).getTime() <= Date.now()) {
      return NextResponse.json(
        {
          error: 'Verification code expired. Please sign in again to receive a new code.',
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

    const isMatch = verifyPin(otp, challenge.otpHash);
    if (!isMatch) {
      await (db as any).superAdminOtpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: Number(challenge.attempts || 0) + 1 },
      });
      return NextResponse.json(
        { error: 'Invalid verification code.', code: 'INVALID_OTP' },
        { status: 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const now = new Date();
    await Promise.all([
      (db as any).superAdminOtpChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: now },
      }),
      (db as any).superAdminCredential.update({
        where: { id: challenge.credential.id },
        data: { lastLoginAt: now },
      }),
    ]);

    const ttlSeconds = trustBrowser
      ? SUPER_ADMIN_EXTENDED_TTL_SECONDS
      : SUPER_ADMIN_DEFAULT_TTL_SECONDS;
    const token = signSuperAdminSessionToken(
      {
        credentialId: challenge.credential.id,
        username: challenge.credential.username,
      },
      ttlSeconds
    );

    await writeAdminAuditLog({
      adminId: challenge.credential.id,
      adminEmail: challenge.credential.username,
      action: 'SUPER_ADMIN_LOGIN',
      targetType: 'SESSION',
      targetId: challenge.credential.id,
      ipAddress,
      actionDetails: {
        username: challenge.credential.username,
        method: 'USERNAME_PASSWORD_EMAIL_OTP',
      },
    });

    const response = NextResponse.json(
      {
        success: true,
        message: 'Authenticated successfully.',
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
    setSuperAdminSessionCookie(response, token, ttlSeconds);
    return response;
  } catch (error) {
    return handleSuperAdminError(error, 'OTP verification failed.');
  }
}
