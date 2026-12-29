import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { headers, cookies } from 'next/headers';
import { ZodError } from 'zod';
import { db } from '@/lib/db';
import { extractCookie } from '@/lib/techSession';

export const SUPER_ADMIN_SESSION_COOKIE = 'vigil_super_admin_session';
export const SUPABASE_OTP_SENTINEL = 'SUPABASE_AUTH_OTP';
export const SUPER_ADMIN_DEFAULT_TTL_SECONDS = 12 * 60 * 60; // 12 hours
export const SUPER_ADMIN_EXTENDED_TTL_SECONDS = 24 * 60 * 60; // 24 hours

export const SUPER_ADMIN_NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
} as const;

export class SuperAdminAuthError extends Error {
  status: 401 | 403;
  code: string;

  constructor(status: 401 | 403, message: string, code?: string) {
    super(message);
    this.name = 'SuperAdminAuthError';
    this.status = status;
    this.code = code || (status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN');
  }
}

export interface SuperAdminContext {
  admin: {
    id: string;
    username: string;
    email: string; // Stores username identifier only — never leaks private OTP inbox email
    fullName: string | null;
    role: 'SUPER_ADMIN';
    status: string;
  };
  ipAddress: string | null;
}

export interface SuperAdminSessionPayload {
  credentialId: string;
  username: string;
  role: 'SUPER_ADMIN';
  iat: number;
  exp: number;
}

function getSuperAdminSessionSecret(): string {
  const dedicated = process.env.SUPER_ADMIN_SESSION_SECRET;
  if (dedicated && dedicated.trim().length >= 16) {
    return dedicated.trim();
  }

  const base =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.DATABASE_URL;
  if (base) {
    return crypto
      .createHmac('sha256', 'vigilamc:super-admin-session:v2')
      .update(base)
      .digest('hex');
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL: Missing server signing secret for Super Admin sessions.');
  }
  return 'vigilamc-dev-only-super-admin-secret';
}

export function signSuperAdminSessionToken(
  payload: { credentialId: string; username: string },
  ttlSeconds: number = SUPER_ADMIN_DEFAULT_TTL_SECONDS
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: SuperAdminSessionPayload = {
    credentialId: payload.credentialId,
    username: payload.username,
    role: 'SUPER_ADMIN',
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSuperAdminSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySuperAdminSessionToken(
  token: string
): SuperAdminSessionPayload | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  try {
    const [payloadB64, sig] = token.split('.');
    if (!payloadB64 || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', getSuperAdminSessionSecret())
      .update(payloadB64)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const decoded = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as SuperAdminSessionPayload;
    if (
      !parsed ||
      !parsed.credentialId ||
      !parsed.username ||
      parsed.role !== 'SUPER_ADMIN' ||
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

export function setSuperAdminSessionCookie(
  response: NextResponse,
  token: string,
  maxAgeSeconds: number = SUPER_ADMIN_DEFAULT_TTL_SECONDS
) {
  response.cookies.set(SUPER_ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

export function clearSuperAdminSessionCookie(response: NextResponse) {
  response.cookies.set(SUPER_ADMIN_SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function extractClientIp(req?: Request): string | null {
  try {
    const rawForwarded =
      req?.headers?.get('x-forwarded-for') ||
      req?.headers?.get('cf-connecting-ip') ||
      req?.headers?.get('x-real-ip') ||
      headers().get('x-forwarded-for') ||
      headers().get('cf-connecting-ip') ||
      headers().get('x-real-ip') ||
      '';
    const first = rawForwarded.split(',')[0]?.trim();
    return first ? first.slice(0, 128) : null;
  } catch {
    return null;
  }
}

function readSuperAdminToken(req?: Request): string | null {
  // 1. Native iOS Super Admin app: Authorization: Bearer <signed-session-token>
  const authHeader = req?.headers?.get('authorization') || req?.headers?.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) return bearer;
  }
  // 2. Web Super Admin control plane: HttpOnly session cookie
  const fromReq = extractCookie(req, SUPER_ADMIN_SESSION_COOKIE);
  if (fromReq) return fromReq;
  try {
    return cookies().get(SUPER_ADMIN_SESSION_COOKIE)?.value || null;
  } catch {
    return null;
  }
}

export type SuperAdminSessionCheck =
  | { ok: true; context: SuperAdminContext; tokenPayload: SuperAdminSessionPayload }
  | { ok: false; reason: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'SUSPENDED' };

/**
 * Strict server-side Super Admin session check.
 * Accepts an HMAC-signed Super Admin token via either HttpOnly cookie (web)
 * or Authorization Bearer header (native iOS Super Admin app), issued after
 * passing Username + Password + Email OTP verification and verified live against PostgreSQL.
 * Regular Supabase user sessions and technician sessions are never accepted.
 */
export async function checkSuperAdminSession(
  req?: Request
): Promise<SuperAdminSessionCheck> {
  const rawToken = readSuperAdminToken(req);
  if (!rawToken) {
    return { ok: false, reason: 'UNAUTHENTICATED' };
  }

  const payload = verifySuperAdminSessionToken(rawToken);
  if (!payload) {
    return { ok: false, reason: 'UNAUTHENTICATED' };
  }

  const credential = await (db as any).superAdminCredential.findUnique({
    where: { id: payload.credentialId },
    select: {
      id: true,
      username: true,
      displayName: true,
      isActive: true,
    },
  });

  if (!credential) {
    return { ok: false, reason: 'UNAUTHENTICATED' };
  }

  if (!credential.isActive) {
    return { ok: false, reason: 'SUSPENDED' };
  }

  return {
    ok: true,
    tokenPayload: payload,
    context: {
      admin: {
        id: credential.id,
        username: credential.username,
        email: credential.username, // Intentionally never expose private OTP inbox email
        fullName: credential.displayName || 'Super Admin',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      },
      ipAddress: extractClientIp(req),
    },
  };
}

/**
 * Strict server-side guard for all Super Admin API routes and server actions.
 */
export async function requireSuperAdmin(req?: Request): Promise<SuperAdminContext> {
  const result = await checkSuperAdminSession(req);
  if (!result.ok) {
    if (result.reason === 'UNAUTHENTICATED') {
      throw new SuperAdminAuthError(401, 'Unauthorized', 'UNAUTHORIZED');
    }
    throw new SuperAdminAuthError(
      403,
      'Forbidden: Super Admin access is disabled.',
      'FORBIDDEN'
    );
  }
  return result.context;
}

export function handleSuperAdminError(error: unknown, fallbackMessage = 'Request failed') {
  if (error instanceof SuperAdminAuthError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  }

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    const field = firstIssue?.path?.join('.') || 'input';
    return NextResponse.json(
      {
        error: firstIssue?.message
          ? `Invalid ${field}: ${firstIssue.message}`
          : 'Invalid request payload.',
        code: 'VALIDATION_ERROR',
        issues: error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
      { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  }

  const prismaCode = (error as any)?.code;
  if (prismaCode === 'P2002') {
    return NextResponse.json(
      { error: 'A record with this unique value already exists.', code: 'CONFLICT' },
      { status: 409, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  }
  if (prismaCode === 'P2025') {
    return NextResponse.json(
      { error: 'Requested record was not found.', code: 'NOT_FOUND' },
      { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  }

  console.error('[SuperAdmin API Error]', error);
  return NextResponse.json(
    { error: fallbackMessage, code: 'INTERNAL_ERROR' },
    { status: 500, headers: SUPER_ADMIN_NO_STORE_HEADERS }
  );
}
