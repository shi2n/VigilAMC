import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { getAdminRoleAndPermissions } from '@/lib/salesCrmDb';
import { normalizePlanId, PLAN_CONFIGS } from '@/lib/plans';
import { SUBSCRIPTION_PLANS } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

function normalizedMonthlyRate(plan: string, billingCycle: string, amount: number): number {
  if (amount <= 0) return 0;
  const cycle = billingCycle.toUpperCase();
  const cfg = PLAN_CONFIGS[normalizePlanId(plan)];
  if ((cycle === 'ANNUAL' || cycle === 'YEARLY') && cfg && cfg.priceMonthly > 0 && amount > cfg.priceMonthly * 3) {
    return Math.round(amount / 12);
  }
  return amount;
}

async function fetchRazorpayPaymentsSafe(): Promise<{
  connected: boolean;
  payments: any[];
  error?: string;
}> {
  const keyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return {
      connected: false,
      payments: [],
      error: 'Razorpay API keys not configured on server.',
    };
  }
  try {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const res = await fetch('https://api.razorpay.com/v1/payments?count=50', {
      headers: { Authorization: `Basic ${auth}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        connected: false,
        payments: [],
        error: `Razorpay returned HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    return {
      connected: true,
      payments: items.map((p: any) => ({
        id: p.id,
        amount: Math.round(Number(p.amount || 0) / 100),
        currency: p.currency || 'INR',
        status: String(p.status || 'unknown').toUpperCase(),
        method: p.method || null,
        email: p.email || null,
        contact: p.contact || null,
        orderId: p.order_id || null,
        invoiceId: p.invoice_id || null,
        description: p.description || null,
        errorDescription: p.error_description || null,
        refundStatus: p.refund_status || null,
        amountRefunded: Math.round(Number(p.amount_refunded || 0) / 100),
        createdAt: p.created_at ? new Date(p.created_at * 1000).toISOString() : null,
      })),
    };
  } catch (err: any) {
    return {
      connected: false,
      payments: [],
      error: err?.message || 'Razorpay lookup failed.',
    };
  }
}

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    const rolePerm = await getAdminRoleAndPermissions(admin.id);
    if (!rolePerm.permissions.canViewRevenue) {
      return NextResponse.json(
        { error: 'Revenue & Razorpay access is restricted by Founder permissions.', code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const [subscriptions, razorpaySubs, razorpayLive] = await Promise.all([
      (db as any).subscription.findMany({
        include: {
          organization: {
            select: { id: true, name: true, city: true, email: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      (db as any).razorpaySubscription.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      fetchRazorpayPaymentsSafe(),
    ]);

    const nowMs = Date.now();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
    const yearStart = new Date(todayStart.getFullYear(), 0, 1);
    const next30DaysMs = nowMs + 30 * 86400_000;

    let mrr = 0;
    let activePaidCount = 0;
    let monthlySubscribers = 0;
    let annualSubscribers = 0;
    let upcomingExpected30d = 0;
    let renewalCount30d = 0;

    const revenueByPlan: Record<string, { plan: string; name: string; count: number; mrr: number }> = {
      BASIC: { plan: 'BASIC', name: 'Basic', count: 0, mrr: 0 },
      PRO: { plan: 'PRO', name: 'Pro', count: 0, mrr: 0 },
      ADVANCED: { plan: 'ADVANCED', name: 'Max', count: 0, mrr: 0 },
      ENTERPRISE: { plan: 'ENTERPRISE', name: 'Enterprise', count: 0, mrr: 0 },
    };

    for (const sub of subscriptions) {
      const statusUpper = String(sub.status || '').toUpperCase();
      const planId = normalizePlanId(sub.plan);
      const expMs = sub.expiresAt ? new Date(sub.expiresAt).getTime() : null;
      const renMs = sub.renewalDate ? new Date(sub.renewalDate).getTime() : null;
      const isLive = statusUpper === 'ACTIVE' && (!expMs || expMs >= nowMs);
      const monthly = normalizedMonthlyRate(planId, sub.billingCycle || 'MONTHLY', Number(sub.amount || 0));

      if (isLive && monthly > 0) {
        activePaidCount += 1;
        mrr += monthly;
        const cycle = String(sub.billingCycle || 'MONTHLY').toUpperCase();
        if (cycle === 'ANNUAL' || cycle === 'YEARLY') annualSubscribers += 1;
        else monthlySubscribers += 1;

        if (revenueByPlan[planId]) {
          revenueByPlan[planId].count += 1;
          revenueByPlan[planId].mrr += monthly;
        }

        const nextRenewal = renMs || expMs;
        if (nextRenewal && nextRenewal >= nowMs && nextRenewal <= next30DaysMs) {
          renewalCount30d += 1;
          upcomingExpected30d += Number(sub.amount || monthly);
        }
      }
    }

    const arr = mrr * 12;
    const arpu = activePaidCount > 0 ? Math.round(mrr / activePaidCount) : 0;

    // Aggregate Razorpay collected transactions if connected
    let totalCollected: number | null = null;
    let todayCollected: number | null = null;
    let monthCollected: number | null = null;
    let yearCollected: number | null = null;
    let successfulPaymentsCount: number | null = null;
    let failedPaymentsCount: number | null = null;
    let refundedAmount: number | null = null;

    if (razorpayLive.connected) {
      totalCollected = 0;
      todayCollected = 0;
      monthCollected = 0;
      yearCollected = 0;
      successfulPaymentsCount = 0;
      failedPaymentsCount = 0;
      refundedAmount = 0;

      for (const p of razorpayLive.payments) {
        const ts = p.createdAt ? new Date(p.createdAt).getTime() : 0;
        if (p.status === 'CAPTURED' || p.status === 'AUTHORIZED') {
          successfulPaymentsCount += 1;
          totalCollected += p.amount;
          if (ts >= todayStart.getTime()) todayCollected += p.amount;
          if (ts >= monthStart.getTime()) monthCollected += p.amount;
          if (ts >= yearStart.getTime()) yearCollected += p.amount;
        } else if (p.status === 'FAILED') {
          failedPaymentsCount += 1;
        }
        refundedAmount += p.amountRefunded || 0;
      }
    }

    return NextResponse.json(
      {
        success: true,
        currency: 'INR',
        catalogPlans: SUBSCRIPTION_PLANS.map((p) => ({
          id: p.id,
          name: p.name,
          monthlyPrice: p.monthlyPrice,
          yearlyTotalPrice: p.yearlyTotalPrice,
          yearlyMonthlyRate: p.yearlyMonthlyRate,
        })),
        summary: {
          mrr,
          arr,
          arpu,
          activePaidCount,
          monthlySubscribers,
          annualSubscribers,
          upcomingExpected30d,
          renewalCount30d,
          totalCollected,
          todayCollected,
          monthCollected,
          yearCollected,
          successfulPaymentsCount,
          failedPaymentsCount,
          refundedAmount,
        },
        revenueByPlan: Object.values(revenueByPlan),
        razorpay: {
          connected: razorpayLive.connected,
          error: razorpayLive.error || null,
          activeRazorpaySubscriptions: razorpaySubs.length,
        },
        transactions: razorpayLive.payments,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load revenue analytics.');
  }
}
