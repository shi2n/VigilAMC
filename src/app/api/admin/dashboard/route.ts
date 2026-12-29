import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { normalizePlanId, PLAN_CONFIGS } from '@/lib/plans';

export const dynamic = 'force-dynamic';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

type DateRangeKey =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

function startOfIstDay(date: Date): Date {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const startIst = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 0, 0, 0, 0);
  return new Date(startIst - IST_OFFSET_MS);
}

function endOfIstDay(date: Date): Date {
  const start = startOfIstDay(date);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
}

function resolveDateWindow(
  range: string,
  fromParam?: string | null,
  toParam?: string | null
): { rangeKey: DateRangeKey; start: Date; end: Date; prevStart: Date; prevEnd: Date } {
  const now = new Date();
  const todayStart = startOfIstDay(now);
  const todayEnd = endOfIstDay(now);
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);

  let rangeKey: DateRangeKey = '30d';
  let start = new Date(todayStart.getTime() - 29 * 86400_000);
  let end = todayEnd;

  switch (range) {
    case 'today':
      rangeKey = 'today';
      start = todayStart;
      end = todayEnd;
      break;
    case 'yesterday': {
      rangeKey = 'yesterday';
      const y = new Date(todayStart.getTime() - 86400_000);
      start = y;
      end = new Date(todayStart.getTime() - 1);
      break;
    }
    case '7d':
      rangeKey = '7d';
      start = new Date(todayStart.getTime() - 6 * 86400_000);
      end = todayEnd;
      break;
    case '30d':
      rangeKey = '30d';
      start = new Date(todayStart.getTime() - 29 * 86400_000);
      end = todayEnd;
      break;
    case '90d':
      rangeKey = '90d';
      start = new Date(todayStart.getTime() - 89 * 86400_000);
      end = todayEnd;
      break;
    case 'this_month': {
      rangeKey = 'this_month';
      const mStart = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), 1, 0, 0, 0, 0);
      start = new Date(mStart - IST_OFFSET_MS);
      end = todayEnd;
      break;
    }
    case 'last_month': {
      rangeKey = 'last_month';
      const mStart = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth() - 1, 1, 0, 0, 0, 0);
      const mEnd = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), 1, 0, 0, 0, 0) - 1;
      start = new Date(mStart - IST_OFFSET_MS);
      end = new Date(mEnd - IST_OFFSET_MS);
      break;
    }
    case 'this_year': {
      rangeKey = 'this_year';
      const yStart = Date.UTC(istNow.getUTCFullYear(), 0, 1, 0, 0, 0, 0);
      start = new Date(yStart - IST_OFFSET_MS);
      end = todayEnd;
      break;
    }
    case 'custom': {
      rangeKey = 'custom';
      const parsedFrom = fromParam ? new Date(fromParam) : null;
      const parsedTo = toParam ? new Date(toParam) : null;
      if (parsedFrom && !Number.isNaN(parsedFrom.getTime())) {
        start = startOfIstDay(parsedFrom);
      }
      if (parsedTo && !Number.isNaN(parsedTo.getTime())) {
        end = endOfIstDay(parsedTo);
      }
      if (start > end) {
        const tmp = start;
        start = end;
        end = tmp;
      }
      break;
    }
    default:
      rangeKey = '30d';
  }

  const durationMs = Math.max(86400_000, end.getTime() - start.getTime() + 1);
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs + 1);

  return { rangeKey, start, end, prevStart, prevEnd };
}

