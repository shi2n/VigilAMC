import { db } from '@/lib/db';
import { todayCalendarDateString } from '@/lib/dates';
import { getCatalogRule, listJurisdictionRules, pickEffective } from './catalog';
import {
  computePeriod,
  halfForPeriod,
  isJurisdictionEngineV2Enabled,
  refPrefix,
  resolveJurisdiction,
} from './engine';
import { buildingToSiteFacts, calendarNoon, correctEquipmentRecords, isoDate } from './facts';
import type { RenderFacts } from './render';
import type { JurisdictionRule, Resolution } from './types';

function ruleFromDbRow(row: any): JurisdictionRule | null {
  const rules = row?.rules;
  if (!rules || typeof rules !== 'object') return null;
  const catalog = getCatalogRule(row.stateCode, '2099-01-01') || listJurisdictionRules().find((item) => item.code === row.stateCode);
  const base = catalog ? { ...catalog } : null;
  if (!base) return null;
  return {
    ...base,
    ...(rules as JurisdictionRule),
    code: row.stateCode,
    version: row.version,
    effectiveFrom: isoDate(row.effectiveFrom) || base.effectiveFrom,
    effectiveTo: isoDate(row.effectiveTo),
    group: row.groupCode || base.group,
    reportKind: row.reportKind || base.reportKind,
    reportLabel: row.reportLabel || base.reportLabel,
    formNumber: row.formNumber ?? base.formNumber,
    verificationStatus: row.verificationStatus || base.verificationStatus,
    lastReviewed: isoDate(row.lastReviewed) || base.lastReviewed,
    reviewedBy: row.reviewedBy || base.reviewedBy,
  };
}

export async function activeRule(stateCode: string, asOf: string): Promise<{ rule: JurisdictionRule | null; source: 'database' | 'seed' }> {
  const code = stateCode.toUpperCase();
  try {
    const rows = await (db as any).jurisdictionRule.findMany({ where: { stateCode: code } });
    const mapped = (rows || []).map(ruleFromDbRow).filter(Boolean) as JurisdictionRule[];
    const dbRule = pickEffective(mapped, asOf);
    const fileRule = getCatalogRule(code, asOf);
    if (dbRule && (!fileRule || dbRule.version >= fileRule.version)) return { rule: dbRule, source: 'database' };
    return { rule: fileRule, source: 'seed' };
  } catch (error: any) {
    const message = String(error?.message || '');
    if (/jurisdiction_rules|does not exist|Unknown arg/i.test(message)) {
      return { rule: getCatalogRule(code, asOf), source: 'seed' };
    }
    throw error;
  }
}

export async function loadAgencyBundle(organizationId: string) {
  const [operatingStates, licences, signatories] = await Promise.all([
    (db as any).agencyOperatingState.findMany({ where: { organizationId } }).catch((error: any) => {
      if (/agency_operating_states|does not exist/i.test(String(error?.message || ''))) return [];
      throw error;
    }),
    (db as any).agencyStateLicence.findMany({ where: { organizationId }, orderBy: { updatedAt: 'desc' } }).catch((error: any) => {
      if (/agency_state_licences|does not exist/i.test(String(error?.message || ''))) return [];
      throw error;
    }),
    (db as any).agencySignatory.findMany({ where: { organizationId }, orderBy: { createdAt: 'asc' } }).catch((error: any) => {
      if (/agency_signatories|does not exist/i.test(String(error?.message || ''))) return [];
      throw error;
    }),
  ]);
  return { operatingStates: operatingStates || [], licences: licences || [], signatories: signatories || [] };
}

function latestInspectionDate(equipments: any[]): string | null {
  let latest: string | null = null;
  for (const eq of equipments) {
    const inspection = eq?.inspections?.[0];
    const raw = isoDate(inspection?.date || eq?.lastServiceDate);
    if (raw && (!latest || raw > latest)) latest = raw;
  }
  return latest;
}

function photoCount(equipments: any[]): number {
  let count = 0;
  for (const eq of equipments) {
    const inspection = eq?.inspections?.[0];
    if (Array.isArray(inspection?.inspectionPhotos)) count += inspection.inspectionPhotos.length;
    else if (eq?.photoUrl) count += 1;
  }
  return count;
}

