import { z } from 'zod';
import { toDbDate } from '../dates';
import { isValidPin, suggestFromPin } from './pin';
import {
  SUPPORTED_STATES,
  getStateRule,
  isSupportedStateCode,
} from './rules';
import {
  computeStateDueDate,
  mapStateToLegacyJurisdictionCode,
} from './resolve';
import {
  parseBuildingStateFields,
  type BuildingStateFields,
} from './state-fields';
import type { SupportedStateCode } from './types';

const STATE_NAME_ALIASES: Record<string, SupportedStateCode> = {
  maharashtra: 'MH',
  mh: 'MH',
  delhi: 'DL',
  'new delhi': 'DL',
  'nct of delhi': 'DL',
  'delhi ncr': 'DL',
  dl: 'DL',
  'uttar pradesh': 'UP',
  up: 'UP',
  haryana: 'HR',
  hr: 'HR',
  rajasthan: 'RJ',
  rj: 'RJ',
  gujarat: 'GJ',
  gj: 'GJ',
  chandigarh: 'CH',
  'ut chandigarh': 'CH',
  ch: 'CH',
};

export function resolveStateNameToCode(
  input: string | null | undefined
): SupportedStateCode | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  if (isSupportedStateCode(upper)) return upper;
  const lower = trimmed.toLowerCase();
  if (lower in STATE_NAME_ALIASES) {
    return STATE_NAME_ALIASES[lower];
  }
  const byName = SUPPORTED_STATES.find(
    (s) => s.name.toLowerCase() === lower
  );
  return byName ? byName.code : null;
}

const optionalTrimmed = z
  .union([z.string(), z.null(), z.undefined()])
  .optional()
  .transform((v) => {
    if (v === null || v === undefined) return null;
    const t = v.trim();
    return t.length > 0 ? t : null;
  });

export const BuildingJurisdictionPayloadSchema = z.object({
  stateCode: optionalTrimmed,
  state: optionalTrimmed,
  city: optionalTrimmed,
  pincode: optionalTrimmed,
  district: optionalTrimmed,
  jurisdictionSource: z
    .enum(['PIN_SUGGESTED', 'USER_SELECTED', 'BACKFILL', 'ADMIN_OVERRIDE'])
    .nullable()
    .optional(),
  jurisdictionNeedsReview: z.boolean().optional(),
  occupancyType: optionalTrimmed,
  buildingHeight: optionalTrimmed,
  localAuthority: optionalTrimmed,
  fscNumber: optionalTrimmed,
  fscDate: optionalTrimmed,
  fscValidityDate: optionalTrimmed,
  fireNocNumber: optionalTrimmed,
  fireNocIssueDate: optionalTrimmed,
  fireNocExpiryDate: optionalTrimmed,
  stateFields: z.unknown().optional(),
});

export interface NormalizedBuildingJurisdiction {
  stateCode: SupportedStateCode | null;
  state: string | null;
  city: string | null;
  pincode: string | null;
  district: string | null;
  jurisdictionSource: string;
  jurisdictionNeedsReview: boolean;
  jurisdictionCode: string; // legacy compatibility column
  fscDate: Date | null;
  fscValidityDate: Date | null;
  fireNocIssueDate: Date | null;
  fireNocExpiryDate: Date | null;
  stateFields: BuildingStateFields | null;
  warnings: string[];
  defaultCycle: {
    reportingCycle: string;
    complianceCycle: string;
    cycleIntervalMos: number;
    nextFilingDueDate: Date | null;
  } | null;
}