function normalizedMonthlyAmount(sub: {
  plan?: string | null;
  billingCycle?: string | null;
  amount?: number | null;
}): number {
  const amt = Number(sub.amount || 0);
  if (amt <= 0) return 0;
  const cycle = String(sub.billingCycle || 'MONTHLY').toUpperCase();
  const plan = normalizePlanId(sub.plan);
  const cfg = PLAN_CONFIGS[plan];
  // If annual stored as full yearly total (e.g. 14400 / 26400 / 45588), normalize to monthly
  if (cycle === 'ANNUAL' || cycle === 'YEARLY') {
    if (cfg && cfg.priceMonthly > 0 && amt > cfg.priceMonthly * 3) {
      return Math.round(amt / 12);
    }
    return amt;
  }
  return amt;
}

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    const { searchParams } = new URL(request.url);
    const rangeParam = (searchParams.get('range') || '30d').toLowerCase();
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');

    const window = resolveDateWindow(rangeParam, fromParam, toParam);
    const now = new Date();
    const nowMs = now.getTime();
    const todayStart = startOfIstDay(now);
    const istNow = new Date(nowMs + IST_OFFSET_MS);
    const monthStart = new Date(
      Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), 1, 0, 0, 0, 0) - IST_OFFSET_MS
    );
    const sevenDaysAhead = new Date(nowMs + 7 * 86400_000);
    const thirtyDaysAgo = new Date(nowMs - 30 * 86400_000);

    const [
      organizations,
      subscriptions,
      activeTechnicians,
      totalClients,
      totalBuildings,
      totalEquipment,
      inspectionsInRange,
      totalInspections,
      reportsInRange,
      totalReports,
      activeUsers30d,
      newDemosCount,
      openFeedbackCount,
      syncFailedCount,
      recentAuditLogs,
      recentOrgs,
      recentEnquiries,
    ] = await Promise.all([
      (db as any).organization.findMany({
        select: {
          id: true,
          name: true,
          city: true,
          state: true,
          plan: true,
          subscriptionStatus: true,
          subscriptionExpiresAt: true,
          createdAt: true,
          _count: {
            select: { buildings: true, equipments: true, users: true },
          },
          users: {
            where: { role: 'ORG_ADMIN' },
            select: { lastLoginAt: true },
            take: 1,
          },
        },
      }),
      (db as any).subscription.findMany({
        select: {
          id: true,
          organizationId: true,
          plan: true,
          status: true,
          billingCycle: true,
          amount: true,
          startedAt: true,
          expiresAt: true,
          renewalDate: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      (db as any).userProfile.count({
        where: { role: 'TECHNICIAN', status: { in: ['APPROVED', 'ACTIVE'] } },
      }),
      (db as any).client.count(),
      (db as any).building.count(),
      (db as any).equipment.count(),
      (db as any).inspection.count({
        where: { date: { gte: window.start, lte: window.end } },
      }),
      (db as any).inspection.count(),
      (db as any).inspectionReport.count({
        where: { generatedAt: { gte: window.start, lte: window.end } },
      }),
      (db as any).inspectionReport.count(),
      (db as any).userProfile.count({
        where: {
          role: { not: 'SUPER_ADMIN' },
          lastLoginAt: { gte: thirtyDaysAgo },
        },
      }),
      (db as any).enquiry.count({ where: { status: 'NEW' } }),
      (db as any).feedback.count(),
      (db as any).syncQueue.count({ where: { status: 'FAILED' } }),
      (db as any).adminAuditLog.findMany({
        orderBy: { timestamp: 'desc' },
        take: 12,
      }),
      (db as any).organization.findMany({
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { id: true, name: true, city: true, plan: true, createdAt: true },
      }),
      (db as any).enquiry.findMany({
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { id: true, name: true, company: true, type: true, status: true, createdAt: true },
      }),
    ]);

    const subByOrg = new Map<string, any>();
    for (const s of subscriptions) {
      subByOrg.set(s.organizationId, s);
    }

    let activePayingAgencies = 0;
    let freeTrialAgencies = 0;
    let expiredSubscriptions = 0;
    let cancelledSubscriptions = 0;
    let failedPayments = 0;
    let upcomingRenewals7d = 0;
    let trialsExpiringSoon = 0;
    let inactiveAgencies = 0;
    let agenciesNearLimit = 0;
    let mrr = 0;
    let revenueInRange = 0;
    let revenuePrevRange = 0;
    let revenueToday = 0;
    let revenueThisMonth = 0;
    let newRegistrationsToday = 0;
    let newRegistrationsInRange = 0;
    let convertedPaidTotal = 0;

    for (const org of organizations) {
      const createdAtMs = new Date(org.createdAt).getTime();
      if (createdAtMs >= todayStart.getTime()) newRegistrationsToday += 1;
      if (createdAtMs >= window.start.getTime() && createdAtMs <= window.end.getTime()) {
        newRegistrationsInRange += 1;
      }

      const sub = subByOrg.get(org.id);
      const statusUpper = String(sub?.status || org.subscriptionStatus || 'INACTIVE').toUpperCase();
      const planId = normalizePlanId(sub?.plan || org.plan);
      const expDate = sub?.expiresAt || org.subscriptionExpiresAt || null;
      const expMs = expDate ? new Date(expDate).getTime() : null;
      const renMs = sub?.renewalDate ? new Date(sub.renewalDate).getTime() : null;
      const isExpired = Boolean(expMs && expMs < nowMs);
      const monthlyRate = sub ? normalizedMonthlyAmount(sub) : 0;

      if (statusUpper === 'CANCELLED') {
        cancelledSubscriptions += 1;
      } else if (statusUpper === 'PAST_DUE' || statusUpper === 'HALTED') {
        failedPayments += 1;
      } else if (isExpired || statusUpper === 'EXPIRED') {
        expiredSubscriptions += 1;
      } else if (statusUpper === 'TRIAL' || (statusUpper === 'ACTIVE' && (planId === 'FREE' || monthlyRate === 0))) {
        freeTrialAgencies += 1;
        if (expMs && expMs >= nowMs && expMs <= sevenDaysAhead.getTime()) {
          trialsExpiringSoon += 1;
        }
      } else if (statusUpper === 'ACTIVE' && monthlyRate > 0) {
        activePayingAgencies += 1;
        convertedPaidTotal += 1;
        mrr += monthlyRate;
        const nextTs = renMs || expMs;
        if (nextTs && nextTs >= nowMs && nextTs <= sevenDaysAhead.getTime()) {
          upcomingRenewals7d += 1;
        }
      }

      // Estimate collected revenue in windows from active paid subscription start/update timestamps
      if (sub && statusUpper === 'ACTIVE' && monthlyRate > 0) {
        const billedAmt = Number(sub.amount || 0);
        const startMs = new Date(sub.startedAt || sub.createdAt).getTime();
        if (startMs >= window.start.getTime() && startMs <= window.end.getTime()) {
          revenueInRange += billedAmt;
        }
        if (startMs >= window.prevStart.getTime() && startMs <= window.prevEnd.getTime()) {
          revenuePrevRange += billedAmt;
        }
        if (startMs >= todayStart.getTime()) {
          revenueToday += billedAmt;
        }
        if (startMs >= monthStart.getTime()) {
          revenueThisMonth += billedAmt;
        }
      }

      // Inactive agencies (no login in 30 days)
      const lastLogin = org.users?.[0]?.lastLoginAt ? new Date(org.users[0].lastLoginAt).getTime() : null;
      if (!lastLogin || lastLogin < thirtyDaysAgo.getTime()) {
        inactiveAgencies += 1;
      }

      // Approaching plan limits (>= 80% of buildings or assets)
      const cfg = PLAN_CONFIGS[planId];
      if (cfg && cfg.maxTowers < 999999 && cfg.maxAssets < 999999) {
        const bRatio = (org._count?.buildings || 0) / Math.max(1, cfg.maxTowers);
        const aRatio = (org._count?.equipments || 0) / Math.max(1, cfg.maxAssets);
        if (bRatio >= 0.8 || aRatio >= 0.8) {
          agenciesNearLimit += 1;
        }
      }
    }

    const arr = mrr * 12;
    const totalAgencies = organizations.length;
    const conversionRate =
      totalAgencies > 0 ? Math.round((convertedPaidTotal / totalAgencies) * 1000) / 10 : null;
    const churnBase = activePayingAgencies + cancelledSubscriptions + expiredSubscriptions;
    const churnRate =
      churnBase > 0
        ? Math.round(((cancelledSubscriptions + expiredSubscriptions) / churnBase) * 1000) / 10
        : null;

    const growthPct =
      revenuePrevRange > 0
        ? Math.round(((revenueInRange - revenuePrevRange) / revenuePrevRange) * 1000) / 10
        : null;

    // Build daily/bucketed revenue & MRR chart points across the selected window
    const spanDays = Math.max(
      1,
      Math.min(365, Math.ceil((window.end.getTime() - window.start.getTime() + 1) / 86400_000))
    );
    const bucketCount = spanDays <= 14 ? spanDays : spanDays <= 90 ? Math.min(spanDays, 30) : 12;
    const bucketMs = (window.end.getTime() - window.start.getTime() + 1) / bucketCount;

    const chartPoints = Array.from({ length: bucketCount }, (_, idx) => {
      const bStart = new Date(window.start.getTime() + idx * bucketMs);
      const bEnd = new Date(window.start.getTime() + (idx + 1) * bucketMs - 1);

      let collected = 0;
      let activeMrrAtBucket = 0;
      let signups = 0;

      for (const org of organizations) {
        const cMs = new Date(org.createdAt).getTime();
        if (cMs >= bStart.getTime() && cMs <= bEnd.getTime()) {
          signups += 1;
        }
      }

      for (const sub of subscriptions) {
        const st = String(sub.status || '').toUpperCase();
        const monthly = normalizedMonthlyAmount(sub);
        const sMs = new Date(sub.startedAt || sub.createdAt).getTime();
        const eMs = sub.expiresAt ? new Date(sub.expiresAt).getTime() : null;
        if (st === 'ACTIVE' && monthly > 0) {
          if (sMs <= bEnd.getTime() && (!eMs || eMs >= bStart.getTime())) {
            activeMrrAtBucket += monthly;
          }
          if (sMs >= bStart.getTime() && sMs <= bEnd.getTime()) {
            collected += Number(sub.amount || 0);
          }
        }
      }

      return {
        date: bStart.toISOString(),
        mrr: activeMrrAtBucket,
        collected,
        signups,
      };
    });

    // Build unified recent activity timeline
    const activityTimeline = [
      ...recentAuditLogs.map((log: any) => ({
        id: `audit-${log.id}`,
        kind: 'ADMIN_ACTION',
        title: String(log.action || 'ADMIN_ACTION').replace(/_/g, ' '),
        subtitle: `${log.targetType} · ${log.adminEmail || 'Super Admin'}`,
        timestamp: log.timestamp,
      })),
      ...recentOrgs.map((org: any) => ({
        id: `org-${org.id}`,
        kind: 'AGENCY_REGISTERED',
        title: `New agency: ${org.name}`,
        subtitle: [org.city, normalizePlanId(org.plan)].filter(Boolean).join(' · '),
        timestamp: org.createdAt,
      })),
      ...recentEnquiries.map((enq: any) => ({
        id: `enq-${enq.id}`,
        kind: 'DEMO_REQUEST',
        title: `${enq.type === 'DEMO' ? 'Demo request' : 'Enquiry'}: ${enq.company || enq.name || 'Lead'}`,
        subtitle: enq.status,
        timestamp: enq.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 15);

    return NextResponse.json(
      {
        success: true,
        syncedAt: now.toISOString(),
        timezone: 'Asia/Kolkata',
        admin,
        range: {
          key: window.rangeKey,
          start: window.start.toISOString(),
          end: window.end.toISOString(),
        },
        revenue: {
          mrr,
          arr,
          collectedInRange: revenueInRange,
          collectedToday: revenueToday,
          collectedThisMonth: revenueThisMonth,
          growthPercent: growthPct,
          currency: 'INR',
          chartPoints,
        },
        businessMetrics: {
          totalAgencies,
          activePayingAgencies,
          freeTrialAgencies,
          expiredSubscriptions,
          cancelledSubscriptions,
          newRegistrationsToday,
          newRegistrationsInRange,
          upcomingRenewals7d,
          failedPayments,
          conversionRate,
          churnRate,
          activeTechnicians,
          totalClientAccounts: totalClients,
        },
        platformUsage: {
          totalBuildings,
          totalEquipment,
          inspectionsCompleted: totalInspections,
          inspectionsInRange,
          reportsGenerated: totalReports,
          reportsInRange,
          activeUsers30d,
          storageUsageBytes: null, // Not tracked in DB yet — never fabricate as 0
        },
        needsAttention: {
          trialsExpiringSoon,
          failedPayments,
          inactiveAgencies,
          newDemoRequests: newDemosCount,
          unresolvedSupportTickets: openFeedbackCount,
          subscriptionProblems: failedPayments + expiredSubscriptions,
          agenciesApproachingLimits: agenciesNearLimit,
          failedBackgroundJobs: syncFailedCount,
        },
        activityTimeline,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load founder dashboard.');
  }
}
