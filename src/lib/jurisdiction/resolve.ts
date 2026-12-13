import {
  addCalendarDays,
  addCalendarMonths,
  calendarDayDiff,
  daysInMonth,
  fromDbDate,
  parseCalendarDate,
  toDbDate,
  type CalendarDate,
} from '../dates';
import {
  RULES_VERSION,
  getJurisdictionSeed,
  getStateRule,
  isSupportedStateCode,
  mapLegacyJurisdictionCode,
} from './rules';
import {
  parseBuildingStateFields,
  type BuildingStateFields,
} from './state-fields';
import type {
  PeriodRule,
  SignatoryBlock,
  StateRule,
  StatutoryText,
  SupportedStateCode,
} from './types';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface MissingFieldItem {
  field: string;
  label: string;
  fixHint: string;
  target: 'building' | 'agency' | 'credential';
}

export interface ResolvedPeriod {
  from: Date;
  to: Date;
  fromIso: string;
  toIso: string;
  label: string;
  periodCode: string; // e.g. "2026-H2", "2026"
  isIncomplete: boolean;
}

export interface ResolveBuildingInput {
  id?: string;
  name?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  stateCode?: string | null;
  pincode?: string | null;
  district?: string | null;
  jurisdictionCode?: string | null;
  localAuthority?: string | null;
  occupancyType?: string | null;
  buildingHeight?: string | null;
  fscNumber?: string | null;
  fscDate?: Date | string | null;
  fscValidityDate?: Date | string | null;
  fireNocNumber?: string | null;
  fireNocIssueDate?: Date | string | null;
  fireNocExpiryDate?: Date | string | null;
  stateFields?: unknown;
  client?: {
    name?: string | null;
    contactPerson?: string | null;
  } | null;
}

export interface ResolveAgencyCredentialInput {
  stateCode?: string | null;
  licenseNumber?: string | null;
  expiryDate?: Date | string | null;
  verificationStatus?: string | null;
}

export interface ResolveOrgInput {
  id?: string;
  name?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  licenseNumber?: string | null;
  signatoryName?: string | null;
  signatoryDesignation?: string | null;
  agencyCredentials?: ResolveAgencyCredentialInput[] | null;
}

export interface ResolvedJurisdiction {
  supported: boolean;
  stateCode: SupportedStateCode | null;
  stateName: string | null;
  rule: StateRule | null;
  rulesVersion: string;
  templateKey: string;
  title: string;
  subtitle: string;
  isStatutory: boolean;
  isDraft: boolean;
  draftReason: string | null;
  banner: string | null;
  disclaimer: string;
  period: ResolvedPeriod;
  dueDate: Date | null;
  dueDateIso: string | null;
  dueDateLabel: string | null;
  citations: string[];
  signatoryBlocks: SignatoryBlock[];
  missing: MissingFieldItem[];
  blocked: boolean;
  blockReasons: string[];
  warnings: string[];
  legacyCode: string;
  refFormat: string;
  statutoryText: StatutoryText | null;
  forbiddenElements: string[];
  annexures: string[];
  checks: string[];
  stateFields: BuildingStateFields;
  resolvedLicenceNumber: string | null;
  resolvedLicenceExpiry: Date | null;
  verificationStatus: string | null;
  todoVerify: string[];
}

/**
 * Extract the IST (Asia/Kolkata, UTC+05:30) calendar date for any Date instant.
 */
export function getIstCalendarDate(now: Date): CalendarDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const y = Number(parts.find((p) => p.type === 'year')?.value ?? '2026');
  const m = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const d = Number(parts.find((p) => p.type === 'day')?.value ?? '1');
  return { year: y, month: m, day: d };
}

export function formatCalendarDateIndia(cal: CalendarDate): string {
  const dd = String(cal.day).padStart(2, '0');
  const mon = MONTH_SHORT[cal.month - 1] ?? 'Jan';
  return `${dd} ${mon} ${cal.year}`;
}

