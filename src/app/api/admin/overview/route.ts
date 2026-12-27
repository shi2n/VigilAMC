import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { normalizePlanId } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);

    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      pendingApprovals,
      unpaidSignups,
      approvedUsers,
      suspendedUsers,
      activeTechnicians,
      totalAgencies,
      subscriptions,
      coupons,
      recentAuditLogs,
      adminEvents24h,
      syncTotal24h,
      syncSynced24h,
      syncFailedCount,
      syncPendingCount,
      totalContactsCount,
      newContactsCount,
    ] = await Promise.all([
      (db as any).userProfile.count({ where: { role: { not: 'SUPER_ADMIN' } } }),
      (db as any).userProfile.count({ where: { status: 'PENDING', role: { not: 'SUPER_ADMIN' } } }),
      (db as any).organization.count({
        where: {
          OR: [
            { subscription: { status: 'INACTIVE' } },
            { subscription: null, subscriptionStatus: 'INACTIVE' },
          ],
        },
      }),
      (db as any).userProfile.count({ where: { status: { in: ['APPROVED', 'ACTIVE'] }, role: { not: 'SUPER_ADMIN' } } }),
      (db as any).userProfile.count({ where: { status: { in: ['SUSPENDED', 'INACTIVE'] }, role: { not: 'SUPER_ADMIN' } } }),
      (db as any).userProfile.count({
        where: { role: 'TECHNICIAN', status: { in: ['APPROVED', 'ACTIVE'] } },
      }),
      (db as any).organization.count(),
      (db as any).subscription.findMany({
        select: {
          plan: true,
          status: true,
          billingCycle: true,
          amount: true,
          expiresAt: true,
          renewalDate: true,
        },
      }),
      (db as any).coupon.findMany({
        select: { isActive: true, timesUsed: true, expiresAt: true },
      }),
      (db as any).adminAuditLog.findMany({
        orderBy: { timestamp: 'desc' },
        take: 10,
      }),
      (db as any).adminAuditLog.count({
        where: { timestamp: { gte: twentyFourHoursAgo } },
      }),
      (db as any).syncQueue.count({
        where: { createdAt: { gte: twentyFourHoursAgo } },
      }),
      (db as any).syncQueue.count({
        where: { createdAt: { gte: twentyFourHoursAgo }, status: 'SYNCED' },
      }),
      (db as any).syncQueue.count({
        where: { status: 'FAILED' },
      }),
      (db as any).syncQueue.count({
        where: { status: 'PENDING' },
      }),
      (db as any).enquiry.count(),
      (db as any).enquiry.count({ where: { status: 'NEW' } }),
    ]);

    const nowMs = now.getTime();
    const sevenDaysMs = sevenDaysFromNow.getTime();
    const planBreakdown: Record<string, number> = {
      FREE: 0,
      BASIC: 0,
      PRO: 0,
      ADVANCED: 0,
      ENTERPRISE: 0,
    };
    const planMrr: Record<string, number> = {
      FREE: 0,
      BASIC: 0,
      PRO: 0,
      ADVANCED: 0,
      ENTERPRISE: 0,
    };

    let activeSubscriptions = 0;
    let paidSubscriptions = 0;
    let trialSubscriptions = 0;
    let lapsedSubscriptions = 0;
    let expiringSoonCount = 0;
    let monthlyMrr = 0;

    for (const sub of subscriptions) {
      const normalized = normalizePlanId(sub.plan);
      planBreakdown[normalized] = (planBreakdown[normalized] || 0) + 1;

      const statusUpper = String(sub.status || '').toUpperCase();
      const expMs = sub.expiresAt ? new Date(sub.expiresAt).getTime() : null;
      const renMs = sub.renewalDate ? new Date(sub.renewalDate).getTime() : null;
      const expired = Boolean(expMs && expMs < nowMs);
      const isLive = (statusUpper === 'ACTIVE' || statusUpper === 'TRIAL') && !expired;

      if (isLive) {
        activeSubscriptions += 1;
        const amt = Number(sub.amount || 0);
        if (statusUpper === 'TRIAL' || normalized === 'FREE' || amt === 0) {
          trialSubscriptions += 1;
        } else {
          paidSubscriptions += 1;
          monthlyMrr += amt;
          planMrr[normalized] = (planMrr[normalized] || 0) + amt;
        }
        const soonTs = expMs || renMs;
        if (soonTs && soonTs >= nowMs && soonTs <= sevenDaysMs) {
          expiringSoonCount += 1;
        }
      } else if (
        expired ||
        statusUpper === 'HALTED' ||
        statusUpper === 'CANCELLED' ||
        statusUpper === 'EXPIRED' ||
        statusUpper === 'PAST_DUE'
      ) {
        lapsedSubscriptions += 1;
      }
    }

    let activeCoupons = 0;
    let pausedCoupons = 0;
    let totalCouponRedemptions = 0;
    for (const c of coupons) {
      totalCouponRedemptions += Number(c.timesUsed || 0);
      const expired = c.expiresAt && new Date(c.expiresAt).getTime() <= nowMs;
      if (c.isActive && !expired) {
        activeCoupons += 1;
      } else {
        pausedCoupons += 1;
      }
    }

    const syncRatePct =
      syncTotal24h > 0
        ? Math.round((syncSynced24h / syncTotal24h) * 1000) / 10
        : syncFailedCount > 0
        ? 0
        : 100;

    return NextResponse.json(
      {
        success: true,
        admin,
        metrics: {
          totalUsers,
          totalAgencies,
          pendingApprovals,
          unpaidSignups,
          lapsedSubscriptions,
          approvedUsers,
          suspendedUsers,
          activeTechnicians,
          activeSubscriptions,
          paidSubscriptions,
          trialSubscriptions,
          expiringSoonCount,
          monthlyMrr,
          totalSubscriptions: subscriptions.length,
          activeCoupons,
          pausedCoupons,
          totalCoupons: coupons.length,
          totalCouponRedemptions,
          adminEvents24h,
          totalContactsCount,
          newContactsCount,
          syncHealth: {
            total24h: syncTotal24h,
            synced24h: syncSynced24h,
            failedCount: syncFailedCount,
            pendingCount: syncPendingCount,
            syncRatePct,
          },
        },
        planBreakdown,
        planMrr,
        recentAuditLogs,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load Super Admin overview.');
  }
}
