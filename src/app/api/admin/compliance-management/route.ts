import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import {
  REPORT_TYPES,
  JURISDICTIONS,
  EQUIPMENT_CATEGORY_STANDARDS,
  DEFAULT_LEGAL_REFERENCES,
  sanitizeAgencyCredentials,
  sanitizeTechnicianDesignation,
} from '@/lib/compliance-engine';

export const dynamic = 'force-dynamic';

function parseOptionalDate(val: unknown): Date | null {
  if (!val || typeof val !== 'string' || !val.trim()) return null;
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

export async function GET(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const orgId = auth.organization.id;

    const [
      dbTemplates,
      dbLegalRefs,
      agencyCredentials,
      technicianCredentials,
      inspectionReports,
      verificationLogs,
      orgUsers,
    ] = await Promise.all([
      (db as any).jurisdictionTemplate
        .findMany({
          where: { OR: [{ organizationId: orgId }, { organizationId: null }] },
          orderBy: { updatedAt: 'desc' },
        })
        .catch(() => []),
      (db as any).legalReference
        .findMany({
          where: { OR: [{ organizationId: orgId }, { organizationId: null }] },
          orderBy: { updatedAt: 'desc' },
        })
        .catch(() => []),
      (db as any).agencyCredential
        .findMany({
          where: { organizationId: orgId },
          orderBy: { updatedAt: 'desc' },
        })
        .catch(() => []),
      (db as any).technicianCredential
        .findMany({
          where: { organizationId: orgId },
          orderBy: { updatedAt: 'desc' },
        })
        .catch(() => []),
      (db as any).inspectionReport
        .findMany({
          where: { organizationId: orgId },
          orderBy: { generatedAt: 'desc' },
          take: 50,
          include: {
            building: {
              select: { id: true, name: true, city: true, state: true },
            },
            versions: {
              orderBy: { versionNumber: 'desc' },
              select: {
                id: true,
                versionNumber: true,
                templateVersion: true,
                integrityHash: true,
                createdAt: true,
              },
            },
          },
        })
        .catch(() => []),
      // SECURITY: Scope verification logs strictly to this organization's inspection reports
      (db as any).reportVerificationLog
        .findMany({
          where: {
            inspectionReport: { organizationId: orgId },
          },
          orderBy: { verifiedAt: 'desc' },
          take: 25,
        })
        .catch(() => []),
      (db as any).userProfile
        .findMany({
          where: { organizationId: orgId, role: 'TECHNICIAN' },
          select: { id: true, fullName: true, email: true, employeeId: true },
        })
        .catch(() => []),
    ]);

    // Seed default templates in response if DB has none yet
    const defaultTemplates = [
      {
        id: 'tpl-delhi-amc',
        code: 'DELHI',
        state: 'National Capital Territory of Delhi',
        city: 'Delhi',
        templateName: 'Delhi AMC Inspection Report',
        reportType: 'FIRE_SAFETY_INSPECTION_REPORT',
        isStatutoryForm: false,
        statutoryFormCode: null,
        statutoryPurpose: 'Private Agency Fire Equipment Inspection & Maintenance Report (Delhi Jurisdiction)',
        issuingAuthority: 'Servicing AMC Agency (Non-Statutory)',
        status: 'ACTIVE',
        version: '2.0.0',
        effectiveDate: '2026-01-01T00:00:00.000Z',
        verifiedBy: 'System Compliance Audit',
      },
      {
        id: 'tpl-delhi-form-b-statutory',
        code: 'DELHI',
        state: 'National Capital Territory of Delhi',
        city: 'Delhi',
        templateName: 'Delhi Form-B (Application for Stand-by Duty — Statutory Reference Only)',
        reportType: 'STATUTORY_REFERENCE',
        isStatutoryForm: true,
        statutoryFormCode: 'DELHI_FORM_B',
        statutoryPurpose: 'Application for Stand-by Duty under Delhi Fire Service Rules, 2010 (NOT an AMC Inspection Certificate)',
        issuingAuthority: 'Applicant to Director, Delhi Fire Service',
        status: 'DRAFT_PENDING_LEGAL_REVIEW',
        version: '1.0.0',
        effectiveDate: '2010-01-01T00:00:00.000Z',
        verifiedBy: null,
      },
      {
        id: 'tpl-delhi-form-h-statutory',
        code: 'DELHI',
        state: 'National Capital Territory of Delhi',
        city: 'Delhi',
        templateName: 'Delhi Form-H (Fire Safety Certificate — Issued Only by Delhi Fire Service)',
        reportType: 'STATUTORY_REFERENCE',
        isStatutoryForm: true,
        statutoryFormCode: 'DELHI_FORM_H',
        statutoryPurpose: 'Prescribed Fire Safety Certificate issued by Director, Delhi Fire Service',
        issuingAuthority: 'Director, Delhi Fire Service (Govt. of NCT of Delhi)',
        status: 'DRAFT_PENDING_LEGAL_REVIEW',
        version: '1.0.0',
        effectiveDate: '2010-01-01T00:00:00.000Z',
        verifiedBy: null,
      },
      {
        id: 'tpl-noida-amc',
        code: 'UP_NOIDA',
        state: 'Uttar Pradesh',
        city: 'Noida',
        templateName: 'Noida Inspection & Maintenance Report',
        reportType: 'FIRE_SAFETY_INSPECTION_REPORT',
        isStatutoryForm: false,
        statutoryFormCode: null,
        statutoryPurpose: 'Private Agency Fire Equipment Inspection & Maintenance Report (Noida / UP Jurisdiction)',
        issuingAuthority: 'Servicing AMC Agency (Non-Statutory)',
        status: 'ACTIVE',
        version: '2.0.0',
        effectiveDate: '2026-01-01T00:00:00.000Z',
        verifiedBy: 'System Compliance Audit',
      },
      {
        id: 'tpl-gurugram-amc',
        code: 'HR_GURUGRAM',
        state: 'Haryana',
        city: 'Gurugram',
        templateName: 'Gurugram Inspection & Maintenance Report',
        reportType: 'FIRE_SAFETY_INSPECTION_REPORT',
        isStatutoryForm: false,
        statutoryFormCode: null,
        statutoryPurpose: 'Private Agency Fire Equipment Inspection & Maintenance Report (Gurugram / Haryana Jurisdiction)',
        issuingAuthority: 'Servicing AMC Agency (Non-Statutory)',
        status: 'ACTIVE',
        version: '2.0.0',
        effectiveDate: '2026-01-01T00:00:00.000Z',
        verifiedBy: 'System Compliance Audit',
      },
    ];

    const sanitizedAgency = sanitizeAgencyCredentials(
      auth.organization,
      agencyCredentials?.[0] || null
    );

    return NextResponse.json({
      jurisdictions: Object.values(JURISDICTIONS),
      reportTypes: Object.values(REPORT_TYPES),
      templates: dbTemplates.length > 0 ? dbTemplates : defaultTemplates,
      legalReferences:
        dbLegalRefs.length > 0
          ? dbLegalRefs
          : DEFAULT_LEGAL_REFERENCES.map((r, i) => ({ id: `seed-ref-${i + 1}`, ...r })),
      applicableStandardsCatalog: Object.values(EQUIPMENT_CATEGORY_STANDARDS),
      agencyCredential: sanitizedAgency,
      agencyCredentialRecords: agencyCredentials,
      technicianCredentials,
      techniciansList: orgUsers,
      reportHistory: inspectionReports,
      verificationLogs,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Failed to load compliance management data' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const orgId = auth.organization.id;
    const isAdmin = auth.profile?.role === 'ORG_ADMIN' || auth.profile?.role === 'SUPER_ADMIN';

    const body = await request.json().catch(() => ({}));
    const action = body.action;

    // 1. Create or Update Legal Reference (Step 4)
    if (action === 'UPSERT_LEGAL_REFERENCE') {
      const isReviewedByAdmin = Boolean(body.approveNow && isAdmin);
      const data = {
        organizationId: orgId,
        jurisdictionCode: body.jurisdictionCode || 'GENERAL',
        state: String(body.state || '').trim() || 'India',
        city: String(body.city || '').trim() || 'General',
        department: String(body.department || '').trim() || 'Fire & Emergency Services',
        actName: String(body.actName || '').trim(),
        ruleNumber: body.ruleNumber ? String(body.ruleNumber).trim() : null,
        notificationNumber: body.notificationNumber ? String(body.notificationNumber).trim() : null,
        applicableStandard: body.applicableStandard ? String(body.applicableStandard).trim() : null,
        equipmentCategory: body.equipmentCategory ? String(body.equipmentCategory).trim() : 'GENERAL',
        officialSourceUrl: String(body.officialSourceUrl || '').trim(),
        publicationDate: parseOptionalDate(body.publicationDate),
        effectiveDate: parseOptionalDate(body.effectiveDate),
        lastVerifiedDate: isReviewedByAdmin ? new Date() : null,
        version: String(body.version || '2024').trim(),
        currentStatus: isReviewedByAdmin
          ? 'VERIFIED_ACTIVE'
          : 'LEGAL REFERENCE PENDING VERIFICATION',
        verificationNotes: body.verificationNotes ? String(body.verificationNotes).trim() : null,
        verifiedBy: isReviewedByAdmin ? auth.profile?.fullName || auth.user.email : null,
        approvalStatus: isReviewedByAdmin ? 'APPROVED' : 'PENDING_REVIEW',
      };

      if (!data.actName || !data.officialSourceUrl) {
        return NextResponse.json(
          { error: 'Act Name and Official Government/BIS Source URL are required.' },
          { status: 400 }
        );
      }

      let record;
      if (body.id && !String(body.id).startsWith('seed-')) {
        const ownedRef = await (db as any).legalReference.findFirst({
          where: { id: String(body.id), organizationId: orgId },
          select: { id: true },
        });
        if (!ownedRef) {
          return NextResponse.json({ error: 'Legal reference not found in your organization' }, { status: 404 });
        }
        record = await (db as any).legalReference.update({
          where: { id: ownedRef.id },
          data,
        });
      } else {
        record = await (db as any).legalReference.create({ data });
      }

      return NextResponse.json({ success: true, legalReference: record });
    }

    // 2. Submit or Verify Agency Credential (Step 7)
    if (action === 'UPSERT_AGENCY_CREDENTIAL') {
      const cleanLicense = body.licenseNumber ? String(body.licenseNumber).trim() : null;
      const requestedStatus = body.verificationStatus;
      let status = cleanLicense ? 'PENDING_VERIFICATION' : 'NOT_PROVIDED';

      if (
        requestedStatus &&
        ['NOT_PROVIDED', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'EXPIRED'].includes(
          requestedStatus
        ) &&
        isAdmin
      ) {
        status = requestedStatus;
      }

      const existing = await (db as any).agencyCredential.findFirst({
        where: { organizationId: orgId },
        orderBy: { updatedAt: 'desc' },
      });

      const payload = {
        organizationId: orgId,
        legalName: String(body.legalName || auth.organization?.name || 'Service Agency').trim(),
        businessAddress: body.businessAddress ? String(body.businessAddress).trim() : null,
        contactInfo: body.contactInfo ? String(body.contactInfo).trim() : null,
        gstin: body.gstin ? String(body.gstin).trim() : null,
        licenseNumber: cleanLicense,
        issuingAuthority: body.issuingAuthority ? String(body.issuingAuthority).trim() : null,
        issueDate: parseOptionalDate(body.issueDate),
        expiryDate: parseOptionalDate(body.expiryDate),
        supportingDocUrl: body.supportingDocUrl ? String(body.supportingDocUrl).trim() : null,
        verificationStatus: status,
        verifiedBy: status === 'VERIFIED' ? auth.profile?.fullName || auth.user.email : null,
        verifiedAt: status === 'VERIFIED' ? new Date() : null,
        reviewNotes: body.reviewNotes ? String(body.reviewNotes).trim() : null,
      };

      const record = existing
        ? await (db as any).agencyCredential.update({
            where: { id: existing.id },
            data: payload,
          })
        : await (db as any).agencyCredential.create({ data: payload });

      // Sync clean license number to Organization (never saving fake default)
      await (db as any).organization
        .update({
          where: { id: orgId },
          data: {
            name: payload.legalName,
            gstin: payload.gstin,
            licenseNumber: cleanLicense,
          },
        })
        .catch(() => null);

      return NextResponse.json({
        success: true,
        agencyCredential: sanitizeAgencyCredentials(auth.organization, record),
        rawRecord: record,
      });
    }

    // 3. Submit or Verify Technician Credential (Step 8)
    if (action === 'UPSERT_TECHNICIAN_CREDENTIAL') {
      const fullName = String(body.fullName || '').trim();
      if (!fullName) {
        return NextResponse.json({ error: 'Technician full name is required.' }, { status: 400 });
      }

      let verifiedUserProfileId: string | null = null;
      if (body.userProfileId && String(body.userProfileId).trim()) {
        const ownedUser = await (db as any).userProfile.findFirst({
          where: { id: String(body.userProfileId).trim(), organizationId: orgId },
          select: { id: true },
        });
        if (!ownedUser) {
          return NextResponse.json({ error: 'Technician profile not found in your organization.' }, { status: 404 });
        }
        verifiedUserProfileId = ownedUser.id;
      }

      const allowedCredStatuses = ['NOT_PROVIDED', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'EXPIRED'];
      const verificationStatus =
        isAdmin && allowedCredStatuses.includes(body.verificationStatus)
          ? body.verificationStatus
          : 'PENDING_VERIFICATION';
      const isVerified = verificationStatus === 'VERIFIED' && isAdmin;
      const cleanDesignation = sanitizeTechnicianDesignation(body.designation, isVerified);

      const payload = {
        organizationId: orgId,
        userProfileId: verifiedUserProfileId,
        fullName,
        employeeId: body.employeeId ? String(body.employeeId).trim() : null,
        designation: cleanDesignation,
        qualification: body.qualification ? String(body.qualification).trim() : null,
        trainingDetails: body.trainingDetails ? String(body.trainingDetails).trim() : null,
        certificationDetails: body.certificationDetails ? String(body.certificationDetails).trim() : null,
        issuingOrganization: body.issuingOrganization ? String(body.issuingOrganization).trim() : null,
        certificateNumber: body.certificateNumber ? String(body.certificateNumber).trim() : null,
        validityDate: parseOptionalDate(body.validityDate),
        supportingDocUrl: body.supportingDocUrl ? String(body.supportingDocUrl).trim() : null,
        verificationStatus,
        verifiedBy: isVerified ? auth.profile?.fullName || auth.user.email : null,
        verifiedAt: isVerified ? new Date() : null,
      };

      let record;
      if (body.id) {
        const ownedCred = await (db as any).technicianCredential.findFirst({
          where: { id: String(body.id), organizationId: orgId },
          select: { id: true },
        });
        if (!ownedCred) {
          return NextResponse.json({ error: 'Technician credential not found in your organization.' }, { status: 404 });
        }
        record = await (db as any).technicianCredential.update({
          where: { id: ownedCred.id },
          data: payload,
        });
      } else {
        record = await (db as any).technicianCredential.create({ data: payload });
      }

      return NextResponse.json({ success: true, technicianCredential: record });
    }

    // 4. Create or Update Jurisdiction Template (Step 3 & 14)
    if (action === 'UPSERT_JURISDICTION_TEMPLATE') {
      const isStatutory = Boolean(body.isStatutoryForm);
      let status = body.status || 'ACTIVE';
      if (isStatutory && status === 'ACTIVE' && !body.verifiedLegalBasisConfirmed) {
        status = 'DRAFT_PENDING_LEGAL_REVIEW';
      }

      const payload = {
        organizationId: orgId,
        code: body.code || 'GENERAL',
        state: String(body.state || 'India').trim(),
        city: String(body.city || 'General').trim(),
        templateName: String(body.templateName || 'Inspection & Maintenance Report').trim(),
        reportType: body.reportType || 'FIRE_SAFETY_INSPECTION_REPORT',
        isStatutoryForm: isStatutory,
        statutoryFormCode: body.statutoryFormCode ? String(body.statutoryFormCode).trim() : null,
        statutoryPurpose: body.statutoryPurpose ? String(body.statutoryPurpose).trim() : null,
        issuingAuthority: body.issuingAuthority ? String(body.issuingAuthority).trim() : null,
        status,
        version: String(body.version || '2.0.0').trim(),
        verifiedBy: status === 'ACTIVE' ? auth.profile?.fullName || auth.user.email : null,
        verifiedAt: status === 'ACTIVE' ? new Date() : null,
      };

      let record;
      if (body.id && !String(body.id).startsWith('tpl-')) {
        const ownedTpl = await (db as any).jurisdictionTemplate.findFirst({
          where: { id: String(body.id), organizationId: orgId },
          select: { id: true },
        });
        if (!ownedTpl) {
          return NextResponse.json({ error: 'Template not found in your organization.' }, { status: 404 });
        }
        record = await (db as any).jurisdictionTemplate.update({
          where: { id: ownedTpl.id },
          data: payload,
        });
      } else {
        record = await (db as any).jurisdictionTemplate.create({ data: payload });
      }

      return NextResponse.json({ success: true, template: record });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error: any) {
    console.error('[POST /api/admin/compliance-management] Error:', error);
    return NextResponse.json(
      { error: 'Failed to save compliance configuration' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  return POST(request);
}
