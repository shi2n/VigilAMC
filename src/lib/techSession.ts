import crypto from 'crypto';
import { db } from '@/lib/db';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { headers, cookies } from 'next/headers';
import { getOrCreateAgencySubscription } from '@/lib/plans';

export const TECH_SESSION_COOKIE = 'vigil_tech_session';

const TOKEN_EXPIRY_SECONDS = 30 * 24 * 60 * 60; // 30 days

function getSecretKey(): string {
  const dedicated =
    process.env.TECH_SESSION_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.SUPABASE_JWT_SECRET;
  if (dedicated) return dedicated;

  // Domain-separated HMAC key derivation if dedicated secret is not yet configured
  const serverBase =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.DATABASE_URL;
  if (serverBase) {
    return crypto.createHmac('sha256', 'vigilamc:tech-session:v1').update(serverBase).digest('hex');
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL: TECH_SESSION_SECRET or server secret is not configured in production.');
  }
  return 'vigilamc-dev-only-tech-secret';
}

export function sanitizeProfile<T extends Record<string, any> | null | undefined>(profile: T): T {
  if (!profile || typeof profile !== 'object') return profile;
  const { passwordHash: _removed, ...safe } = profile;
  return safe as T;
}

/**
 * Hash a 6-digit PIN or password using Node crypto scrypt with random salt
 */
export function hashPin(pin: string): string {
  const clean = String(pin || '').trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verify a PIN against a stored scrypt hash
 */
export function verifyPin(pin: string, storedHash?: string | null): boolean {
  if (!pin || !storedHash || !storedHash.includes(':')) {
    return false;
  }
  try {
    const [salt, key] = storedHash.split(':');
    if (!salt || !key) return false;
    const derived = crypto.scryptSync(String(pin).trim(), salt, 64);
    const storedBuf = Buffer.from(key, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch (err) {
    console.error('Error verifying pin:', err);
    return false;
  }
}

export interface TechSessionPayload {
  userId: string;
  orgId: string;
  role: string;
  email?: string;
  iat?: number;
  exp?: number;
}

/**
 * Sign a session token using HMAC-SHA256
 */
export function signTechSessionToken(payload: {
  userId: string;
  orgId: string;
  role: string;
  email?: string;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: TechSessionPayload = {
    ...payload,
    iat: now,
    exp: now + TOKEN_EXPIRY_SECONDS,
  };

  const payloadB64 = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const secret = getSecretKey();
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payloadB64);
  const sig = hmac.digest('base64url');

  return `${payloadB64}.${sig}`;
}

/**
 * Verify a session token using HMAC-SHA256
 */
export function verifyTechSessionToken(token: string): TechSessionPayload | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  try {
    const [payloadB64, sig] = token.split('.');
    if (!payloadB64 || !sig) return null;

    const secret = getSecretKey();
    const hmac = crypto.createHmac('sha256', secret);
    hmac.update(payloadB64);
    const expectedSig = hmac.digest('base64url');

    const expectedBuf = Buffer.from(expectedSig);
    const actualBuf = Buffer.from(sig);
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      return null;
    }

    const jsonStr = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonStr) as TechSessionPayload;

    if (!parsed || !parsed.userId || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null; // Expired
    }

    return parsed;
  } catch (err) {
    return null;
  }
}

/**
 * Extracts a cookie value from a Request or header
 */
