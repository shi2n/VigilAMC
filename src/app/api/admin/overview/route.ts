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

    const [
      totalUsers,
      pendingApprovals,
      approvedUsers,
      suspendedUsers,
      subscriptions,
      coupons,
      recentAuditLogs,
    ] = await Promise.all([
      (db as any).userProfile.count(),
      (db as any).userProfile.count({ where: { status: 'PENDING' } }),
      (db as any).userProfile.count({ where: { status: { in: ['APPROVED', 'ACTIVE'] } } }),
      (db as any).userProfile.count({ where: { status: { in: ['SUSPENDED', 'INACTIVE'] } } }),
      (db as any).subscription.findMany({
        select: { plan: true, status: true, expiresAt: true },
      }),
      (db as any).coupon.findMany({
        select: { isActive: true, timesUsed: true, expiresAt: true },
      }),
      (db as any).adminAuditLog.findMany({
        orderBy: { timestamp: 'desc' },
        take: 10,
      }),
    ]);

    const now = Date.now();
    const planBreakdown: Record<string, number> = {
      FREE: 0,
      BASIC: 0,
      PRO: 0,
      ADVANCED: 0,
      ENTERPRISE: 0,
    };

    let activeSubscriptions = 0;
    for (const sub of subscriptions) {
      const normalized = normalizePlanId(sub.plan);
      planBreakdown[normalized] = (planBreakdown[normalized] || 0) + 1;
      const expired =
        sub.expiresAt && new Date(sub.expiresAt).getTime() < now;
      if ((sub.status === 'ACTIVE' || sub.status === 'TRIAL') && !expired) {
        activeSubscriptions += 1;
      }
    }

    let activeCoupons = 0;
    let totalCouponRedemptions = 0;
    for (const c of coupons) {
      totalCouponRedemptions += Number(c.timesUsed || 0);
      const expired = c.expiresAt && new Date(c.expiresAt).getTime() <= now;
      if (c.isActive && !expired) {
        activeCoupons += 1;
      }
    }

    return NextResponse.json(
      {
        success: true,
        admin,
        metrics: {
          totalUsers,
          pendingApprovals,
          approvedUsers,
          suspendedUsers,
          activeSubscriptions,
          totalSubscriptions: subscriptions.length,
          activeCoupons,
          totalCoupons: coupons.length,
          totalCouponRedemptions,
        },
        planBreakdown,
        recentAuditLogs,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load Super Admin overview.');
  }
}