export async function prepareBuildingEngine(args: {
  building: any;
  org: any;
  equipments?: any[];
  asOf?: string;
}) {
  if (!isJurisdictionEngineV2Enabled(args.org)) {
    return { enabled: false as const };
  }
  const asOf = (args.asOf || todayCalendarDateString()).slice(0, 10);
  const equipments = args.equipments || args.building?.equipments || [];
  const site = buildingToSiteFacts(args.building);
  const override = args.building?.jurisdictionOverride;
  const stateCode = (override?.stateCode || site.stateCode || '').toUpperCase();
  const { rule, source } = stateCode ? await activeRule(stateCode, asOf) : { rule: null, source: 'seed' as const };
  if (!rule) {
    return {
      enabled: true as const,
      resolution: null,
      rule: null,
      rulesSource: source,
      correctedEquipments: correctEquipmentRecords(equipments),
      error: 'No jurisdiction rule is effective for this site. Set the site state.',
    };
  }

  const bundle = args.org?.id ? await loadAgencyBundle(args.org.id) : { operatingStates: [], licences: [], signatories: [] };
  const licenceRow = (bundle.licences as any[]).find((row) => row.stateCode === rule.code) || null;
  const signatory = (bundle.signatories as any[])[0] || null;
  const seq = await nextSequence(args.org.id, rule, asOf, site);
  const resolution = resolveJurisdiction(
    {
      asOf,
      site,
      clientLegalName: args.building?.client?.name || args.building?.name,
      agency: {
        legalName: args.org?.name,
        address: [args.org?.address, args.org?.hqCity || args.org?.city, args.org?.hqDistrict, args.org?.hqPin]
          .filter(Boolean)
          .join(', '),
        phone: args.org?.phone,
        email: args.org?.email,
        gstin: args.org?.gstin,
        hqStateCode: args.org?.hqStateCode,
      },
      signatory: {
        name: signatory?.name || args.org?.signatoryName,
        designation: signatory?.designation || args.org?.signatoryDesignation,
        qualification: signatory?.qualification,
        dscSerial: signatory?.dscSerial || licenceRow?.dscSerial,
        experienceYears: signatory?.experienceYears,
        fsoCategory: signatory?.fsoCategory,
        fsoRegNo: signatory?.fsoRegNo,
      },
      licence: licenceRow
        ? {
            number: licenceRow.licenceNo,
            licenceClass: licenceRow.licenceClass,
            issuingAuthority: licenceRow.issuingAuthority,
            validFrom: isoDate(licenceRow.validFrom),
            validTo: isoDate(licenceRow.validTo),
            dscSerial: licenceRow.dscSerial,
          }
        : args.org?.licenseNumber
          ? { number: args.org.licenseNumber, validTo: null }
          : null,
      inspectionDate: latestInspectionDate(equipments),
      equipmentCount: equipments.length,
      photoCount: photoCount(equipments),
      override:
        override?.stateCode && String(override?.reason || '').trim()
          ? { stateCode: String(override.stateCode).toUpperCase(), reason: String(override.reason) }
          : null,
      seq,
    },
    rule
  );

  if (resolution && bundle.operatingStates.length > 0) {
    const codes = (bundle.operatingStates as any[]).map((row) => row.stateCode);
    if (!codes.includes(resolution.stateCode)) {
      resolution.warnings.push(`${resolution.stateName} is not in this agency's operating states.`);
    }
  }

  return {
    enabled: true as const,
    resolution,
    rule,
    rulesSource: source,
    correctedEquipments: correctEquipmentRecords(equipments),
    bundle,
  };
}

async function nextSequence(organizationId: string | null, rule: JurisdictionRule, asOf: string, site: any): Promise<number> {
  if (!organizationId) return 1;
  const period = computePeriod(rule, asOf, site);
  const half = halfForPeriod(period);
  const year = Number(asOf.slice(0, 4));
  const prefix = refPrefix(rule.refFormat, year, half);
  const count = await (db as any).inspectionReport.count({
    where: { organizationId, reportReferenceId: { startsWith: prefix } },
  });
  return Number(count || 0) + 1;
}

