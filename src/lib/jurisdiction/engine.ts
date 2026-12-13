import { addCalendarDays, addCalendarMonths, calendarDayDiff, daysInMonth, parseCalendarDate } from '@/lib/dates';
import { getCatalogRule, listJurisdictionRules, stateName } from './catalog';
import type {
  FilingReminder,
  JurisdictionRule,
  LicenceFacts,
  MissingField,
  ReportKind,
  Resolution,
  ResolveInput,
  ResolvedPeriod,
  SiteFacts,
} from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isJurisdictionEngineV2Enabled(org: { jurisdictionEngineV2?: boolean | null } | null | undefined): boolean {
  return Boolean(org?.jurisdictionEngineV2);
}

export function ymd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatInDate(iso: string | null | undefined): string {
  const parts = parseCalendarDate(iso);
  if (!parts) return '—';
  return `${parts.day} ${MONTHS[parts.month - 1]} ${parts.year}`;
}

function compareIso(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Most recently completed half-year on `asOf` (the half that has already ended). */
export function completedHalfYear(asOf: string): ResolvedPeriod {
  const parts = parseCalendarDate(asOf);
  if (!parts) return { from: null, to: null, label: null, missingAnchor: 'asOf' };
  // Jan–Jun: H2 of the previous year has ended. Jul–Dec: H1 of this year has ended.
  if (parts.month <= 6) {
    const from = ymd(parts.year - 1, 7, 1);
    const to = ymd(parts.year - 1, 12, 31);
    return { from, to, label: `${formatInDate(from)} – ${formatInDate(to)}`, missingAnchor: null };
  }
  const from = ymd(parts.year, 1, 1);
  const to = ymd(parts.year, 6, 30);
  return { from, to, label: `${formatInDate(from)} – ${formatInDate(to)}`, missingAnchor: null };
}

function periodBetween(from: string, to: string): ResolvedPeriod {
  return { from, to, label: `${formatInDate(from)} – ${formatInDate(to)}`, missingAnchor: null };
}

function lastAnniversary(anchorIso: string, asOf: string): string | null {
  const anchor = parseCalendarDate(anchorIso);
  const today = parseCalendarDate(asOf);
  if (!anchor || !today) return null;
  let year = today.year;
  let day = Math.min(anchor.day, daysInMonth(year, anchor.month));
  let candidate = ymd(year, anchor.month, day);
  if (compareIso(candidate, asOf) > 0) {
    year -= 1;
    day = Math.min(anchor.day, daysInMonth(year, anchor.month));
    candidate = ymd(year, anchor.month, day);
  }
  if (compareIso(candidate, anchorIso.slice(0, 10)) < 0) return null;
  return candidate;
}

function previousCalendarYear(asOf: string): ResolvedPeriod {
  const parts = parseCalendarDate(asOf);
  if (!parts) return { from: null, to: null, label: null, missingAnchor: 'asOf' };
  return periodBetween(ymd(parts.year - 1, 1, 1), ymd(parts.year - 1, 12, 31));
}

export function computePeriod(
  rule: Pick<JurisdictionRule, 'periodRule'>,
  asOf: string,
  site: SiteFacts,
  lastReportDate?: string | null
): ResolvedPeriod {
  const ruleName = rule.periodRule;
  if (ruleName === 'FIXED_HALF_YEAR') return completedHalfYear(asOf);

  if (ruleName === 'ROLLING_12M_FROM_FSC_ANNIVERSARY' || ruleName === 'ROLLING_12M_FROM_NOC') {
    const anchor = site.nocIssueDate || site.nocValidTo || null;
    if (!anchor) {
      return {
        from: null,
        to: null,
        label: null,
        missingAnchor: ruleName === 'ROLLING_12M_FROM_NOC' ? 'site.noc_issue_date' : 'site.fsc_anniversary',
      };
    }
    const anniversary = lastAnniversary(anchor, asOf);
    if (!anniversary) {
      const from = anchor.slice(0, 10);
      return periodBetween(from, asOf.slice(0, 10));
    }
    const from = addCalendarMonths(anniversary, -12);
    return periodBetween(from, anniversary);
  }

  if (ruleName === 'ROLLING_6M') {
    const from = addCalendarMonths(asOf, -6);
    return periodBetween(from, asOf.slice(0, 10));
  }

  if (ruleName === 'FIXED_YEAR_JUL') {
    const parts = parseCalendarDate(asOf);
    if (!parts) return { from: null, to: null, label: null, missingAnchor: 'asOf' };
    if (parts.month >= 7) return periodBetween(ymd(parts.year - 1, 7, 1), ymd(parts.year, 6, 30));
    return periodBetween(ymd(parts.year - 2, 7, 1), ymd(parts.year - 1, 6, 30));
  }

  if (ruleName === 'BY_RISK_CATEGORY') {
    const risk = String(site.riskCategory || '').toUpperCase();
    if (risk.includes('HIGH')) return completedHalfYear(asOf);
    return previousCalendarYear(asOf);
  }

  if (ruleName === 'SINCE_LAST_RENEWAL') {
    const anchor = site.nocIssueDate || site.amcFrom;
    if (!anchor) return { from: null, to: null, label: null, missingAnchor: 'site.noc_issue_date' };
    return periodBetween(anchor.slice(0, 10), asOf.slice(0, 10));
  }

  if (ruleName === 'SINCE_LAST_REPORT' || ruleName === 'PER_AMC_VISIT') {
    const anchor = lastReportDate || site.amcFrom || addCalendarMonths(asOf, -12);
    return periodBetween(String(anchor).slice(0, 10), asOf.slice(0, 10));
  }

  return { from: null, to: null, label: null, missingAnchor: ruleName };
}

export function resolveNextDue(input: {
  lastServiceDate?: string | Date | null;
  intervalMonths?: number | null;
  storedNextDue?: string | Date | null;
  overrideReason?: string | null;
}): {
  nextDue: string | null;
  source: 'cycle' | 'override' | 'missing';
  corrected: boolean;
  note: string | null;
} {
  const interval = Number(input.intervalMonths) || 12;
  const last = input.lastServiceDate ? String(input.lastServiceDate).slice(0, 10) : '';
  const lastParts = parseCalendarDate(last);
  const storedRaw = input.storedNextDue ? String(input.storedNextDue).slice(0, 10) : '';
  const stored = parseCalendarDate(storedRaw) ? storedRaw : null;
  const reason = String(input.overrideReason || '').trim();

  if (!lastParts) {
    return {
      nextDue: stored,
      source: stored ? 'override' : 'missing',
      corrected: false,
      note: stored && reason ? reason : null,
    };
  }

  const computed = addCalendarMonths(ymd(lastParts.year, lastParts.month, lastParts.day), interval);
  if (reason && stored && stored !== computed) {
    return {
      nextDue: stored,
      source: 'override',
      corrected: false,
      note: `Next due overridden: ${reason}`,
    };
  }
  const corrected = Boolean(stored && stored !== computed);
  return {
    nextDue: computed,
    source: 'cycle',
    corrected,
    note: corrected
      ? `Next due is last service plus ${interval} months. The stored date was not used because no override reason was recorded.`
      : null,
  };
}

export function formatRef(
  template: string,
  parts: { year: number; half: 'H1' | 'H2'; seq: number }
): string {
  return template
    .replace(/\{YYYY\}/g, String(parts.year))
    .replace(/\{H1\|H2\}/g, parts.half)
    .replace(/\{SEQ:(\d+)\}/g, (_, width: string) => String(parts.seq).padStart(Number(width) || 5, '0'));
}

export function halfForPeriod(period: ResolvedPeriod): 'H1' | 'H2' {
  const end = parseCalendarDate(period.to);
  if (!end) return 'H1';
  return end.month <= 6 ? 'H1' : 'H2';
}

export function refPrefix(template: string, year: number, half: 'H1' | 'H2'): string {
  return formatRef(template, { year, half, seq: 1 }).replace(/\d+$/, '');
}

const FIELD_MESSAGES: Record<string, string> = {
  'site.address_line1': 'Add the site address',
  'site.city': 'Add the site city',
  'site.district': 'Add the site district',
  'site.pin': 'Add a 6-digit PIN',
  'site.state_code': 'Set the site state',
  'site.occupancy_group': 'Add the occupancy group',
  'site.occupancy_subdivision': 'Add the occupancy sub-division',
  'site.height_m': 'Add the building height in metres',
  'site.floors': 'Add the number of floors',
  'client.legal_name': 'Add the client legal name',
  'client.owner_or_occupier_name': 'Add the owner or occupier name',
  'agency.legal_name': 'Add the agency legal name',
  'agency.address': 'Add the agency address',
  'agency.phone': 'Add the agency phone number',
  'signatory.name': 'Add a signatory name',
  'signatory.designation': 'Add the signatory designation',
  'signatory.qualification': 'Add the signatory qualification',
  'signatory.dsc_serial': 'Add the signatory DSC serial',
  'inspection.date': 'Record an inspection date',
  'equipment.count>0': 'Register at least one piece of equipment',
  'agency.license_valid_to': 'Add the licence valid-to date',
  'site.final_fire_approval_no': 'Add the final fire approval number',
  'site.final_fire_approval_date': 'Add the final fire approval date',
  'site.provisional_fire_approval_no': 'Add the provisional fire approval number',
  'amc.order_ref': 'Add the AMC order reference',
  'amc.period': 'Add the AMC period',
  'amc.systems_covered': 'Add the systems covered by the AMC',
  'photos.dated>=required_set': 'Add dated inspection photos',
  'site.fsc_no': 'Add the Fire NOC or FSC number',
  'site.fsc_valid_to': 'Add the Fire NOC or FSC valid-to date',
  'site.fsc_date': 'Add the FSC issue date',
  'site.fsc_anniversary': 'Add the FSC issue date so the reporting period can be calculated',
  'site.noc_issue_date': 'Add the approval issue date',
  'site.fire_safety_officer_name': 'Add the fire safety officer name',
  'site.electrical_audit_ref': 'Add the electrical audit reference',
  'site.lift_audit_ref': 'Add the lift audit reference',
  'signatory.fso_category': 'Add the FSO category',
  'signatory.fso_reg_no': 'Add the FSO registration number',
  'site.mock_drill_date': 'Add the mock drill date',
};

function present(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'number') return !Number.isNaN(value);
  if (Array.isArray(value)) return value.length > 0;
  return String(value).trim().length > 0;
}

