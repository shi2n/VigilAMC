import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { checkPlanLimit } from '@/lib/plans';
import { detectJurisdictionFromBuilding } from '@/lib/compliance-engine';
import { isJurisdictionV2Enabled } from '@/lib/jurisdiction/feature-flag';
import { normalizeBuildingJurisdictionInput } from '@/lib/jurisdiction/building-input';
import { calendarDayDiff, fromDbDate, todayCalendarDateString } from '@/lib/dates';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isTechnician = auth.profile?.role === 'TECHNICIAN';
    const buildings = await (db as any).building.findMany({
      where: {
        organizationId: auth.organization.id,
        ...(isTechnician
          ? {
              technicianAssignments: {
                some: { technicianId: auth.user.id },
              },
            }
          : {}),
      },
      include: {
        client: true,
        equipments: {
          include: {
            inspections: {
              where: { approvalStatus: 'APPROVED' },
              orderBy: { date: 'desc' },
              take: 1,
            },
          },
        },
        reports: {
          orderBy: { generatedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const todayStr = todayCalendarDateString();
    const mapped = buildings.map((b: any) => {
      let compliantCount = 0;
      let dueCount = 0;
      let overdueCount = 0;
      let notInspectedCount = 0;

      b.equipments.forEach((eq: any) => {
        const hasInspection = Boolean(eq.inspections && eq.inspections.length > 0);
        const diffDays = eq.nextDueDate
          ? calendarDayDiff(fromDbDate(eq.nextDueDate), todayStr)
          : 999999;
        if (diffDays < 0 || eq.status === 'OVERDUE' || eq.status === 'DEFECTIVE') overdueCount++;
        else if (diffDays <= 30 || eq.status === 'DUE_SOON') dueCount++;
        else if (!hasInspection) notInspectedCount++;
        else compliantCount++;
      });

      const overallStatus =
        b.equipments.length === 0
          ? 'INSUFFICIENT_DATA'
          : overdueCount > 0
          ? 'OVERDUE'
          : dueCount > 0
          ? 'DUE_SOON'
          : notInspectedCount > 0
          ? 'NOT_INSPECTED'
          : 'VERIFIED';

      return {
        ...b,
        city: b.city || b.address || '',
        jurisdictionCode: detectJurisdictionFromBuilding(b),
        occupancyType: b.occupancyType || 'Commercial / Residential',
        fireNocNumber: b.fireNocNumber || b.fscNumber || null,
        nocExpiryDate: b.fireNocExpiryDate || b.fscValidityDate || b.nextFilingDueDate,
        totalAssets: b.equipments.length,
        assets: b.equipments,
        compliantCount,
        dueCount,
        overdueCount,
        notInspectedCount,
        status: overallStatus,
      };
    });

    return NextResponse.json({ buildings: mapped });
  } catch (error: any) {
    console.error('Error fetching buildings:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (auth.profile?.role !== 'ORG_ADMIN' && auth.profile?.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Agency administrator access required' }, { status: 403 });
    }

    const body = await request.json();
    const {
      name,
      address,
      city,
      state,
      occupancyType,
      buildingHeight,
      localAuthority,
      jurisdictionCode,
      fscNumber,
      fscValidityDate,
      fireNocNumber,
      fireNocIssueDate,
      fireNocExpiryDate,
      contactPerson,
      contactPhone,
      contactEmail,
      nocExpiryDate,
    } = body;

    if (!name) {
      return NextResponse.json({ error: 'Building name is required' }, { status: 400 });
    }

    const limitCheck = await checkPlanLimit(auth.organization.id, 'towers', 1);
    if (!limitCheck.allowed) {
      return NextResponse.json(
        {
          error: limitCheck.message,
          code: 'PLAN_LIMIT_EXCEEDED',
          current: limitCheck.current,
          max: limitCheck.max,
          planName: limitCheck.planName,
        },
        { status: 403 }
      );
    }

    const client = await (db as any).client.create({
      data: {
        organizationId: auth.organization.id,
        name: `${name} Management`,
        contactPerson: contactPerson || 'Facility Manager',
        phone: contactPhone || '',
        email: contactEmail || null,
      },
    });

    const v2Enabled = isJurisdictionV2Enabled(auth.organization);
    const hasV2Fields =
      body.stateCode !== undefined ||
      body.pincode !== undefined ||
      body.district !== undefined ||
      body.fscDate !== undefined ||
      body.stateFields !== undefined;

    let v2Data: ReturnType<typeof normalizeBuildingJurisdictionInput> | null = null;
    if (v2Enabled || hasV2Fields) {
      const orgAreas = await (db as any).agencyServiceArea
        .findMany({
          where: { organizationId: auth.organization.id },
          select: { stateCode: true },
        })
        .catch(() => []);
      const serviceStates = Array.from(
        new Set(orgAreas.map((a: any) => String(a.stateCode)))
      ) as string[];

      v2Data = normalizeBuildingJurisdictionInput(body, serviceStates);
      if (!v2Data.ok) {
        return NextResponse.json({ error: v2Data.error }, { status: 400 });
      }
    }

    const detectedJurisdiction =
      v2Data?.ok
        ? v2Data.data.jurisdictionCode
        : jurisdictionCode ||
          detectJurisdictionFromBuilding({
            city,
            state,
            address,
          });

    const building = await (db as any).building.create({
      data: {
        organizationId: auth.organization.id,
        clientId: client.id,
        name: name.trim(),
        address: (address || city || 'Facility Address').trim(),
        city: v2Data?.ok ? v2Data.data.city : city ? String(city).trim() : null,
        state: v2Data?.ok ? v2Data.data.state : state ? String(state).trim() : null,
        ...(v2Data?.ok
          ? {
              stateCode: v2Data.data.stateCode,
              pincode: v2Data.data.pincode,
              district: v2Data.data.district,
              jurisdictionSource: v2Data.data.jurisdictionSource,
              jurisdictionNeedsReview: v2Data.data.jurisdictionNeedsReview,
              fscDate: v2Data.data.fscDate,
              ...(v2Data.data.stateFields !== null
                ? { stateFields: v2Data.data.stateFields }
                : {}),
            }
          : {}),
        occupancyType: occupancyType ? String(occupancyType).trim() : null,
        buildingHeight: buildingHeight ? String(buildingHeight).trim() : null,
        localAuthority: localAuthority ? String(localAuthority).trim() : null,
        jurisdictionCode: detectedJurisdiction,
        fscNumber: fscNumber ? String(fscNumber).trim() : null,
        fscValidityDate: v2Data?.ok
          ? v2Data.data.fscValidityDate
          : fscValidityDate
            ? new Date(fscValidityDate)
            : null,
        fireNocNumber: fireNocNumber ? String(fireNocNumber).trim() : null,
        fireNocIssueDate: v2Data?.ok
          ? v2Data.data.fireNocIssueDate
          : fireNocIssueDate
            ? new Date(fireNocIssueDate)
            : null,
        fireNocExpiryDate: v2Data?.ok
          ? v2Data.data.fireNocExpiryDate
          : fireNocExpiryDate
            ? new Date(fireNocExpiryDate)
            : null,
        complianceCycle:
          v2Data?.ok && v2Data.data.defaultCycle
            ? v2Data.data.defaultCycle.complianceCycle
            : 'Half-Yearly',
        reportingCycle:
          v2Data?.ok && v2Data.data.defaultCycle
            ? v2Data.data.defaultCycle.reportingCycle
            : 'Half-Yearly',
        cycleIntervalMos:
          v2Data?.ok && v2Data.data.defaultCycle
            ? v2Data.data.defaultCycle.cycleIntervalMos
            : 6,
        nextFilingDueDate: nocExpiryDate
          ? new Date(nocExpiryDate)
          : v2Data?.ok && v2Data.data.defaultCycle?.nextFilingDueDate
            ? v2Data.data.defaultCycle.nextFilingDueDate
            : new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
      },
      include: {
        client: true,
        equipments: true,
      },
    });

    return NextResponse.json({
      success: true,
      building,
      ...(v2Data?.ok && v2Data.data.warnings.length > 0
        ? { warnings: v2Data.data.warnings }
        : {}),
    });
  } catch (error: any) {
    console.error('Error creating building:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
