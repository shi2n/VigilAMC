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
              clientPortalEnabled: true,
              publicVerificationEnabled: true,
              jurisdictionV2Enabled: true,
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
                  portalUsers: true,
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

    let orgUsers: any[] = [];
    let portalUsers: any[] = [];
    let clients: any[] = [];

    if (user.organizationId) {
      const [fetchedUsers, fetchedPortalUsers, fetchedClients] = await Promise.all([
        (db as any).userProfile
          .findMany({
            where: {
              organizationId: user.organizationId,
              role: { not: 'SUPER_ADMIN' },
            },
            select: {
              id: true,
              email: true,
              fullName: true,
              role: true,
              status: true,
              phone: true,
              employeeId: true,
              assignedRegion: true,
              lastLoginAt: true,
              createdAt: true,
              _count: {
                select: {
                  inspections: true,
                  assignedJobs: true,
                  assignedBuildings: true,
                },
              },
            },
            orderBy: [{ createdAt: 'desc' }],
          })
          .catch(() => []),
        (db as any).portalUser
          .findMany({
            where: { organizationId: user.organizationId },
            select: {
              id: true,
              name: true,
              email: true,
              lastLoginAt: true,
              revokedAt: true,
              createdAt: true,
              client: {
                select: {
                  id: true,
                  name: true,
                  contactPerson: true,
                  phone: true,
                },
              },
              _count: {
                select: {
                  reportAcks: true,
                },
              },
            },
            orderBy: [{ createdAt: 'desc' }],
          })
          .catch(() => []),
        (db as any).client
          .findMany({
            where: { organizationId: user.organizationId },
            select: {
              id: true,
              name: true,
              contactPerson: true,
              phone: true,
              email: true,
              createdAt: true,
              _count: {
                select: {
                  buildings: true,
                  portalUsers: true,
                },
              },
            },
            orderBy: [{ createdAt: 'desc' }],
          })
          .catch(() => []),
      ]);

      orgUsers = fetchedUsers;
      portalUsers = fetchedPortalUsers;
      clients = fetchedClients;
    }

    const normalizeMemberStatus = (raw?: string | null): 'PENDING' | 'APPROVED' | 'SUSPENDED' => {
      const s = String(raw || 'PENDING').toUpperCase();
      if (s === 'PENDING') return 'PENDING';
      if (s === 'SUSPENDED' || s === 'INACTIVE') return 'SUSPENDED';
      return 'APPROVED';
    };

    const technicians = orgUsers
      .filter((m: any) => m.role === 'TECHNICIAN')
      .map((m: any) => ({
        id: m.id,
        fullName: m.fullName || '',
        email: m.email,
        phone: m.phone || null,
        employeeId: m.employeeId || null,
        assignedRegion: m.assignedRegion || null,
        status: normalizeMemberStatus(m.status),
        lastLoginAt: m.lastLoginAt,
        createdAt: m.createdAt,
        inspectionsCount: m._count?.inspections ?? 0,
        jobsCount: m._count?.assignedJobs ?? 0,
        buildingsCount: m._count?.assignedBuildings ?? 0,
      }));

    const portalRoleUsers = orgUsers
      .filter((m: any) => m.role === 'CLIENT')
      .map((m: any) => ({
        id: m.id,
        fullName: m.fullName || '',
        email: m.email,
        phone: m.phone || null,
        status: normalizeMemberStatus(m.status),
        lastLoginAt: m.lastLoginAt,
        createdAt: m.createdAt,
      }));

    const teamMembers = orgUsers
      .filter((m: any) => m.role !== 'TECHNICIAN' && m.role !== 'CLIENT')
      .map((m: any) => ({
        id: m.id,
        fullName: m.fullName || '',
        email: m.email,
        role: m.role,
        phone: m.phone || null,
        status: normalizeMemberStatus(m.status),
        lastLoginAt: m.lastLoginAt,
        createdAt: m.createdAt,
      }));

    const formattedPortalUsers = portalUsers.map((p: any) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      lastLoginAt: p.lastLoginAt,
      revokedAt: p.revokedAt,
      createdAt: p.createdAt,
      clientName: p.client?.name || null,
      clientContact: p.client?.contactPerson || null,
      clientPhone: p.client?.phone || null,
      reportAcksCount: p._count?.reportAcks ?? 0,
    }));

    const formattedClients = clients.map((c: any) => ({
      id: c.id,
      name: c.name,
      contactPerson: c.contactPerson,
      phone: c.phone,
      email: c.email || null,
      createdAt: c.createdAt,
      buildingsCount: c._count?.buildings ?? 0,
      portalUsersCount: c._count?.portalUsers ?? 0,
    }));

    return NextResponse.json(
      {
        success: true,
        user: {
          ...user,
          organization: user.organization
            ? {
                ...user.organization,
                clientPortalEnabled: Boolean(user.organization.clientPortalEnabled),
                publicVerificationEnabled: Boolean(user.organization.publicVerificationEnabled),
                jurisdictionV2Enabled: Boolean(user.organization.jurisdictionV2Enabled),
                counts: {
                  ...user.organization._count,
                  technicians: technicians.length,
                },
              }
            : null,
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
        agencyDetails: {
          technicians,
          portalUsers: formattedPortalUsers,
          portalRoleUsers,
          teamMembers,
          clients: formattedClients,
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
