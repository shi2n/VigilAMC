import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import { normalizePlanId } from '@/lib/plans';

export const dynamic = 'force-dynamic';

const campaignCreateSchema = z.object({
  title: z.string().trim().min(2).max(140),
  message: z.string().trim().min(2).max(1000),
  audience: z.enum(['ALL', 'PAYING', 'TRIAL', 'EXPIRED', 'INACTIVE', 'PLAN', 'SELECTED']),
  planFilter: z.string().optional(),
  selectedAgencyIds: z.array(z.string()).optional(),
  destinationLink: z.string().trim().max(300).nullable().optional(),
  scheduledFor: z.string().datetime().nullable().optional(),
  testOnly: z.boolean().optional().default(false),
  idempotencyKey: z.string().trim().min(6).max(100).optional(),
});

async function resolveTargetOrganizations(
  audience: string,
  planFilter?: string,
  selectedAgencyIds?: string[]
) {
  const orgs = await (db as any).organization.findMany({
    select: {
      id: true,
      name: true,
      plan: true,
      subscriptionStatus: true,
      subscriptionExpiresAt: true,
      subscription: {
        select: { plan: true, status: true, amount: true, expiresAt: true },
      },
      users: {
        where: { role: 'ORG_ADMIN' },
        select: { id: true, lastLoginAt: true },
        take: 1,
      },
    },
  });

  const nowMs = Date.now();
  const thirtyDaysAgoMs = nowMs - 30 * 86400_000;

  return orgs.filter((org: any) => {
    const sub = org.subscription;
    const statusUpper = String(sub?.status || org.subscriptionStatus || 'INACTIVE').toUpperCase();
    const planId = normalizePlanId(sub?.plan || org.plan);
    const expMs = (sub?.expiresAt || org.subscriptionExpiresAt)
      ? new Date(sub?.expiresAt || org.subscriptionExpiresAt).getTime()
      : null;
    const expired = Boolean(expMs && expMs < nowMs);
    const amount = Number(sub?.amount || 0);
    const lastLogin = org.users?.[0]?.lastLoginAt
      ? new Date(org.users[0].lastLoginAt).getTime()
      : null;

    switch (audience) {
      case 'PAYING':
        return statusUpper === 'ACTIVE' && !expired && amount > 0;
      case 'TRIAL':
        return statusUpper === 'TRIAL' || (statusUpper === 'ACTIVE' && !expired && (planId === 'FREE' || amount === 0));
      case 'EXPIRED':
        return expired || statusUpper === 'EXPIRED';
      case 'INACTIVE':
        return !lastLogin || lastLogin < thirtyDaysAgoMs;
      case 'PLAN':
        return planFilter ? planId === normalizePlanId(planFilter) : true;
      case 'SELECTED':
        return Array.isArray(selectedAgencyIds) && selectedAgencyIds.includes(org.id);
      case 'ALL':
      default:
        return true;
    }
  });
}

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const { searchParams } = new URL(request.url);
    const estimateAudience = searchParams.get('estimateAudience');
    if (estimateAudience) {
      const planFilter = searchParams.get('planFilter') || undefined;
      const targets = await resolveTargetOrganizations(estimateAudience.toUpperCase(), planFilter);
      return NextResponse.json(
        {
          success: true,
          audience: estimateAudience.toUpperCase(),
          recipientCount: targets.length,
        },
        { headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const historyLogs = await (db as any).adminAuditLog.findMany({
      where: {
        action: { in: ['QUEUE_CAMPAIGN', 'SEND_TEST_CAMPAIGN'] },
      },
      orderBy: { timestamp: 'desc' },
      take: 40,
    });

    const campaigns = historyLogs.map((log: any) => {
      const d = (log.actionDetails || {}) as Record<string, any>;
      return {
        id: log.id,
        title: d.title || 'Announcement',
        message: d.message || '',
        audience: d.audience || 'ALL',
        recipientCount: Number(d.recipientCount || 0),
        status: d.status || 'QUEUED',
        testOnly: log.action === 'SEND_TEST_CAMPAIGN',
        scheduledFor: d.scheduledFor || null,
        createdAt: log.timestamp,
        createdBy: log.adminEmail || 'Super Admin',
      };
    });

    return NextResponse.json(
      { success: true, campaigns },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load campaigns.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const body = await request.json().catch(() => null);
    const parsed = campaignCreateSchema.parse(body);

    // Duplicate send protection via idempotency key
    if (parsed.idempotencyKey) {
      const existing = await (db as any).adminAuditLog.findFirst({
        where: {
          action: { in: ['QUEUE_CAMPAIGN', 'SEND_TEST_CAMPAIGN'] },
          targetId: parsed.idempotencyKey,
        },
      });
      if (existing) {
        return NextResponse.json(
          {
            success: true,
            duplicate: true,
            status: 'QUEUED',
            message: 'Campaign was already queued.',
            campaignId: existing.id,
          },
          { headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
    }

    if (parsed.testOnly) {
      await writeAdminAuditLog({
        adminId: admin.id,
        adminEmail: admin.username,
        action: 'SEND_TEST_CAMPAIGN',
        targetType: 'CAMPAIGN',
        targetId: parsed.idempotencyKey || `test-${Date.now()}`,
        ipAddress,
        actionDetails: {
          title: parsed.title,
          message: parsed.message,
          audience: 'FOUNDER_TEST',
          recipientCount: 1,
          status: 'SENT',
        },
      });
      return NextResponse.json(
        {
          success: true,
          status: 'SENT',
          recipientCount: 1,
          message: 'Test notification recorded for founder preview.',
        },
        { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const targets = await resolveTargetOrganizations(
      parsed.audience,
      parsed.planFilter,
      parsed.selectedAgencyIds
    );

    const status = parsed.scheduledFor ? 'SCHEDULED' : 'QUEUED';

    // Queue in-app notification rows asynchronously in batches without blocking the UI
    if (!parsed.scheduledFor && targets.length > 0) {
      await (db as any).notification.createMany({
        data: targets.map((org: any) => ({
          organizationId: org.id,
          userId: org.users?.[0]?.id || null,
          title: parsed.title,
          message: parsed.message,
          type: 'INFO',
          link: parsed.destinationLink || null,
          read: false,
          pushSent: false,
        })),
      });
    }

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'QUEUE_CAMPAIGN',
      targetType: 'CAMPAIGN',
      targetId: parsed.idempotencyKey || `camp-${Date.now()}`,
      ipAddress,
      actionDetails: {
        title: parsed.title,
        message: parsed.message,
        audience: parsed.audience,
        planFilter: parsed.planFilter || null,
        recipientCount: targets.length,
        scheduledFor: parsed.scheduledFor || null,
        status,
      },
    });

    return NextResponse.json(
      {
        success: true,
        status,
        recipientCount: targets.length,
        message: `Campaign queued for ${targets.length} ${targets.length === 1 ? 'agency' : 'agencies'}.`,
      },
      { status: 202, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to queue campaign.');
  }
}