export function formatCalendarDateIso(cal: CalendarDate): string {
  const yyyy = String(cal.year).padStart(4, '0');
  const mm = String(cal.month).padStart(2, '0');
  const dd = String(cal.day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatIstDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const month = parts.find((p) => p.type === 'month')?.value ?? 'Jan';
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${day} ${month} ${year}, ${hour}:${minute} IST`;
}

function toCalendarDateOrNull(
  value: Date | string | null | undefined
): CalendarDate | null {
  if (!value) return null;
  if (value instanceof Date) {
    return getIstCalendarDate(value);
  }
  const iso = fromDbDate(value);
  return parseCalendarDate(iso || value);
}

function addCalMonths(cal: CalendarDate, months: number): CalendarDate {
  return parseCalendarDate(addCalendarMonths(cal, months)) ?? cal;
}

function addCalDays(cal: CalendarDate, days: number): CalendarDate {
  return parseCalendarDate(addCalendarDays(cal, days)) ?? cal;
}

function compareCal(a: CalendarDate, b: CalendarDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

function calToDate(cal: CalendarDate): Date {
  return toDbDate(cal) ?? new Date(Date.UTC(cal.year, cal.month - 1, cal.day, 12, 0, 0));
}

function makePeriod(
  fromCal: CalendarDate,
  toCal: CalendarDate,
  periodCode: string,
  isIncomplete: boolean
): ResolvedPeriod {
  return {
    from: calToDate(fromCal),
    to: calToDate(toCal),
    fromIso: formatCalendarDateIso(fromCal),
    toIso: formatCalendarDateIso(toCal),
    label: `${formatCalendarDateIndia(fromCal)} – ${formatCalendarDateIndia(toCal)}`,
    periodCode,
    isIncomplete,
  };
}

/**
 * Pure IST period calculator per seed `period_rule`.
 */
export function computeReportPeriod(
  periodRule: PeriodRule,
  now: Date,
  building: {
    fscDate?: Date | string | null;
    fscValidityDate?: Date | string | null;
  }
): ResolvedPeriod {
  const today = getIstCalendarDate(now);

  if (
    periodRule === 'MH_FIXED_HALF_YEAR' ||
    periodRule === 'FIXED_HALF_YEAR_JAN_JUL'
  ) {
    if (today.month === 1) {
      // January filing covers 01 Jul – 31 Dec of previous year
      const prevYear = today.year - 1;
      return makePeriod(
        { year: prevYear, month: 7, day: 1 },
        { year: prevYear, month: 12, day: 31 },
        `${prevYear}-H2`,
        false
      );
    }
    if (today.month === 7) {
      // July filing covers 01 Jan – 30 Jun of same year
      return makePeriod(
        { year: today.year, month: 1, day: 1 },
        { year: today.year, month: 6, day: 30 },
        `${today.year}-H1`,
        false
      );
    }
    if (today.month >= 2 && today.month <= 6) {
      // Most recently completed half-year: Jul–Dec of previous year
      const prevYear = today.year - 1;
      return makePeriod(
        { year: prevYear, month: 7, day: 1 },
        { year: prevYear, month: 12, day: 31 },
        `${prevYear}-H2`,
        false
      );
    }
    // Months 8..12: most recently completed half-year is Jan–Jun of same year
    return makePeriod(
      { year: today.year, month: 1, day: 1 },
      { year: today.year, month: 6, day: 30 },
      `${today.year}-H1`,
      false
    );
  }

  if (periodRule === 'CH_YEARLY_TO_JULY') {
    // Chandigarh: 01 Jul previous year – 30 Jun current year, due every July; first filing July 2027.
    if (today.year < 2027 || (today.year === 2027 && today.month < 7)) {
      const fromCal: CalendarDate = { year: 2026, month: 7, day: 1 };
      const toCal: CalendarDate = { year: 2027, month: 6, day: 30 };
      const isIncomplete = compareCal(today, toCal) < 0;
      return makePeriod(fromCal, toCal, '2027', isIncomplete);
    }
    if (today.month === 7) {
      const fromCal: CalendarDate = { year: today.year - 1, month: 7, day: 1 };
      const toCal: CalendarDate = { year: today.year, month: 6, day: 30 };
      return makePeriod(fromCal, toCal, String(today.year), false);
    }
    // Months 8..12: current ongoing cycle ends 30 Jun next year (draft until complete)
    // Months 1..6 (year >= 2028): current ongoing cycle ends 30 Jun this year (draft until complete)
    const endYear = today.month >= 8 ? today.year + 1 : today.year;
    const fromCal: CalendarDate = { year: endYear - 1, month: 7, day: 1 };
    const toCal: CalendarDate = { year: endYear, month: 6, day: 30 };
    const isIncomplete = compareCal(today, toCal) < 0;
    return makePeriod(fromCal, toCal, String(endYear), isIncomplete);
  }

  if (periodRule === 'ROLLING_12M_TO_ANNIVERSARY') {
    const anchor =
      toCalendarDateOrNull(building.fscDate) ??
      toCalendarDateOrNull(building.fscValidityDate);

    if (anchor) {
      // Find next anniversary >= today
      let candidate: CalendarDate = {
        year: today.year,
        month: anchor.month,
        day: Math.min(anchor.day, daysInMonth(today.year, anchor.month)),
      };
      if (compareCal(candidate, today) < 0) {
        const nextYr = today.year + 1;
        candidate = {
          year: nextYr,
          month: anchor.month,
          day: Math.min(anchor.day, daysInMonth(nextYr, anchor.month)),
        };
      }
      const fromCal = addCalDays(addCalMonths(candidate, -12), 1);
      return makePeriod(fromCal, candidate, String(candidate.year), false);
    }

    // Fallback: last 12 months ending today
    const fromCal = addCalDays(addCalMonths(today, -12), 1);
    return makePeriod(fromCal, today, String(today.year), false);
  }

  if (periodRule === 'ROLLING_6M') {
    const fromCal = addCalDays(addCalMonths(today, -6), 1);
    const half = today.month <= 6 ? 'H1' : 'H2';
    return makePeriod(fromCal, today, `${today.year}-${half}`, false);
  }

  // ROLLING_12M
  const fromCal = addCalDays(addCalMonths(today, -12), 1);
  return makePeriod(fromCal, today, String(today.year), false);
}

/**
 * Pure IST due-date calculator per state rules (used in Phase 2 & Phase 10).
 */
export function computeStateDueDate(
  stateCode: SupportedStateCode,
  now: Date,
  building: {
    fscDate?: Date | string | null;
    fscValidityDate?: Date | string | null;
    fireNocExpiryDate?: Date | string | null;
  },
  stateFields: BuildingStateFields
): CalendarDate | null {
  const today = getIstCalendarDate(now);

  if (stateCode === 'MH' || stateCode === 'UP') {
    // January and July windows
    if (today.month === 1) return { year: today.year, month: 1, day: 31 };
    if (today.month < 7) return { year: today.year, month: 7, day: 1 };
    if (today.month === 7) return { year: today.year, month: 7, day: 31 };
    return { year: today.year + 1, month: 1, day: 1 };
  }

  if (stateCode === 'DL' || stateCode === 'HR') {
    const anchor =
      toCalendarDateOrNull(building.fscDate) ??
      toCalendarDateOrNull(building.fscValidityDate);
    if (!anchor) return null;

    let nextAnniv: CalendarDate = {
      year: today.year,
      month: anchor.month,
      day: Math.min(anchor.day, daysInMonth(today.year, anchor.month)),
    };
    if (compareCal(nextAnniv, today) < 0) {
      const nextYr = today.year + 1;
      nextAnniv = {
        year: nextYr,
        month: anchor.month,
        day: Math.min(anchor.day, daysInMonth(nextYr, anchor.month)),
      };
    }
    return addCalDays(nextAnniv, -30);
  }

  if (stateCode === 'RJ') {
    const nocExp = toCalendarDateOrNull(building.fireNocExpiryDate);
    if (!nocExp) return null;
    return addCalDays(nocExp, -30);
  }

  if (stateCode === 'GJ') {
    const lastFso = toCalendarDateOrNull(stateFields.lastFsoInspectionDate);
    if (lastFso) {
      return addCalMonths(lastFso, 6);
    }
    return addCalMonths(today, 6);
  }

  if (stateCode === 'CH') {
    // July each year; first July is July 2027
    if (today.year < 2027 || (today.year === 2027 && today.month < 7)) {
      return { year: 2027, month: 7, day: 1 };
    }
    if (today.month === 7) {
      return { year: today.year, month: 7, day: 31 };
    }
    const targetYear = today.month > 7 ? today.year + 1 : today.year;
    return { year: targetYear, month: 7, day: 1 };
  }

  return null;
}

export function mapStateToLegacyJurisdictionCode(
  stateCode: SupportedStateCode | null,
  city?: string | null
): string {
  if (!stateCode) return 'GENERAL';
  const cleanCity = (city ?? '').trim().toLowerCase();
  if (stateCode === 'DL') return 'DELHI';
  if (
    stateCode === 'UP' &&
    (cleanCity.includes('noida') || cleanCity.includes('gautam buddh'))
  ) {
    return 'UP_NOIDA';
  }
  if (
    stateCode === 'HR' &&
    (cleanCity.includes('gurugram') || cleanCity.includes('gurgaon'))
  ) {
    return 'HR_GURUGRAM';
  }
  return 'GENERAL';
}

function isBlank(v: string | null | undefined): boolean {
  return !v || v.trim().length === 0;
}

function findStateCredential(
  org: ResolveOrgInput | null | undefined,
  stateCode: SupportedStateCode
): { licenseNumber: string | null; expiryDate: Date | null } {
  const creds = org?.agencyCredentials ?? [];
  const stateMatch = creds.find(
    (c) =>
      c.stateCode &&
      c.stateCode.trim().toUpperCase() === stateCode &&
      !isBlank(c.licenseNumber)
  );
  if (stateMatch) {
    return {
      licenseNumber: stateMatch.licenseNumber!.trim(),
      expiryDate: stateMatch.expiryDate ? new Date(stateMatch.expiryDate) : null,
    };
  }
  // Fallback to org-level licenseNumber when state matches org.state or single-state org
  if (!isBlank(org?.licenseNumber)) {
    const anyGenericCred = creds.find(
      (c) => !c.stateCode && !isBlank(c.licenseNumber)
    );
    return {
      licenseNumber: org!.licenseNumber!.trim(),
      expiryDate: anyGenericCred?.expiryDate
        ? new Date(anyGenericCred.expiryDate)
        : null,
    };
  }
  return { licenseNumber: null, expiryDate: null };
}

function checkMissingField(
  rawSpec: string,
  stateCode: SupportedStateCode,
  building: ResolveBuildingInput,
  org: ResolveOrgInput | null | undefined,
  stateFields: BuildingStateFields,
  licenceNumber: string | null,
  licenceExpiry: Date | null
): MissingFieldItem | null {
  const key = rawSpec.split(' ')[0].trim();

  switch (key) {
    case 'building.name':
      return isBlank(building.name)
        ? {
            field: key,
            label: 'Building name',
            fixHint: 'Add the building name in Building settings.',
            target: 'building',
          }
        : null;
    case 'building.addressLine':
      return isBlank(building.address) || building.address!.trim().length < 8
        ? {
            field: key,
            label: 'Complete premises address',
            fixHint: 'Add a full street/plot/sector address for this building.',
            target: 'building',
          }
        : null;
    case 'building.city':
      return isBlank(building.city)
        ? {
            field: key,
            label: 'Building city',
            fixHint: 'Select or enter the building city.',
            target: 'building',
          }
        : null;
    case 'building.state':
      return isBlank(building.stateCode) && isBlank(building.state)
        ? {
            field: key,
            label: 'Building state',
            fixHint: 'Select the building state.',
            target: 'building',
          }
        : null;
    case 'building.pincode':
      return isBlank(building.pincode) || !/^[1-9][0-9]{5}$/.test(building.pincode!.trim())
        ? {
            field: key,
            label: '6-digit PIN code',
            fixHint: 'Add a valid 6-digit PIN code for this building.',
            target: 'building',
          }
        : null;
    case 'building.occupancyType':
      return isBlank(building.occupancyType)
        ? {
            field: key,
            label: 'Occupancy type',
            fixHint: 'Set the building occupancy type (e.g. Residential, Business, Mercantile).',
            target: 'building',
          }
        : null;
    case 'building.heightM':
      return isBlank(building.buildingHeight)
        ? {
            field: key,
            label: 'Building height (m)',
            fixHint: 'Enter the building height in metres.',
            target: 'building',
          }
        : null;
    case 'building.fscNumber':
      return isBlank(building.fscNumber)
        ? {
            field: key,
            label:
              stateCode === 'MH'
                ? 'Final Fire Safety Approval / FSC number'
                : 'FSC number',
            fixHint: 'Add the Fire Safety Certificate number in FSC / NOC Ref.',
            target: 'building',
          }
        : null;
    case 'building.fscDate':
      return !building.fscDate
        ? {
            field: key,
            label: 'FSC issue date',
            fixHint: 'Add the FSC issue date for this building.',
            target: 'building',
          }
        : null;
    case 'building.fscValidityDate':
      return !building.fscValidityDate
        ? {
            field: key,
            label: 'FSC validity date',
            fixHint: 'Add the FSC validity / expiry date in FSC / NOC Ref.',
            target: 'building',
          }
        : null;
    case 'building.fireNocNumber':
      return isBlank(building.fireNocNumber) && isBlank(building.fscNumber)
        ? {
            field: key,
            label: 'Fire NOC number',
            fixHint: 'Add the Fire NOC number in FSC / NOC Ref.',
            target: 'building',
          }
        : null;
    case 'building.fireNocExpiryDate':
      return !building.fireNocExpiryDate && !building.fscValidityDate
        ? {
            field: key,
            label: 'Fire NOC expiry date',
            fixHint: 'Add the Fire NOC expiry date in FSC / NOC Ref.',
            target: 'building',
          }
        : null;
    case 'building.localAuthority':
      return isBlank(building.localAuthority)
        ? {
            field: key,
            label: 'Local fire authority',
            fixHint: 'Enter the local municipal / fire authority name.',
            target: 'building',
          }
        : null;
    case 'building.ownerName':
      return isBlank(stateFields.ownerName) &&
        isBlank(building.client?.name) &&
        isBlank(building.client?.contactPerson)
        ? {
            field: key,
            label: 'Owner / occupier name',
            fixHint: 'Add the building owner/occupier name.',
            target: 'building',
          }
        : null;
    case 'building.provisionalApprovalNo':
      return isBlank(stateFields.provisionalApprovalNo)
        ? {
            field: key,
            label: 'Provisional Fire Safety Approval no.',
            fixHint: 'Add the Provisional Approval number in building state details.',
            target: 'building',
          }
        : null;
    case 'building.occupancyGroup':
      return isBlank(stateFields.occupancyGroup)
        ? {
            field: key,
            label: 'Occupancy group (e.g. A-4, E-1)',
            fixHint: 'Add the NBC occupancy group in building state details.',
            target: 'building',
          }
        : null;
    case 'building.fireSafetyOfficerName':
      return isBlank(stateFields.fireSafetyOfficerName)
        ? {
            field: key,
            label: 'Fire Safety Officer name',
            fixHint: 'Add the Fire Safety Officer name if applicable.',
            target: 'building',
          }
        : null;
    case 'building.electricalSafetyAuditRef':
      return isBlank(stateFields.electricalSafetyAuditRef)
        ? {
            field: key,
            label: 'Electrical safety audit reference',
            fixHint: 'Add the electrical safety audit reference for Form A-8 particulars.',
            target: 'building',
          }
        : null;
    case 'building.liftSafetyAuditRef':
      return isBlank(stateFields.liftSafetyAuditRef)
        ? {
            field: key,
            label: 'Lift safety audit reference',
            fixHint: 'Add the lift safety audit reference for Form A-8 particulars.',
            target: 'building',
          }
        : null;

    // Agency fields
    case 'agency.legalName':
      return isBlank(org?.name)
        ? {
            field: key,
            label: 'Agency legal name',
            fixHint: 'Complete your agency name in Settings.',
            target: 'agency',
          }
        : null;
    case 'agency.fullAddress':
      return isBlank(org?.address)
        ? {
            field: key,
            label: 'Agency full address',
            fixHint: 'Add your agency office address in Settings.',
            target: 'agency',
          }
        : null;
    case 'agency.phone':
      return isBlank(org?.phone)
        ? {
            field: key,
            label: 'Agency phone number',
            fixHint: 'Add your agency phone number in Settings.',
            target: 'agency',
          }
        : null;
    case 'agency.email':
      return isBlank(org?.email)
        ? {
            field: key,
            label: 'Agency email address',
            fixHint: 'Add your agency email address in Settings.',
            target: 'agency',
          }
        : null;
    case 'agency.signatoryName':
      return isBlank(org?.signatoryName)
        ? {
            field: key,
            label: 'Agency signatory name',
            fixHint: 'Set the authorized signatory name in Settings.',
            target: 'agency',
          }
        : null;
    case 'agency.signatoryDesignation':
      return isBlank(org?.signatoryDesignation)
        ? {
            field: key,
            label: 'Agency signatory designation',
            fixHint: 'Set the authorized signatory designation in Settings.',
            target: 'agency',
          }
        : null;
    case 'agency.licenseNumber':
      if (stateCode === 'MH') {
        return isBlank(licenceNumber)
          ? {
              field: key,
              label: 'Add MFS licence number',
              fixHint: 'Add your Maharashtra Fire Service (MFS) licence number in Settings > Service Areas.',
              target: 'credential',
            }
          : null;
      }
      if (stateCode === 'CH') {
        return isBlank(licenceNumber)
          ? {
              field: key,
              label: 'Add Chandigarh Licensed Agency licence number',
              fixHint: 'Add your Chandigarh licence number in Settings > Service Areas.',
              target: 'credential',
            }
          : null;
      }
      // UP Qualified Agency licence is advisory unless issuing Form A-4
      return isBlank(licenceNumber)
        ? {
            field: key,
            label: 'UP Qualified Agency licence number (optional for maintenance report)',
            fixHint: 'Add your UP Qualified Agency licence number in Settings if issuing Form A-4.',
            target: 'credential',
          }
        : null;
    case 'agency.licenseValidTo':
      return !licenceExpiry
        ? {
            field: key,
            label: 'Agency licence validity date',
            fixHint: 'Add the licence valid-to date in Settings > Service Areas.',
            target: 'credential',
          }
        : null;
    case 'agency.dscSerial':
      return isBlank(stateFields.dscSerial)
        ? {
            field: key,
            label: 'Registered DSC serial / reference',
            fixHint: 'Record the DSC registered on your MFS licence.',
            target: 'credential',
          }
        : null;
    default:
      return null;
  }
}

// Core fields that must block report generation when absent (per Phase 2 + Phase 9 item 6)
const HARD_BLOCKING_KEYS = new Set([
  'building.name',
  'building.addressLine',
  'building.city',
  'building.pincode',
  'agency.legalName',
  'agency.fullAddress',
  'agency.phone',
]);

/**
 * Server-side authoritative jurisdiction resolver.
 * Never infers state from address text: uses `building.stateCode` first,
 * falling back only to `legacy_jurisdiction_map[building.jurisdictionCode]`.
 */
export function resolveJurisdiction(
  building: ResolveBuildingInput,
  org: ResolveOrgInput | null | undefined,
  now: Date = new Date()
): ResolvedJurisdiction {
  const seed = getJurisdictionSeed();

  // 1. Determine stateCode strictly from building.stateCode or legacy_jurisdiction_map
  let resolvedStateCode: SupportedStateCode | null = null;
  if (building.stateCode && isSupportedStateCode(building.stateCode)) {
    resolvedStateCode = building.stateCode.trim().toUpperCase() as SupportedStateCode;
  } else if (!building.stateCode && building.jurisdictionCode) {
    resolvedStateCode = mapLegacyJurisdictionCode(building.jurisdictionCode);
  }

  const rule = resolvedStateCode ? getStateRule(resolvedStateCode) ?? null : null;
  const stateFields = parseBuildingStateFields(resolvedStateCode, building.stateFields);

  // 2. Unsupported or unknown state -> GENERIC_SERVICE_REPORT_V1
  if (!rule || !resolvedStateCode) {
    const period = computeReportPeriod('ROLLING_12M', now, building);
    const warnings: string[] = [
      building.state && building.state.trim()
        ? `State "${building.state.trim()}" is outside VigilAMC's 7 supported states (MH, DL, UP, HR, RJ, GJ, CH). Generating a generic service report only.`
        : `No supported state is set for this building. Generating a generic service report only.`,
    ];

    const missing: MissingFieldItem[] = [];
    for (const k of [
      'building.name',
      'building.addressLine',
      'building.city',
      'agency.legalName',
      'agency.fullAddress',
      'agency.phone',
    ]) {
      const m = checkMissingField(k, 'DL', building, org, stateFields, null, null);
      if (m) missing.push(m);
    }

    return {
      supported: false,
      stateCode: null,
      stateName: building.state?.trim() || null,
      rule: null,
      rulesVersion: RULES_VERSION,
      templateKey: seed.unsupported_policy.generic_template_key,
      title: seed.unsupported_policy.generic_title,
      subtitle: 'Private equipment inspection and maintenance service record.',
      isStatutory: false,
      isDraft: false,
      draftReason: null,
      banner: seed.unsupported_policy.generic_banner,
      disclaimer: seed.unsupported_policy.generic_banner,
      period,
      dueDate: null,
      dueDateIso: null,
      dueDateLabel: null,
      citations: [],
      signatoryBlocks: [
        {
          role: 'AGENCY_SIGNATORY',
          fields: ['name', 'designation', 'signature', 'seal'],
        },
        {
          role: 'OWNER_OR_OCCUPIER_ACK',
          fields: ['name', 'designation', 'signature', 'date'],
        },
      ],
      missing,
      blocked: false,
      blockReasons: [],
      warnings,
      legacyCode: 'GENERAL',
      refFormat: 'VAMC/GEN/SRV/{YYYY}/{SEQ:5}',
      statutoryText: null,
      forbiddenElements: [...seed.unsupported_policy.forbidden_words],
      annexures: ['Equipment register by system', 'Service records', 'Dated photographs'],
      checks: [],
      stateFields,
      resolvedLicenceNumber: null,
      resolvedLicenceExpiry: null,
      verificationStatus: null,
      todoVerify: [],
    };
  }

  // 3. Supported state resolution
  const report = rule.report;
  const period = computeReportPeriod(report.period_rule, now, building);
  const dueCal = computeStateDueDate(resolvedStateCode, now, building, stateFields);
  const { licenseNumber, expiryDate } = findStateCredential(org, resolvedStateCode);

  const warnings: string[] = [];
  const blockReasons: string[] = [];
  const missing: MissingFieldItem[] = [];

  let templateKey = report.template_key;
  let title = report.title;
  let subtitle = report.subtitle;
  let isStatutory = report.is_statutory;
  let isDraft = period.isIncomplete;
  let draftReason: string | null = period.isIncomplete
    ? `DRAFT — reporting period (${period.label}) is not yet complete.`
    : null;
  let banner: string | null = isStatutory
    ? null
    : seed.templates_shared.SUPPORTING_REPORT_BANNER;

  let refFormat = report.ref_format;

  // Chandigarh gate: fallback to CH_ANNUAL_SUPPORT_V1 until statutory_text === 'LOADED' AND Chandigarh licence present
  if (resolvedStateCode === 'CH') {
    const textLoaded = report.statutory_text?.status === 'LOADED';
    if (!textLoaded || !licenseNumber) {
      templateKey = report.fallback_template_key ?? 'CH_ANNUAL_SUPPORT_V1';
      refFormat = 'VAMC/CH/AMR/{YYYY}/{SEQ:5}';
      isStatutory = false;
      title = 'Annual Fire Safety Inspection & Maintenance Report';
      subtitle =
        'Maintenance record supporting Form F under Chandigarh Fire and Emergency Services Rules, 2026';
      banner =
        'Prepared by the servicing agency. Supports Form F; not a certificate.';
      if (!textLoaded) {
        warnings.push(
          'Chandigarh Form F statutory wording is not yet loaded from the Gazette. Falling back to supporting maintenance report.'
        );
      }
      if (!licenseNumber) {
        warnings.push(
          'Chandigarh Licensed Agency licence number is not set. Falling back to supporting maintenance report.'
        );
      }
    }
  }

  // Maharashtra statutory wording check: NEEDS_GAZETTE_COMPARE / NOT_LOADED -> must be marked DRAFT
  if (
    isStatutory &&
    report.statutory_text &&
    (report.statutory_text.status === 'NEEDS_GAZETTE_COMPARE' ||
      report.statutory_text.status === 'NOT_LOADED')
  ) {
    isDraft = true;
    draftReason = 'DRAFT — wording not verified against official Gazette';
    warnings.push(
      'Statutory wording has not yet been verified against the official Gazette; output is stamped DRAFT.'
    );
  }

  // Check required building + agency fields
  for (const fieldSpec of [
    ...report.required_building_fields,
    ...report.required_agency_fields,
  ]) {
    const item = checkMissingField(
      fieldSpec,
      resolvedStateCode,
      building,
      org,
      stateFields,
      licenseNumber,
      expiryDate
    );
    if (item) {
      missing.push(item);
      if (HARD_BLOCKING_KEYS.has(item.field)) {
        blockReasons.push(`Missing required field: ${item.label}`);
      }
    }
  }

  // Statutory licence enforcement (MH Form B, and CH Form F if unlocked)
  if (isStatutory) {
    if (!licenseNumber) {
      const msg =
        resolvedStateCode === 'MH'
          ? 'Add MFS licence number'
          : `Add ${rule.name} agency licence number`;
      if (!blockReasons.includes(msg)) {
        blockReasons.push(msg);
      }
    } else if (expiryDate) {
      const expCal = toCalendarDateOrNull(expiryDate);
      const todayCal = getIstCalendarDate(now);
      if (expCal && compareCal(expCal, todayCal) < 0) {
        const threeMonthsAfterExp = addCalMonths(expCal, 3);
        if (compareCal(todayCal, threeMonthsAfterExp) > 0) {
          blockReasons.push(
            `${rule.name} agency licence expired more than 3 months ago (${formatCalendarDateIndia(expCal)}). Renew licence before issuing statutory certificate.`
          );
        } else {
          warnings.push(
            `${rule.name} agency licence expired on ${formatCalendarDateIndia(expCal)} (within 3-month grace window per MFS guideline para 2). Renew promptly.`
          );
        }
      }
    }
  }

  // State-specific advisories
  if (resolvedStateCode === 'DL') {
    warnings.push(
      'Delhi Fire Service (Amendment) Rules, 2025 commencement is pending verification (deferred to 20 May 2027 per Home Dept notification).'
    );
    if (stateFields.agencyIsEmpanelledAuditor) {
      warnings.push(
        'Conflict warning: An AMC agency cannot act as the empanelled Fire Safety Auditor for a building it maintains.'
      );
    }
  }

  if (resolvedStateCode === 'RJ' && building.fireNocExpiryDate) {
    const nocCal = toCalendarDateOrNull(building.fireNocExpiryDate);
    if (nocCal) {
      const todayCal = getIstCalendarDate(now);
      const daysLeft = calendarDayDiff(nocCal, todayCal);
      if (daysLeft <= 45) {
        warnings.push(
          `Fire NOC expires on ${formatCalendarDateIndia(nocCal)} (${daysLeft} days). Apply online at least 15 days before expiry (per public notice).`
        );
      }
    }
  }

  if (resolvedStateCode === 'GJ' && building.fscValidityDate) {
    const fscCal = toCalendarDateOrNull(building.fscValidityDate);
    if (fscCal) {
      const todayCal = getIstCalendarDate(now);
      const twoMonthsBefore = addCalMonths(fscCal, -2);
      if (compareCal(todayCal, twoMonthsBefore) >= 0) {
        warnings.push(
          `Gujarat FSC expires on ${formatCalendarDateIndia(fscCal)}. Owner must apply for FSC renewal at least 2 months before expiry.`
        );
      }
    }
  }

  const todayIst = getIstCalendarDate(now);
  if (
    resolvedStateCode === 'MH' &&
    todayIst.month !== 1 &&
    todayIst.month !== 7
  ) {
    warnings.push(
      'Maharashtra Form B is statutorily issued in January (for Jul–Dec) and July (for Jan–Jun). Showing the most recently completed half-year.'
    );
  }

  const blocked = blockReasons.length > 0;

  return {
    supported: true,
    stateCode: resolvedStateCode,
    stateName: rule.name,
    rule,
    rulesVersion: RULES_VERSION,
    templateKey,
    title,
    subtitle,
    isStatutory,
    isDraft,
    draftReason,
    banner,
    disclaimer: report.disclaimer,
    period,
    dueDate: dueCal ? toDbDate(dueCal) : null,
    dueDateIso: dueCal ? formatCalendarDateIso(dueCal) : null,
    dueDateLabel: dueCal ? formatCalendarDateIndia(dueCal) : null,
    citations: [...report.legal_citations],
    signatoryBlocks: report.signatory_blocks,
    missing,
    blocked,
    blockReasons,
    warnings,
    legacyCode: mapStateToLegacyJurisdictionCode(resolvedStateCode, building.city),
    refFormat,
    statutoryText: isStatutory ? report.statutory_text ?? null : null,
    forbiddenElements: [...report.forbidden_elements],
    annexures: [...report.annexures],
    checks: [...report.checks],
    stateFields,
    resolvedLicenceNumber: licenseNumber,
    resolvedLicenceExpiry: expiryDate,
    verificationStatus: rule.verification.status,
    todoVerify: [...rule.verification.todo_verify],
  };
}