export function normalizeBuildingJurisdictionInput(
  rawInput: Record<string, unknown>,
  agencyServiceStates?: string[],
  now: Date = new Date()
):
  | { ok: true; data: NormalizedBuildingJurisdiction }
  | { ok: false; error: string } {
  const parsed = BuildingJurisdictionPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Invalid building jurisdiction fields',
    };
  }

  const input = parsed.data;
  const warnings: string[] = [];

  if (input.pincode && !isValidPin(input.pincode)) {
    return {
      ok: false,
      error: 'Invalid PIN code. Must be 6 digits and cannot start with 0.',
    };
  }

  // Resolve stateCode from explicit stateCode or exact state name (never from address)
  let stateCode: SupportedStateCode | null = null;
  if (input.stateCode) {
    stateCode = resolveStateNameToCode(input.stateCode);
  } else if (input.state) {
    stateCode = resolveStateNameToCode(input.state);
  }

  // Re-run suggestFromPin server-side (never trust client blindly)
  const pinSuggestion = input.pincode
    ? suggestFromPin(input.pincode, stateCode)
    : null;

  if (pinSuggestion?.warnings.length) {
    warnings.push(...pinSuggestion.warnings);
  }

  let jurisdictionSource = input.jurisdictionSource || 'USER_SELECTED';
  let needsReview = Boolean(input.jurisdictionNeedsReview);

  // If state is unsupported (user entered e.g. Karnataka)
  const isUnsupportedState = !stateCode && Boolean(input.state);
  if (isUnsupportedState) {
    needsReview = true;
    warnings.push(
      `Unsupported state "${input.state}": reports will be generic service reports.`
    );
  }

  // If PIN disagrees with chosen state -> keep user's chosen state, mark needsReview
  if (
    stateCode &&
    pinSuggestion?.stateCode &&
    pinSuggestion.stateCode !== stateCode
  ) {
    needsReview = true;
    jurisdictionSource = 'USER_SELECTED';
  }

  // If state is outside agency's configured service areas -> flag needsReview (do not block)
  if (
    stateCode &&
    agencyServiceStates &&
    agencyServiceStates.length > 0 &&
    !agencyServiceStates.includes(stateCode)
  ) {
    needsReview = true;
    const rule = getStateRule(stateCode);
    warnings.push(
      `${rule?.name ?? stateCode} is outside your agency's configured service areas.`
    );
  }

  const canonicalStateName = stateCode
    ? getStateRule(stateCode)?.name ?? input.state
    : input.state;

  const district = input.district || pinSuggestion?.district || null;
  const city = input.city || null;
  const legacyCode = mapStateToLegacyJurisdictionCode(stateCode, city);

  const fscDate = input.fscDate ? toDbDate(input.fscDate) : null;
  const fscValidityDate = input.fscValidityDate
    ? toDbDate(input.fscValidityDate)
    : null;
  const fireNocIssueDate = input.fireNocIssueDate
    ? toDbDate(input.fireNocIssueDate)
    : null;
  const fireNocExpiryDate = input.fireNocExpiryDate
    ? toDbDate(input.fireNocExpiryDate)
    : null;

  const parsedStateFields =
    input.stateFields !== undefined && input.stateFields !== null
      ? parseBuildingStateFields(stateCode, input.stateFields)
      : null;

  let defaultCycle: NormalizedBuildingJurisdiction['defaultCycle'] = null;
  if (stateCode) {
    const rule = getStateRule(stateCode)!;
    const isHalfYearly = rule.report.frequency === 'HALF_YEARLY';
    const dueCal = computeStateDueDate(
      stateCode,
      now,
      { fscDate, fscValidityDate, fireNocExpiryDate },
      parsedStateFields ?? {}
    );
    defaultCycle = {
      reportingCycle: isHalfYearly ? 'Half-Yearly' : 'Yearly',
      complianceCycle: isHalfYearly ? 'Half-Yearly' : 'Yearly',
      cycleIntervalMos: isHalfYearly ? 6 : 12,
      nextFilingDueDate: dueCal ? toDbDate(dueCal) : null,
    };
  }

  return {
    ok: true,
    data: {
      stateCode,
      state: canonicalStateName,
      city,
      pincode: input.pincode,
      district,
      jurisdictionSource,
      jurisdictionNeedsReview: needsReview,
      jurisdictionCode: legacyCode,
      fscDate,
      fscValidityDate,
      fireNocIssueDate,
      fireNocExpiryDate,
      stateFields: parsedStateFields,
      warnings,
      defaultCycle,
    },
  };
}
