import seed from '../../../prisma/seeds/jurisdiction-rules.seed.json';
import type { GroupCode, JurisdictionRule, ReportKind } from './types';

interface SeedJurisdiction {
  rules_version: number;
  last_reviewed: string;
  reviewed_by?: string;
  statutory_text_locked?: boolean;
  declaration_template_ref?: string;
  annexures?: string[];
  forbidden_elements?: string[];
  required_fields?: string[];
  ref_format: string;
  reminders_days_before?: number[];
  todo_verify?: string[];
  code: string;
  gst_code: string;
  name: string;
  type: string;
  group: GroupCode;
  report_kind: ReportKind;
  report_label: string;
  form_number?: string | null;
  statutory_basis?: string[];
  frequency: string;
  filing_windows?: JurisdictionRule['filingWindows'];
  period_rule: string;
  signatory_roles?: string[];
  countersign_roles?: string[];
  filing_channel?: string;
  extra_checks?: string[];
  verification_status: string;
  launch_blocked_until_verified?: boolean;
  disclaimer_required?: boolean;
  notes?: string;
}

interface SeedFile {
  schema_version: number;
  generated: string;
  disclaimer: string;
  global: { standards_reference: string; timezone: string };
  templates: Record<string, string>;
  jurisdictions: SeedJurisdiction[];
}

const file = seed as SeedFile;

function toRule(row: SeedJurisdiction): JurisdictionRule {
  const templateRef = row.declaration_template_ref || '';
  return {
    code: row.code,
    name: row.name,
    type: row.type,
    gstCode: row.gst_code,
    group: row.group,
    version: row.rules_version,
    effectiveFrom: row.last_reviewed,
    effectiveTo: null,
    reportKind: row.report_kind,
    reportLabel: row.report_label,
    formNumber: row.form_number ?? null,
    frequency: row.frequency,
    periodRule: row.period_rule,
    filingWindows: row.filing_windows || [],
    statutoryBasis: row.statutory_basis || [],
    signatoryRoles: row.signatory_roles || [],
    countersignRoles: row.countersign_roles || [],
    filingChannel: row.filing_channel || '',
    requiredFields: row.required_fields || [],
    forbiddenElements: row.forbidden_elements || [],
    annexures: row.annexures || [],
    remindersDaysBefore: row.reminders_days_before || [],
    todoVerify: row.todo_verify || [],
    verificationStatus: row.verification_status,
    lastReviewed: row.last_reviewed,
    reviewedBy: row.reviewed_by || '',
    declarationTemplateRef: templateRef,
    declarationTemplateText: file.templates[templateRef] || '',
    statutoryTextLocked: Boolean(row.statutory_text_locked),
    launchBlocked: Boolean(row.launch_blocked_until_verified),
    extraChecks: row.extra_checks || [],
    refFormat: row.ref_format,
    disclaimerRequired: Boolean(row.disclaimer_required),
    notes: row.notes || null,
  };
}

const RULES: JurisdictionRule[] = file.jurisdictions.map(toRule);

const BY_CODE = new Map<string, JurisdictionRule[]>();
for (const rule of RULES) {
  const list = BY_CODE.get(rule.code) || [];
  list.push(rule);
  BY_CODE.set(rule.code, list);
}

export const STANDARDS_REFERENCE = file.global.standards_reference;
export const RULES_TIMEZONE = file.global.timezone || 'Asia/Kolkata';
export const SEED_DISCLAIMER = file.disclaimer;

export function listJurisdictionRules(): JurisdictionRule[] {
  return RULES.map((rule) => ({ ...rule }));
}

export function listStateOptions(): Array<{
  code: string;
  name: string;
  gstCode: string;
  group: GroupCode;
  groupBadge: string;
  reportLabel: string;
  launchBlocked: boolean;
  verificationStatus: string;
  todoVerify: string[];
}> {
  return RULES.map((rule) => ({
    code: rule.code,
    name: rule.name,
    gstCode: rule.gstCode,
    group: rule.group,
    groupBadge: groupBadge(rule),
    reportLabel: rule.reportLabel,
    launchBlocked: rule.launchBlocked,
    verificationStatus: rule.verificationStatus,
    todoVerify: rule.todoVerify.slice(),
  }));
}

export function groupBadge(rule: Pick<JurisdictionRule, 'group' | 'launchBlocked'>): string {
  if (rule.launchBlocked) return 'Disabled until verified';
  if (rule.group === 'A') return 'Statutory form';
  if (rule.group === 'B') return 'Supporting report';
  return 'Service report only';
}

export function getCatalogRule(stateCode: string, asOf: string): JurisdictionRule | null {
  const rows = BY_CODE.get(stateCode.toUpperCase()) || [];
  return pickEffective(rows, asOf);
}

