import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isKnownStateCode } from '@/lib/jurisdiction/catalog';
import { calendarNoon, emptyToNull } from '@/lib/jurisdiction/facts';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';
import { loadAgencyBundle } from '@/lib/jurisdiction/service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const bundle = await loadAgencyBundle(gate.auth.organization.id);
  return NextResponse.json({ licences: bundle.licences });
}

export async function POST(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const body = await request.json().catch(() => ({}));
  const stateCode = emptyToNull(body.stateCode)?.toUpperCase() || '';
  const licenceNo = emptyToNull(body.licenceNo);
  if (!isKnownStateCode(stateCode)) {
    return NextResponse.json({ error: 'Choose a state for this licence.' }, { status: 400 });
  }
  if (!licenceNo) return NextResponse.json({ error: 'Licence number is required.' }, { status: 400 });
  const licence = await (db as any).agencyStateLicence.create({
    data: {
      organizationId: gate.auth.organization.id,
      stateCode,
      licenceNo,
      licenceClass: emptyToNull(body.licenceClass),
      issuingAuthority: emptyToNull(body.issuingAuthority),
      validFrom: calendarNoon(emptyToNull(body.validFrom)?.slice(0, 10) || null),
      validTo: calendarNoon(emptyToNull(body.validTo)?.slice(0, 10) || null),
      documentUrl: emptyToNull(body.documentUrl),
      dscSerial: emptyToNull(body.dscSerial),
      status: emptyToNull(body.status) || 'ACTIVE',
    },
  });
  return NextResponse.json({ success: true, licence });
}
