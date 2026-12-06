import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { generateFormBReportPdf, FormBReportData } from '@/lib/pdf/generateFormBReport';
import { sendFormBReportEmail, EmailSenderInfo } from '@/lib/email';
import { calculateBuildingCompliance, computeReportIntegrityHash } from '@/lib/compliance-engine';
import { toCalendarDateInput, formatCalendarDate } from '@/lib/dateUtils';
import { parsePhotosField, resolveSignedEvidenceUrlMap } from '@/lib/evidencePhotos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { requireAdmin } = await import('@/lib/auth');
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const body = await request.json().catch(() => ({}));
    const { buildingId, to, cc, subject, message } = body;

    if (!buildingId || typeof buildingId !== 'string') {
      return NextResponse.json({ error: 'buildingId is required' }, { status: 400 });
    }

    const EMAIL_REGEX = /^[^\s@,;\r\n<>]+@[^\s@,;\r\n<>]+\.[^\s@,;\r\n<>]+$/;
    const cleanTo = typeof to === 'string' ? to.trim() : '';
    if (!cleanTo || !EMAIL_REGEX.test(cleanTo) || cleanTo.length > 254) {
      return NextResponse.json({ error: 'A single valid recipient email (to) is required' }, { status: 400 });
    }
    if (cc && typeof cc === 'string' && cc.trim()) {
      const ccList = cc.split(',').map((s: string) => s.trim()).filter(Boolean);
      if (ccList.length > 3 || ccList.some((addr: string) => !EMAIL_REGEX.test(addr) || addr.length > 254)) {
        return NextResponse.json({ error: 'CC must contain at most 3 valid email addresses' }, { status: 400 });
      }
    }

    const orgId = auth.organization.id;

    // Persistent per-organization rate limit (max 40 outbound emails per hour)
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentSentCount = await (db as any).emailLog
      .count({ where: { organizationId: orgId, createdAt: { gte: oneHourAgo } } })
      .catch(() => 0);
    if (recentSentCount >= 40) {
      return NextResponse.json(
        { error: 'Hourly email limit reached for your organization. Please try again later.' },
        { status: 429 }
      );
    }

    const building = await (db as any).building.findFirst({
      where: { id: buildingId, organizationId: orgId },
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
                technician: {
                  select: {
                    id: true,
                    fullName: true,
                    employeeId: true,
                  },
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

    const org = auth.organization || {};
    const profile = auth.profile || {};

    const companyData = {
      name: org.name || 'Vigil Fire & Safety Solutions',
      licenseNumber: org.licenseNumber || null,
      gstin: org.gstin || null,
      phone: org.phone || profile.phone || '+91 98201 54321',
      email: org.email || auth.user.email || 'compliance@vigilfire.in',
      address: org.address ? `${org.address}${org.city ? `, ${org.city}` : ''}` : 'New Delhi, India',
      signatoryName: org.signatoryName || profile.fullName || 'Authorized Signatory',
      signatoryDesignation: org.signatoryDesignation || (profile.role === 'ORG_ADMIN' ? 'Authorized Agency Signatory' : 'Managing Director'),
      isLicenseVerified: Boolean(org.licenseNumber),
      licenseVerificationLabel: org.licenseNumber ? 'Verified Private Agency' : 'Unverified',
      reportFooterText: org.reportFooterText || null,
      brandLogoUrl: org.brandLogoUrl || null,
      signatorySignatureUrl: org.signatorySignatureUrl || null,
    };

    const complianceResult = calculateBuildingCompliance({
      equipments: building.equipments || [],
      defects: building.defects || [],
    });

    const refNum = `VAMC-${building.id.slice(0, 8).toUpperCase()}`;
    const integrityHash = computeReportIntegrityHash({
      reportReferenceId: refNum,
      buildingId: building.id,
      generatedAtIso: new Date().toISOString(),
      totalRegistered: complianceResult.counts.totalRegistered,
      operationalCount: complianceResult.counts.operationalCount,
      nonOperationalCount: complianceResult.counts.nonOperationalCount,
      notInspectedCount: complianceResult.counts.notInspectedCount,
      inspectionStatus: complianceResult.reportStatus,
    });

    // Find latest inspection with GPS if available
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

    // Collect verified evidence photos from recent building inspections + completed work orders for PDF appendix
    const [recentInspections, completedWorkOrders] = await Promise.all([
      (db as any).inspection
        .findMany({
          where: { buildingId: building.id, organizationId: orgId },
          orderBy: { date: 'desc' },
          take: 10,
          include: {
            equipment: { select: { qrCode: true, location: true } },
            inspectionPhotos: { orderBy: { createdAt: 'desc' }, take: 2 },
          },
        })
        .catch(() => []),
      (db as any).workOrder
        .findMany({
          where: { buildingId: building.id, organizationId: orgId, status: 'COMPLETED' },
          orderBy: { completedAt: 'desc' },
          take: 8,
          include: {
            equipment: { select: { qrCode: true, location: true } },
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
      rawPhotoCandidates.length > 0
        ? await resolveSignedEvidenceUrlMap(
            rawPhotoCandidates.slice(0, 8).map((c) => c.rawUrl),
            orgId
          )
        : new Map<string, string | null>();

    const resolvedReportPhotos = rawPhotoCandidates
      .slice(0, 8)
      .map((c) => {
        const signed = signedPhotoMap.get(c.rawUrl);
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
        reportTypeName: 'Fire Safety Inspection & Maintenance Report',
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
      equipments: building.equipments,
      defects: building.defects,
      latestGpsInspection: latestGps,
      photos: resolvedReportPhotos,
    };

    const pdfBuffer = await generateFormBReportPdf(reportData);

    const safeDateStr = toCalendarDateInput(new Date());
    const safeBuildingSlug = building.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const pdfFilename = `Form-B-Report-${safeBuildingSlug}-${safeDateStr}.pdf`;

    const sender: EmailSenderInfo = {
      name: profile.fullName || auth.user.email.split('@')[0],
      role: profile.role === 'ORG_ADMIN' ? 'Authorized Agency Signatory' : (profile.role || 'Service Manager'),
      agencyName: companyData.name,
      phone: profile.phone || companyData.phone,
      email: auth.user.email,
    };

    const defaultSubject = `VigilAMC — Form B Report: ${building.name} · ${safeDateStr}`.slice(0, 60);
    const finalSubject = (subject && typeof subject === 'string' && subject.trim()) ? subject.trim().slice(0, 60) : defaultSubject;

    const emailResult = await sendFormBReportEmail({
      to: to.trim(),
      cc: cc === undefined ? 'vigil.amc@vigilamc.com' : (typeof cc === 'string' && cc.trim() ? cc.trim() : null),
      subject: finalSubject,
      message: (message && typeof message === 'string') ? message.trim() : null,
      buildingId: building.id,
      buildingName: building.name,
      reportRef: refNum,
      pdfBuffer,
      pdfFilename,
      sender,
      organizationId: orgId,
      createdById: profile.id || null,
    });

    if (!emailResult.success) {
      return NextResponse.json(
        {
          error: emailResult.message || 'Failed to dispatch email via SMTP',
          errorCode: emailResult.errorCode,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      messageId: emailResult.messageId,
      isDevSimulation: Boolean(emailResult.isDevSimulation),
      sentAt: new Date().toISOString(),
      filename: pdfFilename,
      size: pdfBuffer.length,
      refNum,
    });
  } catch (error: any) {
    console.error('[API /api/reports/email Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error while processing Form B email' },
      { status: 500 }
    );
  }
}
