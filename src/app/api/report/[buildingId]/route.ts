import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser, requireAdmin } from '@/lib/auth';
import { getPortalActor } from '@/lib/portalSession';
import { isFounderOwner } from '@/lib/founderAuth';
import {
  REPORT_TYPES,
  ReportTypeCode,
  JURISDICTIONS,
  JurisdictionCode,
  detectJurisdictionFromBuilding,
  getApplicableStandardsForEquipments,
  calculateBuildingCompliance,
  sanitizeAgencyCredentials,
  sanitizeTechnicianName,
  sanitizeTechnicianDesignation,
  PERMANENT_LEGAL_DISCLAIMER_PARAGRAPHS,
  PERMANENT_LEGAL_DISCLAIMER_TEXT,
  computeReportIntegrityHash,
  DEFAULT_LEGAL_REFERENCES,
} from '@/lib/compliance-engine';
import { todayCalendarDateString, addCalendarMonths, parseCalendarDate } from '@/lib/dates';
import { isJurisdictionV2Enabled } from '@/lib/jurisdiction/feature-flag';
import { resolveJurisdiction } from '@/lib/jurisdiction/resolve';
import { allocateReportRefNumber } from '@/lib/jurisdiction/ref-number';
import {
  EVIDENCE_NO_STORE_HEADERS,
  resolveSignedEvidenceUrlMap,
  signEquipmentRecords,
  signInspectionRecords,
  signWorkOrderRecords,
} from '@/lib/evidencePhotos';
import {
  extractShareTokenFromRequest,
  signReportShareToken,
} from '@/lib/reportShareToken';
import { formatEquipmentWorkDone } from '@/lib/reportFormatting';

export const dynamic = 'force-dynamic';

function extractPhotoUrl(eq: any, latestInspection: any): string | null {
  if (latestInspection?.inspectionPhotos && Array.isArray(latestInspection.inspectionPhotos) && latestInspection.inspectionPhotos.length > 0) {
    return latestInspection.inspectionPhotos[0].photoUrl;
  }
  if (eq?.photoUrl && typeof eq.photoUrl === 'string' && eq.photoUrl.trim()) {
    return eq.photoUrl.trim();
  }
  if (!latestInspection?.photos) return null;
  if (Array.isArray(latestInspection.photos) && latestInspection.photos.length > 0) {
    return latestInspection.photos[0];
  }
  if (typeof latestInspection.photos === 'string') {
    try {
      const parsed = JSON.parse(latestInspection.photos);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed[0];
      }
    } catch {
      if (latestInspection.photos.startsWith('http') || latestInspection.photos.startsWith('data:image/')) {
        return latestInspection.photos;
      }
    }
  }
  return null;
}

