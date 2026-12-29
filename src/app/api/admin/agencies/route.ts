import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { normalizePlanId, PLAN_CONFIGS } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();
    const filter = (searchParams.get('filter') || 'all').toLowerCase();
    const planFilter = (searchParams.get('plan') || 'all').toUpperCase();
    const cycleFilter = (searchParams.get('cycle') || 'all').toUpperCase();
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(10, Number(searchParams.get('pageSize') || 30)));

    const where: Record<string, any> = {};

    if (search) {
      where.OR = [
        { id: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { contactPerson: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
        { state: { contains: search, mode: 'insensitive' } },
        {
          users: {
            some: {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }

    const allMatching = await (db as any).organization.findMany({
      where,
      select: {
        id: true,
        name: true,
        contactPerson: true,
        email: true,
        phone: true,
        city: true,
        state: true,
        brandLogoUrl: true,
        plan: true,
        subscriptionStatus: true,
        subscriptionExpiresAt: true,
        createdAt: true,
        subscription: {
          select: {
            id: true,
            plan: true,
            status: true,
            billingCycle: true,
            amount: true,
            startedAt: true,
            expiresAt: true,
            renewalDate: true,
          },
        },
        users: {
          where: { role: 'ORG_ADMIN' },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            status: true,
            lastLoginAt: true,
          },
          take: 1,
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
      orderBy: { createdAt: 'desc' },
    });

    const nowMs = Date.now();
    const sevenDaysMs = nowMs + 7 * 86400_000;
    const thirtyDaysAgoMs = nowMs - 30 * 86400_000;
    const fourteenDaysAgoMs = nowMs - 14 * 86400_000;

    const mapped = allMatching.map((org: any) => {
      const owner = org.users?.[0] || null;
      const sub = org.subscription || null;
      const canonicalPlan = normalizePlanId(sub?.plan || org.plan);
      const planConfig = PLAN_CONFIGS[canonicalPlan];
      const rawStatus = String(sub?.status || org.subscriptionStatus || 'INACTIVE').toUpperCase();
      const billingCycle = String(sub?.billingCycle || 'MONTHLY').toUpperCase();
      const expiresAt = sub?.expiresAt || org.subscriptionExpiresAt || null;
      const renewalDate = sub?.renewalDate || expiresAt;
      const expMs = expiresAt ? new Date(expiresAt).getTime() : null;
      const isExpired = Boolean(expMs && expMs < nowMs);
      const amount = Number(sub?.amount || 0);
      const isSuspended =
        owner?.status === 'SUSPENDED' || owner?.status === 'INACTIVE';

      let effectiveStatus = rawStatus;
      if (isSuspended) effectiveStatus = 'SUSPENDED';
      else if (rawStatus === 'CANCELLED') effectiveStatus = 'CANCELLED';
      else if (rawStatus === 'PAST_DUE' || rawStatus === 'HALTED') effectiveStatus = 'PAST_DUE';
      else if (isExpired || rawStatus === 'EXPIRED') effectiveStatus = 'EXPIRED';
      else if (rawStatus === 'TRIAL' || (rawStatus === 'ACTIVE' && (canonicalPlan === 'FREE' || amount === 0))) {
        effectiveStatus = 'TRIAL';
      } else if (rawStatus === 'ACTIVE') {
        effectiveStatus = 'ACTIVE';
      }

      const daysUntilExpiry =
        expMs !== null ? Math.ceil((expMs - nowMs) / 86400_000) : null;

      const lastActiveAt = owner?.lastLoginAt || null;
      const isInactive =
        !lastActiveAt || new Date(lastActiveAt).getTime() < thirtyDaysAgoMs;

      const nearLimit =
        planConfig &&
        planConfig.maxTowers < 999999 &&
        ((org._count?.buildings || 0) / Math.max(1, planConfig.maxTowers) >= 0.8 ||
          (org._count?.equipments || 0) / Math.max(1, planConfig.maxAssets) >= 0.8);

      return {
        id: org.id,
        name: org.name,
        ownerId: owner?.id || null,
        ownerName: owner?.fullName || org.contactPerson || 'Agency Owner',
        email: owner?.email || org.email || '',
        phone: owner?.phone || org.phone || null,
        city: org.city || null,
        state: org.state || null,
        logoUrl: org.brandLogoUrl || null,
        plan: canonicalPlan,
        planDisplayName: planConfig?.name || canonicalPlan,
        billingCycle,
        subscriptionStatus: effectiveStatus,
        amount,
        registeredAt: org.createdAt,
        lastActiveAt,
        expiresAt,
        renewalDate,
        daysUntilExpiry,
        isInactive,
        nearLimit,
        counts: {
          buildings: org._count?.buildings || 0,
          equipment: org._count?.equipments || 0,
          users: org._count?.users || 0,
          inspections: org._count?.inspections || 0,
        },
      };
    });

    const filtered = mapped.filter((item: any) => {
      if (planFilter !== 'ALL') {
        const normalizedFilter = planFilter === 'MAX' ? 'ADVANCED' : planFilter;
        if (item.plan !== normalizedFilter) return false;
      }
      if (cycleFilter !== 'ALL') {
        const target = cycleFilter === 'YEARLY' ? 'ANNUAL' : cycleFilter;
        const itemCycle = item.billingCycle === 'YEARLY' ? 'ANNUAL' : item.billingCycle;
        if (itemCycle !== target) return false;
      }

      switch (filter) {
        case 'active':
          return item.subscriptionStatus === 'ACTIVE' || item.subscriptionStatus === 'TRIAL';
        case 'trial':
          return item.subscriptionStatus === 'TRIAL';
        case 'trial_expiring':
          return (
            item.subscriptionStatus === 'TRIAL' &&
            item.expiresAt &&
            new Date(item.expiresAt).getTime() >= nowMs &&
            new Date(item.expiresAt).getTime() <= sevenDaysMs
          );
        case 'paid':
          return item.subscriptionStatus === 'ACTIVE' && item.amount > 0;
        case 'expired':
          return item.subscriptionStatus === 'EXPIRED';
        case 'suspended':
          return item.subscriptionStatus === 'SUSPENDED';
        case 'cancelled':
          return item.subscriptionStatus === 'CANCELLED';
        case 'past_due':
        case 'failed_payments':
          return item.subscriptionStatus === 'PAST_DUE';
        case 'inactive':
          return item.isInactive;
        case 'recent':
          return new Date(item.registeredAt).getTime() >= fourteenDaysAgoMs;
        case 'near_limit':
          return item.nearLimit;
        default:
          return true;
      }
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const offset = (page - 1) * pageSize;
    const agencies = filtered.slice(offset, offset + pageSize);

    return NextResponse.json(
      {
        success: true,
        agencies,
        pagination: {
          page,
          pageSize,
          total,
          totalPages,
          hasMore: offset + agencies.length < total,
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load agencies.');
  }
}
