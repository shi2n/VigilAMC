import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sanitizeAgencyCredentials } from '@/lib/compliance-engine';
import { getCurrentUser, isPlatformOwner } from '@/lib/auth';
import { getPortalActor } from '@/lib/portalSession';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await getCurrentUser(request, { skipSubscription: true }).catch(() => null);
    const portalActor = !auth ? await getPortalActor(request).catch(() => null) : null;

    if (!auth && !portalActor) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const report = await (db as any).complianceReport.findUnique({
      where: { id: params.id },
      include: {
        organization: true,
        building: {
          include: {
            client: true,
            equipments: true,
          },
        },
      },
    });

    if (!report) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 });
    }

    // Strict tenant / portal client isolation
    if (auth) {
      const isFounder = isPlatformOwner(auth);
      if (!isFounder && (!auth.organization?.id || report.organizationId !== auth.organization.id)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!isFounder && auth.profile?.role === 'TECHNICIAN') {
        const assigned = await (db as any).technicianBuildingAssignment
          .findFirst({ where: { technicianId: auth.user.id, buildingId: report.buildingId } })
          .catch(() => null);
        if (!assigned) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      }
    } else if (portalActor) {
      if (
        report.organizationId !== portalActor.organization?.id ||
        report.building?.clientId !== portalActor.portalUser?.clientOrgId
      ) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const agencyCred = report.organizationId
      ? await (db as any).agencyCredential
          .findFirst({
            where: { organizationId: report.organizationId },
            orderBy: { updatedAt: 'desc' },
          })
          .catch(() => null)
      : null;

    const sanitizedAgency = sanitizeAgencyCredentials(report.organization, agencyCred);

    const certificate = {
      id: report.id,
      certificateNumber: report.reportNumber,
      formType: 'INSPECTION_REPORT',
      reportTitle: 'VIGILAMC FIRE SAFETY INSPECTION & MAINTENANCE REPORT',
      period: report.cyclePeriod,
      issueDate: report.generatedAt,
      validUntil: new Date(new Date(report.generatedAt).getTime() + 180 * 24 * 60 * 60 * 1000),
      licensedAgencyNumber: sanitizedAgency.licenseNumber || 'Not Provided',
      licenseVerificationStatus: sanitizedAgency.verificationStatus,
      signatoryName: sanitizedAgency.signatoryName || sanitizedAgency.legalName,
      overallResult: report.status,
      totalAssetsInspected: report.totalEquipment,
      functionalCount: report.compliantCount,
      refilledCount: report.compliantCount,
      defectiveCount: report.overdueCount,
      building: report.building,
    };

    return NextResponse.json({ certificate });
  } catch (error: any) {
    console.error('Error fetching report details:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
