import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import { getAgencySubscriptionAndUsage, normalizePlanId } from '@/lib/plans';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const agencyPatchSchema = z.object({
  action: z.enum([
    'UPDATE_INFO',
    'EXTEND_TRIAL',
    'UPDATE_SUBSCRIPTION',
    'SUSPEND',
    'REACTIVATE',
    'SAVE_NOTES',
    'SEND_PASSWORD_RESET',
    'REVOKE_SESSIONS',
  ]),
  name: z.string().trim().min(1).max(200).optional(),
  contactPerson: z.string().trim().max(150).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  address: z.string().trim().max(400).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  gstin: z.string().trim().max(40).nullable().optional(),
  licenseNumber: z.string().trim().max(80).nullable().optional(),
  extendDays: z.number().int().min(1).max(365).optional(),
  customExpiresAt: z.string().datetime().nullable().optional(),
  plan: z.string().optional(),
  billingCycle: z.enum(['MONTHLY', 'ANNUAL']).optional(),
  subscriptionStatus: z.enum(['ACTIVE', 'TRIAL', 'EXPIRED', 'CANCELLED', 'PAST_DUE']).optional(),
  reason: z.string().trim().max(500).optional(),
  notes: z.string().max(4000).nullable().optional(),
});

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    await requireSuperAdmin(request);
    const orgId = context.params.id;

    const org = await (db as any).organization.findUnique({
      where: { id: orgId },
      include: {
        subscription: true,
        users: {
          where: { role: { not: 'SUPER_ADMIN' } },
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            status: true,
            phone: true,
            lastLoginAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!org) {
      return NextResponse.json(
        { error: 'Agency not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const owner = org.users.find((u: any) => u.role === 'ORG_ADMIN') || org.users[0] || null;
    const ownerIds = org.users.map((u: any) => u.id);

    const [
      usageBundle,
      razorpaySub,
      emailReportsThisMonth,
      totalInspections,
      totalReports,
      activityLogs,
      adminAuditLogs,
    ] = await Promise.all([
      getAgencySubscriptionAndUsage(orgId),
      owner?.id
        ? (db as any).razorpaySubscription
            .findUnique({ where: { userId: owner.id } })
            .catch(() => null)
        : Promise.resolve(null),
      (db as any).emailLog.count({
        where: {
          organizationId: orgId,
          kind: 'REPORT',
          sentAt: {
            gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
          },
        },
      }),
      (db as any).inspection.count({ where: { organizationId: orgId } }),
      (db as any).inspectionReport.count({ where: { organizationId: orgId } }),
      (db as any).activityLog.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      (db as any).adminAuditLog.findMany({
        where: {
          OR: [
            { targetId: orgId },
            ...(ownerIds.length > 0 ? [{ targetId: { in: ownerIds } }] : []),
          ],
        },
        orderBy: { timestamp: 'desc' },
        take: 20,
      }),
    ]);

    const expiresAt = org.subscription?.expiresAt || org.subscriptionExpiresAt || null;
    const daysRemaining = expiresAt
      ? Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400_000)
      : null;

    return NextResponse.json(
      {
        success: true,
        agency: {
          id: org.id,
          name: org.name,
          ownerId: owner?.id || null,
          ownerName: owner?.fullName || org.contactPerson || 'Agency Owner',
          email: owner?.email || org.email || '',
          phone: owner?.phone || org.phone || null,
          address: org.address || null,
          city: org.city || null,
          state: org.state || null,
          gstin: org.gstin || null,
          licenseNumber: org.licenseNumber || null,
          logoUrl: org.brandLogoUrl || null,
          registeredAt: org.createdAt,
          lastLoginAt: owner?.lastLoginAt || null,
          accountStatus: owner?.status || 'ACTIVE',
          subscriptionNotes: org.subscriptionNotes || null,
        },
        subscription: {
          plan: normalizePlanId(org.subscription?.plan || org.plan),
          planDisplayName: usageBundle.plan.name,
          status: org.subscription?.status || org.subscriptionStatus || 'INACTIVE',
          billingCycle: org.subscription?.billingCycle || 'MONTHLY',
          amount: Number(org.subscription?.amount || org.monthlyPrice || 0),
          currency: org.subscription?.currency || 'INR',
          startedAt: org.subscription?.startedAt || org.createdAt,
          expiresAt,
          renewalDate: org.subscription?.renewalDate || expiresAt,
          daysRemaining,
          razorpaySubscriptionId: razorpaySub?.subscriptionId || null,
          razorpayCustomerId: razorpaySub?.customerId || null,
        },
        usage: {
          buildingsUsed: Number(usageBundle.usage.towers.used || 0),
          buildingsLimit: Number(usageBundle.usage.towers.maxNumeric || 0),
          equipmentUsed: Number(usageBundle.usage.assets.used || 0),
          equipmentLimit: Number(usageBundle.usage.assets.maxNumeric || 0),
          techniciansUsed: Number(usageBundle.usage.technicians.active || 0),
          techniciansLimit: Number(usageBundle.usage.technicians.maxNumeric || 0),
          emailReportsUsed: emailReportsThisMonth,
          emailReportsLimit: usageBundle.permissions.emailReportsPerMonth,
          clientPortalEnabled: Boolean(org.clientPortalEnabled && usageBundle.permissions.clientPortalIncluded),
          messagingEnabled: Boolean(usageBundle.permissions.messagingIncluded),
          inspectionsCount: totalInspections,
          reportsCount: totalReports,
          storageUsageBytes: null,
        },
        team: org.users,
        activityHistory: [
          ...activityLogs.map((a: any) => ({
            id: `act-${a.id}`,
            source: 'AGENCY',
            action: a.action,
            details: a.details || a.entityType,
            actor: a.userEmail || 'System',
            timestamp: a.createdAt,
          })),
          ...adminAuditLogs.map((a: any) => ({
            id: `adm-${a.id}`,
            source: 'SUPER_ADMIN',
            action: a.action,
            details: a.actionDetails ? JSON.stringify(a.actionDetails) : a.targetType,
            actor: a.adminEmail || 'Super Admin',
            timestamp: a.timestamp,
          })),
        ]
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
          .slice(0, 35),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load agency details.');
  }
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const orgId = context.params.id;
    const body = await request.json().catch(() => null);
    const parsed = agencyPatchSchema.parse(body);

    const org = await (db as any).organization.findUnique({
      where: { id: orgId },
      include: {
        subscription: true,
        users: {
          where: { role: 'ORG_ADMIN' },
          select: { id: true, email: true, status: true },
          take: 1,
        },
      },
    });

    if (!org) {
      return NextResponse.json(
        { error: 'Agency not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const owner = org.users?.[0] || null;
    const clean = (v?: string | null) => (v && v.trim().length > 0 ? v.trim() : null);

    switch (parsed.action) {
      case 'UPDATE_INFO': {
        await (db as any).organization.update({
          where: { id: orgId },
          data: {
            ...(parsed.name ? { name: parsed.name } : {}),
            ...(parsed.contactPerson !== undefined ? { contactPerson: clean(parsed.contactPerson) } : {}),
            ...(parsed.phone !== undefined ? { phone: clean(parsed.phone) } : {}),
            ...(parsed.email !== undefined ? { email: clean(parsed.email) } : {}),
            ...(parsed.address !== undefined ? { address: clean(parsed.address) } : {}),
            ...(parsed.city !== undefined ? { city: clean(parsed.city) } : {}),
            ...(parsed.state !== undefined ? { state: clean(parsed.state) } : {}),
            ...(parsed.gstin !== undefined ? { gstin: clean(parsed.gstin) } : {}),
            ...(parsed.licenseNumber !== undefined ? { licenseNumber: clean(parsed.licenseNumber) } : {}),
          },
        });
        await writeAdminAuditLog({
          adminId: admin.id,
          adminEmail: admin.username,
          action: 'UPDATE_AGENCY_INFO',
          targetType: 'ORGANIZATION',
          targetId: orgId,
          ipAddress,
          actionDetails: { name: parsed.name || org.name },
        });
        return NextResponse.json(
          { success: true, message: 'Agency information updated.' },
          { headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      case 'EXTEND_TRIAL': {
        const currentExp = org.subscription?.expiresAt || org.subscriptionExpiresAt;
        const baseMs =
          currentExp && new Date(currentExp).getTime() > Date.now()
            ? new Date(currentExp).getTime()
            : Date.now();
        const nextExpiry = parsed.customExpiresAt
          ? new Date(parsed.customExpiresAt)
          : new Date(baseMs + (parsed.extendDays || 7) * 86400_000);

        await (db as any).subscription.upsert({
          where: { organizationId: orgId },
          update: {
            status: 'TRIAL',
            expiresAt: nextExpiry,
            renewalDate: nextExpiry,
          },
          create: {
            organizationId: orgId,
            plan: normalizePlanId(org.plan),
            status: 'TRIAL',
            billingCycle: 'MONTHLY',
            amount: 0,
            expiresAt: nextExpiry,
            renewalDate: nextExpiry,
          },
        });
        await (db as any).organization.update({
          where: { id: orgId },
          data: {
            subscriptionStatus: 'TRIAL',
            subscriptionExpiresAt: nextExpiry,
          },
        });
        await writeAdminAuditLog({
          adminId: admin.id,
          adminEmail: admin.username,
          action: 'EXTEND_TRIAL',
          targetType: 'SUBSCRIPTION',
          targetId: orgId,
          ipAddress,
          actionDetails: {
            agencyName: org.name,
            extendDays: parsed.extendDays ?? null,
            newExpiresAt: nextExpiry.toISOString(),
          },
        });
        return NextResponse.json(
          {
            success: true,
            message: 'Trial extended successfully.',
            expiresAt: nextExpiry.toISOString(),
          },
          { headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      case 'SUSPEND':
      case 'REACTIVATE': {
        const isSuspend = parsed.action === 'SUSPEND';
        if (owner) {
          await (db as any).userProfile.update({
            where: { id: owner.id },
            data: {
              status: isSuspend ? 'SUSPENDED' : 'ACTIVE',
              suspendedAt: isSuspend ? new Date() : null,
              suspensionReason: isSuspend ? clean(parsed.reason) : null,
            },
          });
        }
        await writeAdminAuditLog({
          adminId: admin.id,
          adminEmail: admin.username,
          action: isSuspend ? 'SUSPEND_AGENCY' : 'REACTIVATE_AGENCY',
          targetType: 'ORGANIZATION',
          targetId: orgId,
          ipAddress,
          actionDetails: { agencyName: org.name, reason: clean(parsed.reason) },
        });
        return NextResponse.json(
          {
            success: true,
            message: isSuspend ? 'Agency account suspended.' : 'Agency account reactivated.',
          },
          { headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      case 'SAVE_NOTES': {
        await (db as any).organization.update({
          where: { id: orgId },
          data: { subscriptionNotes: clean(parsed.notes) },
        });
        await writeAdminAuditLog({
          adminId: admin.id,
          adminEmail: admin.username,
          action: 'UPDATE_FOUNDER_NOTES',
          targetType: 'ORGANIZATION',
          targetId: orgId,
          ipAddress,
          actionDetails: { agencyName: org.name },
        });
        return NextResponse.json(
          { success: true, message: 'Founder notes saved.' },
          { headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      case 'SEND_PASSWORD_RESET': {
        if (!owner?.email) {
          return NextResponse.json(
            { error: 'Agency owner has no registered email address.' },
            { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
          );
        }
        const supabaseAdmin = getSupabaseAdmin();
        const { error } = await supabaseAdmin.auth.resetPasswordForEmail(owner.email, {
          redirectTo: `${process.env.NEXT_PUBLIC_APP_URL || 'https://www.vigilamc.com'}/auth/callback`,
        });
        if (error) {
          return NextResponse.json(
            { error: `Could not trigger password reset: ${error.message}` },
            { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
          );
        }
        await writeAdminAuditLog({
          adminId: admin.id,
          adminEmail: admin.username,
          action: 'TRIGGER_PASSWORD_RESET',
          targetType: 'USER',
          targetId: owner.id,
          ipAddress,
          actionDetails: { agencyName: org.name, targetEmail: owner.email },
        });
        return NextResponse.json(
          { success: true, message: `Password reset email sent to ${owner.email}.` },
          { headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      case 'REVOKE_SESSIONS': {
        if (!owner?.id) {
          return NextResponse.json(
            { error: 'Agency owner account not found.' },
            { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
          );
        }
        const supabaseAdmin = getSupabaseAdmin();
        const { error } = await supabaseAdmin.auth.admin.signOut(owner.id, 'global');
        if (error) {
          return NextResponse.json(
            { error: `Could not revoke sessions: ${error.message}` },
            { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
          );
        }
        await writeAdminAuditLog({
          adminId: admin.id,
          adminEmail: admin.username,
          action: 'REVOKE_AGENCY_SESSIONS',
          targetType: 'USER',
          targetId: owner.id,
          ipAddress,
          actionDetails: { agencyName: org.name },
        });
        return NextResponse.json(
          { success: true, message: 'Active sessions revoked.' },
          { headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      default:
        return NextResponse.json(
          { error: 'Unsupported action.' },
          { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
    }
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update agency.');
  }
}
