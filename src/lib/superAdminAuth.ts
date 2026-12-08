import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { ZodError } from 'zod';
import { db } from '@/lib/db';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { extractSupabaseTokenFromCookies, sanitizeProfile } from '@/lib/techSession';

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
    email: string;
    fullName: string | null;
    role: 'SUPER_ADMIN';
    status: string;
  };
  ipAddress: string | null;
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

/**
 * Resolves the verified Supabase Auth user from Bearer JWT or SSR cookies.
 * Never accepts technician HMAC cookies or unverified client claims.
 */
export async function resolveSupabaseAuthUser(req?: Request) {
  const supabase = createServerSupabaseClient();

  let authHeader =
    req?.headers?.get('authorization') || req?.headers?.get('Authorization') || '';
  if (!authHeader) {
    try {
      const headerStore = headers();
      authHeader =
        headerStore.get('authorization') || headerStore.get('Authorization') || '';
    } catch {
      // Outside Next.js request headers context
    }
  }

  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user) {
        return data.user;
      }
    }
  }

  const cookieToken = extractSupabaseTokenFromCookies(req);
  if (cookieToken) {
    const { data, error } = await supabase.auth.getUser(cookieToken);
    if (!error && data?.user) {
      return data.user;
    }
  }

  const { data, error } = await supabase.auth.getUser();
  if (!error && data?.user) {
    return data.user;
  }

  return null;
}

export type SuperAdminSessionCheck =
  | { ok: true; context: SuperAdminContext }
  | { ok: false; reason: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'SUSPENDED'; email?: string };

/**
 * Server-side Super Admin session check (safe for Server Components and Route Handlers).
 * Always reads fresh role & status directly from PostgreSQL UserProfile.
 */
export async function checkSuperAdminSession(
  req?: Request
): Promise<SuperAdminSessionCheck> {
  const authUser = await resolveSupabaseAuthUser(req);
  if (!authUser) {
    return { ok: false, reason: 'UNAUTHENTICATED' };
  }

  let profile = await (db as any).userProfile.findUnique({
    where: { id: authUser.id },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      status: true,
    },
  });

  if (!profile && authUser.email) {
    const normalizedEmail = authUser.email.trim().toLowerCase();
    const isVerified = Boolean(
      (authUser as any).email_confirmed_at ||
        (authUser as any).confirmed_at ||
        authUser.app_metadata?.provider === 'google'
    );
    if (isVerified) {
      profile = await (db as any).userProfile.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
        },
      });
    }
  }

  if (!profile) {
    return { ok: false, reason: 'FORBIDDEN', email: authUser.email || undefined };
  }

  if (profile.status === 'SUSPENDED' || profile.status === 'INACTIVE') {
    return { ok: false, reason: 'SUSPENDED', email: profile.email };
  }

  if (profile.role !== 'SUPER_ADMIN') {
    return { ok: false, reason: 'FORBIDDEN', email: profile.email };
  }

  const safe = sanitizeProfile(profile);
  return {
    ok: true,
    context: {
      admin: {
        id: safe.id,
        email: safe.email,
        fullName: safe.fullName || null,
        role: 'SUPER_ADMIN',
        status: safe.status,
      },
      ipAddress: extractClientIp(req),
    },
  };
}

/**
 * Strict server-side guard for all Super Admin API routes and server actions.
 * - Unauthenticated callers receive 401 Unauthorized.
 * - Authenticated callers without role === 'SUPER_ADMIN' receive 403 Forbidden immediately.
 */
export async function requireSuperAdmin(req?: Request): Promise<SuperAdminContext> {
  const result = await checkSuperAdminSession(req);
  if (!result.ok) {
    if (result.reason === 'UNAUTHENTICATED') {
      throw new SuperAdminAuthError(401, 'Unauthorized', 'UNAUTHORIZED');
    }
    if (result.reason === 'SUSPENDED') {
      throw new SuperAdminAuthError(
        403,
        'Forbidden: Your account has been suspended.',
        'ACCOUNT_SUSPENDED'
      );
    }
    throw new SuperAdminAuthError(
      403,
      'Forbidden: Super Admin privileges required.',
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
