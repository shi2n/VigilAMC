import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { SiteFieldError, emptyToNull, siteColumnsFromBody } from '@/lib/jurisdiction/facts';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, { params }: { params: { id: string; siteId: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const existing = await (db as any).building.findFirst({
    where: { id: params.siteId, clientId: params.id, organizationId: gate.auth.organization.id },
  });
  if (!existing) return NextResponse.json({ error: 'Site not found' }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  let columns: Record<string, unknown> = {};
  try {
    columns = siteColumnsFromBody(body);
  } catch (error) {
    if (error instanceof SiteFieldError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
  const site = await (db as any).building.update({
    where: { id: existing.id },
    data: {
      name: body.name !== undefined ? emptyToNull(body.name) || existing.name : existing.name,
      address: body.address !== undefined ? emptyToNull(body.address) || existing.address : existing.address,
      city: body.city !== undefined ? emptyToNull(body.city) : existing.city,
      state: body.state !== undefined ? emptyToNull(body.state) : existing.state,
      ...columns,
    },
  });
  return NextResponse.json({ success: true, site });
}

export async function DELETE(request: Request, { params }: { params: { id: string; siteId: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const existing = await (db as any).building.findFirst({
    where: { id: params.siteId, clientId: params.id, organizationId: gate.auth.organization.id },
  });
  if (!existing) return NextResponse.json({ error: 'Site not found' }, { status: 404 });
  await (db as any).building.delete({ where: { id: existing.id } });
  return NextResponse.json({ success: true });
}
