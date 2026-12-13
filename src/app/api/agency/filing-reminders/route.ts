import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { todayCalendarDateString } from '@/lib/dates';
import { isJurisdictionEngineV2Enabled } from '@/lib/jurisdiction/engine';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';
import { prepareBuildingEngine } from '@/lib/jurisdiction/service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const org = gate.auth.organization;
  if (!isJurisdictionEngineV2Enabled(org)) {
    return NextResponse.json({ enabled: false, reminders: [] });
  }
  const buildings = await (db as any).building.findMany({
    where: { organizationId: org.id },
    include: { client: true, equipments: { select: { id: true, lastServiceDate: true } } },
  });
  const asOf = todayCalendarDateString();
  const reminders = [];
  for (const building of buildings) {
    const prepared = await prepareBuildingEngine({ building, org, equipments: building.equipments || [], asOf });
    if (!prepared.enabled || !prepared.resolution) continue;
    for (const reminder of prepared.resolution.reminders) {
      reminders.push({
        ...reminder,
        siteId: building.id,
        siteName: building.name,
        clientName: building.client?.name || null,
      });
    }
  }
  return NextResponse.json({ enabled: true, reminders });
}
