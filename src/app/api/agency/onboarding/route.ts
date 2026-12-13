import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { listStateOptions } from '@/lib/jurisdiction/catalog';
import { OnboardingError, saveAgencyJurisdictionProfile } from '@/lib/jurisdiction/onboarding';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';
import { loadAgencyBundle } from '@/lib/jurisdiction/service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const org = await (db as any).organization.findUnique({ where: { id: gate.auth.organization.id } });
  const bundle = await loadAgencyBundle(gate.auth.organization.id);
  return NextResponse.json({
    organization: {
      id: org?.id,
      name: org?.name,
      hqStateCode: org?.hqStateCode || null,
      hqCity: org?.hqCity || org?.city || null,
      hqDistrict: org?.hqDistrict || null,
      hqPin: org?.hqPin || null,
      gstin: org?.gstin || null,
      phone: org?.phone || null,
      email: org?.email || null,
      address: org?.address || null,
      jurisdictionEngineV2: Boolean(org?.jurisdictionEngineV2),
      onboardingDismissedAt: org?.jurisdictionOnboardingDismissedAt || null,
    },
    operatingStates: bundle.operatingStates,
    licences: bundle.licences,
    signatories: bundle.signatories,
    states: listStateOptions(),
  });
}

export async function POST(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  try {
    const body = await request.json().catch(() => ({}));
    const organization = await saveAgencyJurisdictionProfile(gate.auth.organization.id, body);
    const bundle = await loadAgencyBundle(gate.auth.organization.id);
    return NextResponse.json({
      success: true,
      organization,
      operatingStates: bundle.operatingStates,
    });
  } catch (error: any) {
    const status = error instanceof OnboardingError ? 400 : 500;
    return NextResponse.json({ error: error?.message || 'Could not save the agency profile' }, { status });
  }
}
