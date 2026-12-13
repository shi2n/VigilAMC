import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { isFounderOwner } from '@/lib/founderAuth';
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

    // Anyone with the building report link can download the read-only Form-B PDF
    // (whether logged out, logged into a different email, or signed in as the owning agency).
    const auth = await getCurrentUser(request, { skipSubscription: true }).catch(() => null);
    const isOwningAgency = Boolean(
      auth &&
        (isFounderOwner(auth.user?.email) ||
          (auth.organization?.id && auth.organization.id === buildingMeta.organizationId))
    );

    const built = await buildFormBReportPayload({
      buildingId: buildingMeta.id,
      organizationId: buildingMeta.organizationId,
      reportType,
      jurisdiction,
      orgOverride: isOwningAgency ? auth?.organization || null : null,
      profileOverride: isOwningAgency ? auth?.profile || null : null,
      userEmailOverride: isOwningAgency ? auth?.user?.email || null : null,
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
