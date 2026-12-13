import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generateJurisdictionPdf } from '@/lib/jurisdiction/pdf';
import { ReportBlockedError, ReportLintError } from '@/lib/jurisdiction/render';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';
import { prepareBuildingEngine, toRenderFacts } from '@/lib/jurisdiction/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  try {
    const building = await (db as any).building.findFirst({
      where: { id: params.id, organizationId: gate.auth.organization.id },
      include: {
        client: true,
        defects: true,
        equipments: {
          include: {
            inspections: {
              where: { approvalStatus: 'APPROVED' },
              orderBy: { date: 'desc' },
              take: 1,
              include: { inspectionPhotos: true, technician: true },
            },
          },
        },
      },
    });
    if (!building) return NextResponse.json({ error: 'Site not found' }, { status: 404 });
    if (!gate.auth.organization.jurisdictionEngineV2) {
      return NextResponse.json(
        { error: 'Turn on jurisdiction_engine_v2 for this agency before generating a state report.' },
        { status: 409 }
      );
    }
    const prepared = await prepareBuildingEngine({
      building,
      org: gate.auth.organization,
      equipments: building.equipments,
    });
    if (!prepared.enabled || !prepared.resolution || !prepared.rule) {
      return NextResponse.json({ error: 'Jurisdiction could not be resolved for this site.' }, { status: 422 });
    }
    if (prepared.resolution.blocked) throw new ReportBlockedError(prepared.resolution);
    const pdf = await generateJurisdictionPdf(
      prepared.rule,
      prepared.resolution,
      toRenderFacts({ building, org: gate.auth.organization, bundle: prepared.bundle, equipments: prepared.correctedEquipments })
    );
    const filename = `${prepared.resolution.refNo || 'report'}.pdf`.replace(/[^\w.-]+/g, '-');
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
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
      return NextResponse.json({ error: error.message, lintHits: error.hits }, { status: 422 });
    }
    return NextResponse.json({ error: error?.message || 'Could not generate the report' }, { status: 500 });
  }
}