function fieldValue(field: string, input: ResolveInput): unknown {
  const site = input.site;
  const licenceMatch = field.match(/^agency\.license_no\(([^)]+)\)$/);
  if (licenceMatch) return input.licence?.number;
  if (field === 'equipment.count>0') return input.equipmentCount > 0 ? input.equipmentCount : null;
  if (field === 'photos.dated>=required_set') return input.photoCount > 0 ? input.photoCount : null;
  if (field === 'amc.period') return site.amcFrom && site.amcTo ? `${site.amcFrom}/${site.amcTo}` : null;
  if (field === 'amc.systems_covered') return site.amcSystems && site.amcSystems.length > 0 ? site.amcSystems : null;
  if (field === 'amc.order_ref') return site.amcOrderRef;
  if (field === 'site.pin') {
    const pin = String(site.pin || '').trim();
    return /^\d{6}$/.test(pin) ? pin : null;
  }
  const map: Record<string, unknown> = {
    'site.address_line1': site.addressLine1,
    'site.city': site.city,
    'site.district': site.district,
    'site.state_code': site.stateCode,
    'site.occupancy_group': site.occupancyGroup,
    'site.occupancy_subdivision': site.occupancySubdivision,
    'site.height_m': site.heightM,
    'site.floors': site.floors,
    'client.legal_name': input.clientLegalName,
    'client.owner_or_occupier_name': site.ownerName,
    'agency.legal_name': input.agency.legalName,
    'agency.address': input.agency.address,
    'agency.phone': input.agency.phone,
    'agency.license_valid_to': input.licence?.validTo,
    'signatory.name': input.signatory.name,
    'signatory.designation': input.signatory.designation,
    'signatory.qualification': input.signatory.qualification,
    'signatory.dsc_serial': input.signatory.dscSerial,
    'inspection.date': input.inspectionDate,
    'site.final_fire_approval_no': site.finalApprovalNo,
    'site.final_fire_approval_date': site.finalApprovalDate,
    'site.provisional_fire_approval_no': site.provisionalApprovalNo,
    'site.fsc_no': site.fscNo || site.nocNo,
    'site.fsc_valid_to': site.nocValidTo,
    'site.fsc_date': site.nocIssueDate,
    'site.fire_safety_officer_name': site.fsoName,
    'site.electrical_audit_ref': site.electricalAuditRef,
    'site.lift_audit_ref': site.liftAuditRef,
    'signatory.fso_category': input.signatory.fsoCategory,
    'signatory.fso_reg_no': input.signatory.fsoRegNo,
    'site.mock_drill_date': site.mockDrillDate,
  };
  return map[field];
}

