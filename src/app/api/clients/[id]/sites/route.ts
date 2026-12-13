import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { legacyStateFromJurisdiction } from '@/lib/jurisdiction/engine';
import { SiteFieldError, emptyToNull, siteColumnsFromBody } from '@/lib/jurisdiction/facts';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';

export const dynamic = 'force-dynamic';

async function ownedClient(organizationId: string, clientId: string) {
  return (db as any).client.findFirst({ where: { id: clientId, organizationId } });
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const client = await ownedClient(gate.auth.organization.id, params.id);
  if (!client) return NextResponse.json({ error: 'Client not found' }, { status: 404 });
  const sites = await (db as any).building.findMany({
    where: { clientId: client.id, organizationId: gate.auth.organization.id },
    orderBy: { createdAt: 'asc' },
  });
  return NextResponse.json({ sites });
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const client = await ownedClient(gate.auth.organization.id, params.id);
  if (!client) return NextResponse.json({ error: 'Client not found' }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const name = emptyToNull(body.name);
  if (!name) return NextResponse.json({ error: 'Site name is required.' }, { status: 400 });
  let columns: Record<string, unknown> = {};
  try {
    columns = siteColumnsFromBody(body);
  } catch (error) {
    if (error instanceof SiteFieldError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
  const stateName = emptyToNull(body.state);
  const stateCode = (columns.stateCode as string) || legacyStateFromJurisdiction(stateName).stateCode;
  const site = await (db as any).building.create({
    data: {
      organizationId: gate.auth.organization.id,
      clientId: client.id,
      name,
      address: emptyToNull(body.address) || emptyToNull(body.addressLine1) || 'Address not set',
      city: emptyToNull(body.city),
      state: stateName,
      stateCode,
      jurisdictionCode: stateCode,
      needsCompletion: !columns.pin || !columns.district,
      ...columns,
    },
  });
  const operating = await (db as any).agencyOperatingState.findMany({
    where: { organizationId: gate.auth.organization.id },
  }).catch(() => []);
  const warning =
    stateCode && operating.length > 0 && !operating.some((row: any) => row.stateCode === stateCode)
      ? 'This state is not in the agency operating states.'
      : null;
  return NextResponse.json({ success: true, site, warning });
}
