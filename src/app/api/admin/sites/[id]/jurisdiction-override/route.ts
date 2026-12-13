import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isKnownStateCode } from '@/lib/jurisdiction/catalog';
import { emptyToNull } from '@/lib/jurisdiction/facts';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const body = await request.json().catch(() => ({}));
  const reason = emptyToNull(body.reason);
  if (!reason) return NextResponse.json({ error: 'An override reason is required.' }, { status: 400 });
  const stateCode = emptyToNull(body.stateCode)?.toUpperCase() || '';
  const clear = Boolean(body.clear);
  if (!clear && !isKnownStateCode(stateCode)) {
    return NextResponse.json({ error: 'Choose a state to override to.' }, { status: 400 });
  }
  const building = await (db as any).building.findFirst({
    where: { id: params.id, organizationId: gate.auth.organization.id },
  });
  if (!building) return NextResponse.json({ error: 'Site not found' }, { status: 404 });
  const before = building.jurisdictionOverride || null;
  const after = clear
    ? null
    : { stateCode, reason, actorId: gate.auth.user.id, at: new Date().toISOString() };
  const updated = await (db as any).building.update({
    where: { id: building.id },
    data: { jurisdictionOverride: after },
  });
  await (db as any).jurisdictionAuditLog.create({
    data: {
      organizationId: gate.auth.organization.id,
      actorId: gate.auth.user.id,
      entity: 'Building',
      entityId: building.id,
      action: clear ? 'JURISDICTION_OVERRIDE_CLEARED' : 'JURISDICTION_OVERRIDE',
      before,
      after,
      reason,
    },
  });
  return NextResponse.json({ success: true, site: updated });
}
