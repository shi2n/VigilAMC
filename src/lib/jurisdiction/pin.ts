import {
  SUPPORTED_STATES,
  getJurisdictionSeed,
  getStateRule,
  isSupportedStateCode,
} from './rules';
import type { CityRule, PinSuggestion, SupportedStateCode } from './types';

const PIN_REGEX = new RegExp(getJurisdictionSeed().global.pin_regex);

// Uttarakhand PIN prefixes that overlap with UP's 24xxxx-26xxxx range
const UTTARAKHAND_OVERLAP_PREFIXES = [
  '244',
  '246',
  '247',
  '248',
  '249',
  '262',
  '263',
];

// Mohali / SAS Nagar (Punjab) PINs inside 1600xx
const MOHALI_OVERLAP_PINS = new Set([
  '160055',
  '160059',
  '160060',
  '160061',
  '160062',
  '160063',
  '160064',
  '160065',
  '160066',
  '160070',
  '160071',
  '160072',
]);

interface CityPrefixEntry {
  prefix: string;
  stateCode: SupportedStateCode;
  city: CityRule;
  seedOrder: number;
}

const CITY_PREFIX_INDEX: CityPrefixEntry[] = (() => {
  const entries: CityPrefixEntry[] = [];
  let order = 0;

  for (const state of SUPPORTED_STATES) {
    for (const city of state.cities) {
      if (!city.pin_prefixes || city.free_text) continue;
      for (const prefix of city.pin_prefixes) {
        entries.push({
          prefix,
          stateCode: state.code,
          city,
          seedOrder: order++,
        });
      }
    }
  }

  // Longest match first, then priority_first cities, then seed order
  entries.sort((a, b) => {
    if (b.prefix.length !== a.prefix.length) {
      return b.prefix.length - a.prefix.length;
    }
    const aPri = a.city.priority_first ? 1 : 0;
    const bPri = b.city.priority_first ? 1 : 0;
    if (bPri !== aPri) return bPri - aPri;
    return a.seedOrder - b.seedOrder;
  });

  return entries;
})();

function isPinInRanges(pin: string, ranges: [string, string][]): boolean {
  const num = Number(pin);
  return ranges.some(([min, max]) => num >= Number(min) && num <= Number(max));
}

export function isValidPin(pin: string | null | undefined): boolean {
  if (!pin) return false;
  return PIN_REGEX.test(pin.trim());
}

/**
 * Advisory PIN suggestion helper.
 * Never mutates or silently overrides a user's chosen state; when chosenStateCode
 * disagrees with the PIN suggestion, returns a warning instead.
 */