export function toRenderFacts(args: {
  building: any;
  org: any;
  bundle?: { signatories?: any[]; licences?: any[] };
  equipments?: any[];
}): RenderFacts {
  const signatory = args.bundle?.signatories?.[0];
  const licence = (args.bundle?.licences || []).find((row: any) => row.stateCode === (args.building?.stateCode || '')) || args.bundle?.licences?.[0];
  const equipments = args.equipments || args.building?.equipments || [];
  const photos: RenderFacts['photos'] = [];
  for (const eq of equipments) {
    const inspection = eq?.inspections?.[0];
    const shots = inspection?.inspectionPhotos || [];
    for (const shot of shots) {
      photos.push({
        caption: shot.caption || eq.qrCode || eq.type || 'Inspection photo',
        capturedAt: shot.capturedAt || shot.createdAt || inspection?.date,
        latitude: inspection?.latitude,
        longitude: inspection?.longitude,
      });
    }
  }
  const defects = Array.isArray(args.building?.defects)
    ? args.building.defects
        .filter((row: any) => row.status !== 'RESOLVED' && row.status !== 'CLOSED')
        .map((row: any) => row.description || row.title || row.summary)
        .filter(Boolean)
    : [];
  return {
    agencyName: args.org?.name || 'Fire safety AMC agency',
    agencyAddress:
      [args.org?.address, args.org?.hqCity || args.org?.city, args.org?.hqDistrict, args.org?.hqPin].filter(Boolean).join(', ') ||
      'Address not on file',
    agencyPhone: args.org?.phone || '',
    agencyEmail: args.org?.email || '',
    gstin: args.org?.gstin,
    licenceNumber: licence?.licenceNo || null,
    signatoryName: signatory?.name || args.org?.signatoryName || 'Authorised signatory',
    signatoryDesignation: signatory?.designation || args.org?.signatoryDesignation || 'Signatory',
    signatoryQualification: signatory?.qualification || null,
    dscSerial: signatory?.dscSerial || licence?.dscSerial || null,
    technicianName: equipments[0]?.inspections?.[0]?.technician?.fullName || equipments[0]?.inspections?.[0]?.technicianName || null,
    site: buildingToSiteFacts(args.building),
    clientLegalName: args.building?.client?.name || args.building?.name || 'Client',
    equipment: equipments.map((eq: any) => ({
      assetTag: eq.qrCode || eq.id,
      type: eq.type,
      capacity: eq.capacity,
      location: eq.location,
      floor: eq.floor,
      lastServiceDate: eq.lastServiceDate,
      nextDueDate: eq.nextDueDate,
      serviceIntervalMonths: eq.serviceIntervalMonths,
      nextDueOverrideReason: eq.nextDueOverrideReason,
      remarks: eq.inspections?.[0]?.remarks || null,
    })),
    photos,
    defects,
    generatedAt: new Date(),
  };
}

export function enginePublicView(prepared: Awaited<ReturnType<typeof prepareBuildingEngine>>) {
  if (!prepared.enabled) return { enabled: false };
  const resolution = prepared.resolution as Resolution | null;
  return {
    enabled: true,
    rulesSource: prepared.rulesSource,
    error: 'error' in prepared ? prepared.error : null,
    blocked: Boolean(resolution?.blocked),
    blockReasons: resolution?.blockReasons || [],
    missing: resolution?.missing || [],
    warnings: resolution?.warnings || [],
    chipLabel: resolution?.chipLabel || null,
    printedTitle: resolution?.printedTitle || null,
    reportLabel: resolution?.reportLabel || null,
    stateCode: resolution?.stateCode || null,
    stateName: resolution?.stateName || null,
    group: resolution?.group || null,
    reportKind: resolution?.reportKind || null,
    effectiveReportKind: resolution?.effectiveReportKind || null,
    statutoryTextOmitted: resolution?.statutoryTextOmitted || false,
    todoVerify: resolution?.todoVerify || [],
    verificationStatus: resolution?.verificationStatus || null,
    ruleVersion: resolution?.ruleVersion || null,
    lastReviewed: resolution?.lastReviewed || null,
    period: resolution?.period || null,
    refNo: resolution?.refNo || null,
    launchBlocked: resolution?.launchBlocked || false,
    reminders: resolution?.reminders || [],
    usedOverride: resolution?.usedOverride || false,
    citation: resolution?.citation || '',
    authorityLine: resolution?.authorityLine || '',
  };
}

export { calendarNoon };
