import { SUPPORTED_STATES } from './rules';
import {
  formatCalendarDateIndia,
  getIstCalendarDate,
  resolveJurisdiction,
  type ResolveBuildingInput,
} from './resolve';
import type { SupportedStateCode } from './types';

export interface DueThisMonthBuildingItem {
  id: string;
  name: string;
  city: string | null;
  dueDateLabel: string;
}

export interface StateDueSummary {
  stateCode: SupportedStateCode;
  stateName: string;
  dueThisMonthCount: number;
  buildings: DueThisMonthBuildingItem[];
}

/**
 * Computes "Due this month" counts per supported state using IST calendar month/year.
 * Strictly guards null dates and never falls back to all-time counts when a window count is 0.
 */
export function computeDueThisMonthByState(
  buildings: Array<
    ResolveBuildingInput & {
      id: string;
      nextFilingDueDate?: Date | string | null;
    }
  >,
  now: Date = new Date()
): StateDueSummary[] {
  const today = getIstCalendarDate(now);
  const buckets = new Map<SupportedStateCode, DueThisMonthBuildingItem[]>();
  for (const s of SUPPORTED_STATES) {
    buckets.set(s.code, []);
  }

  for (const b of buildings) {
    const resolved = resolveJurisdiction(b, null, now);
    if (!resolved.supported || !resolved.stateCode) continue;

    // Prefer persisted nextFilingDueDate if valid, else resolved.dueDate
    let dueInstant: Date | null = null;
    if (b.nextFilingDueDate) {
      const parsed =
        b.nextFilingDueDate instanceof Date
          ? b.nextFilingDueDate
          : new Date(b.nextFilingDueDate);
      if (!isNaN(parsed.getTime())) {
        dueInstant = parsed;
      }
    }
    if (!dueInstant && resolved.dueDate) {
      dueInstant = resolved.dueDate;
    }
    if (!dueInstant) continue;

    const dueCal = getIstCalendarDate(dueInstant);
    if (dueCal.year === today.year && dueCal.month === today.month) {
      buckets.get(resolved.stateCode)!.push({
        id: b.id,
        name: b.name || 'Unnamed Building',
        city: b.city ?? null,
        dueDateLabel: formatCalendarDateIndia(dueCal),
      });
    }
  }

  return SUPPORTED_STATES.map((s) => {
    const items = buckets.get(s.code) ?? [];
    return {
      stateCode: s.code,
      stateName: s.name,
      dueThisMonthCount: items.length,
      buildings: items,
    };
  });
}
