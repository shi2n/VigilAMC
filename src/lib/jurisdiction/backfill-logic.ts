import { isValidPin } from './pin';
import { mapLegacyJurisdictionCode, getStateRule } from './rules';
import { resolveStateNameToCode } from './building-input';
import type { SupportedStateCode } from './types';

export interface BackfillBuildingInput {
  id: string;
  name: string;
  organizationId: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  stateCode: string | null;
  pincode: string | null;
  jurisdictionCode: string | null;
}

export interface BackfillBuildingPlan {
  id: string;
  name: string;
  skip: boolean;
  stateCode: SupportedStateCode | null;
  state: string | null;
  suggestedPinFromAddress: string | null;
  jurisdictionSource: 'BACKFILL';
  jurisdictionNeedsReview: boolean;
  reason: string;
}

/**
 * Extracts a single 6-digit Indian PIN from address text if exactly one valid PIN is present.
 * Advisory suggestion only (always flagged for review when extracted from address).
 */
export function extractSinglePinFromAddress(
  address: string | null | undefined
): string | null {
  if (!address) return null;
  const matches = address.match(/\b[1-9][0-9]{5}\b/g);
  if (!matches) return null;
  const unique = Array.from(new Set(matches)).filter((m) => isValidPin(m));
  return unique.length === 1 ? unique[0] : null;
}

export function planBuildingBackfill(
  building: BackfillBuildingInput
): BackfillBuildingPlan {
  // Never overwrite a non-null stateCode (idempotent)
  if (building.stateCode && building.stateCode.trim()) {
    return {
      id: building.id,
      name: building.name,
      skip: true,
      stateCode: building.stateCode.trim().toUpperCase() as SupportedStateCode,
      state: building.state,
      suggestedPinFromAddress: null,
      jurisdictionSource: 'BACKFILL',
      jurisdictionNeedsReview: false,
      reason: 'Already has stateCode — skipped',
    };
  }

  let mappedCode: SupportedStateCode | null = null;
  let reason = 'Unmapped — left null with jurisdictionNeedsReview=true';

  // 1. Legacy jurisdictionCode map (DELHI->DL, UP_NOIDA->UP, HR_GURUGRAM->HR)
  const fromLegacy = mapLegacyJurisdictionCode(building.jurisdictionCode);
  if (fromLegacy) {
    mappedCode = fromLegacy;
    reason = `Mapped from legacy jurisdictionCode=${building.jurisdictionCode}`;
  } else if (building.state) {
    // 2. Exact case-insensitive free-text state match
    const fromStateText = resolveStateNameToCode(building.state);
    if (fromStateText) {
      mappedCode = fromStateText;
      reason = `Mapped from exact state="${building.state}"`;
    }
  }

  const parsedPin = !building.pincode
    ? extractSinglePinFromAddress(building.address)
    : null;

  // Flag for review if unmapped OR if PIN was guessed from address text
  const needsReview = !mappedCode || Boolean(parsedPin);

  return {
    id: building.id,
    name: building.name,
    skip: false,
    stateCode: mappedCode,
    state: mappedCode ? getStateRule(mappedCode)?.name ?? building.state : building.state,
    suggestedPinFromAddress: parsedPin,
    jurisdictionSource: 'BACKFILL',
    jurisdictionNeedsReview: needsReview,
    reason,
  };
}