function fixLinkFor(field: string, siteId?: string | null): string {
  if (field.startsWith('agency.') || field.startsWith('signatory.')) return '/dashboard?settings=jurisdiction';
  if (siteId) return `/dashboard?site=${encodeURIComponent(siteId)}`;
  return '/dashboard?panel=sites';
}

export function missingRequiredFields(rule: JurisdictionRule, input: ResolveInput): MissingField[] {
  const missing: MissingField[] = [];
  for (const field of rule.requiredFields) {
    if (!present(fieldValue(field, input))) {
      const licenceMatch = field.match(/^agency\.license_no\(([^)]+)\)$/);
      const message = licenceMatch
        ? `Add the ${licenceMatch[1]} licence number`
        : FIELD_MESSAGES[field] || `Add ${field}`;
      missing.push({ field, message, fixLink: fixLinkFor(field, input.site.id) });
    }
  }
  return missing;
}

export function graceMonthsFor(rule: JurisdictionRule): number {
  const blob = rule.extraChecks.join(' ').toLowerCase();
  if (rule.code === 'MH' || /3 months/.test(blob)) return 3;
  return 0;
}

export function licenceAllowsGeneration(
  rule: JurisdictionRule,
  licence: LicenceFacts | null,
  asOf: string,
  licenceRequired: boolean
): { state: Resolution['licenceState']; block: boolean; warning: string | null } {
  if (!licenceRequired) {
    if (!licence?.number) return { state: 'not_required', block: false, warning: null };
  }
  if (!licence?.number) return { state: 'missing', block: licenceRequired, warning: null };
  if (!licence.validTo) {
    return {
      state: 'missing',
      block: licenceRequired,
      warning: null,
    };
  }
  const validTo = licence.validTo.slice(0, 10);
  if (compareIso(validTo, asOf) >= 0) return { state: 'valid', block: false, warning: null };
  const grace = graceMonthsFor(rule);
  const graceEnd = addCalendarMonths(validTo, grace);
  if (grace > 0 && compareIso(asOf.slice(0, 10), graceEnd) <= 0) {
    return {
      state: 'grace',
      block: false,
      warning: `Licence expired on ${formatInDate(validTo)}. ${rule.name} allows up to ${grace} months after expiry. Renew it.`,
    };
  }
  return { state: 'expired', block: true, warning: null };
}

