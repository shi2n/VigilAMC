import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { isFounderOwner } from '@/lib/founderAuth';
import { buildFormBReportPayload } from '@/lib/pdf/buildFormBReportData';
import { generateFormBReportPdf } from '@/lib/pdf/generateFormBReport';
import { JurisdictionCode, ReportTypeCode } from '@/lib/compliance-engine';
import { EVIDENCE_NO_STORE_HEADERS } from '@/lib/evidencePhotos';
import { isJurisdictionV2Enabled } from '@/lib/jurisdiction/feature-flag';
import { resolveJurisdiction } from '@/lib/jurisdiction/resolve';
import { getPdfFilenameForTemplate } from '@/lib/jurisdiction/ref-number';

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

    const buildingMeta = await (db as any).building.findUnique({
      where: { id: params.buildingId },
      include: {
        organization: {
          include: {
            agencyCredentials: {
              select: {
                stateCode: true,
                licenseNumber: true,
                expiryDate: true,
                verificationStatus: true,
              },
            },
          },
        },
        client: { select: { name: true, contactPerson: true } },
      },
    });

    if (!buildingMeta) {
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    const v2Enabled = isJurisdictionV2Enabled(buildingMeta.organization);
    const resolvedV2 = v2Enabled
      ? resolveJurisdiction(buildingMeta, buildingMeta.organization, new Date())
      : null;

    if (v2Enabled && resolvedV2?.blocked) {
      return NextResponse.json(
        {
          error: 'Report generation is blocked until required fields are completed.',
          blockReasons: resolvedV2.blockReasons,
          missing: resolvedV2.missing,
        },
        { status: 422 }
      );
    }

    // Anyone with the building report link can download the read-only PDF
    const auth = await getCurrentUser(request, { skipSubscription: true }).catch(() => null);
    const isOwningAgency = Boolean(
      auth &&
        (isFounderOwner(auth.user?.email) ||
          (auth.organization?.id && auth.organization.id === buildingMeta.organizationId))
    );

    const built = await buildFormBReportPayload({
      buildingId: buildingMeta.id,
      organizationId: buildingMeta.organizationId,
      // When jurisdictionV2 is ON, ignore client query params completely
      reportType: v2Enabled ? 'FIRE_SAFETY_INSPECTION_REPORT' : reportType,
      jurisdiction: v2Enabled ? null : jurisdiction,
      orgOverride: isOwningAgency ? auth?.organization || null : null,
      profileOverride: isOwningAgency ? auth?.profile || null : null,
      userEmailOverride: isOwningAgency ? auth?.user?.email || null : null,
    });

    if (!built) {
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    const pdfFilename =
      v2Enabled && resolvedV2
        ? getPdfFilenameForTemplate(
            resolvedV2.templateKey,
            resolvedV2.stateCode,
            buildingMeta.name,
            resolvedV2.period.periodCode
          )
        : built.pdfFilename;

    const pdfBuffer = await generateFormBReportPdf(built.reportData);

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        ...EVIDENCE_NO_STORE_HEADERS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${pdfFilename}"`,
        'Content-Length': String(pdfBuffer.length),
      },
    });
  } catch (error: any) {
    console.error('[API /api/report/[buildingId]/pdf Error]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate PDF report' },
      { status: 500 }
    );
  }
}
