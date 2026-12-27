import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  SUPER_ADMIN_SESSION_COOKIE,
  verifySuperAdminSessionToken,
} from '@/lib/superAdminAuth';
import { extractCookie } from '@/lib/techSession';

export const ADMIN_IMPERSONATION_COOKIE = 'vigil_admin_impersonation';
export const ADMIN_IMPERSONATION_TTL_SECONDS = 60 * 60; // 60 minutes

export interface ImpersonationTokenPayload {
  adminId: string;
  adminUsername: string;
  targetUserId: string;
  targetOrganizationId: string;
  targetEmail: string;
  reason?: string | null;
  iat: number;
  exp: number;
}

export interface VerifiedImpersonationContext {
  adminId: string;
  adminUsername: string;
  targetUserId: string;
  targetOrganizationId: string;
  targetEmail: string;
  reason: string | null;
  expiresAt: string;
}

function getImpersonationSecret(): string {
  const dedicated = process.env.SUPER_ADMIN_SESSION_SECRET;
  const base =
    (dedicated && dedicated.trim().length >= 16 ? dedicated.trim() : null) ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.DATABASE_URL;

  if (base) {
    return crypto
      .createHmac('sha256', 'vigilamc:admin-impersonation:v1')
      .update(base)
      .digest('hex');
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL: Missing server signing secret for Super Admin impersonation.');
  }
  return 'vigilamc-dev-only-impersonation-secret';
}

export function signImpersonationToken(
  payload: {
    adminId: string;
    adminUsername: string;
    targetUserId: string;
    targetOrganizationId: string;
    targetEmail: string;
    reason?: string | null;
  },
  ttlSeconds: number = ADMIN_IMPERSONATION_TTL_SECONDS
): { token: string; expiresAt: string } {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + ttlSeconds;
  const fullPayload: ImpersonationTokenPayload = {
    adminId: payload.adminId,
    adminUsername: payload.adminUsername,
    targetUserId: payload.targetUserId,
    targetOrganizationId: payload.targetOrganizationId,
    targetEmail: payload.targetEmail,
    reason: payload.reason ? payload.reason.slice(0, 200) : null,
    iat: now,
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getImpersonationSecret())
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyImpersonationToken(
  token: string
): ImpersonationTokenPayload | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  try {
    const [payloadB64, sig] = token.split('.');
    if (!payloadB64 || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', getImpersonationSecret())
      .update(payloadB64)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const decoded = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as ImpersonationTokenPayload;
    if (
      !parsed ||
      !parsed.adminId ||
      !parsed.adminUsername ||
      !parsed.targetUserId ||
      !parsed.targetOrganizationId ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function setImpersonationCookie(
  response: NextResponse,
  token: string,
  maxAgeSeconds: number = ADMIN_IMPERSONATION_TTL_SECONDS
) {
  response.cookies.set(ADMIN_IMPERSONATION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

export function clearImpersonationCookie(response: NextResponse) {
  response.cookies.set(ADMIN_IMPERSONATION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

/**
 * Double-locked verification for Super Admin Support Access impersonation:
 * Requires BOTH an active 2FA-verified `vigil_super_admin_session` cookie AND a matching
 * signed `vigil_admin_impersonation` cookie bound to the same active SuperAdminCredential.
 */
export async function resolveVerifiedImpersonation(
  req?: Request
): Promise<VerifiedImpersonationContext | null> {
  try {
    const rawImpToken = extractCookie(req, ADMIN_IMPERSONATION_COOKIE);
    if (!rawImpToken) return null;

    const impPayload = verifyImpersonationToken(rawImpToken);
    if (!impPayload) return null;

    const rawSuperAdminToken = extractCookie(req, SUPER_ADMIN_SESSION_COOKIE);
    if (!rawSuperAdminToken) return null;

    const saPayload = verifySuperAdminSessionToken(rawSuperAdminToken);
    if (!saPayload) return null;

    // Bind impersonation strictly to the currently active Super Admin session
    if (saPayload.credentialId !== impPayload.adminId) {
      return null;
    }

    const cred = await (db as any).superAdminCredential
      .findUnique({
        where: { id: saPayload.credentialId },
        select: { id: true, username: true, isActive: true },
      })
      .catch(() => null);

    if (!cred || !cred.isActive) {
      return null;
    }

    return {
      adminId: cred.id,
      adminUsername: cred.username,
      targetUserId: impPayload.targetUserId,
      targetOrganizationId: impPayload.targetOrganizationId,
      targetEmail: impPayload.targetEmail,
      reason: impPayload.reason || null,
      expiresAt: new Date(impPayload.exp * 1000).toISOString(),
    };
  } catch {
    return null;
  }
}
