import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generateJurisdictionPdf } from '@/lib/jurisdiction/pdf';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';
import { prepareBuildingEngine, toRenderFacts } from '@/lib/jurisdiction/service';
import { zipStore } from '@/lib/jurisdiction/zip';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  if (!gate.auth.organization.jurisdictionEngineV2) {
    return NextResponse.json(
      { error: 'Turn on jurisdiction_engine_v2 for this agency before bulk generation.' },
      { status: 409 }
    );
  }
  const client = await (db as any).client.findFirst({
    where: { id: params.id, organizationId: gate.auth.organization.id },
  });
  if (!client) return NextResponse.json({ error: 'Client not found' }, { status: 404 });
  const buildings = await (db as any).building.findMany({
    where: { clientId: client.id, organizationId: gate.auth.organization.id },
    include: {
      client: true,
      defects: true,
      equipments: {
        include: {
          inspections: {
            where: { approvalStatus: 'APPROVED' },
            orderBy: { date: 'desc' },
            take: 1,
            include: { inspectionPhotos: true },
          },
        },
      },
    },
  });
  const summary: Array<Record<string, unknown>> = [];
  const files: Array<{ name: string; data: Buffer }> = [];
  for (const building of buildings) {
    try {
      const prepared = await prepareBuildingEngine({
        building,
        org: gate.auth.organization,
        equipments: building.equipments,
      });
      if (!prepared.enabled || !prepared.resolution || !prepared.rule) {
        summary.push({ siteId: building.id, site: building.name, state: building.stateCode, status: 'failed', error: 'No rule' });
        continue;
      }
      if (prepared.resolution.blocked) {
        summary.push({
          siteId: building.id,
          site: building.name,
          state: prepared.resolution.stateCode,
          status: 'blocked',
          missing: prepared.resolution.missing,
        });
        continue;
      }
      const pdf = await generateJurisdictionPdf(
        prepared.rule,
        prepared.resolution,
        toRenderFacts({
          building,
          org: gate.auth.organization,
          bundle: prepared.bundle,
          equipments: prepared.correctedEquipments,
        })
      );
      const filename = `${prepared.resolution.refNo || building.id}.pdf`.replace(/[^\w.-]+/g, '-');
      files.push({ name: filename, data: pdf });
      summary.push({
        siteId: building.id,
        site: building.name,
        state: prepared.resolution.stateCode,
        report: prepared.resolution.refNo,
        status: 'generated',
      });
    } catch (error: any) {
      summary.push({ siteId: building.id, site: building.name, status: 'failed', error: error?.message || 'Failed' });
    }
  }
  files.push({ name: 'summary.json', data: Buffer.from(JSON.stringify({ client: client.name, summary }, null, 2)) });
  if (!summary.some((row) => row.status === 'generated')) {
    return NextResponse.json({ error: 'No site report could be generated.', summary }, { status: 422 });
  }
  const zip = zipStore(files);
  return new NextResponse(new Uint8Array(zip), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="reports-${client.id}.zip"`,
    },
  });
}
