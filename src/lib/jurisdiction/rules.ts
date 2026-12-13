import rawSeed from './rules/seed.json';
import {
  JurisdictionSeedSchema,
  SupportedStateCodeSchema,
  type CityRule,
  type JurisdictionSeed,
  type StateRule,
  type SupportedStateCode,
} from './types';

// Validate seed.json at module load; fail build/startup immediately on invalid seed.
const validatedSeed: JurisdictionSeed = JurisdictionSeedSchema.parse(rawSeed);

export const RULES_VERSION = `7s-${validatedSeed.generated}` as const;

export const SUPPORTED_STATE_CODES: readonly SupportedStateCode[] =
  validatedSeed.states.map((s) => s.code);

export const SUPPORTED_STATES: readonly StateRule[] = Object.freeze(
  validatedSeed.states
);

const STATE_MAP: ReadonlyMap<SupportedStateCode, StateRule> = new Map(
  validatedSeed.states.map((state) => [state.code, state])
);

export function getJurisdictionSeed(): JurisdictionSeed {
  return validatedSeed;
}

export function isSupportedStateCode(
  code: string | null | undefined
): code is SupportedStateCode {
  if (!code) return false;
  return SupportedStateCodeSchema.safeParse(code.trim().toUpperCase()).success;
}

export function getStateRule(
  code: string | null | undefined
): StateRule | undefined {
  if (!code) return undefined;
  const normalized = code.trim().toUpperCase();
  if (!isSupportedStateCode(normalized)) return undefined;
  return STATE_MAP.get(normalized);
}

/**
 * Lists cities for a supported state.
 * Cities marked `priority_first` appear first (preserving seed order among peers);
 * `free_text` ("Other city in <State>") entries always appear last.
 */
export function listCities(code: string | null | undefined): CityRule[] {
  const rule = getStateRule(code);
  if (!rule) return [];

  const priority: CityRule[] = [];
  const regular: CityRule[] = [];
  const freeText: CityRule[] = [];

  for (const city of rule.cities) {
    if (city.free_text) {
      freeText.push(city);
    } else if (city.priority_first) {
      priority.push(city);
    } else {
      regular.push(city);
    }
  }

  return [...priority, ...regular, ...freeText];
}

export function mapLegacyJurisdictionCode(
  legacyCode: string | null | undefined
): SupportedStateCode | null {
  if (!legacyCode) return null;
  const normalized = legacyCode.trim().toUpperCase();
  if (normalized in validatedSeed.legacy_jurisdiction_map) {
    return validatedSeed.legacy_jurisdiction_map[normalized] ?? null;
  }
  return null;
}
