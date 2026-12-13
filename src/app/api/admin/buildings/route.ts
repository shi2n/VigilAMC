import { NextResponse } from 'next/server';
import { getCalendarDayDiff } from '@/lib/dateUtils';
import { addCalendarMonths, todayCalendarDateString, toDbDate } from '@/lib/dates';
import { db } from '@/lib/db';
import { getCurrentUser, logAuditActivity, isPlatformOwner } from '@/lib/auth';
import { checkPlanLimit } from '@/lib/plans';
import { isJurisdictionV2Enabled } from '@/lib/jurisdiction/feature-flag';
import { normalizeBuildingJurisdictionInput } from '@/lib/jurisdiction/building-input';
import { EVIDENCE_NO_STORE_HEADERS, signEquipmentRecords } from '@/lib/evidencePhotos';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth) {
      return NextResponse.json({
        authenticated: false,
        company: null,
        summary: {
          totalBuildings: 0,
          compliantBuildings: 0,
          dueSoonBuildings: 0,
          overdueBuildings: 0,
          totalEquipments: 0,
        },
        buildings: [],
      }, { status: 401 });
    }

    if (auth.profile?.role !== 'ORG_ADMIN' && auth.profile?.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Agency administrator access required' }, { status: 403 });
    }

    const organization = auth.organization;
    const buildings = await (db as any).building.findMany({
      where: {
        organizationId: organization?.id,
      },
      include: {
        client: true,
        equipments: {
          include: {
            inspections: {
              orderBy: { date: 'desc' },
              take: 1,
              select: {
                id: true,
                date: true,
                latitude: true,
                longitude: true,
                photos: true,
                isImported: true,
                inspectionPhotos: {
                  orderBy: { createdAt: 'desc' },
                  take: 4,
                  select: { id: true, photoUrl: true, capturedAt: true, dayOfWeek: true },
                },
              },
            },
          },
          orderBy: { location: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const { evaluateEquipmentStatus } = await import('@/lib/compliance');
    const now = new Date();

    // Compute building-level compliance status from real assets
    const evaluatedBuildings = buildings.map((b: any) => {
      let verifiedCount = 0;
      let notInspectedCount = 0;
      let dueCount = 0;
      let overdueCount = 0;

      const enrichedEquipments = b.equipments.map((eq: any) => {
        const evalResult = evaluateEquipmentStatus(eq, now);
        if (evalResult.status === 'OVERDUE') overdueCount++;
        else if (evalResult.status === 'DUE_SOON') dueCount++;
        else if (evalResult.status === 'VERIFIED') verifiedCount++;
        else notInspectedCount++;

        return {
          ...eq,
          complianceStatus: evalResult.status,
          statusLabel: evalResult.label,
          lastVerifiedDate: evalResult.lastVerifiedDate,
          hasGPS: evalResult.hasGPS,
          hasPhoto: evalResult.hasPhoto,
          isImported: evalResult.isImported,
        };
      });

      let overallStatus: 'VERIFIED' | 'DUE_SOON' | 'OVERDUE' | 'NOT_INSPECTED' = 'NOT_INSPECTED';
      if (overdueCount > 0) {
        overallStatus = 'OVERDUE';
      } else if (dueCount > 0) {
        overallStatus = 'DUE_SOON';
      } else if (verifiedCount > 0 && verifiedCount === b.equipments.length) {
        overallStatus = 'VERIFIED';
      }

      const filingDaysRemaining = b.nextFilingDueDate ? getCalendarDayDiff(b.nextFilingDueDate) : null;

      return {
        id: b.id,
        name: b.name,
        address: b.address,
        state: b.state,
        reportingCycle: b.reportingCycle || b.complianceCycle || 'Half-Yearly',
        complianceRuleName: b.complianceRuleName,
        complianceCycle: b.complianceCycle,
        nextFilingDueDate: b.nextFilingDueDate,
        filingDaysRemaining,
        client: b.client,
        totalEquipments: b.equipments.length,
        verifiedCount,
        notInspectedCount,
        dueCount,
        overdueCount,
        overallStatus,
        equipments: enrichedEquipments,
      };
    });

    const totalEquipments = evaluatedBuildings.reduce((sum: number, b: any) => sum + b.totalEquipments, 0);
    const verifiedEquipments = evaluatedBuildings.reduce((sum: number, b: any) => sum + b.verifiedCount, 0);

    const summary = {
      totalBuildings: evaluatedBuildings.length,
      verifiedBuildings: evaluatedBuildings.filter((b: any) => b.overallStatus === 'VERIFIED').length,
      dueSoonBuildings: evaluatedBuildings.filter((b: any) => b.overallStatus === 'DUE_SOON').length,
      overdueBuildings: evaluatedBuildings.filter((b: any) => b.overallStatus === 'OVERDUE').length,
      notInspectedBuildings: evaluatedBuildings.filter((b: any) => b.overallStatus === 'NOT_INSPECTED').length,
      totalEquipments,
      verifiedEquipments,
      overdueEquipments: evaluatedBuildings.reduce((sum: number, b: any) => sum + b.overdueCount, 0),
      dueSoonEquipments: evaluatedBuildings.reduce((sum: number, b: any) => sum + b.dueCount, 0),
      notInspectedEquipments: evaluatedBuildings.reduce((sum: number, b: any) => sum + b.notInspectedCount, 0),
    };

    const allEquipmentsFlat = evaluatedBuildings.flatMap((b: any) => b.equipments || []);
    const signedAllEquipments = organization?.id
      ? await signEquipmentRecords(allEquipmentsFlat, organization.id)
      : allEquipmentsFlat;
    const signedEqMap = new Map<string, any>();
    for (const eq of signedAllEquipments) signedEqMap.set(eq.id, eq);

    const buildingsWithSignedPhotos = evaluatedBuildings.map((b: any) => ({
      ...b,
      equipments: (b.equipments || []).map((eq: any) => signedEqMap.get(eq.id) || eq),
    }));

    return NextResponse.json(
      {
        authenticated: true,
        user: auth.user,
        profile: auth.profile,
        company: organization,
        isPlatformOwner: isPlatformOwner(auth),
        summary,
        buildings: buildingsWithSignedPhotos,
      },
      { headers: EVIDENCE_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error('Error fetching admin buildings:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized: Please log in to add facilities.' }, { status: 401 });
    }
    if (auth.profile?.role !== 'ORG_ADMIN' && auth.profile?.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Agency administrator access required' }, { status: 403 });
    }

    const body = await request.json();
    const {
      clientName,
      contactPerson,
      phone,
      email,
      buildingName,
      address,
      state,
      reportingCycle,
      complianceRuleName,
      complianceCycle,
      cycleIntervalMos
    } = body;

    const organizationId = auth.organization.id;

    // Enforce Plan Limits for Buildings / Towers
    const limitCheck = await checkPlanLimit(organizationId, 'towers', 1);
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

    // 1. Create client associated with user's organization
    const client = await (db as any).client.create({
      data: {
        organizationId,
        name: (clientName || 'Default Facility Group').trim(),
        contactPerson: (contactPerson || 'Facility Manager').trim(),
        phone: (phone || '').trim(),
        email: email ? email.trim() : null,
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
          where: { organizationId },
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

    const repCycle =
      reportingCycle ||
      (v2Data?.ok && v2Data.data.defaultCycle
        ? v2Data.data.defaultCycle.reportingCycle
        : 'Half-Yearly');
    const intervalMap: Record<string, number> = {
      Monthly: 1,
      Quarterly: 3,
      'Half-Yearly': 6,
      Yearly: 12,
    };
    const interval =
      Number(cycleIntervalMos) ||
      intervalMap[repCycle] ||
      (v2Data?.ok && v2Data.data.defaultCycle
        ? v2Data.data.defaultCycle.cycleIntervalMos
        : 6);
    const nextFiling =
      v2Data?.ok && v2Data.data.defaultCycle?.nextFilingDueDate && !reportingCycle
        ? v2Data.data.defaultCycle.nextFilingDueDate
        : toDbDate(addCalendarMonths(todayCalendarDateString(), interval));

    // 2. Create Building associated with user's organization
    const building = await (db as any).building.create({
      data: {
        organizationId,
        clientId: client.id,
        name: (buildingName || 'Main Tower').trim(),
        address: (address || 'Facility Address').trim(),
        city: v2Data?.ok ? v2Data.data.city : body.city ? String(body.city).trim() : null,
        state: v2Data?.ok ? v2Data.data.state : state?.trim() || null,
        ...(v2Data?.ok
          ? {
              stateCode: v2Data.data.stateCode,
              pincode: v2Data.data.pincode,
              district: v2Data.data.district,
              jurisdictionSource: v2Data.data.jurisdictionSource,
              jurisdictionNeedsReview: v2Data.data.jurisdictionNeedsReview,
              jurisdictionCode: v2Data.data.jurisdictionCode,
              fscDate: v2Data.data.fscDate,
              fscValidityDate: v2Data.data.fscValidityDate,
              fireNocIssueDate: v2Data.data.fireNocIssueDate,
              fireNocExpiryDate: v2Data.data.fireNocExpiryDate,
              ...(v2Data.data.stateFields !== null
                ? { stateFields: v2Data.data.stateFields }
                : {}),
            }
          : {}),
        ...(body.occupancyType ? { occupancyType: String(body.occupancyType).trim() } : {}),
        ...(body.buildingHeight ? { buildingHeight: String(body.buildingHeight).trim() } : {}),
        ...(body.fscNumber ? { fscNumber: String(body.fscNumber).trim() } : {}),
        ...(body.fireNocNumber ? { fireNocNumber: String(body.fireNocNumber).trim() } : {}),
        reportingCycle: repCycle,
        complianceRuleName: complianceRuleName?.trim() || null,
        complianceCycle: complianceCycle || repCycle,
        cycleIntervalMos: interval,
        nextFilingDueDate: nextFiling,
      },
      include: {
        client: true,
        equipments: true,
      },
    });

    await logAuditActivity({
      organizationId,
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: 'BUILDING_CREATED',
      entityType: 'Building',
      entityId: building.id,
      details: `Created building/tower "${building.name}" for client "${client.name}"`,
    });

    return NextResponse.json({ success: true, building });
  } catch (error: any) {
    console.error('Error creating building:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
