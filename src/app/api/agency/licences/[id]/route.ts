import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { calendarNoon, emptyToNull } from '@/lib/jurisdiction/facts';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const existing = await (db as any).agencyStateLicence.findFirst({
    where: { id: params.id, organizationId: gate.auth.organization.id },
  });
  if (!existing) return NextResponse.json({ error: 'Licence not found' }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const licence = await (db as any).agencyStateLicence.update({
    where: { id: existing.id },
    data: {
      licenceNo: body.licenceNo !== undefined ? emptyToNull(body.licenceNo) || existing.licenceNo : existing.licenceNo,
      licenceClass: body.licenceClass !== undefined ? emptyToNull(body.licenceClass) : existing.licenceClass,
      issuingAuthority: body.issuingAuthority !== undefined ? emptyToNull(body.issuingAuthority) : existing.issuingAuthority,
      validFrom: body.validFrom !== undefined ? calendarNoon(emptyToNull(body.validFrom)?.slice(0, 10) || null) : existing.validFrom,
      validTo: body.validTo !== undefined ? calendarNoon(emptyToNull(body.validTo)?.slice(0, 10) || null) : existing.validTo,
      documentUrl: body.documentUrl !== undefined ? emptyToNull(body.documentUrl) : existing.documentUrl,
      dscSerial: body.dscSerial !== undefined ? emptyToNull(body.dscSerial) : existing.dscSerial,
      status: body.status !== undefined ? emptyToNull(body.status) || 'ACTIVE' : existing.status,
    },
  });
  return NextResponse.json({ success: true, licence });
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const existing = await (db as any).agencyStateLicence.findFirst({
    where: { id: params.id, organizationId: gate.auth.organization.id },
  });
  if (!existing) return NextResponse.json({ error: 'Licence not found' }, { status: 404 });
  await (db as any).agencyStateLicence.delete({ where: { id: existing.id } });
  return NextResponse.json({ success: true });
}
