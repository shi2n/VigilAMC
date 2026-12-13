import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  userListQuerySchema,
  createAdminUserSchema,
} from '@/lib/superAdminValidation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import { getPlanConfig, isSubscriptionActive, normalizePlanId } from '@/lib/plans';
import { addCalendarMonths } from '@/lib/dates';

export const dynamic = 'force-dynamic';

function normalizeDisplayStatus(rawStatus?: string | null): 'PENDING' | 'APPROVED' | 'SUSPENDED' {
  const s = String(rawStatus || 'PENDING').toUpperCase();
  if (s === 'PENDING') return 'PENDING';
  if (s === 'SUSPENDED' || s === 'INACTIVE') return 'SUSPENDED';
  return 'APPROVED';
}

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const { searchParams } = new URL(request.url);
    const parsed = userListQuerySchema.parse({
      status: (searchParams.get('status') || 'ALL').toUpperCase(),
      plan: (searchParams.get('plan') || 'ALL').toUpperCase(),
      role: (searchParams.get('role') || 'ALL').toUpperCase(),
      search: searchParams.get('search') || '',
      limit: searchParams.get('limit') || 100,
      offset: searchParams.get('offset') || 0,
    });

    const where: Record<string, any> = {};

    if (parsed.status === 'PENDING') {
      where.status = 'PENDING';
    } else if (parsed.status === 'APPROVED' || parsed.status === 'ACTIVE') {
      where.status = { in: ['APPROVED', 'ACTIVE'] };
    } else if (parsed.status === 'SUSPENDED' || parsed.status === 'INACTIVE') {
      where.status = { in: ['SUSPENDED', 'INACTIVE'] };
    }

    // Never expose SUPER_ADMIN rows in the customer user directory
    if (parsed.role !== 'ALL' && parsed.role !== 'SUPER_ADMIN') {
      where.role = parsed.role;
    } else {
      where.role = { not: 'SUPER_ADMIN' };
    }

    if (parsed.search) {
      where.OR = [
        { fullName: { contains: parsed.search, mode: 'insensitive' } },
        { email: { contains: parsed.search, mode: 'insensitive' } },
        { phone: { contains: parsed.search, mode: 'insensitive' } },
        { organization: { name: { contains: parsed.search, mode: 'insensitive' } } },
      ];
    }

    const usersRaw = await (db as any).userProfile.findMany({
      where,
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        phone: true,
        employeeId: true,
        approvedAt: true,
        approvedById: true,
        suspendedAt: true,
        suspensionReason: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        organizationId: true,
        organization: {
          select: {
            id: true,
            name: true,
            city: true,
            state: true,
            phone: true,
            gstin: true,
            licenseNumber: true,
            clientPortalEnabled: true,
            publicVerificationEnabled: true,
            jurisdictionV2Enabled: true,
            plan: true,
            subscriptionStatus: true,
            subscriptionExpiresAt: true,
            subscriptionNotes: true,
            subscription: {
              select: {
                id: true,
                plan: true,
                status: true,
                billingCycle: true,
                startedAt: true,
                expiresAt: true,
                renewalDate: true,
                amount: true,
                currency: true,
                customTechnicians: true,
                customTowers: true,
                customAssets: true,
              },
            },
            _count: {
              select: {
                buildings: true,
                equipments: true,
                users: true,
                inspections: true,
                portalUsers: true,
                clients: true,
              },
            },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    const techGroups = await (db as any).userProfile
      .groupBy({
        by: ['organizationId'],
        where: { role: 'TECHNICIAN', organizationId: { not: null } },
        _count: { _all: true },
      })
      .catch(() => []);

    const techCountByOrg = new Map<string, number>();
    for (const row of techGroups || []) {
      if (row.organizationId) {
        techCountByOrg.set(row.organizationId, Number(row._count?._all || 0));
      }
    }

    const formatted = usersRaw.map((u: any) => {
      const sub = u.organization?.subscription || null;
      const rawPlan = sub?.plan || u.organization?.plan || null;
      const canonicalPlan = rawPlan ? normalizePlanId(rawPlan) : 'FREE';
      const planConfig = getPlanConfig(canonicalPlan);
      const subCheck = isSubscriptionActive(
        sub ||
          (u.organization
            ? {
                status: u.organization.subscriptionStatus,
                expiresAt: u.organization.subscriptionExpiresAt,
              }
            : null)
      );

      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName || '',
        role: u.role,
        rawStatus: u.status,
        status: normalizeDisplayStatus(u.status),
        phone: u.phone || u.organization?.phone || null,
        employeeId: u.employeeId || null,
        approvedAt: u.approvedAt,
        approvedById: u.approvedById,
        suspendedAt: u.suspendedAt,
        suspensionReason: u.suspensionReason,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        organization: u.organization
          ? {
              id: u.organization.id,
              name: u.organization.name,
              city: u.organization.city,
              state: u.organization.state,
              gstin: u.organization.gstin || null,
              licenseNumber: u.organization.licenseNumber || null,
              clientPortalEnabled: Boolean(u.organization.clientPortalEnabled),
              publicVerificationEnabled: Boolean(u.organization.publicVerificationEnabled),
              jurisdictionV2Enabled: Boolean(u.organization.jurisdictionV2Enabled),
              counts: {
                ...u.organization._count,
                technicians: techCountByOrg.get(u.organization.id) ?? 0,
              },
            }
          : null,
        subscription: {
          id: sub?.id || null,
          plan: canonicalPlan,
          planName: planConfig.name,
          status: sub?.status || u.organization?.subscriptionStatus || 'TRIAL',
          effectiveStatus: subCheck.effectiveStatus,
          isActive: subCheck.active,
          billingCycle: sub?.billingCycle || 'MONTHLY',
          expiresAt: sub?.expiresAt || u.organization?.subscriptionExpiresAt || null,
          renewalDate: sub?.renewalDate || null,
          amount: sub?.amount ?? planConfig.priceMonthly,
          currency: sub?.currency || 'INR',
          notes: u.organization?.subscriptionNotes || null,
          permissions: planConfig.permissions,
        },
      };
    });

    // Apply subscription plan filter after canonical normalization (handles legacy plan names cleanly)
    const filtered =
      parsed.plan === 'ALL'
        ? formatted
        : parsed.plan === 'NONE'
        ? formatted.filter((u: any) => !u.organization)
        : formatted.filter((u: any) => u.subscription.plan === parsed.plan);

    const total = filtered.length;
    const paged = filtered.slice(parsed.offset, parsed.offset + parsed.limit);

    return NextResponse.json(
      {
        success: true,
        users: paged,
        total,
        limit: parsed.limit,
        offset: parsed.offset,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to fetch users directory.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const body = await request.json().catch(() => null);
    const parsed = createAdminUserSchema.parse(body);

    const existing = await (db as any).userProfile.findUnique({
      where: { email: parsed.email },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json(
        { error: `An account with email "${parsed.email}" already exists.`, code: 'CONFLICT' },
        { status: 409, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const planConfig = getPlanConfig(parsed.plan);
    const orgName =
      (parsed.agencyName || '').trim() || `${parsed.fullName}'s Fire Safety AMC`;

    // 1. Provision in Supabase Auth first so we get the authoritative UUID
    const supabaseAdmin = getSupabaseAdmin();
    const { data: createdAuth, error: createAuthError } =
      await supabaseAdmin.auth.admin.createUser({
        email: parsed.email,
        password: parsed.password,
        email_confirm: true,
        app_metadata: {
          role: parsed.role,
        },
        user_metadata: {
          full_name: parsed.fullName,
          phone: parsed.phone || '',
          agency_name: orgName,
          company_name: orgName,
        },
      });

    if (createAuthError || !createdAuth?.user?.id) {
      const lower = (createAuthError?.message || '').toLowerCase();
      if (lower.includes('already') || lower.includes('registered') || lower.includes('exists')) {
        return NextResponse.json(
          { error: `Email "${parsed.email}" is already registered in authentication.`, code: 'CONFLICT' },
          { status: 409, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(
        { error: createAuthError?.message || 'Unable to provision authentication account.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const authUserId = createdAuth.user.id;
    const now = new Date();
    const expiresAtDate = parsed.expiresAt ? new Date(parsed.expiresAt) : null;
    const renewalDate =
      expiresAtDate || new Date(`${addCalendarMonths(now, 1)}T12:00:00.000Z`);
    const subStatus = parsed.plan === 'FREE' ? 'TRIAL' : 'ACTIVE';

    try {
      // 2. Create Organization + Subscription + UserProfile in PostgreSQL
      const org = await (db as any).organization.create({
        data: {
          name: orgName,
          email: parsed.email,
          phone: parsed.phone || null,
          city: parsed.city || null,
          state: parsed.state || null,
          licenseNumber: parsed.licenseNumber || null,
          gstin: parsed.gstin || null,
          plan: parsed.plan,
          monthlyPrice: planConfig.priceMonthly,
          subscriptionStatus: subStatus,
          subscriptionExpiresAt: expiresAtDate,
        },
      });

      await (db as any).subscription.create({
        data: {
          organizationId: org.id,
          plan: parsed.plan,
          status: subStatus,
          billingCycle: 'MONTHLY',
          startedAt: now,
          expiresAt: expiresAtDate,
          renewalDate,
          amount: planConfig.priceMonthly,
          currency: 'INR',
        },
      });

      const createdProfile = await (db as any).userProfile.create({
        data: {
          id: authUserId,
          email: parsed.email,
          fullName: parsed.fullName,
          phone: parsed.phone || null,
          role: parsed.role,
          status: parsed.status,
          approvedAt: parsed.status === 'APPROVED' ? now : null,
          approvedById: parsed.status === 'APPROVED' ? admin.id : null,
          organizationId: org.id,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          phone: true,
          createdAt: true,
          organizationId: true,
        },
      });

      await writeAdminAuditLog({
        adminId: admin.id,
        adminEmail: admin.username,
        action: 'CREATE_USER',
        targetType: 'USER',
        targetId: createdProfile.id,
        ipAddress,
        actionDetails: {
          email: createdProfile.email,
          fullName: createdProfile.fullName,
          agencyName: org.name,
          role: createdProfile.role,
          status: createdProfile.status,
          plan: parsed.plan,
        },
      });

      return NextResponse.json(
        {
          success: true,
          message: `Account created for ${createdProfile.email} (${parsed.plan}).`,
          user: createdProfile,
          organization: org,
        },
        { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    } catch (dbErr) {
      // Clean up orphaned Supabase Auth user if Prisma insert failed
      await supabaseAdmin.auth.admin.deleteUser(authUserId).catch(() => {});
      throw dbErr;
    }
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to create user account.');
  }
}
