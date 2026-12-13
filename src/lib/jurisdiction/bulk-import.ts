import { isValidPin, suggestFromPin } from './pin';
import { getJurisdictionSeed, getStateRule } from './rules';
import { resolveStateNameToCode } from './building-input';
import { getShortReportLabel } from './service-areas';
import { mapStateToLegacyJurisdictionCode } from './resolve';
import type { SupportedStateCode } from './types';

export type ImportRowStatus = 'OK' | 'WARNING' | 'ERROR';

export interface EvaluatedBuildingImportRow {
  status: ImportRowStatus;
  errors: string[];
  warnings: string[];
  derivedStateCode: SupportedStateCode | null;
  derivedStateName: string | null;
  derivedCity: string | null;
  derivedDistrict: string | null;
  derivedPincode: string | null;
  jurisdictionSource: 'PIN_SUGGESTED' | 'USER_SELECTED' | 'BACKFILL';
  jurisdictionNeedsReview: boolean;
  legacyJurisdictionCode: string;
  reportLabel: string;
}

export function evaluateBuildingImportRow(
  parsedData: Record<string, unknown>,
  agencyServiceStates: string[] = []
): EvaluatedBuildingImportRow {
  const seed = getJurisdictionSeed();
  const errors: string[] = [];
  const warnings: string[] = [];

  const rawState = String(parsedData.state ?? '').trim();
  const rawCity = String(parsedData.city ?? '').trim();
  const rawPin = String(parsedData.pincode ?? '').trim();
  const rawDistrict = String(parsedData.district ?? '').trim();

  let stateCode: SupportedStateCode | null = resolveStateNameToCode(rawState);
  let city = rawCity || null;
  let district = rawDistrict || null;
  let pincode: string | null = null;
  let jurisdictionSource: 'PIN_SUGGESTED' | 'USER_SELECTED' | 'BACKFILL' =
    'USER_SELECTED';
  let needsReview = false;

  // 1. Validate PIN if present
  let pinSuggestion = null;
  if (rawPin) {
    if (!isValidPin(rawPin)) {
      errors.push(
        `Invalid PIN code "${rawPin}". Must be 6 digits and cannot start with 0.`
      );
    } else {
      pincode = rawPin;
      pinSuggestion = suggestFromPin(rawPin, stateCode);
      if (pinSuggestion.warnings.length > 0) {
        warnings.push(...pinSuggestion.warnings);
      }
    }
  }

  // 2. If state cell is empty but PIN gives CITY confidence -> auto-fill & mark PIN_SUGGESTED
  if (!rawState && pinSuggestion && pinSuggestion.confidence === 'CITY' && pinSuggestion.stateCode) {
    stateCode = pinSuggestion.stateCode;
    if (!city && pinSuggestion.city) city = pinSuggestion.city;
    if (!district && pinSuggestion.district) district = pinSuggestion.district;
    jurisdictionSource = 'PIN_SUGGESTED';
  } else if (!rawState && !rawPin) {
    // Old-format sheet (no state, no PIN): allow import with warning
    needsReview = true;
    warnings.push(
      'State and PIN not provided (legacy sheet format). Building flagged for jurisdiction review.'
    );
  } else if (rawState && !stateCode) {
    // Unsupported state (e.g. Karnataka)
    needsReview = true;
    warnings.push(
      `State "${rawState}" is outside VigilAMC's 7 supported states. Reports will be generic service reports.`
    );
  }

  // 3. Check PIN / State mismatch
  if (
    stateCode &&
    pinSuggestion?.stateCode &&
    pinSuggestion.stateCode !== stateCode
  ) {
    needsReview = true;
  }

  // 4. Check agency service areas
  if (
    stateCode &&
    agencyServiceStates.length > 0 &&
    !agencyServiceStates.includes(stateCode)
  ) {
    const rule = getStateRule(stateCode);
    warnings.push(
      `${rule?.name ?? stateCode} is not in your agency's configured service areas.`
    );
  }

  // 5. Missing city error (only when modern columns are present OR city is completely missing)
  if (!city) {
    if (rawState || rawPin) {
      errors.push('City is required.');
    } else {
      warnings.push('City not provided.');
    }
  }

  const derivedStateName = stateCode
    ? getStateRule(stateCode)?.name ?? rawState
    : rawState || null;

  const reportLabel = stateCode
    ? `${getStateRule(stateCode)?.name} — ${getShortReportLabel(stateCode)}`
    : seed.unsupported_policy.generic_title;

  const status: ImportRowStatus =
    errors.length > 0 ? 'ERROR' : warnings.length > 0 ? 'WARNING' : 'OK';

  return {
    status,
    errors,
    warnings,
    derivedStateCode: stateCode,
    derivedStateName,
    derivedCity: city,
    derivedDistrict: district,
    derivedPincode: pincode,
    jurisdictionSource,
    jurisdictionNeedsReview: needsReview,
    legacyJurisdictionCode: mapStateToLegacyJurisdictionCode(stateCode, city),
    reportLabel,
  };
}

export function isExtinguisherType(type: string | null | undefined): boolean {
  const t = (type ?? '').trim().toLowerCase();
  return t.includes('extinguisher') || t === 'abc' || t === 'co2' || t === 'foam' || t === 'dcp';
}

/**
 * Never default non-extinguisher equipment (hydrant, hose reel, sprinkler, panel, pump)
 * to 'ABC Dry Powder 6kg'. Returns blank string for missing non-extinguisher spec.
 */
export function sanitizeEquipmentCapacityForType(
  type: string | null | undefined,
  capacity: string | null | undefined
): string {
  const cleanCap = (capacity ?? '').trim();
  if (cleanCap) return cleanCap;
  return isExtinguisherType(type) ? '' : '';
}

export function makeBuildingDedupeKey(
  name: string,
  stateCodeOrName?: string | null
): string {
  const cleanName = name.trim().toLowerCase();
  const cleanState = (stateCodeOrName ?? '').trim().toLowerCase();
  return `${cleanName}::${cleanState}`;
}