export function pickEffective(rows: JurisdictionRule[], asOf: string): JurisdictionRule | null {
  const eligible = rows.filter((row) => {
    if (row.effectiveFrom && row.effectiveFrom > asOf) return false;
    if (row.effectiveTo && row.effectiveTo <= asOf) return false;
    return true;
  });
  eligible.sort((a, b) => b.version - a.version);
  return eligible[0] || null;
}

export function stateFromGstin(gstin: string | null | undefined): string | null {
  const digits = String(gstin || '').replace(/\s/g, '');
  if (digits.length < 2) return null;
  const code = digits.slice(0, 2);
  if (!/^\d{2}$/.test(code)) return null;
  const match = RULES.find((rule) => rule.gstCode === code);
  return match ? match.code : null;
}

export function stateName(code: string | null | undefined): string | null {
  if (!code) return null;
  return BY_CODE.get(code.toUpperCase())?.[0]?.name || null;
}

/** Best-effort PIN prefix suggestion. The user can always override it. */
const PIN_PREFIX: Array<{ test: (pin: string) => boolean; code: string }> = [
  { test: (p) => p.startsWith('194'), code: 'LA' },
  { test: (p) => p.startsWith('682'), code: 'LD' },
  { test: (p) => p.startsWith('403'), code: 'GA' },
  { test: (p) => p.startsWith('396'), code: 'DH' },
  { test: (p) => p.startsWith('737'), code: 'SK' },
  { test: (p) => p.startsWith('790') || p.startsWith('791') || p.startsWith('792'), code: 'AR' },
  { test: (p) => p.startsWith('793'), code: 'ML' },
  { test: (p) => p.startsWith('795'), code: 'MN' },
  { test: (p) => p.startsWith('796'), code: 'MZ' },
  { test: (p) => p.startsWith('797'), code: 'NL' },
  { test: (p) => p.startsWith('799'), code: 'TR' },
  { test: (p) => p.startsWith('744'), code: 'AN' },
  { test: (p) => p.startsWith('605'), code: 'PY' },
  { test: (p) => p.startsWith('11'), code: 'DL' },
  { test: (p) => p.startsWith('12') || p.startsWith('13'), code: 'HR' },
  { test: (p) => p.startsWith('14') || p.startsWith('15'), code: 'PB' },
  { test: (p) => p.startsWith('16'), code: 'CH' },
  { test: (p) => p.startsWith('17'), code: 'HP' },
  { test: (p) => p.startsWith('18') || p.startsWith('19'), code: 'JK' },
  { test: (p) => /^2[0-8]/.test(p), code: 'UP' },
  { test: (p) => p.startsWith('24') || p.startsWith('26'), code: 'UK' },
  { test: (p) => /^3[0-4]/.test(p), code: 'RJ' },
  { test: (p) => /^3[6-9]/.test(p), code: 'GJ' },
  { test: (p) => /^4[0-4]/.test(p), code: 'MH' },
  { test: (p) => /^4[5-8]/.test(p), code: 'MP' },
  { test: (p) => p.startsWith('49'), code: 'CG' },
  { test: (p) => p.startsWith('50'), code: 'TS' },
  { test: (p) => p.startsWith('51') || p.startsWith('52') || p.startsWith('53'), code: 'AP' },
  { test: (p) => /^5[6-9]/.test(p), code: 'KA' },
  { test: (p) => /^6[0-4]/.test(p), code: 'TN' },
  { test: (p) => /^6[7-9]/.test(p), code: 'KL' },
  { test: (p) => /^7[0-4]/.test(p), code: 'WB' },
  { test: (p) => /^7[5-7]/.test(p), code: 'OD' },
  { test: (p) => p.startsWith('78'), code: 'AS' },
  { test: (p) => p.startsWith('80') || p.startsWith('84') || p.startsWith('85'), code: 'BR' },
  { test: (p) => p.startsWith('81') || p.startsWith('82') || p.startsWith('83'), code: 'JH' },
];

export function suggestStateFromPin(pin: string | null | undefined): string | null {
  const digits = String(pin || '').replace(/\D/g, '');
  if (digits.length < 3) return null;
  // More specific prefixes are listed first.
  if (digits.startsWith('248') || digits.startsWith('249') || digits.startsWith('263')) return 'UK';
  for (const row of PIN_PREFIX) {
    if (row.test(digits)) {
      if ((digits.startsWith('24') || digits.startsWith('26')) && row.code === 'UP') continue;
      return row.code;
    }
  }
  return null;
}

export function isKnownStateCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return BY_CODE.has(code.toUpperCase());
}