export function extractCookie(req?: Request, cookieName: string = TECH_SESSION_COOKIE): string | null {
  try {
    // 1. Try from request headers directly
    const cookieHeader = req?.headers?.get('cookie');
    if (cookieHeader) {
      const parts = cookieHeader.split(';').map((c) => c.trim());
      const match = parts.find((c) => c.startsWith(`${cookieName}=`));
      if (match) {
        return decodeURIComponent(match.substring(cookieName.length + 1));
      }
      // Reassemble chunked cookies from headers: cookieName.0, cookieName.1, ...
      const prefix = `${cookieName}.`;
      const chunks: { idx: number; val: string }[] = [];
      for (const part of parts) {
        if (part.startsWith(prefix)) {
          const eqIdx = part.indexOf('=');
          if (eqIdx !== -1) {
            const num = parseInt(part.slice(prefix.length, eqIdx), 10);
            if (!isNaN(num)) {
              chunks.push({ idx: num, val: decodeURIComponent(part.slice(eqIdx + 1)) });
            }
          }
        }
      }
      if (chunks.length > 0) {
        chunks.sort((a, b) => a.idx - b.idx);
        return chunks.map((c) => c.val).join('');
      }
    }

    // 2. Try Next.js cookies() store
    try {
      const cookieStore = cookies();
      const val = cookieStore.get(cookieName)?.value;
      if (val) return val;
      const all = cookieStore.getAll();
      const prefix = `${cookieName}.`;
      const chunks: { idx: number; val: string }[] = [];
      for (const c of all) {
        if (c.name.startsWith(prefix)) {
          const num = parseInt(c.name.slice(prefix.length), 10);
          if (!isNaN(num)) {
            chunks.push({ idx: num, val: c.value });
          }
        }
      }
      if (chunks.length > 0) {
        chunks.sort((a, b) => a.idx - b.idx);
        return chunks.map((c) => c.val).join('');
      }
    } catch {
      // Ignored outside Next.js request lifecycle
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Reassembles chunked or non-chunked Supabase auth token cookie values:
 * Matches `sb-*-auth-token` or `sb-*-auth-token.0`, `sb-*-auth-token.1`, ...
 * Deduplicates cookie keys between raw headers and next/headers cookies() store.
 * Parses JSON session or returns string access token.
 */
export function extractSupabaseTokenFromCookies(req?: Request): string | null {
  try {
    const cookieMap = new Map<string, string>();

    // 1. From request header cookies
    const cookieHeader = req?.headers?.get('cookie') || '';
    if (cookieHeader) {
      const parts = cookieHeader.split(';').map((c) => c.trim());
      for (const part of parts) {
        const eqIdx = part.indexOf('=');
        if (eqIdx === -1) continue;
        const name = part.slice(0, eqIdx).trim();
        const rawVal = decodeURIComponent(part.slice(eqIdx + 1).trim());
        if (name && rawVal) {
          cookieMap.set(name, rawVal);
        }
      }
    }

    // 2. From Next.js cookies() store (deduplicated by key into cookieMap)
    try {
      const cookieStore = cookies();
      const all = cookieStore.getAll();
      for (const c of all) {
        if (c.name && c.value && !cookieMap.has(c.name)) {
          cookieMap.set(c.name, c.value);
        }
      }
    } catch {
      // Ignored outside Next.js request lifecycle
    }

    const chunkMap: Record<string, { idx: number; val: string }[]> = {};
    const directTokens: string[] = [];

    for (const [name, val] of cookieMap.entries()) {
      if (/^sb-[a-z0-9_-]+-auth-token$/i.test(name) || name === 'sb-auth-token') {
        directTokens.push(val);
      } else {
        const match = name.match(/^(sb-[a-z0-9_-]+-auth-token)\.(\d+)$/i);
        if (match) {
          const base = match[1];
          const idx = parseInt(match[2], 10);
          if (!isNaN(idx)) {
            if (!chunkMap[base]) chunkMap[base] = [];
            chunkMap[base].push({ idx, val });
          }
        }
      }
    }

    const candidates: string[] = [...directTokens];
    for (const base in chunkMap) {
      const chunks = chunkMap[base].sort((a, b) => a.idx - b.idx);
      candidates.push(chunks.map((c) => c.val).join(''));
    }

    for (let raw of candidates) {
      if (!raw) continue;
      if (raw.startsWith('base64-')) {
        const payload = raw.slice(7);
        try {
          raw = Buffer.from(payload, 'base64url').toString('utf8');
        } catch {
          try {
            raw = Buffer.from(payload, 'base64').toString('utf8');
          } catch {}
        }
      }
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.access_token === 'string') return parsed.access_token;
        if (Array.isArray(parsed) && typeof parsed[0] === 'string') return parsed[0];
        if (typeof parsed?.currentSession?.access_token === 'string') return parsed.currentSession.access_token;
        if (typeof parsed?.token === 'string') return parsed.token;
      } catch {
        if (raw.split('.').length === 3) return raw;
      }
    }
  } catch {}
  return null;
}

export interface ImpersonationMetadata {
  adminId: string;
  adminUsername: string;
  expiresAt: string;
  reason?: string | null;
}

export interface AuthenticatedActor {
  user: {
    id: string;
    email: string;
  };
  profile: any;
  organization: any;
  subscription: any;
  impersonatedBy?: ImpersonationMetadata | null;
}

/**
 * Unified authentication helper for Technicians, Staff, and Admins:
 * 0. Checks double-locked Super Admin Support Access impersonation cookies.
 * 1. Checks Bearer token via Supabase Auth or Tech session.
 * 2. Checks HttpOnly 'vigil_tech_session' cookie -> loads Prisma UserProfile directly.
 * 3. Checks standard Supabase SSR cookies -> loads/syncs Prisma UserProfile.
 */
export async function getAuthenticatedActor(req?: Request): Promise<AuthenticatedActor | null> {
  try {
    // --- PRIORITY 0: Double-locked Super Admin Support Access Impersonation ---
    // Only triggers when the impersonation cookie is present alongside a valid 2FA Super Admin session cookie.
    const rawImpersonationCookie = extractCookie(req, 'vigil_admin_impersonation');
    if (rawImpersonationCookie) {
      const { resolveVerifiedImpersonation } = await import('@/lib/superAdminImpersonation');
      const imp = await resolveVerifiedImpersonation(req);
      if (imp) {
        const targetProfile = await (db as any).userProfile.findUnique({
          where: { id: imp.targetUserId },
          include: {
            organization: { include: { subscription: true } },
            assignedBuildings: { include: { building: true } },
          },
        });

        if (
          targetProfile &&
          targetProfile.role !== 'SUPER_ADMIN' &&
          targetProfile.organizationId === imp.targetOrganizationId &&
          targetProfile.organization
        ) {
          let subscription = targetProfile.organization.subscription || null;
          if (!subscription && targetProfile.organizationId) {
            subscription = await getOrCreateAgencySubscription(targetProfile.organizationId).catch(() => null);
          }
          return {
            user: { id: targetProfile.id, email: targetProfile.email },
            profile: sanitizeProfile(targetProfile),
            organization: targetProfile.organization,
            subscription,
            impersonatedBy: {
              adminId: imp.adminId,
              adminUsername: imp.adminUsername,
              expiresAt: imp.expiresAt,
              reason: imp.reason,
            },
          };
        }
      }
    }

    let acceptedPath: 'BEARER_JWT' | 'CHUNKED_SB_COOKIE' | 'VTECH_SESSION' | 'SB_SSR_COOKIE' | null = null;

    // --- PRIORITY 1: Bearer Access Token (Supabase auth.getUser(jwt) or Tech session) ---
    let authHeader = req?.headers?.get('authorization') || req?.headers?.get('Authorization');
    if (!authHeader) {
      try {
        const headerStore = headers();
        authHeader = headerStore.get('authorization') || headerStore.get('Authorization');
      } catch {}
    }

    const supabase = createServerSupabaseClient();
    let authUser: any = null;

    if (authHeader?.startsWith('Bearer ')) {
      const bearerToken = authHeader.substring(7).trim();
      if (bearerToken) {
        // Try Supabase auth.getUser(jwt)
        const { data: { user }, error } = await supabase.auth.getUser(bearerToken);
        if (!error && user) {
          authUser = user;
          acceptedPath = 'BEARER_JWT';
        } else if (bearerToken.includes('.')) {
          // Check if it's a signed tech session token
          const techPayload = verifyTechSessionToken(bearerToken);
          if (techPayload?.userId) {
            const profile = await (db as any).userProfile.findUnique({
              where: { id: techPayload.userId },
              include: {
                organization: { include: { subscription: true } },
                assignedBuildings: { include: { building: true } },
              },
            });
            if (
              profile &&
              profile.role === 'TECHNICIAN' &&
              profile.status !== 'INACTIVE' &&
              profile.status !== 'SUSPENDED'
            ) {
              console.log('[Auth] Accepted path: VTECH_SESSION (Bearer)');
              let subscription = profile.organization?.subscription || null;
              if (!subscription && profile.organizationId) {
                subscription = await getOrCreateAgencySubscription(profile.organizationId).catch(() => null);
              }
              return {
                user: { id: profile.id, email: profile.email },
                profile: sanitizeProfile(profile),
                organization: profile.organization || null,
                subscription,
              };
            }
          }
        }
      }
    }

    // --- PRIORITY 2: Chunk-reassembled sb-*-auth-token.{n} cookies ---
    if (!authUser) {
      const sbCookieToken = extractSupabaseTokenFromCookies(req);
      if (sbCookieToken) {
        const { data: { user }, error } = await supabase.auth.getUser(sbCookieToken);
        if (!error && user) {
          authUser = user;
          acceptedPath = 'CHUNKED_SB_COOKIE';
        }
      }
    }

    // --- PRIORITY 3: Standard Supabase SSR Cookies fallback ---
    if (!authUser) {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (!error && user) {
        authUser = user;
        acceptedPath = 'SB_SSR_COOKIE';
      }
    }

    // --- PRIORITY 4: vigil_tech_session / vtech_session cookie ---
    if (!authUser) {
      const sessionToken = extractCookie(req, TECH_SESSION_COOKIE) || extractCookie(req, 'vtech_session');
      const payload = sessionToken ? verifyTechSessionToken(sessionToken) : null;
      if (payload?.userId) {
        const profile = await (db as any).userProfile.findUnique({
          where: { id: payload.userId },
          include: {
            organization: { include: { subscription: true } },
            assignedBuildings: { include: { building: true } },
          },
        });
        if (
          profile &&
          profile.role === 'TECHNICIAN' &&
          profile.status !== 'INACTIVE' &&
          profile.status !== 'SUSPENDED'
        ) {
          console.log('[Auth] Accepted path: VTECH_SESSION (Cookie)');
          let subscription = profile.organization?.subscription || null;
          if (!subscription && profile.organizationId) {
            subscription = await getOrCreateAgencySubscription(profile.organizationId).catch(() => null);
          }
          return {
            user: { id: profile.id, email: profile.email },
            profile: sanitizeProfile(profile),
            organization: profile.organization || null,
            subscription,
          };
        }
      }
    }

    if (!authUser) {
      return null;
    }

    console.log(`[Auth] Accepted path: ${acceptedPath || 'SUPABASE_AUTH'}`);

    let profile = await (db as any).userProfile.findUnique({
      where: { id: authUser.id },
      include: {
        organization: {
          include: {
            subscription: true,
          },
        },
        assignedBuildings: {
          include: {
            building: true,
          },
        },
      },
    });

    const isEmailConfirmed = Boolean(
      (authUser as any).email_confirmed_at ||
        (authUser as any).confirmed_at ||
        authUser.app_metadata?.provider === 'google'
    );

    // If profile not found by id, check by email ONLY when email is verified
    if (!profile && authUser.email && isEmailConfirmed) {
      const normalizedEmail = authUser.email.trim().toLowerCase();
      profile = await (db as any).userProfile.findUnique({
        where: { email: normalizedEmail },
        include: {
          organization: {
            include: {
              subscription: true,
            },
          },
          assignedBuildings: {
            include: {
              building: true,
            },
          },
        },
      });
    }

    if (!profile) {
      if (!isEmailConfirmed) {
        return null;
      }

      // SECURITY: Never trust user-mutable user_metadata.organizationId or user_metadata.role.
      // Only server-controlled app_metadata may specify pre-assigned org/role; self-registered users
      // always receive a brand-new isolated Organization as ORG_ADMIN.
      const serverRole = authUser.app_metadata?.role === 'TECHNICIAN' ? 'TECHNICIAN' : 'ORG_ADMIN';
      const serverOrgId =
        typeof authUser.app_metadata?.organizationId === 'string' && authUser.app_metadata.organizationId.trim()
          ? authUser.app_metadata.organizationId.trim()
          : null;
      let orgId = serverOrgId;

      const rawMetaName = (authUser.user_metadata?.full_name as string)?.trim();
      const safeFullName =
        rawMetaName && rawMetaName.toLowerCase() !== 'jordan michael'
          ? rawMetaName
          : authUser.email?.split('@')[0] || 'User';

      if (!orgId && serverRole === 'ORG_ADMIN') {
        const agencyName =
          (authUser.user_metadata?.agency_name as string) || `${safeFullName} Fire Agency`;

        const org = await (db as any).$transaction(async (tx: any) => {
          const createdOrg = await tx.organization.create({
            data: {
              name: agencyName,
              email: authUser.email || '',
              phone: (authUser.user_metadata?.phone as string) || '',
              plan: 'NONE',
              monthlyPrice: 0,
              subscriptionStatus: 'INACTIVE',
            },
          });
          await tx.subscription.create({
            data: {
              organizationId: createdOrg.id,
              plan: 'FREE',
              status: 'INACTIVE',
              billingCycle: 'MONTHLY',
              amount: 0,
              currency: 'INR',
            },
          });
          return createdOrg;
        });
        orgId = org.id;
      }

      profile = await (db as any).userProfile.create({
        data: {
          id: authUser.id,
          email: authUser.email || '',
          fullName: safeFullName,
          role: serverRole,
          status: 'ACTIVE',
          phone: authUser.user_metadata?.phone || '',
          employeeId: null,
          organizationId: orgId || null,
          lastLoginAt: new Date(),
        },
        include: {
          organization: {
            include: {
              subscription: true,
            },
          },
          assignedBuildings: {
            include: {
              building: true,
            },
          },
        },
      });
    }

    if (profile.status === 'INACTIVE' || profile.status === 'SUSPENDED') {
      return null;
    }

    // Legacy PENDING accounts are automatically activated under the self-serve pay-first flow
    if (profile.status === 'PENDING') {
      profile = await (db as any).userProfile
        .update({
          where: { id: profile.id },
          data: { status: 'ACTIVE', approvedAt: new Date() },
          include: {
            organization: { include: { subscription: true } },
            assignedBuildings: { include: { building: true } },
          },
        })
        .catch(() => ({ ...profile, status: 'ACTIVE' }));
    }

    // Keep lastLoginAt fresh (at most once every 15 minutes) without blocking the response
    const lastLoginMs = profile.lastLoginAt ? new Date(profile.lastLoginAt).getTime() : 0;
    if (!lastLoginMs || Date.now() - lastLoginMs > 15 * 60 * 1000) {
      (db as any).userProfile
        .update({
          where: { id: profile.id },
          data: { lastLoginAt: new Date() },
        })
        .catch(() => {});
    }

    let subscription = profile.organization?.subscription || null;
    if (!subscription && profile.organizationId) {
      subscription = await getOrCreateAgencySubscription(profile.organizationId).catch(() => null);
    }

    return {
      user: {
        id: profile.id,
        email: profile.email || authUser.email || '',
      },
      profile: sanitizeProfile(profile),
      organization: profile.organization || null,
      subscription,
    };
  } catch (error) {
    console.error('Error in getAuthenticatedActor:', error);
    return null;
  }
}

export interface AccountAccessStatus {
  blocked: boolean;
  code?: 'ACCOUNT_PENDING' | 'ACCOUNT_SUSPENDED';
  status?: string;
  message?: string;
}

/**
 * Inspects whether the currently authenticated Supabase session belongs to a
 * PENDING or SUSPENDED/INACTIVE UserProfile so login & session routes can
 * return an explicit 403 error message instead of a generic 401.
 */
export async function getAccountAccessStatus(req?: Request): Promise<AccountAccessStatus> {
  try {
    const supabase = createServerSupabaseClient();
    let authUser: any = null;

    let authHeader = req?.headers?.get('authorization') || req?.headers?.get('Authorization');
    if (!authHeader) {
      try {
        const headerStore = headers();
        authHeader = headerStore.get('authorization') || headerStore.get('Authorization');
      } catch {}
    }

    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      if (token) {
        const { data, error } = await supabase.auth.getUser(token);
        if (!error && data?.user) authUser = data.user;
      }
    }

    if (!authUser) {
      const sbCookieToken = extractSupabaseTokenFromCookies(req);
      if (sbCookieToken) {
        const { data, error } = await supabase.auth.getUser(sbCookieToken);
        if (!error && data?.user) authUser = data.user;
      }
    }

    if (!authUser) {
      const { data, error } = await supabase.auth.getUser();
      if (!error && data?.user) authUser = data.user;
    }

    if (!authUser) {
      return { blocked: false };
    }

    let profile = await (db as any).userProfile.findUnique({
      where: { id: authUser.id },
      select: { id: true, role: true, status: true, suspensionReason: true },
    });

    if (!profile && authUser.email) {
      profile = await (db as any).userProfile.findUnique({
        where: { email: authUser.email.trim().toLowerCase() },
        select: { id: true, role: true, status: true, suspensionReason: true },
      });
    }

    if (!profile) {
      return { blocked: false };
    }

    if (profile.status === 'SUSPENDED' || profile.status === 'INACTIVE') {
      return {
        blocked: true,
        code: 'ACCOUNT_SUSPENDED',
        status: profile.status,
        message: profile.suspensionReason
          ? `Your account has been suspended: ${profile.suspensionReason}`
          : 'Your account has been suspended. Please contact support for assistance.',
      };
    }

    return { blocked: false };
  } catch {
    return { blocked: false };
  }
}
