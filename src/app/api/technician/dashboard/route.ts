import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedActor } from '@/lib/techSession';
import { getAgencySubscriptionAndUsage } from '@/lib/plans';
import { calendarDayDiff, addCalendarDays, fromDbDate, todayCalendarDateString } from '@/lib/dates';
import {
  EVIDENCE_NO_STORE_HEADERS,
  signEquipmentRecords,
  signInspectionRecords,
  signWorkOrderRecords,
} from '@/lib/evidencePhotos';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await getAuthenticatedActor(request);
    if (!auth || !auth.user) {
      return NextResponse.json({ error: 'UNAUTHORIZED: Authentication required' }, { status: 401 });
    }
    const userId = auth.user.id;
    const organizationId = auth.organization?.id;
    const role = auth.profile?.role;

    if (!organizationId) {
      return NextResponse.json({ error: 'No associated agency organization found' }, { status: 403 });
    }

    const equipInclude = {
      id: true,
      qrCode: true,
      type: true,
      category: true,
      capacity: true,
      location: true,
      floor: true,
      wing: true,
      status: true,
      lastServiceDate: true,
      nextDueDate: true,
      serviceIntervalMonths: true,
      photoUrl: true,
      inspections: {
        orderBy: { date: 'desc' as const },
        take: 1,
        select: {
          id: true,
          date: true,
          status: true,
          latitude: true,
          longitude: true,
          gpsAccuracy: true,
          remarks: true,
          photos: true,
          technicianName: true,
          inspectionPhotos: {
            orderBy: { createdAt: 'desc' as const },
            take: 4,
            select: { id: true, photoUrl: true, capturedAt: true, dayOfWeek: true },
          },
        },
      },
    };

    const isAdmin = role === 'ORG_ADMIN' || role === 'SUPER_ADMIN';

    // Fetch explicit technician building assignments FIRST so all subsequent queries strictly scope to them
    const assignments = isAdmin
      ? []
      : await (db as any).technicianBuildingAssignment.findMany({
          where: {
            technicianId: userId,
            building: { organizationId },
          },
          include: {
            building: {
              include: {
                client: true,
                equipments: {
                  select: equipInclude,
                  orderBy: { location: 'asc' },
                },
              },
            },
          },
        });

    const assignedBuildingIds: string[] = assignments
      .map((a: any) => a.buildingId)
      .filter(Boolean);

    // Fetch jobs, workOrders, recentInspections, pendingDeletion, and subscription/permissions in parallel
    const [jobs, workOrders, recentInspections, pendingDeletion, subData] = await Promise.all([
      (db as any).job.findMany({
        where: isAdmin
          ? { organizationId }
          : {
              organizationId,
              technicianId: userId,
            },
        include: {
          building: { select: { id: true, name: true, address: true } },
          client: { select: { name: true } },
        },
        orderBy: { scheduledDate: 'asc' },
        take: 20,
      }),
      (db as any).workOrder.findMany({
        where: isAdmin
          ? { organizationId }
          : {
              organizationId,
              assignedToId: userId,
              status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS'] },
            },
        include: {
          building: { select: { id: true, name: true, address: true } },
          equipment: { select: { id: true, qrCode: true, type: true, location: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      (db as any).inspection.findMany({
        where: isAdmin
          ? { organizationId }
          : {
              organizationId,
              OR: [
                { technicianId: userId },
                { technicianId: null, technicianName: auth.profile?.fullName || auth.user.email },
              ],
            },
        include: {
          building: { select: { id: true, name: true, address: true } },
          equipment: { select: { id: true, qrCode: true, type: true, capacity: true, location: true } },
          inspectionPhotos: {
            orderBy: { createdAt: 'desc' },
            take: 4,
            select: { id: true, photoUrl: true, capturedAt: true, dayOfWeek: true },
          },
        },
        orderBy: { date: 'desc' },
        take: 25,
      }),
      (db as any).accountDeletionRequest.findFirst({
        where: { userProfileId: userId, status: 'PENDING' },
        orderBy: { requestedAt: 'desc' },
      }).catch(() => null),
      getAgencySubscriptionAndUsage(organizationId),
    ]);

    let assignedBuildings = assignments
      .map((a: any) => a.building)
      .filter(Boolean);

    // STRICT SECURITY: Only ORG_ADMIN / SUPER_ADMIN testers can view all agency buildings.
    // Technicians ONLY see buildings explicitly assigned to them in TechnicianBuildingAssignment.
    if (isAdmin) {
      assignedBuildings = await (db as any).building.findMany({
        where: { organizationId },
        include: {
          client: true,
          equipments: {
            select: equipInclude,
            orderBy: { location: 'asc' },
          },
        },
        orderBy: { name: 'asc' },
      });
    }

    const todayStr = todayCalendarDateString();
    const thirtyDaysAgoStr = addCalendarDays(todayStr, -30);

    // Map buildings with live asset counts, floors, and due status
    const evaluatedBuildings = assignedBuildings.map((b: any) => {
      let overdue = 0;
      let dueSoon = 0;
      let compliant = 0;
      let checkedRecently = 0;

      const enrichedEquipments = (b.equipments || []).map((eq: any) => {
        const diffDays = eq.nextDueDate
          ? calendarDayDiff(fromDbDate(eq.nextDueDate), todayStr)
          : 999999;
        const latestInsp = eq.inspections?.[0] || null;
        const lastCheckDateStr = latestInsp?.date
          ? fromDbDate(latestInsp.date)
          : eq.lastServiceDate
          ? fromDbDate(eq.lastServiceDate)
          : null;

        const isCheckedToday = lastCheckDateStr === todayStr;
        const isCheckedCycle = lastCheckDateStr
          ? calendarDayDiff(lastCheckDateStr, thirtyDaysAgoStr) >= 0 && eq.status !== 'DEFECTIVE' && diffDays > 0
          : false;

        if (isCheckedToday || isCheckedCycle) {
          checkedRecently++;
        }

        if (diffDays < 0 || eq.status === 'OVERDUE' || eq.status === 'DEFECTIVE') overdue++;
        else if (diffDays <= 30 || eq.status === 'DUE_SOON') dueSoon++;
        else compliant++;

        // Infer floor / zone pill label cleanly from floor or location
        let floorZone = (eq.floor || '').trim();
        if (!floorZone && eq.location) {
          const loc = String(eq.location).trim();
          const m = loc.match(/^(B\d|Basement\s*\d?|Ground(?:\s*Floor)?|GF|Floor\s*\d+|Level\s*\d+|Terrace|Pump\s*Room|Lobby|Gate)/i);
          if (m) {
            floorZone = m[1];
          } else {
            const firstPart = loc.split(/[-–•,]/)[0]?.trim();
            floorZone = firstPart && firstPart.length <= 18 ? firstPart : 'Main Zone';
          }
        }
        if (!floorZone) floorZone = 'General';

        return {
          ...eq,
          floorZone,
          diffDays,
          isCheckedToday,
          isCheckedCycle,
          latestInspection: latestInsp,
        };
      });

      return {
        id: b.id,
        name: b.name,
        address: b.address,
        city: b.city,
        state: b.state,
        latitude: b.latitude || null,
        longitude: b.longitude || null,
        clientName: b.client?.name || 'Client Facility',
        clientPhone: b.client?.phone || '',
        totalAssets: enrichedEquipments.length,
        checkedCount: checkedRecently,
        overdueCount: overdue,
        dueSoonCount: dueSoon,
        compliantCount: compliant,
        equipments: enrichedEquipments,
      };
    });

    const stats = {
      assignedBuildingsCount: evaluatedBuildings.length,
      activeJobsCount: jobs.filter((j: any) => j.status === 'ASSIGNED' || j.status === 'IN_PROGRESS').length,
      completedJobsCount: jobs.filter((j: any) => j.status === 'COMPLETED').length,
      openWorkOrdersCount: workOrders.filter((w: any) => w.status === 'OPEN' || w.status === 'IN_PROGRESS').length,
      totalServicesLogged: recentInspections.length,
      todayCounters: {
        overdueCount: evaluatedBuildings.reduce((acc: number, b: any) => acc + (b.overdueCount || 0), 0),
        dueSoonCount: evaluatedBuildings.reduce((acc: number, b: any) => acc + (b.dueSoonCount || 0), 0),
        okCount: evaluatedBuildings.reduce((acc: number, b: any) => acc + (b.compliantCount || 0), 0),
      },
    };

    const allTechEquipments = evaluatedBuildings.flatMap((b: any) => b.equipments || []);
    const [signedTechEquipments, signedWorkOrders, signedRecentServices] = await Promise.all([
      signEquipmentRecords(allTechEquipments, organizationId),
      signWorkOrderRecords(workOrders, organizationId),
      signInspectionRecords(recentInspections, organizationId),
    ]);

    const signedTechEqById = new Map<string, any>();
    for (const eq of signedTechEquipments) signedTechEqById.set(eq.id, eq);

    const signedBuildings = evaluatedBuildings.map((b: any) => ({
      ...b,
      equipments: (b.equipments || []).map((eq: any) => {
        const signed = signedTechEqById.get(eq.id);
        return signed
          ? { ...eq, photoUrl: signed.photoUrl, inspections: signed.inspections, latestInspection: signed.inspections?.[0] || eq.latestInspection }
          : eq;
      }),
    }));

    return NextResponse.json(
      {
        success: true,
        profile: {
          id: auth.profile.id,
          fullName: auth.profile.fullName || 'Field Technician',
          email: auth.profile.email,
          phone: auth.profile.phone,
          employeeId: auth.profile.employeeId,
          role: auth.profile.role,
          agencyName: auth.organization.name,
          preferredLanguage: auth.profile.preferredLanguage || 'en',
          hasPendingDeletion: !!pendingDeletion,
          pendingDeletionRequest: pendingDeletion
            ? {
                id: pendingDeletion.id,
                requestedAt: pendingDeletion.requestedAt,
                status: pendingDeletion.status,
              }
            : null,
        },
        pendingDeletionRequest: pendingDeletion
          ? {
              id: pendingDeletion.id,
              requestedAt: pendingDeletion.requestedAt,
              status: pendingDeletion.status,
            }
          : null,
        todayCounters: stats.todayCounters,
        stats,
        subscription: {
          isActive: subData.subscription.isActive,
          effectiveStatus: subData.subscription.effectiveStatus,
          planId: subData.plan.id,
          planName: subData.plan.name,
        },
        permissions: {
          messagingIncluded: Boolean(subData.permissions.messagingIncluded),
          clientPortalIncluded: Boolean(subData.permissions.clientPortalIncluded),
          canSubmitFieldWork: subData.subscription.isActive,
        },
        assignedBuildings: signedBuildings,
        jobs,
        workOrders: signedWorkOrders,
        recentServices: signedRecentServices,
      },
      { headers: EVIDENCE_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error('Error fetching technician dashboard data:', error);
    const status = error.message?.startsWith('UNAUTHORIZED')
      ? 401
      : error.message?.startsWith('FORBIDDEN')
      ? 403
      : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}
