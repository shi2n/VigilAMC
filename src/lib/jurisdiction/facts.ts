import { isKnownStateCode, suggestStateFromPin } from './catalog';
import { legacyStateFromJurisdiction, resolveNextDue } from './engine';
import type { SiteFacts } from './types';

export function emptyToNull(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

export function isoDate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    const d = String(value.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(value).trim();
  if (!text) return null;
  return text.slice(0, 10);
}

export function calendarNoon(iso: string | null): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

export function buildingToSiteFacts(building: any): SiteFacts {
  const mapped =
    building?.stateCode ||
    legacyStateFromJurisdiction(building?.jurisdictionCode).stateCode ||
    legacyStateFromJurisdiction(building?.state).stateCode ||
    legacyStateFromJurisdiction(building?.city).stateCode;
  const heightFromText = building?.heightM ?? numericHeight(building?.buildingHeight);
  return {
    id: building?.id || null,
    name: building?.name || null,
    addressLine1: building?.address || null,
    addressLine2: building?.addressLine2 || null,
    locality: building?.locality || null,
    city: building?.city || null,
    district: building?.district || null,
    pin: building?.pin || null,
    stateCode: mapped || null,
    occupancyGroup: building?.occupancyGroup || building?.occupancyType || null,
    occupancySubdivision: building?.occupancySubdivision || null,
    heightM: heightFromText,
    floors: building?.floors ?? null,
    basements: building?.basements ?? null,
    builtUpAreaSqm: building?.builtUpAreaSqm ?? null,
    riskCategory: building?.riskCategory || null,
    nocNo: building?.fireNocNumber || null,
    fscNo: building?.fscNumber || building?.fireNocNumber || null,
    nocAuthority: building?.nocAuthority || building?.localAuthority || null,
    nocIssueDate: isoDate(building?.fireNocIssueDate),
    nocValidTo: isoDate(building?.fireNocExpiryDate || building?.fscValidityDate),
    provisionalApprovalNo: building?.provisionalApprovalNo || null,
    provisionalApprovalDate: isoDate(building?.provisionalApprovalDate),
    finalApprovalNo: building?.finalApprovalNo || null,
    finalApprovalDate: isoDate(building?.finalApprovalDate),
    ownerName: building?.ownerName || building?.client?.contactPerson || null,
    ownerPhone: building?.ownerPhone || building?.client?.phone || null,
    ownerEmail: building?.ownerEmail || building?.client?.email || null,
    fsoName: building?.fsoName || null,
    electricalAuditRef: building?.electricalAuditRef || null,
    liftAuditRef: building?.liftAuditRef || null,
    mockDrillDate: isoDate(building?.mockDrillDate),
    amcOrderRef: building?.amcOrderRef || null,
    amcFrom: isoDate(building?.amcFrom),
    amcTo: isoDate(building?.amcTo),
    amcSystems: Array.isArray(building?.amcSystems) ? building.amcSystems : [],
  };
}

function numericHeight(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const match = String(value).match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

export function correctEquipmentRecords<T extends Record<string, any>>(rows: T[]): T[] {
  return rows.map((row) => {
    const resolved = resolveNextDue({
      lastServiceDate: isoDate(row.lastServiceDate),
      intervalMonths: row.serviceIntervalMonths,
      storedNextDue: isoDate(row.nextDueDate),
      overrideReason: row.nextDueOverrideReason,
    });
    if (!resolved.nextDue) return row;
    const noon = calendarNoon(resolved.nextDue);
    return {
      ...row,
      nextDueDate: noon || row.nextDueDate,
      nextDueSource: resolved.source,
      nextDueNote: resolved.note,
      nextDueCorrected: resolved.corrected,
    };
  });
}

export class SiteFieldError extends Error {}

export function siteColumnsFromBody(body: Record<string, unknown>): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  const text = (bodyKey: string, field: string) => {
    if (body[bodyKey] !== undefined) data[field] = emptyToNull(body[bodyKey]);
  };
  text('addressLine2', 'addressLine2');
  text('locality', 'locality');
  text('district', 'district');
  text('occupancyGroup', 'occupancyGroup');
  text('occupancySubdivision', 'occupancySubdivision');
  text('riskCategory', 'riskCategory');
  text('nocAuthority', 'nocAuthority');
  text('provisionalApprovalNo', 'provisionalApprovalNo');
  text('finalApprovalNo', 'finalApprovalNo');
  text('ownerName', 'ownerName');
  text('ownerPhone', 'ownerPhone');
  text('ownerEmail', 'ownerEmail');
  text('fsoName', 'fsoName');
  text('electricalAuditRef', 'electricalAuditRef');
  text('liftAuditRef', 'liftAuditRef');
  text('amcOrderRef', 'amcOrderRef');

  if (body.pin !== undefined) {
    const pin = emptyToNull(body.pin);
    if (pin && !/^\d{6}$/.test(pin)) throw new SiteFieldError('PIN must be 6 digits.');
    data.pin = pin;
    if (pin && body.stateCode === undefined && body.state === undefined) {
      const suggested = suggestStateFromPin(pin);
      if (suggested) data.stateCode = suggested;
    }
  }
  if (body.stateCode !== undefined || body.state !== undefined) {
    const explicit = emptyToNull(body.stateCode);
    if (explicit) {
      const code = explicit.toUpperCase();
      if (!isKnownStateCode(code)) throw new SiteFieldError('Choose a state from the 36 states and union territories.');
      data.stateCode = code;
    } else if (body.state !== undefined) {
      const fromName = legacyStateFromJurisdiction(emptyToNull(body.state));
      if (fromName.stateCode) data.stateCode = fromName.stateCode;
    }
  }
  const dateField = (bodyKey: string, field: string) => {
    if (body[bodyKey] === undefined) return;
    const raw = emptyToNull(body[bodyKey]);
    data[field] = raw ? calendarNoon(raw.slice(0, 10)) : null;
  };
  dateField('provisionalApprovalDate', 'provisionalApprovalDate');
  dateField('finalApprovalDate', 'finalApprovalDate');
  dateField('mockDrillDate', 'mockDrillDate');
  dateField('amcFrom', 'amcFrom');
  dateField('amcTo', 'amcTo');
  dateField('nocIssueDate', 'fireNocIssueDate');
  dateField('nocValidTo', 'fireNocExpiryDate');
  dateField('fireNocIssueDate', 'fireNocIssueDate');
  dateField('fireNocExpiryDate', 'fireNocExpiryDate');
  dateField('fscValidityDate', 'fscValidityDate');

  const num = (bodyKey: string, field: string) => {
    if (body[bodyKey] === undefined) return;
    const raw = emptyToNull(body[bodyKey]);
    data[field] = raw === null ? null : Number(raw);
    if (data[field] !== null && Number.isNaN(data[field] as number)) {
      throw new SiteFieldError(`${field} must be a number.`);
    }
  };
  num('heightM', 'heightM');
  num('floors', 'floors');
  num('basements', 'basements');
  num('builtUpAreaSqm', 'builtUpAreaSqm');

  if (body.amcSystems !== undefined) {
    if (Array.isArray(body.amcSystems)) {
      data.amcSystems = body.amcSystems.map((item) => String(item).trim()).filter(Boolean);
    } else {
      data.amcSystems = String(body.amcSystems || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  if (body.nocNo !== undefined) data.fireNocNumber = emptyToNull(body.nocNo);
  if (body.fscNo !== undefined) data.fscNumber = emptyToNull(body.fscNo);
  if (body.fireNocNumber !== undefined) data.fireNocNumber = emptyToNull(body.fireNocNumber);
  if (body.fscNumber !== undefined) data.fscNumber = emptyToNull(body.fscNumber);
  return data;
}