export async function GET(
  request: Request,
  { params }: { params: { buildingId: string } }
) {
  try {
    const url = new URL(request.url);
    const requestedReportType = (url.searchParams.get('reportType') || 'FIRE_SAFETY_INSPECTION_REPORT') as ReportTypeCode;
    const requestedJurisdiction = url.searchParams.get('jurisdiction') as JurisdictionCode | null;
    const requestedVersionId = url.searchParams.get('versionId');
    const requestedAgencyOrgId = url.searchParams.get('agencyOrgId'); // Used for cross-tenant isolation tests

    const building = await (db as any).building.findUnique({
      where: { id: params.buildingId },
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
                  take: 4,
                },
                issues: true,
                partsUsed: true,
                technician: {
                  select: {
                    id: true,
                    fullName: true,
                    employeeId: true,
                    role: true,
                  },
                },
              },
            },
            inspectionIssues: true,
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
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    // Capability-URL Read Access + Role Detection:
    // - Owning agency user (or founder): full 'agency' mode (can edit FSC/NOC ref, share, persist report records)
    // - Owning client portal user: 'portal' mode
    // - Anyone else with the unguessable building report link (not logged in, or logged into a different email/account):
    //   read-only 'shared' mode (can view & download Form-B PDF; mutations remain strictly admin-only on POST).
    const auth = await getCurrentUser(request, { skipSubscription: true }).catch(() => null);
    const portalActor = !auth ? await getPortalActor(request).catch(() => null) : null;
    const rawShareToken = extractShareTokenFromRequest(request);

    const isFounder = Boolean(auth && isFounderOwner(auth.user?.email));
    let isAgencyActor = false;
    let accessMode: 'agency' | 'portal' | 'shared' = 'shared';

    if (auth) {
      const sameOrg = Boolean(auth.organization?.id && auth.organization.id === building.organizationId);
      if (isFounder || sameOrg) {
        if (!isFounder && auth.profile?.role === 'TECHNICIAN') {
          const assigned = await (db as any).technicianBuildingAssignment
            .findFirst({ where: { technicianId: auth.user.id, buildingId: building.id } })
            .catch(() => null);
          if (assigned) {
            isAgencyActor = true;
            accessMode = 'agency';
          }
        } else {
          isAgencyActor = true;
          accessMode = 'agency';
        }
      }
    } else if (portalActor) {
      const ownsClientBuilding = Boolean(
        portalActor.organization?.id &&
          building.organizationId === portalActor.organization.id &&
          building.clientId &&
          building.clientId === portalActor.portalUser?.clientOrgId
      );
      if (ownsClientBuilding) {
        accessMode = 'portal';
      }
    }

    const headerOrgId = request.headers.get('x-agency-org-id') || requestedAgencyOrgId;
    if (headerOrgId && building.organizationId && headerOrgId !== building.organizationId) {
      return NextResponse.json(
        { error: 'Access is denied. Cross-agency report access is prohibited.' },
        { status: 403 }
      );
    }

    // Historical Report Version Support (Test 11: Template Update Does Not Break Old Reports)
    if (requestedVersionId) {
      const existingVersion = await (db as any).reportVersion
        .findUnique({
          where: { id: requestedVersionId },
          include: { inspectionReport: true },
        })
        .catch(() => null);
      if (existingVersion && existingVersion.inspectionReport?.buildingId === building.id) {
        try {
          const snapshot = JSON.parse(existingVersion.snapshotJson);
          return NextResponse.json({
            ...snapshot,
            isHistoricalSnapshot: true,
            versionNumber: existingVersion.versionNumber,
            templateVersion: existingVersion.templateVersion,
            integrityHash: existingVersion.integrityHash,
          });
        } catch {
          // Fall through if snapshot JSON is malformed
        }
      }
    }

    // Fetch Organization & Agency Credential Verification Record (Step 7)
    let orgRecord: any = null;
    let agencyCredRecord: any = null;
    let technicianCreds: any[] = [];
    let signatoryName = 'Authorized Agency Representative';

    if (building.organizationId) {
      const [org, adminProfile, cred, techCredList] = await Promise.all([
        (db as any).organization.findUnique({ where: { id: building.organizationId } }).catch(() => null),
        (db as any).userProfile
          .findFirst({
            where: { organizationId: building.organizationId, role: 'ORG_ADMIN' },
            orderBy: { createdAt: 'asc' },
          })
          .catch(() => null),
        (db as any).agencyCredential
          .findFirst({
            where: { organizationId: building.organizationId },
            orderBy: { updatedAt: 'desc' },
          })
          .catch(() => null),
        (db as any).technicianCredential
          .findMany({
            where: { organizationId: building.organizationId },
            orderBy: { updatedAt: 'desc' },
          })
          .catch(() => []),
      ]);

      orgRecord = org;
      agencyCredRecord = cred;
      technicianCreds = techCredList || [];

      const rawAdminName = adminProfile?.fullName?.trim();
      const cleanAdminName =
        rawAdminName && rawAdminName.toLowerCase() !== 'jordan michael' ? rawAdminName : null;

      if (org) {
        signatoryName =
          (org.signatoryName && org.signatoryName.trim()) ||
          cleanAdminName ||
          org.contactPerson ||
          'Authorized Agency Representative';
      } else if (cleanAdminName) {
        signatoryName = cleanAdminName;
      }
    }

    const sanitizedAgency = sanitizeAgencyCredentials(orgRecord, agencyCredRecord);
    if (sanitizedAgency.signatoryName) {
      signatoryName = sanitizedAgency.signatoryName;
    }

    const company = {
      name: sanitizedAgency.legalName,
      phone: sanitizedAgency.phone,
      email: sanitizedAgency.email,
      address: sanitizedAgency.businessAddress,
      licenseNumber: sanitizedAgency.licenseNumber, // null if not provided or fake
      issuingAuthority: sanitizedAgency.issuingAuthority,
      licenseIssueDate: sanitizedAgency.issueDate,
      licenseExpiryDate: sanitizedAgency.expiryDate,
      licenseVerificationStatus: sanitizedAgency.verificationStatus,
      licenseVerificationLabel: sanitizedAgency.verificationStatusLabel,
      isLicenseVerified: sanitizedAgency.isLicenseVerified,
      gstin: sanitizedAgency.gstin || '',
      contactPerson: signatoryName,
      signatoryName,
      brandLogoUrl: sanitizedAgency.brandLogoUrl,
      signatoryDesignation: sanitizedAgency.signatoryDesignation,
      signatorySignatureUrl: sanitizedAgency.signatorySignatureUrl,
      reportFooterText: orgRecord?.reportFooterText || null,
    };

    const [correctiveActions, buildingInspectionsRaw, completedWorkOrdersRaw] = await Promise.all([
      (db as any).correctiveAction
        .findMany({
          where: { buildingId: building.id },
          orderBy: [{ status: 'asc' }, { openedAt: 'desc' }],
          include: {
            equipment: {
              select: {
                id: true,
                qrCode: true,
                type: true,
                location: true,
              },
            },
          },
        })
        .catch(() => []),
      (db as any).inspection
        .findMany({
          where: { buildingId: building.id },
          orderBy: { date: 'desc' },
          take: 35,
          include: {
            inspectionPhotos: {
              orderBy: { createdAt: 'desc' },
              take: 4,
            },
            issues: true,
            technician: {
              select: {
                id: true,
                fullName: true,
                employeeId: true,
              },
            },
            equipment: {
              select: {
                id: true,
                qrCode: true,
                type: true,
                location: true,
              },
            },
          },
        })
        .catch(() => []),
      (db as any).workOrder
        .findMany({
          where: {
            buildingId: building.id,
            status: 'COMPLETED',
          },
          orderBy: { completedAt: 'desc' },
          take: 25,
          include: {
            equipment: {
              select: { id: true, qrCode: true, type: true, location: true },
            },
            photos: {
              orderBy: { createdAt: 'desc' },
              take: 4,
            },
          },
        })
        .catch(() => []),
    ]);

    const reportOrgId = building.organizationId || '';
    const [buildingInspections, signedCompletedWorkOrders] = reportOrgId
      ? await Promise.all([
          signInspectionRecords(buildingInspectionsRaw || [], reportOrgId),
          signWorkOrderRecords(completedWorkOrdersRaw || [], reportOrgId),
        ])
      : [buildingInspectionsRaw || [], completedWorkOrdersRaw || []];

    const now = new Date();
    const rawEquipments = Array.isArray(building.equipments) ? building.equipments : [];
    const rawDefects = Array.isArray(building.defects) ? building.defects : [];

    // Step 6: Run strict Compliance Calculation Engine
    const complianceResult = calculateBuildingCompliance({
      equipments: rawEquipments,
      defects: rawDefects,
      correctiveActions: correctiveActions || [],
      now,
    });

    // Step 2 & 3: Jurisdiction V2 (server-resolved, ignores query params) vs Legacy (flag OFF)
    const v2Enabled = isJurisdictionV2Enabled(building.organization || auth?.organization);
    const orgCredentialsForV2 = v2Enabled && building.organizationId
      ? await (db as any).agencyCredential
          .findMany({
            where: { organizationId: building.organizationId },
            select: { stateCode: true, licenseNumber: true, expiryDate: true, verificationStatus: true },
          })
          .catch(() => [])
      : [];

    const resolvedV2 = v2Enabled
      ? resolveJurisdiction(
          building,
          {
            ...(building.organization || company || {}),
            agencyCredentials: orgCredentialsForV2,
          },
          now
        )
      : null;

    // Legacy Step 2 & 3 (only used when jurisdictionV2 is OFF)
    const reportTypeObj =
      REPORT_TYPES[requestedReportType] || REPORT_TYPES.FIRE_SAFETY_INSPECTION_REPORT;

    const detectedJurisdiction = detectJurisdictionFromBuilding(building);
    const activeJurisdictionCode: JurisdictionCode = v2Enabled && resolvedV2
      ? (resolvedV2.legacyCode as JurisdictionCode)
      : requestedJurisdiction && requestedJurisdiction in JURISDICTIONS
        ? requestedJurisdiction
        : detectedJurisdiction;
    const jurisdictionConfig = JURISDICTIONS[activeJurisdictionCode];

    // Step 4 & 5: Applicable BIS Standards & Legal References
    const applicableStandardsDetailed = getApplicableStandardsForEquipments(rawEquipments);
    const applicableStandards = applicableStandardsDetailed.map(
      (s) => `${s.standardCode} — ${s.title}`
    );

    const dbLegalRefs = await (db as any).legalReference
      .findMany({
        where: {
          jurisdictionCode: { in: [activeJurisdictionCode, 'GENERAL'] },
          OR: building.organizationId
            ? [{ organizationId: building.organizationId }, { organizationId: null }]
            : [{ organizationId: null }],
        },
        orderBy: { updatedAt: 'desc' },
      })
      .catch(() => []);

    const legalReferences =
      dbLegalRefs && dbLegalRefs.length > 0
        ? dbLegalRefs
        : DEFAULT_LEGAL_REFERENCES.filter(
            (r) => r.jurisdictionCode === activeJurisdictionCode || r.jurisdictionCode === 'GENERAL'
          );

    // Sign equipment-level photoUrls AND nested equipment inspection photos scoped strictly to building.organizationId
    const signedRawEquipments = reportOrgId
      ? await signEquipmentRecords(rawEquipments, reportOrgId)
      : rawEquipments;
    const eqRawPhotoUrls = rawEquipments.map((eq: any) => extractPhotoUrl(eq, eq.inspections?.[0] || null));
    const eqSignedPhotoMap = reportOrgId
      ? await resolveSignedEvidenceUrlMap(eqRawPhotoUrls, reportOrgId)
      : new Map<string, string | null>();

    // Map equipment items for backward compatibility + new 5-page report fields
    const evaluatedEquipments = signedRawEquipments.map((eq: any, idx: number) => {
      const calcItem = complianceResult.evaluatedEquipments[idx];
      const rawEq = rawEquipments[idx];
      const latestInspection = rawEq?.inspections?.[0] || null;
      const latestLog = eq.serviceLogs?.[0] || null;
      const rawResolvedPhoto = extractPhotoUrl(rawEq, latestInspection);
      const resolvedPhotoUrl =
        eq.photoUrl ||
        (rawResolvedPhoto ? eqSignedPhotoMap.get(rawResolvedPhoto.trim()) ?? null : null);

      // Step 1 & 6: Never invent "Routine IS 2190 physical & pressure verification" when no inspection exists
      const inspectionNotes = calcItem.hasActualInspectionRecord
        ? latestInspection?.remarks ||
          latestLog?.notes ||
          latestLog?.actionType ||
          'Field inspection recorded without additional remarks.'
        : 'No field inspection recorded yet.';

      const displayStatus =
        calcItem.inspectionStatus === 'NON_OPERATIONAL' || calcItem.inspectionStatus === 'OVERDUE'
          ? 'OVERDUE'
          : calcItem.inspectionStatus === 'MAINTENANCE_DUE'
          ? 'DUE_SOON'
          : calcItem.inspectionStatus === 'NOT_INSPECTED'
          ? 'NOT_INSPECTED'
          : 'COMPLIANT';

      return {
        ...eq,
        photoUrl: resolvedPhotoUrl,
        inspectionNotes,
        workDoneSummary: formatEquipmentWorkDone(
          {
            ...rawEq,
            serviceLogs: eq.serviceLogs,
            jobAssets: rawEq?.jobAssets,
            workOrders: rawEq?.workOrders,
          },
          {
            buildingInspections: buildingInspectionsRaw,
            buildingWorkOrders: completedWorkOrdersRaw,
          }
        ),
        currentStatus: displayStatus,
        evaluationStatus:
          calcItem.inspectionStatus === 'OPERATIONAL'
            ? 'VERIFIED'
            : calcItem.inspectionStatus === 'MAINTENANCE_DUE'
            ? 'DUE_SOON'
            : calcItem.inspectionStatus === 'NOT_INSPECTED'
            ? 'NOT_INSPECTED'
            : 'OVERDUE',
        inspectionStatus: calcItem.inspectionStatus,
        statusLabel: calcItem.statusLabel,
        badgeColor: calcItem.badgeColor,
        categoryCode: calcItem.categoryCode,
        categoryLabel: calcItem.categoryLabel,
        applicableStandard: calcItem.applicableStandard,
        hasActualInspectionRecord: calcItem.hasActualInspectionRecord,
        hasGPS: calcItem.hasGPS,
        hasPhoto: calcItem.hasPhoto,
        latestLatitude: calcItem.latitude,
        latestLongitude: calcItem.longitude,
        latestInspectionDate: calcItem.lastServiceDate,
        latestTechnicianName: calcItem.latestAuditor,
        pressureGauge: calcItem.pressureGauge,
        overallCondition: calcItem.overallCondition,
        openIssuesCount: calcItem.openIssuesCount,
      };
    });

    // Step 9 Page 4: GPS verification ONLY when actual valid GPS coordinates exist
    let latestGpsInspection: any = null;
    for (const eq of evaluatedEquipments) {
      if (typeof eq.latestLatitude === 'number' && typeof eq.latestLongitude === 'number') {
        if (
          !latestGpsInspection ||
          new Date(eq.latestInspectionDate || 0).getTime() >
            new Date(latestGpsInspection.date || 0).getTime()
        ) {
          latestGpsInspection = {
            latitude: eq.latestLatitude,
            longitude: eq.latestLongitude,
            date: eq.latestInspectionDate,
            technicianName: sanitizeTechnicianName(eq.latestTechnicianName),
            assetCode: eq.qrCode,
          };
        }
      }
    }

    if (!latestGpsInspection) {
      for (const bldgInsp of buildingInspections || []) {
        if (
          typeof bldgInsp.latitude === 'number' &&
          typeof bldgInsp.longitude === 'number' &&
          !isNaN(bldgInsp.latitude) &&
          !isNaN(bldgInsp.longitude) &&
          (bldgInsp.latitude !== 0 || bldgInsp.longitude !== 0)
        ) {
          latestGpsInspection = {
            latitude: bldgInsp.latitude,
            longitude: bldgInsp.longitude,
            date: bldgInsp.date,
            technicianName: sanitizeTechnicianName(bldgInsp.technician?.fullName || bldgInsp.technicianName),
            assetCode: bldgInsp.equipment?.qrCode || null,
          };
          break;
        }
      }
    }

    // Sanitize technician credentials on building inspections (Step 8)
    const sanitizedBuildingInspections = (buildingInspections || []).map((insp: any) => {
      const techName = sanitizeTechnicianName(insp.technician?.fullName || insp.technicianName);
      const matchedCred = technicianCreds.find(
        (tc: any) =>
          (insp.technicianId && tc.userProfileId === insp.technicianId) ||
          (tc.fullName && tc.fullName.toLowerCase() === techName.toLowerCase())
      );
      const hasValidGps =
        typeof insp.latitude === 'number' &&
        typeof insp.longitude === 'number' &&
        !isNaN(insp.latitude) &&
        !isNaN(insp.longitude) &&
        (insp.latitude !== 0 || insp.longitude !== 0);

      return {
        ...insp,
        technicianName: techName,
        technicianDesignation: sanitizeTechnicianDesignation(
          matchedCred?.designation,
          matchedCred?.verificationStatus === 'VERIFIED'
        ),
        technicianEmployeeId: matchedCred?.employeeId || insp.technician?.employeeId || null,
        technicianQualification: matchedCred?.qualification || null,
        technicianCertStatus: matchedCred?.verificationStatus || 'NOT_PROVIDED',
        gpsVerified: hasValidGps,
      };
    });

    const pendingApprovalsCount = await (db as any).inspection
      .count({
        where: {
          buildingId: building.id,
          approvalStatus: 'PENDING',
        },
      })
      .catch(() => 0);

    // Step 2: Generate Report Reference Number (sequential per org+state+period in V2; legacy unchanged when flag OFF)
    const todayStr = todayCalendarDateString();
    const cycleEndStr = addCalendarMonths(todayStr, 6);
    const startCal = parseCalendarDate(todayStr);
    const endCal = parseCalendarDate(cycleEndStr);
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const legacyCyclePeriod = startCal && endCal
      ? `${monthNames[startCal.month - 1]} ${startCal.year} - ${monthNames[endCal.month - 1]} ${endCal.year}`
      : 'Current Cycle';

    const cyclePeriod = v2Enabled && resolvedV2 ? resolvedV2.period.label : legacyCyclePeriod;

    let reportNumber = `VAMC-RPT/${activeJurisdictionCode}/${now.getFullYear()}/${building.id.slice(-5).toUpperCase()}`;
    if (v2Enabled && resolvedV2 && building.organizationId) {
      const existingPeriodReport = await (db as any).inspectionReport
        .findFirst({
          where: {
            buildingId: building.id,
            organizationId: building.organizationId,
            templateKey: resolvedV2.templateKey,
            reportingPeriod: resolvedV2.period.label,
          },
          select: { reportReferenceId: true },
        })
        .catch(() => null);

      if (existingPeriodReport?.reportReferenceId) {
        reportNumber = existingPeriodReport.reportReferenceId;
      } else {
        reportNumber = await allocateReportRefNumber(db, {
          organizationId: building.organizationId,
          stateCode: resolvedV2.stateCode || 'GEN',
          periodCode: resolvedV2.period.periodCode,
          refFormat: resolvedV2.refFormat,
        });
      }
    }

    const integrityHash = computeReportIntegrityHash({
      reportReferenceId: reportNumber,
      buildingId: building.id,
      generatedAtIso: todayStr,
      totalRegistered: complianceResult.counts.totalRegistered,
      operationalCount: complianceResult.counts.operationalCount,
      nonOperationalCount: complianceResult.counts.nonOperationalCount,
      notInspectedCount: complianceResult.counts.notInspectedCount,
      inspectionStatus: complianceResult.reportStatus,
    });

    // Only persist/upsert ComplianceReport & InspectionReport records for agency admins/owners
    const canPersistReport = isAgencyActor && (isFounder || auth?.profile?.role === 'ORG_ADMIN' || auth?.profile?.role === 'SUPER_ADMIN');
    const fallbackReportSummary = {
      reportNumber,
      cyclePeriod,
      generatedAt: now.toISOString(),
      totalEquipment: complianceResult.counts.totalRegistered,
      compliantCount: complianceResult.counts.operationalCount,
      dueCount: complianceResult.counts.maintenanceDueCount,
      overdueCount: complianceResult.counts.overdueCount + complianceResult.counts.nonOperationalCount,
      status: complianceResult.reportStatus,
    };

    const report = canPersistReport
      ? (await (db as any).complianceReport
          .upsert({
            where: { reportNumber },
            create: {
              buildingId: building.id,
              organizationId: building.organizationId || null,
              reportNumber,
              cyclePeriod,
              totalEquipment: complianceResult.counts.totalRegistered,
              compliantCount: complianceResult.counts.operationalCount,
              dueCount: complianceResult.counts.maintenanceDueCount,
              overdueCount: complianceResult.counts.overdueCount + complianceResult.counts.nonOperationalCount,
              status: complianceResult.reportStatus,
            },
            update: {
              totalEquipment: complianceResult.counts.totalRegistered,
              compliantCount: complianceResult.counts.operationalCount,
              dueCount: complianceResult.counts.maintenanceDueCount,
              overdueCount: complianceResult.counts.overdueCount + complianceResult.counts.nonOperationalCount,
              status: complianceResult.reportStatus,
            },
          })
          .catch(() => null)) || fallbackReportSummary
      : fallbackReportSummary;

    const inspectionReportRecord = canPersistReport
      ? await (db as any).inspectionReport
          .upsert({
            where: { reportReferenceId: reportNumber },
            create: {
              organizationId: building.organizationId || null,
              buildingId: building.id,
              reportReferenceId: reportNumber,
              reportType: v2Enabled && resolvedV2 ? resolvedV2.templateKey : reportTypeObj.code,
              reportTitle: v2Enabled && resolvedV2 ? resolvedV2.title : reportTypeObj.title,
              reportSubtitle: v2Enabled && resolvedV2 ? resolvedV2.subtitle : reportTypeObj.subtitle,
              jurisdictionCode: activeJurisdictionCode,
              ...(v2Enabled && resolvedV2
                ? {
                    stateCode: resolvedV2.stateCode,
                    rulesVersion: resolvedV2.rulesVersion,
                    templateKey: resolvedV2.templateKey,
                    periodFrom: resolvedV2.period.from,
                    periodTo: resolvedV2.period.to,
                    resolvedSnapshotJson: JSON.stringify({
                      stateCode: resolvedV2.stateCode,
                      templateKey: resolvedV2.templateKey,
                      title: resolvedV2.title,
                      period: resolvedV2.period,
                      rulesVersion: resolvedV2.rulesVersion,
                      isDraft: resolvedV2.isDraft,
                    }),
                  }
                : {}),
              templateVersion: v2Enabled && resolvedV2 ? resolvedV2.rulesVersion : '2.0.0',
              reportingPeriod: cyclePeriod,
              inspectionStatus: complianceResult.reportStatus,
              compliancePercentage: complianceResult.compliancePercentage,
              totalRegistered: complianceResult.counts.totalRegistered,
              inspectedCount: complianceResult.counts.inspectedCount,
              operationalCount: complianceResult.counts.operationalCount,
              nonOperationalCount: complianceResult.counts.nonOperationalCount,
              maintenanceDueCount: complianceResult.counts.maintenanceDueCount,
              overdueCount: complianceResult.counts.overdueCount,
              notInspectedCount: complianceResult.counts.notInspectedCount,
              openDefectsCount: complianceResult.counts.openDefectsCount,
              resolvedDefectsCount: complianceResult.counts.resolvedDefectsCount,
              integrityHash,
            },
            update: {
              reportType: reportTypeObj.code,
              reportTitle: reportTypeObj.title,
              reportSubtitle: reportTypeObj.subtitle,
              jurisdictionCode: activeJurisdictionCode,
              inspectionStatus: complianceResult.reportStatus,
              compliancePercentage: complianceResult.compliancePercentage,
              totalRegistered: complianceResult.counts.totalRegistered,
              inspectedCount: complianceResult.counts.inspectedCount,
              operationalCount: complianceResult.counts.operationalCount,
              nonOperationalCount: complianceResult.counts.nonOperationalCount,
              maintenanceDueCount: complianceResult.counts.maintenanceDueCount,
              overdueCount: complianceResult.counts.overdueCount,
              notInspectedCount: complianceResult.counts.notInspectedCount,
              openDefectsCount: complianceResult.counts.openDefectsCount,
              resolvedDefectsCount: complianceResult.counts.resolvedDefectsCount,
              integrityHash,
            },
          })
          .catch(() => null)
      : await (db as any).inspectionReport
          .findFirst({
            where: { buildingId: building.id, organizationId: building.organizationId },
            orderBy: { updatedAt: 'desc' },
          })
          .catch(() => null);

    const issuedShareToken =
      accessMode === 'shared' && rawShareToken
        ? rawShareToken
        : signReportShareToken({
            buildingId: building.id,
            organizationId: building.organizationId,
          }).token;

    return NextResponse.json({
      accessMode,
      shareToken: issuedShareToken,
      jurisdictionV2Enabled: v2Enabled,
      ...(v2Enabled && resolvedV2
        ? {
            jurisdiction: {
              supported: resolvedV2.supported,
              stateCode: resolvedV2.stateCode,
              stateName: resolvedV2.stateName,
              title: resolvedV2.title,
              subtitle: resolvedV2.subtitle,
              templateKey: resolvedV2.templateKey,
              isStatutory: resolvedV2.isStatutory,
              isDraft: resolvedV2.isDraft,
              draftReason: resolvedV2.draftReason,
              banner: resolvedV2.banner,
              disclaimer: resolvedV2.disclaimer,
              period: resolvedV2.period,
              dueDate: resolvedV2.dueDateIso,
              dueDateLabel: resolvedV2.dueDateLabel,
              citations: resolvedV2.citations,
              signatoryBlocks: resolvedV2.signatoryBlocks,
              missing: resolvedV2.missing,
              blocked: resolvedV2.blocked,
              blockReasons: resolvedV2.blockReasons,
              warnings: resolvedV2.warnings,
              rulesVersion: resolvedV2.rulesVersion,
              refFormat: resolvedV2.refFormat,
              statutoryText: resolvedV2.statutoryText,
              forbiddenElements: resolvedV2.forbiddenElements,
              annexures: resolvedV2.annexures,
              checks: resolvedV2.checks,
              resolvedLicenceNumber: resolvedV2.resolvedLicenceNumber,
              verificationStatus: resolvedV2.verificationStatus,
              todoVerify: resolvedV2.todoVerify,
            },
          }
        : {}),
      company,
      signatoryName,
      reportMetadata: {
        reportReferenceId: reportNumber,
        reportType: v2Enabled && resolvedV2 ? resolvedV2.templateKey : reportTypeObj.code,
        reportTypeName: v2Enabled && resolvedV2 ? resolvedV2.title : reportTypeObj.name,
        reportTitle: v2Enabled && resolvedV2 ? resolvedV2.title : reportTypeObj.title,
        reportSubtitle: v2Enabled && resolvedV2 ? resolvedV2.subtitle : reportTypeObj.subtitle,
        jurisdictionCode: activeJurisdictionCode,
        detectedJurisdictionCode: detectedJurisdiction,
        jurisdiction: jurisdictionConfig,
        templateVersion: inspectionReportRecord?.templateVersion || (v2Enabled && resolvedV2 ? resolvedV2.rulesVersion : '2.0.0'),
        generatedAt: now.toISOString(),
        reportingPeriod: cyclePeriod,
        integrityHash,
        verificationUrl: `/verify/${encodeURIComponent(reportNumber)}`,
      },
      compliance: {
        reportStatus: complianceResult.reportStatus,
        statusBadgeColor: complianceResult.statusBadgeColor,
        compliancePercentage: complianceResult.compliancePercentage,
        statusBannerMessage: complianceResult.statusBannerMessage,
        formulaDescription: complianceResult.formulaDescription,
        counts: complianceResult.counts,
      },
      legalReferences,
      applicableStandardsDetailed,
      applicableStandards,
      legalDisclaimer: {
        paragraphs: PERMANENT_LEGAL_DISCLAIMER_PARAGRAPHS,
        fullText: PERMANENT_LEGAL_DISCLAIMER_TEXT,
      },
      technicianCredentials: technicianCreds,
      building: {
        ...building,
        jurisdictionCode: activeJurisdictionCode,
        equipments: evaluatedEquipments,
        inspections: sanitizedBuildingInspections,
        completedWorkOrders: signedCompletedWorkOrders,
        correctiveActions,
        defects: rawDefects,
      },
      report: {
        ...report,
        reportNumber,
        status: complianceResult.reportStatus,
        integrityHash,
        templateVersion: inspectionReportRecord?.templateVersion || '2.0.0',
      },
      latestGpsInspection,
      pendingApprovalsCount,
      summary: {
        total: complianceResult.counts.totalRegistered,
        inspected: complianceResult.counts.inspectedCount,
        verified: complianceResult.counts.operationalCount,
        operational: complianceResult.counts.operationalCount,
        nonOperational: complianceResult.counts.nonOperationalCount,
        compliant: complianceResult.counts.operationalCount,
        dueSoon: complianceResult.counts.maintenanceDueCount,
        overdue: complianceResult.counts.overdueCount,
        notInspected: complianceResult.counts.notInspectedCount,
        openFindings: complianceResult.counts.openDefectsCount,
        resolvedFindings: complianceResult.counts.resolvedDefectsCount,
        gpsVerifiedCount: complianceResult.counts.gpsVerifiedCount,
        photoVerifiedCount: complianceResult.counts.photoVerifiedCount,
        compliantPercent: complianceResult.compliancePercentage,
        overallStatus: complianceResult.reportStatus,
        statusBannerMessage: complianceResult.statusBannerMessage,
      },
    },
    { headers: EVIDENCE_NO_STORE_HEADERS });
  } catch (error: any) {
    console.error('Error generating compliance report:', error);
    return NextResponse.json({ error: error.message || 'Failed to generate report' }, { status: 500 });
  }
}

