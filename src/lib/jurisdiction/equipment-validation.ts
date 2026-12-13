import { addCalendarMonths, calendarDayDiff, parseCalendarDate } from '../dates';

const EXTINGUISHER_AGENT_RE =
  /\b(abc|co2|co₂|foam|afff|water|dcp|clean\s*agent|hfc|k-class|wet\s*chemical)\b/i;
const EXTINGUISHER_UNIT_RE = /\b\d+(?:\.\d+)?\s*(kg|ltr|l|litre|liter|ml)\b/i;
const HYDRANT_SPEC_RE =
  /\b(\d+\s*mm|single|double|landing|courtyard|riser|valve|branch|canvas|rrl|hydrant)\b/i;

const VAGUE_LOCATION_PATTERNS = [
  /^all\s+building$/i,
  /^whole\s+building$/i,
  /^entire\s+building$/i,
  /^building\s*no\.?\s*\d*$/i,
  /^building$/i,
  /^everywhere$/i,
  /^premises$/i,
  /^site$/i,
  /^n\/?a$/i,
  /^-+$/,
];

const ASSET_TAG_PREFIX_BY_TYPE: Array<{ match: RegExp; prefixes: string[] }> = [
  { match: /extinguisher/i, prefixes: ['EXT', 'FE'] },
  { match: /hydrant/i, prefixes: ['HYD', 'FH'] },
  { match: /hose\s*reel/i, prefixes: ['HR', 'HRL', 'FHR'] },
  { match: /sprinkler/i, prefixes: ['SPR', 'SPK'] },
  { match: /alarm|detector|panel|mcp|hooter/i, prefixes: ['ALM', 'FAP', 'DET', 'FAS'] },
  { match: /pump/i, prefixes: ['PMP', 'FP'] },
  { match: /lighting|emergency\s*light/i, prefixes: ['EMG', 'EL'] },
];

export interface EquipmentValidationResult {
  ok: boolean;
  error?: string;
  warning?: string;
}

/**
 * Defect #3: Validate equipment type vs specification/capacity.
 * Rejects cross-type specs (e.g. "ABC Dry Powder 6kg" on a Hydrant/Sprinkler/Hose Reel).
 */
export function validateEquipmentSpec(
  type: string | null | undefined,
  capacity: string | null | undefined
): EquipmentValidationResult {
  const cleanType = (type ?? '').trim();
  const cleanCap = (capacity ?? '').trim();

  if (!cleanCap) {
    return {
      ok: true,
      warning: 'Spec not recorded — will print "Spec not recorded" in reports.',
    };
  }

  const lowerType = cleanType.toLowerCase();
  const isExtinguisher = lowerType.includes('extinguisher');
  const isHydrant = lowerType.includes('hydrant');
  const isNonExtinguisher =
    isHydrant ||
    lowerType.includes('hose reel') ||
    lowerType.includes('sprinkler') ||
    lowerType.includes('alarm') ||
    lowerType.includes('panel') ||
    lowerType.includes('pump') ||
    lowerType.includes('detector');

  if (isNonExtinguisher && EXTINGUISHER_AGENT_RE.test(cleanCap)) {
    return {
      ok: false,
      error: `Invalid specification "${cleanCap}" for ${cleanType}: extinguisher agent/capacity cannot be assigned to a ${cleanType}.`,
    };
  }

  if (isExtinguisher) {
    if (!EXTINGUISHER_AGENT_RE.test(cleanCap) || !EXTINGUISHER_UNIT_RE.test(cleanCap)) {
      return {
        ok: false,
        error: `Extinguisher specification "${cleanCap}" must include agent (ABC/CO2/Foam/Water) and capacity (kg/L), e.g. "ABC Dry Powder 6kg".`,
      };
    }
  }

  if (isHydrant && !HYDRANT_SPEC_RE.test(cleanCap)) {
    return {
      ok: false,
      error: `Hydrant specification "${cleanCap}" must include valve size or type (e.g. "63mm Single Headed Landing Valve").`,
    };
  }

  return { ok: true };
}

