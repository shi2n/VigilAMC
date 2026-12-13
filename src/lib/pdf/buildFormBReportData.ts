import { db } from '@/lib/db';
import { FormBReportData } from '@/lib/pdf/generateFormBReport';
import {
  REPORT_TYPES,
  ReportTypeCode,
  JurisdictionCode,
  detectJurisdictionFromBuilding,
  calculateBuildingCompliance,
  computeReportIntegrityHash,
  sanitizeAgencyCredentials,
} from '@/lib/compliance-engine';
import { parsePhotosField, resolveSignedEvidenceUrlMap } from '@/lib/evidencePhotos';
import { formatEquipmentWorkDone } from '@/lib/reportFormatting';

export interface BuiltFormBPayload {
  building: any;
  reportData: FormBReportData;
  pdfFilename: string;
  refNum: string;
  companyData: NonNullable<FormBReportData['company']>;
}

export async function buildFormBReportPayload(params: {
  buildingId: string;
  organizationId?: string | null;
  reportType?: ReportTypeCode | null;
  jurisdiction?: JurisdictionCode | null;
  orgOverride?: any;
  profileOverride?: any;
  userEmailOverride?: string | null;
}): Promise<BuiltFormBPayload | null> {
  const whereClause: Record<string, any> = { id: params.buildingId };
  if (params.organizationId) {
    whereClause.organizationId = params.organizationId;
  }

  const building = await (db as any).building.findFirst({
    where: whereClause,
    include: {
      client: true,
      defects: {
        orderBy: { reportedAt: 'desc' },
      },
      equipments: {
        orderBy: { createdAt: 'asc' },
        include: {
          inspections: {
            where: { approvalStatus: 'APPROVED' },
            orderBy: { date: 'desc' },
            take: 1,
            include: {
              inspectionPhotos: {
                orderBy: { createdAt: 'desc' },
                take: 2,
              },
              issues: true,
              partsUsed: true,
              technician: {
                select: {
                  id: true,
                  fullName: true,
                  employeeId: true,
                },
              },
            },
          },
          serviceLogs: {
            orderBy: { servicedAt: 'desc' },
            take: 3,
          },
          jobAssets: {
            where: { status: 'INSPECTED' },
            orderBy: { inspectedAt: 'desc' },
            take: 2,
          },
          workOrders: {
            where: { status: 'COMPLETED' },
            orderBy: { completedAt: 'desc' },
            take: 3,
            include: {
              photos: {
                orderBy: { createdAt: 'desc' },
                take: 2,
              },
            },
          },
        },
      },
    },
  });

  if (!building) {
    return null;
  }

  const orgId = building.organizationId || params.organizationId || '';

  let orgRecord = params.orgOverride || null;
  let agencyCredRecord: any = null;
  let adminProfile: any = params.profileOverride || null;

  if (orgId) {
    const [fetchedOrg, fetchedAdmin, fetchedCred] = await Promise.all([
      orgRecord
        ? Promise.resolve(orgRecord)
        : (db as any).organization.findUnique({ where: { id: orgId } }).catch(() => null),
      adminProfile
        ? Promise.resolve(adminProfile)
        : (db as any).userProfile
            .findFirst({
              where: { organizationId: orgId, role: 'ORG_ADMIN' },
              orderBy: { createdAt: 'asc' },
            })
            .catch(() => null),
      (db as any).agencyCredential
        .findFirst({
          where: { organizationId: orgId },
          orderBy: { updatedAt: 'desc' },
        })
        .catch(() => null),
    ]);
    orgRecord = fetchedOrg;
    adminProfile = fetchedAdmin;
    agencyCredRecord = fetchedCred;
  }

  const sanitizedAgency = sanitizeAgencyCredentials(orgRecord, agencyCredRecord);
  const rawAdminName = adminProfile?.fullName?.trim();
  const cleanAdminName =
    rawAdminName && rawAdminName.toLowerCase() !== 'jordan michael' ? rawAdminName : null;

  const signatoryName =
    sanitizedAgency.signatoryName ||
    orgRecord?.signatoryName?.trim() ||
    cleanAdminName ||
    orgRecord?.contactPerson ||
    'Authorized Agency Signatory';

  const companyData: NonNullable<FormBReportData['company']> = {
    name: sanitizedAgency.legalName || orgRecord?.name || 'Vigil Fire & Safety Solutions',
    licenseNumber: sanitizedAgency.licenseNumber || orgRecord?.licenseNumber || null,
    gstin: sanitizedAgency.gstin || orgRecord?.gstin || null,
    phone: sanitizedAgency.phone || orgRecord?.phone || adminProfile?.phone || '',
    email: sanitizedAgency.email || orgRecord?.email || params.userEmailOverride || '',
    address:
      sanitizedAgency.businessAddress ||
      (orgRecord?.address
        ? `${orgRecord.address}${orgRecord.city ? `, ${orgRecord.city}` : ''}`
        : 'New Delhi, India'),
    signatoryName,
    signatoryDesignation:
      sanitizedAgency.signatoryDesignation ||
      orgRecord?.signatoryDesignation ||
      (adminProfile?.role === 'ORG_ADMIN' ? 'Authorized Agency Signatory' : 'Service Manager'),
    isLicenseVerified: Boolean(sanitizedAgency.isLicenseVerified || orgRecord?.licenseNumber),
    licenseVerificationLabel:
      sanitizedAgency.verificationStatusLabel ||
      (orgRecord?.licenseNumber ? 'Verified Private Agency' : 'Unverified'),
    reportFooterText: orgRecord?.reportFooterText || null,
    brandLogoUrl: sanitizedAgency.brandLogoUrl || orgRecord?.brandLogoUrl || null,
    signatorySignatureUrl:
      sanitizedAgency.signatorySignatureUrl || orgRecord?.signatorySignatureUrl || null,
  };

  const complianceResult = calculateBuildingCompliance({
    equipments: building.equipments || [],
    defects: building.defects || [],
  });

  const activeJurisdictionCode: JurisdictionCode =
    params.jurisdiction || detectJurisdictionFromBuilding(building);
  const reportTypeObj =
    (params.reportType && REPORT_TYPES[params.reportType]) ||
    REPORT_TYPES.FIRE_SAFETY_INSPECTION_REPORT;

  const now = new Date();
  const refNum = `VAMC-RPT/${activeJurisdictionCode}/${now.getFullYear()}/${building.id.slice(-5).toUpperCase()}`;

  const integrityHash = computeReportIntegrityHash({
    reportReferenceId: refNum,
    buildingId: building.id,
    generatedAtIso: now.toISOString(),
    totalRegistered: complianceResult.counts.totalRegistered,
    operationalCount: complianceResult.counts.operationalCount,
    nonOperationalCount: complianceResult.counts.nonOperationalCount,
    notInspectedCount: complianceResult.counts.notInspectedCount,
    inspectionStatus: complianceResult.reportStatus,
  });

  let latestGps: any = null;
  for (const eq of building.equipments || []) {
    const ins = eq.inspections?.[0];
    if (ins) {
      latestGps = {
        technicianName: ins.technician?.fullName || null,
        inspectedAt: ins.date,
      };
      break;
    }
  }
  if (building.latitude && building.longitude) {
    latestGps = {
      ...(latestGps || {}),
      latitude: building.latitude,
      longitude: building.longitude,
    };
  }

  const [recentInspections, completedWorkOrders] = await Promise.all([
    (db as any).inspection
      .findMany({
        where: orgId
          ? { buildingId: building.id, organizationId: orgId }
          : { buildingId: building.id },
        orderBy: { date: 'desc' },
        take: 35,
        include: {
          equipment: { select: { id: true, qrCode: true, location: true } },
          inspectionPhotos: { orderBy: { createdAt: 'desc' }, take: 2 },
          issues: true,
          partsUsed: true,
        },
      })
      .catch(() => []),
    (db as any).workOrder
      .findMany({
        where: orgId
          ? { buildingId: building.id, organizationId: orgId, status: 'COMPLETED' }
          : { buildingId: building.id, status: 'COMPLETED' },
        orderBy: { completedAt: 'desc' },
        take: 25,
        include: {
          equipment: { select: { id: true, qrCode: true, location: true } },
          photos: { orderBy: { createdAt: 'desc' }, take: 2 },
        },
      })
      .catch(() => []),
  ]);

  const rawPhotoCandidates: Array<{ rawUrl: string; caption: string }> = [];
  const seenRawUrls = new Set<string>();
  const addCandidate = (rawUrl: unknown, caption: string) => {
    if (typeof rawUrl !== 'string') return;
    const trimmed = rawUrl.trim();
    if (!trimmed || seenRawUrls.has(trimmed)) return;
    seenRawUrls.add(trimmed);
    rawPhotoCandidates.push({ rawUrl: trimmed, caption });
  };

  for (const ins of recentInspections || []) {
    const label = ins.equipment?.qrCode
      ? `${ins.equipment.qrCode}${ins.equipment.location ? ` (${ins.equipment.location})` : ''}`
      : ins.remarks || 'Field Inspection Photo';
    if (Array.isArray(ins.inspectionPhotos)) {
      for (const p of ins.inspectionPhotos) {
        addCandidate(p?.photoUrl, p?.caption || label);
      }
    }
    for (const legacyUrl of parsePhotosField(ins.photos)) {
      addCandidate(legacyUrl, label);
    }
  }
  for (const wo of completedWorkOrders || []) {
    const label = wo.equipment?.qrCode
      ? `${wo.equipment.qrCode} - ${wo.title || 'Service Photo'}`
      : wo.title || 'Work Order Photo';
    if (Array.isArray(wo.photos)) {
      for (const p of wo.photos) {
        addCandidate(p?.photoUrl, p?.caption || label);
      }
    }
    if (wo.photoUrl) {
      addCandidate(wo.photoUrl, label);
    }
  }

  const signedPhotoMap =
    rawPhotoCandidates.length > 0 && orgId
      ? await resolveSignedEvidenceUrlMap(
          rawPhotoCandidates.slice(0, 8).map((c) => c.rawUrl),
          orgId
        )
      : new Map<string, string | null>();

  const resolvedReportPhotos = rawPhotoCandidates
    .slice(0, 8)
    .map((c) => {
      const signed = orgId ? signedPhotoMap.get(c.rawUrl) : c.rawUrl;
      return signed ? { url: signed, caption: c.caption } : null;
    })
    .filter((item): item is { url: string; caption: string } => Boolean(item))
    .slice(0, 4);

  const reportData: FormBReportData = {
    building: {
      id: building.id,
      name: building.name,
      address: building.address,
      city: building.city,
      state: building.state,
      occupancyType: building.occupancyType,
      buildingHeight: building.buildingHeight,
      localAuthority: building.localAuthority,
      fscNumber: building.fscNumber,
      fscValidityDate: building.fscValidityDate,
      fireNocNumber: building.fireNocNumber,
      fireNocIssueDate: building.fireNocIssueDate,
      fireNocExpiryDate: building.fireNocExpiryDate,
      reportingCycle: building.reportingCycle || 'Half-Yearly',
      client: building.client
        ? {
            id: building.client.id,
            name: building.client.name,
            contactPerson: building.client.contactPerson,
            phone: building.client.phone,
            email: building.client.email,
          }
        : null,
    },
    company: companyData,
    reportMetadata: {
      reportReferenceId: refNum,
      reportTypeName: reportTypeObj.name,
      reportTitle: reportTypeObj.title,
      reportSubtitle: reportTypeObj.subtitle,
      reportingPeriod: `${building.reportingCycle || 'Half-Yearly'} Statutory Cycle`,
      templateVersion: '2.0.0',
      integrityHash,
      verificationUrl: `https://vigilamc.com/verify/${encodeURIComponent(refNum)}`,
    },
    compliance: {
      reportStatus: complianceResult.reportStatus,
      statusBadgeColor: complianceResult.statusBadgeColor,
      compliancePercentage: complianceResult.compliancePercentage,
      statusBannerMessage: complianceResult.statusBannerMessage,
      counts: complianceResult.counts,
    },
    equipments: (building.equipments || []).map((eq: any) => ({
      ...eq,
      workDoneSummary: formatEquipmentWorkDone(eq, {
        buildingInspections: recentInspections,
        buildingWorkOrders: completedWorkOrders,
      }),
    })),
    defects: building.defects,
    latestGpsInspection: latestGps,
    photos: resolvedReportPhotos,
  };

  const safeRef = (refNum || 'VAMC-RPT')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const pdfFilename = `Form-B-Report-${safeRef}.pdf`;

  return {
    building,
    reportData,
    pdfFilename,
    refNum,
    companyData,
  };
}