/** Verbatim statutory paragraphs are not in the seed. Placeholders stay omitted. */
export function statutoryBodyAvailable(rule: JurisdictionRule): boolean {
  const text = rule.declarationTemplateText || '';
  if (!rule.statutoryTextLocked) return false;
  if (/TODO_VERIFY/i.test(text)) return false;
  if (/loaded verbatim|locked statutory text/i.test(text)) return false;
  if (text.trim().length < 80) return false;
  return true;
}

export function effectiveReportKind(rule: JurisdictionRule): { kind: ReportKind; omitted: boolean } {
  if (rule.reportKind === 'STATUTORY_CERTIFICATE' && !statutoryBodyAvailable(rule)) {
    return { kind: 'SUPPORTING_MAINTENANCE_REPORT', omitted: true };
  }
  if (rule.reportKind === 'OWNER_FILING_WITH_AGENCY_REPORT' && /TODO_VERIFY/i.test(rule.declarationTemplateText)) {
    return { kind: 'OWNER_FILING_WITH_AGENCY_REPORT', omitted: true };
  }
  return { kind: rule.reportKind, omitted: false };
}

export function forbiddenPhrases(elements: string[]): string[] {
  const phrases: string[] = [];
  for (const raw of elements) {
    const el = String(raw || '').trim();
    if (!/^words:/i.test(el)) continue;
    const rest = el.replace(/^words:/i, '');
    for (const part of rest.split('/')) {
      const phrase = part.replace(/\(.*$/, '').trim();
      if (phrase) phrases.push(phrase);
    }
  }
  return phrases;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function lintForbidden(text: string, elements: string[]): { ok: boolean; hits: string[] } {
  const hits: string[] = [];
  for (const phrase of forbiddenPhrases(elements)) {
    const parts = phrase.split(/\s+/).map(escapeRegExp);
    const re = new RegExp(`\\b${parts.join('[\\s\\-]+')}\\b`, 'i');
    if (re.test(text)) hits.push(phrase);
  }
  return { ok: hits.length === 0, hits };
}

export function printableTitle(rule: JurisdictionRule, effectiveKind: ReportKind): string {
  let title = rule.reportLabel.split('(')[0].replace(/[:\s]+$/, '').trim();
  if (effectiveKind !== 'STATUTORY_CERTIFICATE') {
    title = title.replace(/certificate/gi, 'record');
  }
  const lint = lintForbidden(title, rule.forbiddenElements);
  if (!lint.ok) {
    if (rule.group === 'C' || effectiveKind === 'GENERIC_SERVICE_REPORT') {
      return 'Fire Safety Equipment Service Report';
    }
    return 'Fire Safety Inspection and Maintenance Report';
  }
  if (rule.group === 'C' || effectiveKind === 'GENERIC_SERVICE_REPORT') {
    return 'Fire Safety Equipment Service Report';
  }
  return title;
}

export function chipFormLabel(rule: JurisdictionRule): string {
  if (rule.formNumber && !/TODO|None/i.test(rule.formNumber)) {
    const match = rule.formNumber.match(/^(Form[-\s]?[A-Z0-9()]+|Annexure-[IVX]+)/i);
    if (match && !/TODO/i.test(match[1])) return match[1].replace(/\s+/g, ' ').trim();
  }
  const head = rule.reportLabel.split('(')[0].replace(/[:\s]+$/, '').trim();
  return head;
}

export function filingReminders(input: {
  rule: JurisdictionRule;
  site: SiteFacts;
  asOf: string;
  licenceValidTo?: string | null;
}): FilingReminder[] {
  const reminders: FilingReminder[] = [];
  const asOfParts = parseCalendarDate(input.asOf);
  if (!asOfParts) return reminders;

  for (const window of input.rule.filingWindows) {
    if (typeof window.month === 'number') {
      const filing = ymd(window.month === 1 ? asOfParts.year + (asOfParts.month > 1 ? 1 : 0) : asOfParts.year, window.month, 1);
      // If that filing month already passed this year, the next one is next year (except we already bumped January).
      let due = filing;
      if (compareIso(due, input.asOf) < 0) {
        due = ymd(parseCalendarDate(due)!.year + 1, window.month, 1);
      }
      const days = calendarDayDiff(due, input.asOf);
      if (days <= 45 && days >= -7) {
        reminders.push({
          kind: 'FILING_WINDOW',
          stateCode: input.rule.code,
          title: `${input.rule.name} filing window`,
          dueOn: due,
          remindFrom: addCalendarDays(due, -30),
          detail: days >= 0 ? `Filing month opens in ${days} days` : `Filing month started ${Math.abs(days)} days ago`,
        });
      }
    }
    if (window.anchor === 'FSC_ANNIVERSARY' || window.anchor === 'NOC_EXPIRY') {
      const anchor = window.anchor === 'NOC_EXPIRY' ? input.site.nocValidTo : input.site.nocIssueDate || input.site.nocValidTo;
      if (anchor) {
        const next = window.anchor === 'NOC_EXPIRY' ? anchor.slice(0, 10) : nextAnniversary(anchor, input.asOf);
        if (next) {
          const lead = window.before_days ?? 30;
          const days = calendarDayDiff(next, input.asOf);
          if (days <= lead && days >= -7) {
            reminders.push({
              kind: window.anchor,
              stateCode: input.rule.code,
              title: window.anchor === 'NOC_EXPIRY' ? `${input.rule.name} approval expiry` : `${input.rule.name} anniversary filing`,
              dueOn: next,
              remindFrom: addCalendarDays(next, -lead),
              detail: days >= 0 ? `Due in ${days} days` : `Passed ${Math.abs(days)} days ago`,
            });
          }
        }
      }
    }
  }

  if (input.licenceValidTo) {
    const days = calendarDayDiff(input.licenceValidTo, input.asOf);
    if (days <= 60 && days >= -1) {
      reminders.push({
        kind: 'LICENCE_EXPIRY',
        stateCode: input.rule.code,
        title: `${input.rule.name} agency licence expiry`,
        dueOn: input.licenceValidTo.slice(0, 10),
        remindFrom: addCalendarDays(input.licenceValidTo, -60),
        detail: days >= 0 ? `Licence expires in ${days} days` : 'Licence expiry has passed',
      });
    }
  }

  if (input.rule.group === 'C' && input.site.nocValidTo) {
    const days = calendarDayDiff(input.site.nocValidTo, input.asOf);
    if (days <= 60 && days >= -7) {
      reminders.push({
        kind: 'CLIENT_EXPIRY',
        stateCode: input.rule.code,
        title: `${input.rule.name} client-entered expiry`,
        dueOn: input.site.nocValidTo.slice(0, 10),
        remindFrom: addCalendarDays(input.site.nocValidTo, -30),
        detail: 'Reminder uses the expiry date entered for this site',
      });
    }
  }

  return reminders;
}

function nextAnniversary(anchorIso: string, asOf: string): string | null {
  const anchor = parseCalendarDate(anchorIso);
  const today = parseCalendarDate(asOf);
  if (!anchor || !today) return null;
  let year = today.year;
  let day = Math.min(anchor.day, daysInMonth(year, anchor.month));
  let candidate = ymd(year, anchor.month, day);
  if (compareIso(candidate, asOf) < 0) {
    year += 1;
    day = Math.min(anchor.day, daysInMonth(year, anchor.month));
    candidate = ymd(year, anchor.month, day);
  }
  return candidate;
}

function licenceIsRequired(rule: JurisdictionRule): boolean {
  return rule.requiredFields.some((field) => field.startsWith('agency.license_no') || field === 'agency.license_valid_to');
}

export function resolveJurisdiction(input: ResolveInput, ruleOverride?: JurisdictionRule | null): Resolution | null {
  const override =
    input.override && input.override.stateCode && String(input.override.reason || '').trim()
      ? input.override
      : null;
  // Client-supplied state is never read. Site state, or an admin override with a reason, decides.
  const stateCode = (override?.stateCode || input.site.stateCode || '').toUpperCase();
  const rule = ruleOverride === undefined ? getCatalogRule(stateCode, input.asOf.slice(0, 10)) : ruleOverride;
  if (!rule || !stateCode) {
    return null;
  }

  const asOf = input.asOf.slice(0, 10);
  const { kind, omitted } = effectiveReportKind(rule);
  const period = computePeriod(rule, asOf, input.site, input.lastReportDate);
  const missing = missingRequiredFields(rule, input);
  const blockReasons: string[] = [];
  const warnings: string[] = [];

  if (rule.launchBlocked) {
    blockReasons.push(`${rule.name} stays disabled until the rule text is verified.`);
  }
  if (period.missingAnchor) {
    const field = period.missingAnchor;
    if (!missing.some((row) => row.field === field)) {
      missing.push({
        field,
        message: FIELD_MESSAGES[field] || 'Add the date this period is calculated from',
        fixLink: fixLinkFor(field, input.site.id),
      });
    }
  }
  const licence = licenceAllowsGeneration(rule, input.licence, asOf, licenceIsRequired(rule));
  if (licence.block) {
    const code = rule.code;
    blockReasons.push(
      licence.state === 'expired'
        ? `${code} licence is expired`
        : `Add a valid ${code} licence number`
    );
    if (!missing.some((row) => row.field.startsWith('agency.license_no'))) {
      missing.push({
        field: `agency.license_no(${code})`,
        message: licence.state === 'expired' ? `${code} licence is expired` : `Add the ${code} licence number`,
        fixLink: '/dashboard?settings=jurisdiction',
      });
    }
  }
  if (licence.warning) warnings.push(licence.warning);
  if (omitted) {
    warnings.push(
      'Statutory form text is TODO_VERIFY and is not printed. This copy is the maintenance record until a reviewer loads the verbatim text.'
    );
  }
  if (missing.length > 0) {
    blockReasons.push('Required fields are missing');
  }

  const half = halfForPeriod(period);
  const year = parseCalendarDate(asOf)?.year || new Date().getFullYear();
  const seq = input.seq && input.seq > 0 ? input.seq : 1;
  const ref = period.from ? formatRef(rule.refFormat, { year, half, seq }) : null;
  const printedTitle = printableTitle(rule, kind);
  const formBit = chipFormLabel(rule);

  return {
    enabled: true,
    stateCode: rule.code,
    stateName: rule.name,
    group: rule.group,
    ruleVersion: rule.version,
    lastReviewed: rule.lastReviewed,
    verificationStatus: rule.verificationStatus,
    todoVerify: rule.todoVerify.slice(),
    reportKind: rule.reportKind,
    effectiveReportKind: kind,
    statutoryTextOmitted: omitted,
    reportLabel: rule.reportLabel,
    printedTitle,
    chipLabel: `${rule.name} · ${formBit} · ${period.label || 'Period not set'} · Rules v${rule.version} (reviewed ${formatInDate(rule.lastReviewed)})`,
    formNumber: rule.formNumber,
    period,
    refNo: ref,
    refPreview: ref,
    missing,
    blocked: blockReasons.length > 0 || rule.launchBlocked,
    blockReasons,
    warnings,
    licenceState: licence.state,
    usedOverride: Boolean(override),
    launchBlocked: rule.launchBlocked,
    reminders: filingReminders({
      rule,
      site: input.site,
      asOf,
      licenceValidTo: input.licence?.validTo || null,
    }),
    authorityLine: /TODO_VERIFY/i.test(rule.filingChannel) ? rule.name : rule.filingChannel || rule.name,
    citation: rule.statutoryBasis.filter((row) => row && !/TODO_VERIFY/i.test(row)).join('; '),
  };
}

export function legacyStateFromJurisdiction(value: string | null | undefined): {
  stateCode: string | null;
  source: string;
} {
  const raw = String(value || '').trim();
  const v = raw.toLowerCase();
  if (!v) return { stateCode: null, source: 'empty' };
  if (v === 'dl' || v.includes('delhi') || v.includes('nct')) return { stateCode: 'DL', source: raw };
  if (v === 'up' || v.includes('noida') || v.includes('uttar') || v.includes('up_noida')) {
    return { stateCode: 'UP', source: raw };
  }
  if (v === 'hr' || v.includes('gurgaon') || v.includes('gurugram') || v.includes('haryana')) {
    return { stateCode: 'HR', source: raw };
  }
  const upper = raw.toUpperCase();
  if (getCatalogRule(upper, '2026-12-13')) return { stateCode: upper, source: raw };
  const byName = listJurisdictionRules().find((rule) => rule.name.toLowerCase() === v);
  if (byName) return { stateCode: byName.code, source: raw };
  return { stateCode: null, source: raw };
}

export interface BackfillRow {
  id: string;
  jurisdictionCode?: string | null;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  pin?: string | null;
  district?: string | null;
}

export function planSiteBackfill(rows: BackfillRow[]): {
  updates: Array<{ id: string; stateCode: string | null; needsCompletion: boolean; source: string }>;
  counts: { dl: number; up: number; hr: number; other: number; unknown: number; needsCompletion: number };
} {
  const counts = { dl: 0, up: 0, hr: 0, other: 0, unknown: 0, needsCompletion: 0 };
  const updates = rows.map((row) => {
    const fromJurisdiction = legacyStateFromJurisdiction(row.jurisdictionCode);
    const fromState = fromJurisdiction.stateCode ? fromJurisdiction : legacyStateFromJurisdiction(row.state);
    const fromCity = fromState.stateCode ? fromState : legacyStateFromJurisdiction(row.city);
    const fromAddress = fromCity.stateCode ? fromCity : legacyStateFromJurisdiction(row.address);
    const chosen = fromAddress;
    const pin = String(row.pin || '').trim();
    const district = String(row.district || '').trim();
    const needsCompletion = !chosen.stateCode || !/^\d{6}$/.test(pin) || !district;
    if (chosen.stateCode === 'DL') counts.dl += 1;
    else if (chosen.stateCode === 'UP') counts.up += 1;
    else if (chosen.stateCode === 'HR') counts.hr += 1;
    else if (chosen.stateCode) counts.other += 1;
    else counts.unknown += 1;
    if (needsCompletion) counts.needsCompletion += 1;
    return { id: row.id, stateCode: chosen.stateCode, needsCompletion, source: chosen.source };
  });
  return { updates, counts };
}

const EXTINGUISHER_SPEC = /\b(abc|dcp|dry powder|co2|foam|afff|clean agent|fm-?200|\d+\s?kg)\b/i;

export function validateTypeSpec(type: string | null | undefined, spec: string | null | undefined): { ok: boolean; message?: string } {
  const t = String(type || '');
  const s = String(spec || '');
  const hydrant = /hydrant|landing valve/i.test(t) && !/extinguisher/i.test(t);
  if (hydrant && EXTINGUISHER_SPEC.test(s)) {
    return {
      ok: false,
      message: 'A hydrant valve cannot use an extinguisher spec such as ABC dry powder. Use the landing valve size (for example 63 mm, IS 5290).',
    };
  }
  const extinguisher = /extinguisher/i.test(t);
  if (extinguisher && /landing valve/i.test(s) && !EXTINGUISHER_SPEC.test(s)) {
    return {
      ok: false,
      message: 'An extinguisher spec needs the agent and capacity (IS 15683 / IS 2190:2024), not a hydrant landing-valve size.',
    };
  }
  return { ok: true };
}

export function expectedTagPrefix(type: string | null | undefined): string | null {
  const t = String(type || '');
  if (/extinguisher/i.test(t)) return 'EXT';
  if (/hydrant|landing valve/i.test(t)) return 'HYD';
  if (/hose reel/i.test(t)) return 'HSR';
  if (/sprinkler/i.test(t)) return 'SPR';
  if (/pump|jockey/i.test(t)) return 'PMP';
  if (/alarm|detector|mcp|panel/i.test(t)) return 'DET';
  return null;
}

export function tagConforms(tag: string | null | undefined, type: string | null | undefined): boolean {
  const prefix = expectedTagPrefix(type);
  if (!prefix) return true;
  return new RegExp(`^${prefix}-\\d{3,}$`, 'i').test(String(tag || '').trim());
}

export function locationAcceptable(location: string | null | undefined): { ok: boolean; message?: string } {
  const raw = String(location || '').trim();
  if (!raw) return { ok: false, message: 'Location needs a block, floor and area.' };
  if (/^(all building|building no\.?|building|entire building|whole building)$/i.test(raw)) {
    return { ok: false, message: 'Location must name the block, floor and area. "All building" is not a location.' };
  }
  const hasFloor = /floor|ground|basement|terrace|level|\b[bf]\d\b/i.test(raw);
  const hasArea = /wing|block|lobby|room|corridor|stair|parking|plant|shaft|area|zone|landing|lift/i.test(raw);
  if (!hasFloor || !hasArea) {
    return { ok: false, message: 'Location must include a floor and an area (block, wing, room or landing).' };
  }
  return { ok: true };
}

export function formatIst(input: string | Date | null | undefined, withTime = false): string {
  if (!input) return '—';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  if (!withTime) return day;
  const time = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${day}, ${time} IST`;
}

export function stateLabel(code: string | null | undefined): string {
  return stateName(code) || code || 'Unknown state';
}

/** Server ignores any jurisdiction or report type the browser tried to send. */
export function stateChosenByServer(siteState: string | null | undefined, requested: string | null | undefined, engineOn: boolean): string | null {
  if (engineOn) return siteState ? siteState.toUpperCase() : null;
  return (requested || siteState || null) as string | null;
}
