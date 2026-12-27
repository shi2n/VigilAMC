import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { extractSupabaseTokenFromCookies } from '@/lib/techSession';
import { isFounderOwner } from '@/lib/founderAuth';
import {
  validateServiceAreas,
  type ValidatedServiceAreasResult,
} from '@/lib/jurisdiction/service-areas';

export const dynamic = 'force-dynamic';

async function resolveVerifiedAuthUser(request: Request) {
  const supabase = createServerSupabaseClient();

  const authHeader =
    request.headers.get('authorization') || request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user) {
        return data.user;
      }
    }
  }

  const cookieToken = extractSupabaseTokenFromCookies(request);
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

export async function POST(request: Request) {
  try {
    const authUser = await resolveVerifiedAuthUser(request);
    if (!authUser) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const isEmailVerified = Boolean(
      authUser.email_confirmed_at ||
        authUser.confirmed_at ||
        authUser.app_metadata?.provider === 'google'
    );
    if (!isEmailVerified) {
      return NextResponse.json(
        { error: 'Please verify your email address with the OTP code before creating an account.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const {
      fullName,
      agencyName,
      companyName,
      phone,
      city,
      state,
      serviceAreas,
      licenseNumber,
      completeProfile,
    } = body;
    const isProfileCompletion = Boolean(completeProfile);

    let validatedAreas: ValidatedServiceAreasResult | null = null;
    if (
      serviceAreas !== undefined &&
      serviceAreas !== null &&
      !(Array.isArray(serviceAreas) && serviceAreas.length === 0)
    ) {
      const check = validateServiceAreas(serviceAreas);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      validatedAreas = check.data;
    }

    const normalizedEmail = (authUser.email || '').trim().toLowerCase();
    if (!normalizedEmail) {
      return NextResponse.json({ error: 'Email address is required' }, { status: 400 });
    }

    const resolvedUserId = authUser.id;
    const rawName = (fullName || authUser.user_metadata?.full_name || '').trim();
    const cleanFullName =
      rawName && rawName.toLowerCase() !== 'jordan michael'
        ? rawName
        : normalizedEmail === 'vigilamc@gmail.com'
          ? 'Shaizan'
          : normalizedEmail.split('@')[0];

    const cleanPhone = (phone || authUser.user_metadata?.phone || '').trim();
    const cleanOrgName = (
      agencyName ||
      companyName ||
      authUser.user_metadata?.agency_name ||
      authUser.user_metadata?.company_name ||
      ''
    ).trim();

    // Check if user profile already exists
    let profile = await (db as any).userProfile.findUnique({
      where: { id: resolvedUserId },
      include: { organization: { include: { subscription: true } } },
    });

    if (!profile && normalizedEmail) {
      profile = await (db as any).userProfile.findUnique({
        where: { email: normalizedEmail },
        include: { organization: { include: { subscription: true } } },
      });
    }

    if (profile) {
      if (profile.status === 'INACTIVE' || profile.status === 'SUSPENDED') {
        const reasonSuffix = profile.suspensionReason ? `: ${profile.suspensionReason}` : '';
        return NextResponse.json(
          {
            error: `Your account has been suspended${reasonSuffix}. Please contact support.`,
            code: 'ACCOUNT_SUSPENDED',
            status: profile.status,
          },
          { status: 403 }
        );
      }

      const isAdminRole = profile.role === 'ORG_ADMIN' || profile.role === 'SUPER_ADMIN';

      const updateData: Record<string, any> = {
        lastLoginAt: new Date(),
      };
      // Self-serve onboarding: automatically activate any legacy PENDING profile
      if (profile.status === 'PENDING') {
        updateData.status = 'ACTIVE';
        updateData.approvedAt = new Date();
      }
      if (isProfileCompletion && fullName && String(fullName).trim()) {
        updateData.fullName = String(fullName).trim();
      } else if (profile.fullName?.trim().toLowerCase() === 'jordan michael') {
        updateData.fullName = cleanFullName;
      } else if (!profile.fullName && cleanFullName) {
        updateData.fullName = cleanFullName;
      }
      if ((isProfileCompletion || !profile.phone) && cleanPhone) {
        updateData.phone = cleanPhone;
      }

      const cleanCity = validatedAreas
        ? validatedAreas.hq.cityName
        : typeof city === 'string'
          ? city.trim()
          : '';
      const cleanState = validatedAreas
        ? validatedAreas.hqStateName
        : typeof state === 'string'
          ? state.trim()
          : '';
      const cleanLicense = typeof licenseNumber === 'string' ? licenseNumber.trim() : '';

      let organization = profile.organization;
      // SECURITY: Only ORG_ADMIN / SUPER_ADMIN may create or mutate Organization details
      if (isAdminRole && !profile.organizationId && cleanOrgName) {
        organization = await (db as any).$transaction(async (tx: any) => {
          const createdOrg = await tx.organization.create({
            data: {
              name: cleanOrgName,
              phone: cleanPhone || null,
              email: normalizedEmail,
              city: cleanCity || null,
              state: cleanState || null,
              licenseNumber: cleanLicense || null,
              jurisdictionV2Enabled: true,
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
          if (validatedAreas) {
            await tx.agencyServiceArea.createMany({
              data: validatedAreas.areas.map((a) => ({
                organizationId: createdOrg.id,
                stateCode: a.stateCode,
                cityName: a.cityName,
                isHq: a.isHq,
              })),
            });
          }
          return createdOrg;
        });
        updateData.organizationId = organization.id;
      } else if (isAdminRole && profile.organizationId && isProfileCompletion) {
        const orgUpdate: Record<string, any> = {};
        if (cleanOrgName) orgUpdate.name = cleanOrgName;
        if (cleanPhone) orgUpdate.phone = cleanPhone;
        if (cleanCity) orgUpdate.city = cleanCity;
        if (cleanState) orgUpdate.state = cleanState;
        if (cleanLicense) orgUpdate.licenseNumber = cleanLicense;

        if (Object.keys(orgUpdate).length > 0 || validatedAreas) {
          organization = await (db as any).$transaction(async (tx: any) => {
            const updatedOrg =
              Object.keys(orgUpdate).length > 0
                ? await tx.organization.update({
                    where: { id: profile.organizationId },
                    data: orgUpdate,
                  })
                : profile.organization;

            if (validatedAreas) {
              await tx.agencyServiceArea.deleteMany({
                where: { organizationId: profile.organizationId },
              });
              await tx.agencyServiceArea.createMany({
                data: validatedAreas.areas.map((a) => ({
                  organizationId: profile.organizationId,
                  stateCode: a.stateCode,
                  cityName: a.cityName,
                  isHq: a.isHq,
                })),
              });
            }
            return updatedOrg;
          });
        }
      }

      if (Object.keys(updateData).length > 0) {
        profile = await (db as any).userProfile.update({
          where: { id: profile.id },
          data: updateData,
          include: { organization: { include: { subscription: true } } },
        });
        organization = profile.organization;
      }

      const isSuperOrFounder =
        profile.role === 'SUPER_ADMIN' || isFounderOwner(normalizedEmail);
      const subStatus = String(
        organization?.subscription?.status ||
          organization?.subscriptionStatus ||
          'INACTIVE'
      ).toUpperCase();
      const requiresPayment = !isSuperOrFounder && subStatus === 'INACTIVE';

      const { passwordHash: _ph, ...safeProfile } = profile;
      return NextResponse.json({
        success: true,
        alreadyExists: true,
        pendingApproval: false,
        requiresPayment,
        subscriptionStatus: subStatus,
        profile: safeProfile,
        organization,
        userId: profile.id,
      });
    }

    // 1. Create a dedicated Organization (+ INACTIVE Subscription + AgencyServiceArea rows) in one transaction
    const orgName = cleanOrgName || `${cleanFullName || 'My'}'s Fire Safety AMC`;
    const isFounderAccount = isFounderOwner(normalizedEmail);
    const initialSubStatus = isFounderAccount ? 'ACTIVE' : 'INACTIVE';
    const initialPlan = isFounderAccount ? 'ENTERPRISE' : 'NONE';

    const org = await (db as any).$transaction(async (tx: any) => {
      const createdOrg = await tx.organization.create({
        data: {
          name: orgName,
          phone: cleanPhone || null,
          email: normalizedEmail,
          city: validatedAreas
            ? validatedAreas.hq.cityName
            : (city || '').trim() || null,
          state: validatedAreas
            ? validatedAreas.hqStateName
            : (state || '').trim() || null,
          licenseNumber: (licenseNumber || '').trim() || null,
          jurisdictionV2Enabled: true,
          plan: initialPlan,
          monthlyPrice: 0,
          subscriptionStatus: initialSubStatus,
        },
      });
      await tx.subscription.create({
        data: {
          organizationId: createdOrg.id,
          plan: isFounderAccount ? 'ENTERPRISE' : 'FREE',
          status: initialSubStatus,
          billingCycle: 'MONTHLY',
          amount: 0,
          currency: 'INR',
        },
      });
      if (validatedAreas) {
        await tx.agencyServiceArea.createMany({
          data: validatedAreas.areas.map((a) => ({
            organizationId: createdOrg.id,
            stateCode: a.stateCode,
            cityName: a.cityName,
            isHq: a.isHq,
          })),
        });
      }
      return createdOrg;
    });

    // 2. Create the UserProfile immediately ACTIVE (self-serve onboarding, no admin approval needed)
    profile = await (db as any).userProfile.create({
      data: {
        id: resolvedUserId,
        email: normalizedEmail,
        fullName: cleanFullName,
        phone: cleanPhone || null,
        role: isFounderAccount ? 'SUPER_ADMIN' : 'ORG_ADMIN',
        status: 'ACTIVE',
        approvedAt: new Date(),
        lastLoginAt: new Date(),
        organizationId: org.id,
      },
      include: {
        organization: { include: { subscription: true } },
      },
    });

    // 3. Log activity
    await (db as any).activityLog.create({
      data: {
        organizationId: org.id,
        userId: profile.id,
        userEmail: profile.email,
        action: 'ORGANIZATION_CREATED',
        entityType: 'Organization',
        entityId: org.id,
        details: `Organization "${org.name}" registered by verified email ${profile.email} (self-serve ACTIVE; subscription: ${initialSubStatus})`,
      },
    });

    const { passwordHash: _newPh, ...safeNewProfile } = profile;
    return NextResponse.json({
      success: true,
      alreadyExists: false,
      pendingApproval: false,
      requiresPayment: !isFounderAccount,
      subscriptionStatus: initialSubStatus,
      message: isFounderAccount
        ? 'Founder account initialized.'
        : 'Account created! Choose a plan or apply a coupon code to activate your workspace.',
      profile: safeNewProfile,
      organization: org,
      userId: resolvedUserId,
    });
  } catch (error: any) {
    console.error('Error in user registration synchronization:', error);
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 });
  }
}
