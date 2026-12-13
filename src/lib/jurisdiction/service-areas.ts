import { z } from 'zod';
import {
  SUPPORTED_STATE_CODES,
  getStateRule,
  listCities,
} from './rules';
import {
  SupportedStateCodeSchema,
  type SupportedStateCode,
} from './types';

// Free-text city validation: trimmed, 2-60 chars, letters, spaces, hyphens, parentheses
const FREE_TEXT_CITY_REGEX = /^[A-Za-z][A-Za-z\s\-()]{0,58}[A-Za-z)]$/;

export const ServiceAreaItemSchema = z.object({
  stateCode: SupportedStateCodeSchema,
  cityName: z.string().trim().min(2, 'City name must be at least 2 characters').max(60, 'City name must be at most 60 characters'),
  isHq: z.boolean().default(false),
});

export type ServiceAreaInput = z.infer<typeof ServiceAreaItemSchema>;

export interface ValidatedServiceAreasResult {
  areas: ServiceAreaInput[];
  hq: ServiceAreaInput;
  hqStateName: string;
}

/**
 * Validates and normalizes an array of service area picks:
 * - Only allows the 7 supported states (rejects e.g. Karnataka / KA with readable message).
 * - Validates cityName against the state's seed cities or the free-text rule (when the state supports free-text cities).
 * - Deduplicates (stateCode, cityName) case-insensitively.
 * - Guarantees at least 1 state and 1 city, and exactly one HQ (defaulting to the first pick if none marked).
 */
export function validateServiceAreas(raw: unknown):
  | { ok: true; data: ValidatedServiceAreasResult }
  | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return {
      ok: false,
      error: 'Please select at least 1 supported state and 1 city.',
    };
  }

  const normalized: ServiceAreaInput[] = [];
  const seen = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      return { ok: false, error: 'Invalid service area entry.' };
    }
    const rawCode = String((entry as Record<string, unknown>).stateCode ?? '')
      .trim()
      .toUpperCase();
    const stateRule = getStateRule(rawCode);
    if (!stateRule) {
      return {
        ok: false,
        error: `State "${rawCode || 'unknown'}" is not supported. VigilAMC supports only: ${SUPPORTED_STATE_CODES.join(', ')}.`,
      };
    }

    const rawCity = String((entry as Record<string, unknown>).cityName ?? '').trim();
    if (rawCity.length < 2 || rawCity.length > 60) {
      return {
        ok: false,
        error: `City name "${rawCity}" in ${stateRule.name} must be 2–60 characters.`,
      };
    }

    const seedCities = listCities(stateRule.code);
    const allowFreeText = seedCities.some((c) => c.free_text);
    const exactSeedMatch = seedCities.find(
      (c) => !c.free_text && c.name.toLowerCase() === rawCity.toLowerCase()
    );

    const canonicalCity = exactSeedMatch ? exactSeedMatch.name : rawCity;

    if (!exactSeedMatch) {
      if (!allowFreeText) {
        return {
          ok: false,
          error: `City "${rawCity}" is not in the supported list for ${stateRule.name}.`,
        };
      }
      if (!FREE_TEXT_CITY_REGEX.test(rawCity)) {
        return {
          ok: false,
          error: `Custom city "${rawCity}" in ${stateRule.name} must contain only letters, spaces, and hyphens (2–60 characters).`,
        };
      }
    }

    const dedupeKey = `${stateRule.code}::${canonicalCity.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    normalized.push({
      stateCode: stateRule.code as SupportedStateCode,
      cityName: canonicalCity,
      isHq: Boolean((entry as Record<string, unknown>).isHq),
    });
  }

  if (normalized.length === 0) {
    return {
      ok: false,
      error: 'Please select at least 1 supported state and 1 city.',
    };
  }

  // Enforce exactly one HQ
  const hqIndex = normalized.findIndex((a) => a.isHq);
  const chosenHqIdx = hqIndex >= 0 ? hqIndex : 0;
  const finalAreas = normalized.map((a, idx) => ({
    ...a,
    isHq: idx === chosenHqIdx,
  }));

  const hq = finalAreas[chosenHqIdx];
  const hqStateRule = getStateRule(hq.stateCode)!;

  return {
    ok: true,
    data: {
      areas: finalAreas,
      hq,
      hqStateName: hqStateRule.name,
    },
  };
}

export function getShortReportLabel(stateCode: SupportedStateCode): string {
  const rule = getStateRule(stateCode);
  if (!rule) return '';
  if (stateCode === 'MH') return 'Form B';
  if (stateCode === 'CH') return 'Form F (gated)';
  if (stateCode === 'UP') return 'Six-monthly + Form A-8';
  if (stateCode === 'DL') return 'Annual maintenance report';
  if (stateCode === 'HR') return 'Annual maintenance report';
  if (stateCode === 'RJ') return 'Annual inspection + mock-drill';
  if (stateCode === 'GJ') return 'Six-monthly maintenance report';
  return rule.report.title;
}

export const STATES_REQUIRING_LICENCE: readonly SupportedStateCode[] = [
  'MH',
  'CH',
  'UP',
] as const;

export interface AreaRemovalConflict {
  stateCode: string;
  cityName: string;
  buildingCount: number;
  message: string;
}

/**
 * Checks whether removing any (stateCode, cityName) area from `currentAreas`
 * would orphan existing buildings. Never deletes buildings — returns conflicts
 * so the API/UI can block removal until buildings are moved or confirmed.
 */
export function checkServiceAreaRemovalImpact(
  currentAreas: Array<{ stateCode: string; cityName: string }>,
  nextAreas: Array<{ stateCode: string; cityName: string }>,
  buildings: Array<{ stateCode?: string | null; city?: string | null }>
): AreaRemovalConflict[] {
  const nextKeys = new Set(
    nextAreas.map(
      (a) => `${a.stateCode.trim().toUpperCase()}::${a.cityName.trim().toLowerCase()}`
    )
  );

  const removed = currentAreas.filter(
    (a) =>
      !nextKeys.has(
        `${a.stateCode.trim().toUpperCase()}::${a.cityName.trim().toLowerCase()}`
      )
  );

  const conflicts: AreaRemovalConflict[] = [];
  for (const area of removed) {
    const code = area.stateCode.trim().toUpperCase();
    const cityLower = area.cityName.trim().toLowerCase();
    const count = buildings.filter(
      (b) =>
        (b.stateCode ?? '').trim().toUpperCase() === code &&
        (b.city ?? '').trim().toLowerCase() === cityLower
    ).length;

    if (count > 0) {
      conflicts.push({
        stateCode: code,
        cityName: area.cityName,
        buildingCount: count,
        message: `${count} ${count === 1 ? 'building' : 'buildings'} in ${area.cityName} still use this area — keep area or move buildings first`,
      });
    }
  }

  return conflicts;
}

