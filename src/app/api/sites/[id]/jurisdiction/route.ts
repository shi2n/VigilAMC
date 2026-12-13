import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';
import { enginePublicView, prepareBuildingEngine } from '@/lib/jurisdiction/service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const building = await (db as any).building.findFirst({
    where: { id: params.id, organizationId: gate.auth.organization.id },
    include: {
      client: true,
      equipments: {
        include: { inspections: { orderBy: { date: 'desc' }, take: 1 } },
      },
    },
  });
  if (!building) return NextResponse.json({ error: 'Site not found' }, { status: 404 });
  const prepared = await prepareBuildingEngine({
    building,
    org: gate.auth.organization,
    equipments: building.equipments,
  });
  return NextResponse.json(enginePublicView(prepared));
}
