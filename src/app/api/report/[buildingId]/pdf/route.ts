import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getPortalActor } from '@/lib/portalSession';
import { isFounderOwner } from '@/lib/founderAuth';
import {
  extractShareTokenFromRequest,
  verifyReportShareToken,
} from '@/lib/reportShareToken';
import { buildFormBReportPayload } from '@/lib/pdf/buildFormBReportData';
import { generateFormBReportPdf } from '@/lib/pdf/generateFormBReport';
import { JurisdictionCode, ReportTypeCode } from '@/lib/compliance-engine';
import { EVIDENCE_NO_STORE_HEADERS } from '@/lib/evidencePhotos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { buildingId: string } }
) {
  try {
    const url = new URL(request.url);
    const reportType = (url.searchParams.get('reportType') || 'FIRE_SAFETY_INSPECTION_REPORT') as ReportTypeCode;
    const jurisdiction = (url.searchParams.get('jurisdiction') || null) as JurisdictionCode | null;
    const shareToken = extractShareTokenFromRequest(request);

    const buildingMeta = await (db as any).building.findUnique({
      where: { id: params.buildingId },
      select: {
        id: true,
        organizationId: true,
        clientId: true,
      },
    });

    if (!buildingMeta) {
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    // Authorize via: (1) agency session, (2) client portal session, or (3) valid signed share token
    const auth = await getCurrentUser(request, { skipSubscription: true }).catch(() => null);
    const portalActor = !auth ? await getPortalActor(request).catch(() => null) : null;
    const sharedPayload =
      !auth && !portalActor && shareToken
        ? verifyReportShareToken(shareToken, buildingMeta.id, buildingMeta.organizationId)
        : null;

    if (!auth && !portalActor && !sharedPayload) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (auth) {
      const isFounder = isFounderOwner(auth.user?.email);
      if (!isFounder && (!auth.organization?.id || auth.organization.id !== buildingMeta.organizationId)) {
        return NextResponse.json(
          { error: 'Access is denied. You do not have permission to download this building report.' },
          { status: 403 }
        );
      }
      if (!isFounder && auth.profile?.role === 'TECHNICIAN') {
        const assigned = await (db as any).technicianBuildingAssignment
          .findFirst({ where: { technicianId: auth.user.id, buildingId: buildingMeta.id } })
          .catch(() => null);
        if (!assigned) {
          return NextResponse.json(
            { error: 'Access is denied. You are not assigned to this building.' },
            { status: 403 }
          );
        }
      }
    } else if (portalActor) {
      if (
        !portalActor.organization?.id ||
        buildingMeta.organizationId !== portalActor.organization.id ||
        !buildingMeta.clientId ||
        buildingMeta.clientId !== portalActor.portalUser?.clientOrgId
      ) {
        return NextResponse.json(
          { error: 'Access is denied. You do not have permission to download this building report.' },
          { status: 403 }
        );
      }
    }

    const built = await buildFormBReportPayload({
      buildingId: buildingMeta.id,
      organizationId: buildingMeta.organizationId,
      reportType,
      jurisdiction,
      orgOverride: auth?.organization || null,
      profileOverride: auth?.profile || null,
      userEmailOverride: auth?.user?.email || null,
    });

    if (!built) {
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    const pdfBuffer = await generateFormBReportPdf(built.reportData);

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        ...EVIDENCE_NO_STORE_HEADERS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${built.pdfFilename}"`,
        'Content-Length': String(pdfBuffer.length),
      },
    });
  } catch (error: any) {
    console.error('[API /api/report/[buildingId]/pdf Error]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate Form-B PDF report' },
      { status: 500 }
    );
  }
}
