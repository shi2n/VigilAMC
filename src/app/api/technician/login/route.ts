import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyPin, hashPin, signTechSessionToken, TECH_SESSION_COOKIE } from '@/lib/techSession';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAgencySubscriptionAndUsage } from '@/lib/plans';

export const dynamic = 'force-dynamic';

// Sliding-window brute-force rate limiter (per IP & per identifier)
const loginAttemptBuckets = new Map<string, { count: number; resetAt: number }>();

function checkTechLoginRateLimit(key: string, maxAttempts: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = loginAttemptBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttemptBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getClientIp(request: Request): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) return vercelIp.split(',')[0].trim();
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

function cleanDigits(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const rawIdentifier = String(body?.identifier || '').trim();
    const rawPassword = String(body?.password || '').trim();

    if (!rawIdentifier || !rawPassword) {
      return NextResponse.json(
        { error: 'Please enter both your login identifier and PIN/password.' },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(request);
    const idKey = `id:${rawIdentifier.toLowerCase()}`;
    const ipKey = `ip:${clientIp}`;
    if (
      !checkTechLoginRateLimit(idKey, 8, 15 * 60 * 1000) ||
      !checkTechLoginRateLimit(ipKey, 25, 15 * 60 * 1000)
    ) {
      return NextResponse.json(
        { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
        { status: 429 }
      );
    }

    const candidateUsers: any[] = [];

    // 1. Try exact email match
    if (rawIdentifier.includes('@')) {
      const emailLower = rawIdentifier.toLowerCase();
      const byEmail = await (db as any).userProfile.findUnique({
        where: { email: emailLower },
        include: { organization: true },
      });
      if (byEmail) candidateUsers.push(byEmail);
    }

    // 2. Try Employee ID / Staff ID match (e.g. TECH-101, SHAIZAN1234)
    const upperId = rawIdentifier.toUpperCase();
    const byStaffId = await (db as any).userProfile.findMany({
      where: {
        employeeId: {
          equals: upperId,
          mode: 'insensitive',
        },
      },
      include: { organization: true },
    });
    for (const u of byStaffId) {
      if (!candidateUsers.some((c) => c.id === u.id)) candidateUsers.push(u);
    }

    // 3. Try Mobile Number match (10+ digits)
    const digits = cleanDigits(rawIdentifier);
    if (digits.length >= 10) {
      const last10 = digits.slice(-10);
      const first5 = last10.slice(0, 5);
      const second5 = last10.slice(5);

      const byPhone = await (db as any).userProfile.findMany({
        where: {
          OR: [
            { phone: { contains: last10 } },
            { phone: { contains: `${first5} ${second5}` } },
            { phone: { contains: first5 } },
            { email: `${last10}@tech.vigilamc.app` },
            { email: `${digits}@tech.vigilamc.app` },
          ],
        },
        include: { organization: true },
        orderBy: { createdAt: 'desc' },
      });

      for (const u of byPhone) {
        const uDigits = cleanDigits(u.phone || '');
        if (
          uDigits.slice(-10) === last10 ||
          (u.email && (u.email.includes(last10) || u.email.includes(digits)))
        ) {
          if (!candidateUsers.some((c) => c.id === u.id)) candidateUsers.push(u);
        }
      }
    }

    let matchedUser: any = null;

    // 4. Test candidates against PIN / Password (strictly scoped to TECHNICIAN accounts)
    for (const candidate of candidateUsers) {
      if (candidate.status === 'INACTIVE' || candidate.status === 'SUSPENDED') {
        continue;
      }

      // SECURITY: Technician PIN login endpoint only authenticates TECHNICIAN accounts.
      // Agency admins and super admins must sign in via Supabase Auth on /login.
      if (candidate.role !== 'TECHNICIAN') {
        continue;
      }

      let isVerified = false;

      // Verify provisioned scrypt PIN hash (NO hardcoded default PIN fallback)
      if (candidate.passwordHash && candidate.passwordHash.trim() !== '') {
        isVerified = verifyPin(rawPassword, candidate.passwordHash);
      }

      // If not verified via local PIN hash and candidate has email, try Supabase Auth
      if (!isVerified && candidate.email) {
        try {
          const supabase = createServerSupabaseClient();
          const { data: supaData, error: supaErr } = await supabase.auth.signInWithPassword({
            email: candidate.email,
            password: rawPassword,
          });
          if (!supaErr && supaData.user) {
            isVerified = true;
            await (db as any).userProfile
              .update({
                where: { id: candidate.id },
                data: { passwordHash: hashPin(rawPassword) },
              })
              .catch(() => {});
          }
        } catch {
          // ignore error and try next
        }
      }

      if (isVerified) {
        matchedUser = candidate;
        break;
      }
    }

    // 5. If still no matchedUser, and rawIdentifier looks like an email, try Supabase directly
    //    (strictly rejecting non-TECHNICIAN or INACTIVE/SUSPENDED accounts)
    if (!matchedUser && rawIdentifier.includes('@')) {
      const supabase = createServerSupabaseClient();
      const { data: supaData, error: supaErr } = await supabase.auth.signInWithPassword({
        email: rawIdentifier.toLowerCase(),
        password: rawPassword,
      });

      if (!supaErr && supaData.user) {
        const profile = await (db as any).userProfile.findUnique({
          where: { id: supaData.user.id },
          include: { organization: true },
        });

        if (
          !profile ||
          profile.role !== 'TECHNICIAN' ||
          profile.status === 'INACTIVE' ||
          profile.status === 'SUSPENDED'
        ) {
          await supabase.auth.signOut().catch(() => {});
          return NextResponse.json(
            { error: 'Invalid credentials or account not authorized for Technician App login.' },
            { status: 401 }
          );
        }

        await (db as any).userProfile
          .update({
            where: { id: profile.id },
            data: { passwordHash: hashPin(rawPassword) },
          })
          .catch(() => {});

        matchedUser = profile;
      }
    }

    if (!matchedUser) {
      // Uniform 401 response prevents account/phone/staff-ID enumeration
      return NextResponse.json(
        { error: 'Invalid credentials. Please check your login identifier and PIN/password.' },
        { status: 401 }
      );
    }

    // Enforce agency subscription status before issuing a technician session
    let subscriptionSummary: {
      isActive: boolean;
      effectiveStatus: string;
      planId: string;
      planName: string;
    } = {
      isActive: true,
      effectiveStatus: 'ACTIVE',
      planId: 'BASIC',
      planName: 'Basic',
    };
    let planPermissions: {
      messagingIncluded: boolean;
      clientPortalIncluded: boolean;
      canSubmitFieldWork: boolean;
    } = {
      messagingIncluded: false,
      clientPortalIncluded: false,
      canSubmitFieldWork: true,
    };

    if (matchedUser.organizationId) {
      const subData = await getAgencySubscriptionAndUsage(matchedUser.organizationId);
      subscriptionSummary = {
        isActive: subData.subscription.isActive,
        effectiveStatus: subData.subscription.effectiveStatus,
        planId: subData.plan.id,
        planName: subData.plan.name,
      };
      planPermissions = {
        messagingIncluded: Boolean(subData.permissions.messagingIncluded),
        clientPortalIncluded: Boolean(subData.permissions.clientPortalIncluded),
        canSubmitFieldWork: subData.subscription.isActive,
      };

      if (!subData.subscription.isActive) {
        const statusLabel = subData.subscription.effectiveStatus.toLowerCase().replace(/_/g, ' ');
        return NextResponse.json(
          {
            error: `Your agency's VigilAMC subscription is currently ${statusLabel}. Please contact your agency administrator to activate or renew the plan.`,
            code: 'SUBSCRIPTION_INACTIVE',
            effectiveStatus: subData.subscription.effectiveStatus,
            planName: subData.plan.name,
          },
          { status: 403 }
        );
      }
    }

    // Update lastLoginAt
    await (db as any).userProfile
      .update({
        where: { id: matchedUser.id },
        data: { lastLoginAt: new Date() },
      })
      .catch(() => {});

    // 6. Sign Session Token & Set Cookie
    const sessionToken = signTechSessionToken({
      userId: matchedUser.id,
      orgId: matchedUser.organizationId || '',
      role: matchedUser.role || 'TECHNICIAN',
      email: matchedUser.email,
    });

    const isProd = process.env.NODE_ENV === 'production';
    const response = NextResponse.json({
      success: true,
      message: 'Login successful',
      profile: {
        id: matchedUser.id,
        email: matchedUser.email,
        fullName: matchedUser.fullName || 'Technician',
        phone: matchedUser.phone || '',
        employeeId: matchedUser.employeeId || '',
        role: matchedUser.role || 'TECHNICIAN',
        status: matchedUser.status,
        organizationId: matchedUser.organizationId,
        organizationName: matchedUser.organization?.name || 'VigilAMC Fire Agency',
      },
      subscription: subscriptionSummary,
      permissions: planPermissions,
      token: sessionToken,
    });

    response.cookies.set(TECH_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: isProd,
      maxAge: 30 * 24 * 60 * 60, // 30 days
    });

    return response;
  } catch (error: any) {
    console.error('Error in POST /api/technician/login:', error);
    return NextResponse.json(
      { error: 'Authentication failed. Please try again.' },
      { status: 500 }
    );
  }
}