/**
 * POST /api/report/[buildingId]
 * Creates an immutable versioned snapshot of the generated report so that future
 * template or legal reference changes do not overwrite historical reports (Test 11),
 * or updates building jurisdiction / FSC / Fire NOC reference fields.
 */
export async function POST(
  request: Request,
  { params }: { params: { buildingId: string } }
) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Admin privileges required' }, { status });
    }

    const building = await (db as any).building.findUnique({
      where: { id: params.buildingId },
    });

    if (!building) {
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    const isFounder = isFounderOwner(auth.user?.email);
    if (!isFounder && (!auth.organization?.id || building.organizationId !== auth.organization.id)) {
      return NextResponse.json({ error: 'Access is denied' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));

    const parseOptionalDate = (val: unknown): Date | null => {
      if (!val || typeof val !== 'string' || !val.trim()) return null;
      const d = new Date(val);
      return isNaN(d.getTime()) ? null : d;
    };

    if (body.action === 'UPDATE_BUILDING_COMPLIANCE_FIELDS') {
      const updated = await (db as any).building.update({
        where: { id: building.id },
        data: {
          jurisdictionCode: body.jurisdictionCode ? String(body.jurisdictionCode).trim() : null,
          occupancyType: body.occupancyType ? String(body.occupancyType).trim() : null,
          buildingHeight: body.buildingHeight ? String(body.buildingHeight).trim() : null,
          localAuthority: body.localAuthority ? String(body.localAuthority).trim() : null,
          fscNumber: body.fscNumber ? String(body.fscNumber).trim() : null,
          fscValidityDate: parseOptionalDate(body.fscValidityDate),
          fireNocNumber: body.fireNocNumber ? String(body.fireNocNumber).trim() : null,
          fireNocIssueDate: parseOptionalDate(body.fireNocIssueDate),
          fireNocExpiryDate: parseOptionalDate(body.fireNocExpiryDate),
        },
      });
      return NextResponse.json({ success: true, building: updated });
    }

    // Create immutable snapshot version (strictly scoped to this building + organization)
    const reportRef =
      body.reportReferenceId ||
      `VAMC-RPT/${building.jurisdictionCode || 'GENERAL'}/${new Date().getFullYear()}/${building.id.slice(-5).toUpperCase()}`;

    let inspReport = await (db as any).inspectionReport.findUnique({
      where: { reportReferenceId: reportRef },
    });

    if (
      inspReport &&
      (inspReport.buildingId !== building.id || inspReport.organizationId !== building.organizationId)
    ) {
      return NextResponse.json({ error: 'Report reference does not belong to this building' }, { status: 403 });
    }

    if (!inspReport) {
      inspReport = await (db as any).inspectionReport.create({
        data: {
          organizationId: building.organizationId,
          buildingId: building.id,
          reportReferenceId: reportRef,
          reportType: body.reportType || 'FIRE_SAFETY_INSPECTION_REPORT',
          jurisdictionCode: body.jurisdictionCode || 'GENERAL',
          templateVersion: body.templateVersion || '2.0.0',
          reportingPeriod: body.reportingPeriod || 'Current Cycle',
          inspectionStatus: body.inspectionStatus || 'INSUFFICIENT DATA',
          integrityHash: body.integrityHash || 'SNAPSHOT',
        },
      });
    }

    const existingCount = await (db as any).reportVersion.count({
      where: { inspectionReportId: inspReport.id },
    });

    const version = await (db as any).reportVersion.create({
      data: {
        inspectionReportId: inspReport.id,
        versionNumber: existingCount + 1,
        templateVersion: body.templateVersion || inspReport.templateVersion || '2.0.0',
        snapshotJson: JSON.stringify(body.snapshot || {}),
        integrityHash: body.integrityHash || inspReport.integrityHash,
        createdByUserId: auth.user.id,
      },
    });

    return NextResponse.json({
      success: true,
      versionId: version.id,
      versionNumber: version.versionNumber,
      templateVersion: version.templateVersion,
    });
  } catch (error: any) {
    console.error('[POST /api/report] Error:', error);
    return NextResponse.json({ error: 'Failed to save report version' }, { status: 500 });
  }
}
