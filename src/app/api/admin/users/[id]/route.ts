import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { userIdParamSchema } from '@/lib/superAdminValidation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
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

export async function DELETE(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const targetUserId = userIdParamSchema.parse(context.params.id);

    if (targetUserId === admin.id) {
      return NextResponse.json(
        { error: 'Self-protection active: You cannot delete your own Super Admin account.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const target = await (db as any).userProfile.findUnique({
      where: { id: targetUserId },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            _count: {
              select: {
                users: true,
                buildings: true,
                equipments: true,
                inspections: true,
              },
            },
          },
        },
      },
    });

    if (!target) {
      return NextResponse.json(
        { error: 'User not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (target.role === 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Protected account cannot be deleted here.' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // 1. Delete UserProfile from PostgreSQL
    await (db as any).userProfile.delete({
      where: { id: targetUserId },
    });

    // Clean up empty organization if this user was the sole member with zero operational records
    if (
      target.organization &&
      target.organization._count.users <= 1 &&
      target.organization._count.buildings === 0 &&
      target.organization._count.equipments === 0 &&
      target.organization._count.inspections === 0
    ) {
      await (db as any).organization
        .delete({ where: { id: target.organization.id } })
        .catch(() => {});
    }

    // 2. Remove from Supabase Auth so credentials can no longer sign in
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { error: authDelErr } = await supabaseAdmin.auth.admin.deleteUser(targetUserId);
      if (authDelErr && !authDelErr.message?.toLowerCase().includes('not found')) {
        console.warn('[SuperAdmin Delete User] Supabase Auth cleanup warning:', authDelErr.message);
      }
    } catch (authErr) {
      console.warn('[SuperAdmin Delete User] Supabase Auth delete exception:', authErr);
    }

    // 3. Record immutable audit log
    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'DELETE_USER',
      targetType: 'USER',
      targetId: targetUserId,
      ipAddress,
      actionDetails: {
        deletedEmail: target.email,
        deletedName: target.fullName,
        deletedRole: target.role,
        organizationName: target.organization?.name || null,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Account "${target.email}" has been permanently removed.`,
        deletedId: targetUserId,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to remove user account.');
  }
}
