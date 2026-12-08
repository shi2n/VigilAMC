import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { userListQuerySchema } from '@/lib/superAdminValidation';
import { getPlanConfig, isSubscriptionActive, normalizePlanId } from '@/lib/plans';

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
              },
            },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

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
              counts: u.organization._count,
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
