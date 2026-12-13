import { STANDARDS_REFERENCE } from './catalog';
import { formatInDate, formatIst, lintForbidden, resolveNextDue } from './engine';
import type { JurisdictionRule, ReportKind, Resolution, SiteFacts } from './types';

export interface ReportEquipment {
  assetTag: string;
  type: string;
  capacity?: string | null;
  location?: string | null;
  floor?: string | null;
  lastServiceDate?: string | Date | null;
  nextDueDate?: string | Date | null;
  serviceIntervalMonths?: number | null;
  nextDueOverrideReason?: string | null;
  statusLabel?: string | null;
  remarks?: string | null;
}

export interface ReportPhoto {
  caption: string;
  capturedAt?: string | Date | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface RenderFacts {
  agencyName: string;
  agencyAddress: string;
  agencyPhone: string;
  agencyEmail: string;
  gstin?: string | null;
  licenceNumber?: string | null;
  signatoryName: string;
  signatoryDesignation: string;
  signatoryQualification?: string | null;
  dscSerial?: string | null;
  technicianName?: string | null;
  site: SiteFacts;
  clientLegalName: string;
  equipment: ReportEquipment[];
  photos: ReportPhoto[];
  defects?: string[];
  generatedAt?: string | Date;
}

export interface RenderedReport {
  title: string;
  text: string;
  lines: string[];
  lint: { ok: boolean; hits: string[] };
}

const SYSTEM_SECTIONS: Array<{ id: string; title: string; standard: string; match: (type: string) => boolean }> = [
  { id: 'extinguishers', title: 'Portable and wheeled extinguishers', standard: 'IS 2190:2024; IS 15683', match: (t) => /extinguisher/i.test(t) },
  { id: 'pumps', title: 'Pumps (main, jockey, diesel, booster) and run test', standard: 'IS 15301', match: (t) => /pump|jockey|booster/i.test(t) },
  { id: 'water', title: 'Water storage', standard: 'NBC 2016 Part 4 (as referenced in the state law) / SP 7:2026', match: (t) => /tank|reservoir|water storage/i.test(t) },
  { id: 'hydrant', title: 'Hydrant and hose reel, including pressure at the remotest point', standard: 'IS 5290 landing valve; IS 884 hose reel', match: (t) => /hydrant|landing valve|hose reel|riser/i.test(t) },
  { id: 'sprinklers', title: 'Sprinklers', standard: 'IS 15105:2021', match: (t) => /sprinkler/i.test(t) },
  { id: 'detection', title: 'Detection, alarm, public address and talkback', standard: 'IS 2189:2008', match: (t) => /detector|alarm|mcp|panel|hooter|sounder|talkback|public address/i.test(t) },
  { id: 'passive', title: 'Passive protection and egress (signage, exit, refuge, fire doors, pressurisation)', standard: 'NBC 2016 Part 4 (as referenced in the state law) / SP 7:2026', match: (t) => /door|exit|refuge|signage|emergency light|pressur/i.test(t) },
  { id: 'dg', title: 'DG changeover', standard: 'NBC 2016 Part 4 (as referenced in the state law) / SP 7:2026', match: (t) => /\bdg\b|generator|changeover/i.test(t) },
  { id: 'drill', title: 'Mock drill', standard: 'Recorded against the state filing window', match: (t) => /drill/i.test(t) },
];

function safeLine(text: string, rule: JurisdictionRule, fallback: string): string {
  const value = String(text || '').trim();
  if (!value) return fallback;
  return lintForbidden(value, rule.forbiddenElements).ok ? value : fallback;
}

function verificationCode(ref: string): string {
  let hash = 0;
  for (let i = 0; i < ref.length; i += 1) hash = (hash * 33 + ref.charCodeAt(i)) >>> 0;
  return hash.toString(16).toUpperCase().padStart(8, '0').slice(0, 8);
}

function siteAddress(site: SiteFacts): string {
  return [site.addressLine1, site.addressLine2, site.locality, site.city, site.district, site.pin, site.stateCode]
    .map((part) => (part ? String(part).trim() : ''))
    .filter(Boolean)
    .join(', ');
}

function groupFooter(kind: ReportKind, rule: JurisdictionRule, reviewed: string): string {
  if (kind === 'GENERIC_SERVICE_REPORT' || rule.group === 'C') {
    return `This is a private service record. As of ${formatInDate(reviewed)}, ${rule.name} has not notified a periodic agency form that VigilAMC supports.`;
  }
  if (rule.group === 'B' || kind === 'SUPPORTING_MAINTENANCE_REPORT') {
    const authority = safeLine(rule.filingChannel, rule, rule.name);
    return `Prepared by the servicing agency for attachment to the owner's application to ${authority}. This document is a maintenance record only.`;
  }
  if (kind === 'OWNER_FILING_WITH_AGENCY_REPORT') {
    return 'The owner or occupier files with the fire authority. This copy is the agency maintenance record. Owner-form wording that is still TODO_VERIFY is left out.';
  }
  return 'Maintenance record prepared by the servicing agency.';
}

export function renderJurisdictionReport(
  rule: JurisdictionRule,
  resolution: Resolution,
  facts: RenderFacts
): RenderedReport {
  const lines: string[] = [];
  const push = (line: string) => {
    const cleaned = safeLine(line, rule, '');
    if (cleaned) lines.push(cleaned);
  };

  lines.push(facts.agencyName);
  lines.push(facts.agencyAddress);
  lines.push(`Phone: ${facts.agencyPhone}`);
  if (facts.agencyEmail) lines.push(`Email: ${facts.agencyEmail}`);
  if (facts.gstin) push(`GSTIN: ${facts.gstin}`);
  if (facts.licenceNumber) {
    push(`Licence no.: ${facts.licenceNumber}`);
  }
  lines.push(`Ref: ${resolution.refNo || '—'}`);
  lines.push(`Report date: ${formatIst(facts.generatedAt || new Date(), true)}`);
  if (resolution.period.label) lines.push(`Reporting period: ${resolution.period.label}`);
  lines.push(resolution.printedTitle);
  if (resolution.statutoryTextOmitted) {
    lines.push('Gazette wording for this form is not included in this copy. A reviewer still has to load the verbatim text.');
  }
  push(`State: ${resolution.stateName}`);
  if (resolution.citation) push(`Citation: ${resolution.citation}`);
  push(`Filing channel: ${safeLine(resolution.authorityLine, rule, resolution.stateName)}`);

  const approvalNo = facts.site.fscNo || facts.site.nocNo;
  if (approvalNo && rule.group !== 'C') {
    push(`Approval reference: ${approvalNo}`);
    if (facts.site.nocAuthority) push(`Issuing authority: ${facts.site.nocAuthority}`);
    if (facts.site.nocIssueDate) push(`Issue date: ${formatInDate(facts.site.nocIssueDate)}`);
    if (facts.site.nocValidTo) push(`Valid to: ${formatInDate(facts.site.nocValidTo)}`);
  }
  if (facts.site.finalApprovalNo) push(`Final approval no.: ${facts.site.finalApprovalNo}`);
  if (facts.site.provisionalApprovalNo) push(`Provisional approval no.: ${facts.site.provisionalApprovalNo}`);

  lines.push('Inspected premises');
  lines.push(facts.site.name || facts.clientLegalName);
  lines.push(siteAddress(facts.site));
  const occupancy = [facts.site.occupancyGroup, facts.site.occupancySubdivision].filter(Boolean).join(' / ');
  if (occupancy) lines.push(`Occupancy: ${occupancy}`);
  if (facts.site.heightM !== null && facts.site.heightM !== undefined && facts.site.heightM !== '') {
    lines.push(`Height: ${facts.site.heightM} m`);
  }
  if (facts.site.floors !== null && facts.site.floors !== undefined && facts.site.floors !== '') {
    lines.push(`Floors: ${facts.site.floors}`);
  }
  lines.push(`Client: ${facts.clientLegalName}`);
  if (facts.site.ownerName) lines.push(`Owner or occupier: ${facts.site.ownerName}`);

  lines.push('Standards');
  lines.push(STANDARDS_REFERENCE);

  lines.push('System register');
  for (const section of SYSTEM_SECTIONS) {
    lines.push(section.title);
    lines.push(section.standard);
    const rows = facts.equipment.filter((item) => section.match(`${item.type || ''} ${item.capacity || ''}`));
    if (rows.length === 0) {
      lines.push('None registered for this visit.');
      continue;
    }
    for (const item of rows) {
      const due = resolveNextDue({
        lastServiceDate: item.lastServiceDate,
        intervalMonths: item.serviceIntervalMonths,
        storedNextDue: item.nextDueDate,
        overrideReason: item.nextDueOverrideReason,
      });
      const dueText = due.nextDue ? formatInDate(due.nextDue) : 'No due date set';
      lines.push(
        `${item.assetTag} | ${item.type} | ${item.capacity || '—'} | ${item.location || '—'} | last ${formatInDate(item.lastServiceDate ? String(item.lastServiceDate).slice(0, 10) : null)} | next ${dueText}`
      );
      if (due.note) lines.push(due.note);
    }
  }

  lines.push('Defects and recommendations');
  if (!facts.defects || facts.defects.length === 0) lines.push('No open defects recorded for this visit.');
  else facts.defects.forEach((defect) => push(defect));

  if (rule.annexures.length > 0 && rule.group !== 'C') {
    lines.push('Annexures to attach');
    for (const annex of rule.annexures) {
      const line = safeLine(annex, rule, '');
      if (line) lines.push(line);
    }
    lines.push('AMC order copy is attached without the price.');
  }

  lines.push('Technician');
  lines.push(facts.technicianName || 'Field technician');
  lines.push('Agency signatory');
  lines.push(`${facts.signatoryName}, ${facts.signatoryDesignation}`);
  if (facts.signatoryQualification) lines.push(`Qualification: ${facts.signatoryQualification}`);
  lines.push('Agency seal');
  if (facts.dscSerial) lines.push(`DSC serial: ${facts.dscSerial}`);
  else if (resolution.reportKind === 'STATUTORY_CERTIFICATE') lines.push('To be digitally signed.');

  lines.push('Owner or occupier acknowledgement');
  lines.push(`Name: ${facts.site.ownerName || ''}`);
  lines.push('Designation:');
  lines.push('Signature:');
  lines.push('Date:');

  lines.push('Photographs');
  if (facts.photos.length === 0) lines.push('No dated photographs attached.');
  facts.photos.forEach((photo, index) => {
    const gps =
      typeof photo.latitude === 'number' && typeof photo.longitude === 'number'
        ? ` GPS ${photo.latitude.toFixed(5)}, ${photo.longitude.toFixed(5)}`
        : '';
    lines.push(`Photo ${index + 1}: ${photo.caption} — ${formatIst(photo.capturedAt, true)}${gps}`);
  });

  lines.push(groupFooter(resolution.effectiveReportKind, rule, rule.lastReviewed));
  const ref = resolution.refNo || 'DRAFT';
  lines.push(`Verification code ${verificationCode(ref)} — verify at https://vigilamc.com/verify/${encodeURIComponent(ref)}`);

  const text = lines.join('\n');
  const lint = lintForbidden(text, rule.forbiddenElements);
  return { title: resolution.printedTitle, text, lines, lint };
}

export class ReportLintError extends Error {
  hits: string[];
  constructor(hits: string[]) {
    super(`Report text includes wording this state does not allow: ${hits.join(', ')}`);
    this.hits = hits;
  }
}

export class ReportBlockedError extends Error {
  missing: Resolution['missing'];
  blockReasons: string[];
  constructor(resolution: Resolution) {
    super(resolution.blockReasons[0] || 'Report generation is blocked');
    this.missing = resolution.missing;
    this.blockReasons = resolution.blockReasons;
  }
}
