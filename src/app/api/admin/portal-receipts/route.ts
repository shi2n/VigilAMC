import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { checkPlanFeatureAccess } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const featureAccess = await checkPlanFeatureAccess(auth.organization.id, 'clientPortalIncluded');
    if (!featureAccess.allowed) {
      return NextResponse.json(
        {
          error: featureAccess.message,
          code: featureAccess.code || 'PLAN_FEATURE_LOCKED',
          planName: featureAccess.planName,
          requiredPlan: 'PRO',
        },
        { status: 403 }
      );
    }

    const receipts = await (db as any).reportAck.findMany({
      where: {
        building: {
          organizationId: auth.organization.id,
        },
      },
      include: {
        building: {
          select: {
            id: true,
            name: true,
            city: true,
            complianceCycle: true,
          },
        },
        portalUser: {
          select: {
            id: true,
            name: true,
            email: true,
            client: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: {
        acknowledgedAt: 'desc',
      },
    });

    return NextResponse.json({ receipts });
  } catch (error: any) {
    console.error('[Admin Portal Receipts GET Error]:', error);
    return NextResponse.json({ error: 'Failed to fetch report receipts' }, { status: 500 });
  }
}
