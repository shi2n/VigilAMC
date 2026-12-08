import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  userIdParamSchema,
  updateUserSubscriptionSchema,
} from '@/lib/superAdminValidation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import { getPlanConfig, isSubscriptionActive, normalizePlanId } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const targetUserId = userIdParamSchema.parse(context.params.id);

    const body = await request.json().catch(() => null);
    const parsed = updateUserSubscriptionSchema.parse(body);

    const targetUser = await (db as any).userProfile.findUnique({
      where: { id: targetUserId },
      include: {
        organization: {
          include: {
            subscription: true,
          },
        },
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: 'Target user not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    let organizationId: string = targetUser.organizationId;
    if (!organizationId) {
      const org = await (db as any).organization.create({
        data: {
          name: `${targetUser.fullName || targetUser.email.split('@')[0]} Agency`,
          email: targetUser.email,
          phone: targetUser.phone || null,
          plan: parsed.plan,
          subscriptionStatus: parsed.status,
        },
      });
      organizationId = org.id;
      await (db as any).userProfile.update({
        where: { id: targetUserId },
        data: { organizationId },
      });
    }

    const previousSub = targetUser.organization?.subscription || null;
    const planConfig = getPlanConfig(parsed.plan);
    const calculatedAmount =
      parsed.amount !== undefined
        ? parsed.amount
        : parsed.billingCycle === 'ANNUAL'
        ? planConfig.priceAnnualMonthly
        : planConfig.priceMonthly;

    const parsedExpiresAt =
      parsed.expiresAt === undefined
        ? previousSub?.expiresAt ?? null
        : parsed.expiresAt === null
        ? null
        : new Date(parsed.expiresAt);

    const now = new Date();
    const renewalDate =
      parsedExpiresAt ||
      new Date(
        now.getTime() +
          (parsed.billingCycle === 'ANNUAL' ? 365 : 30) * 24 * 60 * 60 * 1000
      );

    const subUpdateData: Record<string, any> = {
      plan: parsed.plan,
      status: parsed.status,
      billingCycle: parsed.billingCycle,
      amount: calculatedAmount,
      expiresAt: parsedExpiresAt,
      renewalDate,
    };

    if (parsed.customTechnicians !== undefined) {
      subUpdateData.customTechnicians = parsed.customTechnicians;
    }
    if (parsed.customTowers !== undefined) {
      subUpdateData.customTowers = parsed.customTowers;
    }
    if (parsed.customAssets !== undefined) {
      subUpdateData.customAssets = parsed.customAssets;
    }

    const updatedSubscription = await (db as any).subscription.upsert({
      where: { organizationId },
      update: subUpdateData,
      create: {
        organizationId,
        plan: parsed.plan,
        status: parsed.status,
        billingCycle: parsed.billingCycle,
        startedAt: now,
        expiresAt: parsedExpiresAt,
        renewalDate,
        amount: calculatedAmount,
        currency: 'INR',
        customTechnicians: parsed.customTechnicians ?? null,
        customTowers: parsed.customTowers ?? null,
        customAssets: parsed.customAssets ?? null,
      },
    });

    // Keep Organization mirror columns synchronized immediately
    const orgSyncData: Record<string, any> = {
      plan: parsed.plan,
      monthlyPrice: calculatedAmount,
      subscriptionStatus: parsed.status,
      subscriptionExpiresAt: parsedExpiresAt,
    };
    if (parsed.notes !== undefined) {
      orgSyncData.subscriptionNotes = parsed.notes;
    }

    await (db as any).organization.update({
      where: { id: organizationId },
      data: orgSyncData,
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'CHANGE_SUBSCRIPTION',
      targetType: 'SUBSCRIPTION',
      targetId: targetUserId,
      ipAddress,
      actionDetails: {
        targetEmail: targetUser.email,
        organizationId,
        previousPlan: previousSub ? normalizePlanId(previousSub.plan) : null,
        newPlan: parsed.plan,
        previousStatus: previousSub?.status || null,
        newStatus: parsed.status,
        billingCycle: parsed.billingCycle,
        previousExpiresAt: previousSub?.expiresAt || null,
        newExpiresAt: parsedExpiresAt,
        amount: calculatedAmount,
        notes: parsed.notes ?? null,
      },
    });

    const subCheck = isSubscriptionActive(updatedSubscription);

    return NextResponse.json(
      {
        success: true,
        message: `Subscription for ${targetUser.email} updated to ${planConfig.name} (${parsed.status}).`,
        subscription: {
          ...updatedSubscription,
          planName: planConfig.name,
          effectiveStatus: subCheck.effectiveStatus,
          isActive: subCheck.active,
          permissions: subCheck.active
            ? planConfig.permissions
            : {
                messagingIncluded: false,
                clientPortalIncluded: false,
                emailReportsPerMonth: 0,
                whatsappReportsPerMonth: 0,
                bulkExcelImport: false,
                customBranding: false,
              },
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update subscription.');
  }
}
