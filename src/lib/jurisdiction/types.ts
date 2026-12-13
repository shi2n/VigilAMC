/**
 * Pan-India jurisdiction engine types.
 * Statutory wording lives in the rules seed. This module never invents it.
 */

export type GroupCode = 'A' | 'B' | 'C';

export type ReportKind =
  | 'STATUTORY_CERTIFICATE'
  | 'OWNER_FILING_WITH_AGENCY_REPORT'
  | 'SUPPORTING_MAINTENANCE_REPORT'
  | 'GENERIC_SERVICE_REPORT';

export interface FilingWindow {
  month?: number;
  covers?: string;
  anchor?: string;
  before_days?: number;
  every_months?: number;
}

export interface JurisdictionRule {
  code: string;
  name: string;
  type: string;
  gstCode: string;
  group: GroupCode;
  version: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  reportKind: ReportKind;
  reportLabel: string;
  formNumber: string | null;
  frequency: string;
  periodRule: string;
  filingWindows: FilingWindow[];
  statutoryBasis: string[];
  signatoryRoles: string[];
  countersignRoles: string[];
  filingChannel: string;
  requiredFields: string[];
  forbiddenElements: string[];
  annexures: string[];
  remindersDaysBefore: number[];
  todoVerify: string[];
  verificationStatus: string;
  lastReviewed: string;
  reviewedBy: string;
  declarationTemplateRef: string;
  declarationTemplateText: string;
  statutoryTextLocked: boolean;
  launchBlocked: boolean;
  extraChecks: string[];
  refFormat: string;
  disclaimerRequired: boolean;
  notes: string | null;
}

export interface MissingField {
  field: string;
  message: string;
  fixLink: string;
}

export interface ResolvedPeriod {
  from: string | null;
  to: string | null;
  label: string | null;
  missingAnchor: string | null;
}

export interface SiteFacts {
  id?: string | null;
  name?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  locality?: string | null;
  city?: string | null;
  district?: string | null;
  pin?: string | null;
  stateCode?: string | null;
  occupancyGroup?: string | null;
  occupancySubdivision?: string | null;
  heightM?: number | string | null;
  floors?: number | string | null;
  basements?: number | string | null;
  builtUpAreaSqm?: number | string | null;
  riskCategory?: string | null;
  nocNo?: string | null;
  fscNo?: string | null;
  nocAuthority?: string | null;
  nocIssueDate?: string | null;
  nocValidTo?: string | null;
  provisionalApprovalNo?: string | null;
  provisionalApprovalDate?: string | null;
  finalApprovalNo?: string | null;
  finalApprovalDate?: string | null;
  ownerName?: string | null;
  ownerPhone?: string | null;
  ownerEmail?: string | null;
  fsoName?: string | null;
  electricalAuditRef?: string | null;
  liftAuditRef?: string | null;
  mockDrillDate?: string | null;
  amcOrderRef?: string | null;
  amcFrom?: string | null;
  amcTo?: string | null;
  amcSystems?: string[] | null;
}

export interface AgencyFacts {
  legalName?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  hqStateCode?: string | null;
}

export interface SignatoryFacts {
  name?: string | null;
  designation?: string | null;
  qualification?: string | null;
  experienceYears?: number | null;
  dscSerial?: string | null;
  fsoCategory?: string | null;
  fsoRegNo?: string | null;
}

export interface LicenceFacts {
  number?: string | null;
  licenceClass?: string | null;
  issuingAuthority?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
  dscSerial?: string | null;
}

export interface ResolveInput {
  asOf: string;
  site: SiteFacts;
  clientLegalName?: string | null;
  agency: AgencyFacts;
  signatory: SignatoryFacts;
  licence: LicenceFacts | null;
  inspectionDate?: string | null;
  equipmentCount: number;
  photoCount: number;
  lastReportDate?: string | null;
  /** Ignored when the engine is on. Present so tests can prove the server drops it. */
  clientRequestedState?: string | null;
  override?: { stateCode: string; reason: string } | null;
  seq?: number;
}

export interface FilingReminder {
  kind: string;
  stateCode: string;
  title: string;
  dueOn: string | null;
  remindFrom: string | null;
  detail: string;
}

export interface Resolution {
  enabled: true;
  stateCode: string;
  stateName: string;
  group: GroupCode;
  ruleVersion: number;
  lastReviewed: string;
  verificationStatus: string;
  todoVerify: string[];
  reportKind: ReportKind;
  effectiveReportKind: ReportKind;
  statutoryTextOmitted: boolean;
  reportLabel: string;
  printedTitle: string;
  chipLabel: string;
  formNumber: string | null;
  period: ResolvedPeriod;
  refNo: string | null;
  refPreview: string | null;
  missing: MissingField[];
  blocked: boolean;
  blockReasons: string[];
  warnings: string[];
  licenceState: 'missing' | 'valid' | 'grace' | 'expired' | 'not_required';
  usedOverride: boolean;
  launchBlocked: boolean;
  reminders: FilingReminder[];
  authorityLine: string;
  citation: string;
}