/**
 * Defect #4: Compute expected next due date = lastServiceDate + serviceIntervalMonths
 * using addCalendarMonths from src/lib/dates.ts.
 * If a manual date differs from expected, require a reason that is printed in the report.
 */
export function validateEquipmentNextDueDate(
  lastServiceDate: string | Date | null | undefined,
  serviceIntervalMonths: number,
  providedNextDueDate: string | Date | null | undefined,
  manualReason?: string | null
): {
  ok: boolean;
  expectedNextDueIso: string | null;
  differsFromExpected: boolean;
  error?: string;
} {
  const lastCal = parseCalendarDate(lastServiceDate ?? null);
  if (!lastCal) {
    return { ok: true, expectedNextDueIso: null, differsFromExpected: false };
  }

  const interval = Math.max(1, Math.trunc(Number(serviceIntervalMonths) || 12));
  const expectedNextDueIso = addCalendarMonths(lastCal, interval);

  const providedCal = parseCalendarDate(providedNextDueDate ?? null);
  if (!providedCal) {
    return { ok: true, expectedNextDueIso, differsFromExpected: false };
  }

  const diffDays = Math.abs(calendarDayDiff(providedCal, expectedNextDueIso));
  if (diffDays > 0) {
    if (!manualReason || manualReason.trim().length < 3) {
      return {
        ok: false,
        expectedNextDueIso,
        differsFromExpected: true,
        error: `Next due date differs from expected ${expectedNextDueIso} (${interval} months after last service). Provide a reason for the manual override.`,
      };
    }
    return { ok: true, expectedNextDueIso, differsFromExpected: true };
  }

  return { ok: true, expectedNextDueIso, differsFromExpected: false };
}

/**
 * Defect #11: Reject vague locations ("all building", "Building No", etc.).
 * Require block / floor / area detail.
 */
export function validateEquipmentLocation(
  location: string | null | undefined
): EquipmentValidationResult {
  const clean = (location ?? '').trim();
  if (clean.length < 4) {
    return {
      ok: false,
      error: 'Location is too short. Specify block, floor, or area (e.g. "Block A - Floor 2 Lift Lobby").',
    };
  }
  for (const re of VAGUE_LOCATION_PATTERNS) {
    if (re.test(clean)) {
      return {
        ok: false,
        error: `Location "${clean}" is too vague. Specify block, floor, or area (e.g. "Block A - Floor 2 Lift Lobby").`,
      };
    }
  }
  return { ok: true };
}

/**
 * Defect #12: Enforce consistent asset tag pattern per asset type for new entries;
 * for legacy/existing tags, return a data-quality warning instead of blocking.
 */
export function validateAssetTagPattern(
  type: string | null | undefined,
  assetTag: string | null | undefined,
  isNewEntry = true
): EquipmentValidationResult {
  const cleanTag = (assetTag ?? '').trim().toUpperCase();
  if (!cleanTag) {
    return { ok: false, error: 'Asset tag is required.' };
  }

  // Standard structured pattern: [OPTIONAL_SITE-]TYPEPREFIX-NN (at least 2 zero-padded digits)
  const rule = ASSET_TAG_PREFIX_BY_TYPE.find((r) => r.match.test(type ?? ''));
  if (!rule) {
    return { ok: true };
  }

  const prefixGroup = rule.prefixes.join('|');
  const pattern = new RegExp(`^(?:[A-Z0-9]{2,6}-)?(?:${prefixGroup})-\\d{2,5}$`);

  if (!pattern.test(cleanTag)) {
    const example = `HTP-${rule.prefixes[0]}-01`;
    const msg = `Asset tag "${cleanTag}" does not match the standard pattern for ${type} (expected e.g. ${example}).`;
    if (isNewEntry) {
      return { ok: false, error: msg };
    }
    return { ok: true, warning: msg };
  }

  return { ok: true };
}