export function suggestFromPin(
  pin: string | null | undefined,
  chosenStateCode?: string | null
): PinSuggestion {
  const cleanPin = (pin ?? '').trim();
  const warnings: string[] = [];

  if (!isValidPin(cleanPin)) {
    return {
      confidence: 'NONE',
      warnings: [
        'Invalid PIN code format. PIN must be 6 digits and cannot start with 0.',
      ],
    };
  }

  // 1. Check hard unsupported-territory prefix exceptions first (e.g. 403xxx = Goa)
  for (const state of SUPPORTED_STATES) {
    for (const exc of state.pin_exceptions) {
      if (exc.prefix && exc.belongs_to && cleanPin.startsWith(exc.prefix)) {
        warnings.push(
          `PIN ${cleanPin} (prefix ${exc.prefix}xxx) belongs to ${exc.belongs_to}. Please confirm the building's state manually.`
        );
        return {
          confidence: 'NONE',
          warnings,
        };
      }
    }
  }

  // 2. Check partial-overlap advisories that do not exclude the supported state
  if (cleanPin.startsWith('396')) {
    warnings.push(
      'Parts of 396xxx belong to Dadra & Nagar Haveli / Daman (unsupported). Please confirm the building is in Gujarat.'
    );
  }

  if (MOHALI_OVERLAP_PINS.has(cleanPin)) {
    warnings.push(
      `PIN ${cleanPin} may belong to Mohali / SAS Nagar (Punjab, unsupported) rather than UT Chandigarh. Please confirm the building's state.`
    );
  }

  let suggestedState: SupportedStateCode | undefined;
  let suggestedCity: string | undefined;
  let suggestedDistrict: string | undefined;
  let confidence: PinSuggestion['confidence'] = 'NONE';

  // 3. Longest-prefix city match (verified against the state's pin_ranges)
  for (const entry of CITY_PREFIX_INDEX) {
    if (!cleanPin.startsWith(entry.prefix)) continue;
    const stateRule = getStateRule(entry.stateCode);
    if (!stateRule || !isPinInRanges(cleanPin, stateRule.pin_ranges)) continue;

    suggestedState = entry.stateCode;
    suggestedCity = entry.city.name;
    suggestedDistrict = entry.city.district;
    confidence = 'CITY';
    break;
  }

  // 4. Fallback to state pin_first_digits + pin_ranges
  if (!suggestedState) {
    // Sort state first-digit prefixes longest-first (e.g., 110, 160 before 2-digit prefixes)
    const stateCandidates: { prefix: string; stateCode: SupportedStateCode }[] =
      [];
    for (const state of SUPPORTED_STATES) {
      for (const prefix of state.pin_first_digits) {
        stateCandidates.push({ prefix, stateCode: state.code });
      }
    }
    stateCandidates.sort((a, b) => b.prefix.length - a.prefix.length);

    for (const candidate of stateCandidates) {
      if (!cleanPin.startsWith(candidate.prefix)) continue;
      const stateRule = getStateRule(candidate.stateCode);
      if (!stateRule || !isPinInRanges(cleanPin, stateRule.pin_ranges)) {
        continue;
      }

      suggestedState = candidate.stateCode;
      confidence = 'STATE';
      break;
    }
  }

  // 5. Uttarakhand overlap advisory for UP (244xxx-263xxx, e.g. 246-249, 262-263)
  if (
    suggestedState === 'UP' &&
    confidence === 'STATE' &&
    UTTARAKHAND_OVERLAP_PREFIXES.some((p) => cleanPin.startsWith(p))
  ) {
    warnings.push(
      `PIN ${cleanPin} is in a range (244xxx–263xxx) shared with Uttarakhand (unsupported). Do not assume Uttar Pradesh without user confirmation.`
    );
  }

  // 6. If PIN didn't match any of the 7 supported states
  if (!suggestedState) {
    warnings.push(
      `PIN ${cleanPin} does not match any of VigilAMC's 7 supported states (MH, DL, UP, HR, RJ, GJ, CH).`
    );
  }

  // 7. Warn if the user's chosen state disagrees with the PIN suggestion
  const normalizedChosen = chosenStateCode?.trim().toUpperCase();
  if (normalizedChosen && suggestedState && normalizedChosen !== suggestedState) {
    const suggestedRule = getStateRule(suggestedState);
    const chosenRule = isSupportedStateCode(normalizedChosen)
      ? getStateRule(normalizedChosen)
      : undefined;
    const suggestedLabel = suggestedRule
      ? `${suggestedRule.name} (${suggestedRule.code})`
      : suggestedState;
    const chosenLabel = chosenRule
      ? `${chosenRule.name} (${chosenRule.code})`
      : normalizedChosen;
    warnings.push(
      `PIN ${cleanPin} suggests ${suggestedLabel}, which disagrees with selected state ${chosenLabel}. State was not changed automatically — please confirm.`
    );
  }

  return {
    ...(suggestedState ? { stateCode: suggestedState } : {}),
    ...(suggestedCity ? { city: suggestedCity } : {}),
    ...(suggestedDistrict ? { district: suggestedDistrict } : {}),
    confidence,
    warnings,
  };
}
