import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { userIdParamSchema } from '@/lib/superAdminValidation';
import { getPlanConfig, isSubscriptionActive, normalizePlanId } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    await requireSuperAdmin(request);
    const userId = userIdParamSchema.parse(context.params.id);

    const [user, auditLogs] = await Promise.all([
      (db as any).userProfile.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          phone: true,
          employeeId: true,
          assignedRegion: true,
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
              contactPerson: true,
              phone: true,
              email: true,
              address: true,
              city: true,
              state: true,
              gstin: true,
              licenseNumber: true,
              plan: true,
              monthlyPrice: true,
              subscriptionStatus: true,
              subscriptionExpiresAt: true,
              subscriptionNotes: true,
              createdAt: true,
              subscription: true,
              _count: {
                select: {
                  clients: true,
                  buildings: true,
                  equipments: true,
                  inspections: true,
                  workOrders: true,
                  users: true,
                },
              },
            },
          },
        },
      }),
      (db as any).adminAuditLog.findMany({
        where: { targetId: userId },
        orderBy: { timestamp: 'desc' },
        take: 25,
      }),
    ]);

    if (!user) {
      return NextResponse.json(
        { error: 'User not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const sub = user.organization?.subscription || null;
    const canonicalPlan = normalizePlanId(sub?.plan || user.organization?.plan || 'FREE');
    const planConfig = getPlanConfig(canonicalPlan);
    const subCheck = isSubscriptionActive(
      sub ||
        (user.organization
          ? {
              status: user.organization.subscriptionStatus,
              expiresAt: user.organization.subscriptionExpiresAt,
            }
          : null)
    );

    const displayStatus =
      user.status === 'PENDING'
        ? 'PENDING'
        : user.status === 'SUSPENDED' || user.status === 'INACTIVE'
        ? 'SUSPENDED'
        : 'APPROVED';

    return NextResponse.json(
      {
        success: true,
        user: {
          ...user,
          rawStatus: user.status,
          status: displayStatus,
          subscription: {
            id: sub?.id || null,
            plan: canonicalPlan,
            planName: planConfig.name,
            status: sub?.status || user.organization?.subscriptionStatus || 'TRIAL',
            effectiveStatus: subCheck.effectiveStatus,
            isActive: subCheck.active,
            billingCycle: sub?.billingCycle || 'MONTHLY',
            startedAt: sub?.startedAt || null,
            expiresAt: sub?.expiresAt || user.organization?.subscriptionExpiresAt || null,
            renewalDate: sub?.renewalDate || null,
            amount: sub?.amount ?? planConfig.priceMonthly,
            currency: sub?.currency || 'INR',
            customTechnicians: sub?.customTechnicians ?? null,
            customTowers: sub?.customTowers ?? null,
            customAssets: sub?.customAssets ?? null,
            notes: user.organization?.subscriptionNotes || null,
            limits: {
              maxTechnicians: sub?.customTechnicians || planConfig.maxTechnicians,
              maxTowers: sub?.customTowers || planConfig.maxTowers,
              maxAssets: sub?.customAssets || planConfig.maxAssets,
            },
            permissions: planConfig.permissions,
          },
        },
        auditLogs,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load user details.');
  }
}
