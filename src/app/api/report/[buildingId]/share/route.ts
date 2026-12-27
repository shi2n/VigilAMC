import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser, logAuditActivity } from '@/lib/auth';
import { getPortalActor } from '@/lib/portalSession';
import { isFounderOwner } from '@/lib/founderAuth';
import { getBaseUrl } from '@/lib/siteConfig';
import { checkActiveSubscriptionForWrite, checkMonthlyReportQuota } from '@/lib/plans';
import {
  buildSharedReportUrls,
  signReportShareToken,
} from '@/lib/reportShareToken';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { buildingId: string } }
) {
  try {
    const auth = await getCurrentUser(request, { skipSubscription: true }).catch(() => null);
    const portalActor = !auth ? await getPortalActor(request).catch(() => null) : null;

    if (!auth && !portalActor) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const building = await (db as any).building.findUnique({
      where: { id: params.buildingId },
      select: {
        id: true,
        organizationId: true,
        clientId: true,
      },
    });

    if (!building) {
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    if (auth) {
      const isFounder = isFounderOwner(auth.user?.email);
      if (!isFounder && (!auth.organization?.id || auth.organization.id !== building.organizationId)) {
        return NextResponse.json(
          { error: 'Access is denied. You do not have permission to share this report.' },
          { status: 403 }
        );
      }
    } else if (portalActor) {
      if (
        !portalActor.organization?.id ||
        building.organizationId !== portalActor.organization.id ||
        !building.clientId ||
        building.clientId !== portalActor.portalUser?.clientOrgId
      ) {
        return NextResponse.json(
          { error: 'Access is denied. You do not have permission to share this report.' },
          { status: 403 }
        );
      }
    }

    const url = new URL(request.url);
    const reportType = url.searchParams.get('reportType');
    const jurisdiction = url.searchParams.get('jurisdiction');
    const channel = (url.searchParams.get('channel') || '').trim().toLowerCase();

    if (auth && building.organizationId) {
      if (channel === 'whatsapp') {
        const waQuota = await checkMonthlyReportQuota(building.organizationId, 'whatsapp');
        if (!waQuota.allowed) {
          return NextResponse.json(
            {
              error: waQuota.message,
              code: waQuota.code || 'PLAN_FEATURE_LOCKED',
              used: waQuota.used,
              max: waQuota.max,
              planName: waQuota.planName,
              requiredPlan: waQuota.max === 0 ? 'PRO' : 'ADVANCED',
            },
            { status: 403 }
          );
        }
      } else {
        const activeCheck = await checkActiveSubscriptionForWrite(
          building.organizationId,
          'share compliance report links'
        );
        if (!activeCheck.allowed) {
          return NextResponse.json(
            {
              error: activeCheck.message,
              code: activeCheck.code || 'SUBSCRIPTION_INACTIVE',
              planName: activeCheck.planName,
            },
            { status: 403 }
          );
        }
      }
    }

    const { token, expiresAt } = signReportShareToken({
      buildingId: building.id,
      organizationId: building.organizationId,
    });

    if (auth && channel === 'whatsapp' && building.organizationId) {
      await logAuditActivity({
        organizationId: building.organizationId,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: 'REPORT_WHATSAPP_SHARED',
        entityType: 'Building',
        entityId: building.id,
        details: `Generated WhatsApp report share link for building ${building.id}`,
      });
    }

    const baseUrl = getBaseUrl(request);
    const { shareUrl, downloadUrl } = buildSharedReportUrls({
      baseUrl,
      buildingId: building.id,
      shareToken: token,
      reportType,
      jurisdiction,
    });

    return NextResponse.json({
      shareToken: token,
      shareUrl,
      downloadUrl,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error: any) {
    console.error('[API /api/report/[buildingId]/share Error]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate client share link' },
      { status: 500 }
    );
  }
}
