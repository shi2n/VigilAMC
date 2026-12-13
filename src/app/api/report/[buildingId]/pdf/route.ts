import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { isFounderOwner } from '@/lib/founderAuth';
import { buildFormBReportPayload } from '@/lib/pdf/buildFormBReportData';
import { generateFormBReportPdf } from '@/lib/pdf/generateFormBReport';
import { JurisdictionCode, ReportTypeCode } from '@/lib/compliance-engine';
import { EVIDENCE_NO_STORE_HEADERS } from '@/lib/evidencePhotos';
import { isJurisdictionEngineV2Enabled } from '@/lib/jurisdiction/engine';
import { generateJurisdictionPdf } from '@/lib/jurisdiction/pdf';
import { ReportBlockedError, ReportLintError } from '@/lib/jurisdiction/render';
import { prepareBuildingEngine, toRenderFacts } from '@/lib/jurisdiction/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { buildingId: string } }
) {
  try {
    const url = new URL(request.url);
    const reportType = (url.searchParams.get('reportType') || 'FIRE_SAFETY_INSPECTION_REPORT') as ReportTypeCode;
    // The jurisdiction query is ignored when jurisdiction_engine_v2 is on. The site state decides.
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

    const org = buildingMeta.organizationId
      ? await (db as any).organization.findUnique({ where: { id: buildingMeta.organizationId } }).catch(() => null)
      : null;
    if (org && isJurisdictionEngineV2Enabled(org)) {
      const building = await (db as any).building.findUnique({
        where: { id: buildingMeta.id },
        include: {
          client: true,
          defects: true,
          equipments: {
            orderBy: { createdAt: 'asc' },
            include: {
              inspections: {
                where: { approvalStatus: 'APPROVED' },
                orderBy: { date: 'desc' },
                take: 1,
                include: { inspectionPhotos: { orderBy: { createdAt: 'desc' }, take: 4 }, technician: true },
              },
            },
          },
        },
      });
      if (!building) return NextResponse.json({ error: 'Building not found' }, { status: 404 });
      const prepared = await prepareBuildingEngine({ building, org, equipments: building.equipments });
      if (!prepared.enabled || !prepared.resolution || !prepared.rule) {
        return NextResponse.json({ error: prepared && 'error' in prepared ? prepared.error : 'Jurisdiction could not be resolved' }, { status: 422 });
      }
      if (prepared.resolution.blocked) {
        throw new ReportBlockedError(prepared.resolution);
      }
      const pdfBuffer = await generateJurisdictionPdf(
        prepared.rule,
        prepared.resolution,
        toRenderFacts({
          building,
          org,
          bundle: prepared.bundle,
          equipments: prepared.correctedEquipments,
        })
      );
      const filename = `${prepared.resolution.refNo || 'report'}.pdf`.replace(/[^\w./-]+/g, '-');
      return new NextResponse(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          ...EVIDENCE_NO_STORE_HEADERS,
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': String(pdfBuffer.length),
        },
      });
    }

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
    if (error instanceof ReportBlockedError) {
      return NextResponse.json(
        { error: error.message, blocked: true, missing: error.missing, blockReasons: error.blockReasons },
        { status: 422 }
      );
    }
    if (error instanceof ReportLintError) {
      return NextResponse.json(
        { error: error.message, lintHits: error.hits },
        { status: 422 }
      );
    }
    console.error('[API /api/report/[buildingId]/pdf Error]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate the report PDF' },
      { status: 500 }
    );
  }
}
