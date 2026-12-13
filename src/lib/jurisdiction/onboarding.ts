import { db } from '@/lib/db';
import { isKnownStateCode, stateFromGstin } from './catalog';
import { emptyToNull } from './facts';

export class OnboardingError extends Error {
  status = 400;
}

export async function saveAgencyJurisdictionProfile(organizationId: string, body: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  let hqState = emptyToNull(body.hqStateCode)?.toUpperCase() || null;
  const gstin = body.gstin !== undefined ? emptyToNull(body.gstin) : undefined;
  if (!hqState && gstin) hqState = stateFromGstin(gstin);
  if (hqState && !isKnownStateCode(hqState)) {
    throw new OnboardingError('Choose a headquarters state from the 36 states and union territories.');
  }
  if (hqState) data.hqStateCode = hqState;
  if (gstin !== undefined) data.gstin = gstin;

  if (body.hqCity !== undefined || body.city !== undefined) {
    const city = emptyToNull(body.hqCity ?? body.city);
    data.hqCity = city;
    data.city = city;
  }
  if (body.hqDistrict !== undefined) data.hqDistrict = emptyToNull(body.hqDistrict);
  if (body.hqPin !== undefined || body.pin !== undefined) {
    const pin = emptyToNull(body.hqPin ?? body.pin);
    if (pin && !/^\d{6}$/.test(pin)) throw new OnboardingError('Headquarters PIN must be 6 digits.');
    data.hqPin = pin;
  }
  if (body.address !== undefined) data.address = emptyToNull(body.address);
  if (body.phone !== undefined) data.phone = emptyToNull(body.phone);
  if (body.email !== undefined) data.email = emptyToNull(body.email);
  if (body.jurisdictionEngineV2 !== undefined) data.jurisdictionEngineV2 = Boolean(body.jurisdictionEngineV2);
  if (body.dismissOnboarding) data.jurisdictionOnboardingDismissedAt = new Date();

  const organization = await (db as any).organization.update({
    where: { id: organizationId },
    data,
  });

  const requested = Array.isArray(body.operatingStates) ? body.operatingStates : hqState ? [hqState] : null;
  if (requested) {
    const codes = Array.from(
      new Set(
        requested
          .map((code) => String(code || '').trim().toUpperCase())
          .filter((code) => isKnownStateCode(code))
      )
    );
    if (hqState && !codes.includes(hqState)) codes.unshift(hqState);
    const existing = await (db as any).agencyOperatingState.findMany({ where: { organizationId } });
    const existingCodes = new Set((existing || []).map((row: any) => row.stateCode));
    for (const code of codes) {
      if (!existingCodes.has(code)) {
        await (db as any).agencyOperatingState.create({ data: { organizationId, stateCode: code } });
      }
    }
  }

  return organization;
}
