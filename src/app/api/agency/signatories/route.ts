import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { emptyToNull } from '@/lib/jurisdiction/facts';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';
import { loadAgencyBundle } from '@/lib/jurisdiction/service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const bundle = await loadAgencyBundle(gate.auth.organization.id);
  return NextResponse.json({ signatories: bundle.signatories });
}

export async function POST(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const body = await request.json().catch(() => ({}));
  const name = emptyToNull(body.name);
  if (!name) return NextResponse.json({ error: 'Signatory name is required.' }, { status: 400 });
  const signatory = await (db as any).agencySignatory.create({
    data: {
      organizationId: gate.auth.organization.id,
      name,
      designation: emptyToNull(body.designation),
      qualification: emptyToNull(body.qualification),
      experienceYears: body.experienceYears === '' || body.experienceYears === undefined ? null : Number(body.experienceYears),
      dscSerial: emptyToNull(body.dscSerial),
      fsoCategory: emptyToNull(body.fsoCategory),
      fsoRegNo: emptyToNull(body.fsoRegNo),
    },
  });
  return NextResponse.json({ success: true, signatory });
}
