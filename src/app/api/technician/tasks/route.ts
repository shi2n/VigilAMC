import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedActor } from '@/lib/techSession';
import { checkActiveSubscriptionForWrite } from '@/lib/plans';
import { calendarDayDiff, dueChip, todayCalendarDateString } from '@/lib/dates';
import { logEquipmentHistory } from '@/lib/equipmentHistory';
import { validateTaskCompletionAction } from '@/lib/i18n/taskAction';
import { logAuditActivity } from '@/lib/auth';
import {
  EVIDENCE_NO_STORE_HEADERS,
  sanitizeIdSegment,
  signWorkOrderRecords,
  validateStoredPhotoUrl,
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
    const isAdmin = role === 'ORG_ADMIN' || role === 'SUPER_ADMIN';
    if (!organizationId) {
      return NextResponse.json({ error: 'No associated organization found' }, { status: 403 });
    }

    // Get strictly assigned building IDs for this technician (scoped to organization)
    const assignments = isAdmin
      ? []
      : await (db as any).technicianBuildingAssignment.findMany({
          where: {
            technicianId: userId,
            building: { organizationId },
          },
          select: { buildingId: true },
        });
    const assignedBuildingIds: string[] = assignments.map((a: any) => a.buildingId).filter(Boolean);

    // STRICT SECURITY: Only ORG_ADMIN / SUPER_ADMIN testers can view all organization buildings.
    // Technicians ONLY receive tasks/equipment for explicitly assigned buildings or directly assigned work orders.
    let effectiveBuildingIds: string[] = assignedBuildingIds;
    if (isAdmin) {
      const allB = await (db as any).building.findMany({
        where: { organizationId },
        select: { id: true },
      });
      effectiveBuildingIds = allB.map((b: any) => b.id);
    }

    const now = new Date();

    // 1. Fetch ONLY active Work Orders strictly assigned to this technician (no unassigned WOs, no completed WOs)
    const workOrders = await (db as any).workOrder.findMany({
      where: {
        organizationId,
        status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS'] },
        ...(isAdmin ? {} : { assignedToId: userId }),
      },
      include: {
        building: {
          select: {
            id: true,
            name: true,
            address: true,
            city: true,
            state: true,
            latitude: true,
            longitude: true,
            client: { select: { phone: true, name: true } },
          },
        },
        equipment: {
          select: {
            id: true,
            qrCode: true,
            type: true,
            category: true,
            capacity: true,
            location: true,
            floor: true,
            wing: true,
            status: true,
            nextDueDate: true,
            lastServiceDate: true,
          },
        },
        photos: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            clientPhotoId: true,
            photoUrl: true,
            caption: true,
            capturedAt: true,
            dayOfWeek: true,
            latitude: true,
            longitude: true,
            gpsAccuracy: true,
            gpsSource: true,
            createdAt: true,
          },
        },
      },
      orderBy: [
        { priority: 'desc' },
        { dueDate: 'asc' },
      ],
    });

    const signedWorkOrders = await signWorkOrderRecords(workOrders, organizationId);

    // Unify tasks (STRICTLY assigned Work Orders only — NEVER expose unassigned building assets)
    const tasks: any[] = [];
    const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
    const todayIstStr = `${istNow.getUTCFullYear()}-${String(istNow.getUTCMonth() + 1).padStart(2, '0')}-${String(istNow.getUTCDate()).padStart(2, '0')}`;
    const assignedBuildingIdSet = new Set<string>(effectiveBuildingIds);

    // Map Work Orders — each work order ONLY includes its own explicitly linked equipment (if any)
    for (const wo of signedWorkOrders) {
      let floorZone = wo.equipment?.floor || '';
      if (!floorZone && wo.equipment?.location) {
        const m = wo.equipment.location.match(/^(B\d|Basement\s*\d?|Ground(?:\s*Floor)?|GF|Floor\s*\d+|Level\s*\d+|Terrace|Pump\s*Room|Lobby|Gate)/i);
        floorZone = m ? m[1] : wo.equipment.location.split(/[-–•,]/)[0]?.trim() || 'Main Zone';
      }
      if (!floorZone) floorZone = 'General';

      let dueState: 'EXPIRED' | 'DUE_SOON' | 'OK' = 'OK';
      let diffDays = 0;
      if (wo.dueDate) {
        diffDays = calendarDayDiff(wo.dueDate, todayIstStr);
        if (diffDays < 0) dueState = 'EXPIRED';
        else if (diffDays <= 30) dueState = 'DUE_SOON';
        else dueState = 'OK';
      }

      // STRICT ASSET ISOLATION: Only include the specific equipment directly linked to THIS assigned work order.
      // NEVER dump other assets from the building into taskEquipments.
      const taskEquipments: any[] = [];
      if (wo.equipment) {
        const chip = dueChip(wo.equipment.nextDueDate, todayIstStr);
        taskEquipments.push({
          id: wo.equipment.id,
          qrCode: wo.equipment.qrCode,
          type: wo.equipment.type,
          category: wo.equipment.category || null,
          capacity: wo.equipment.capacity || null,
          location: wo.equipment.location,
          floor: wo.equipment.floor || null,
          wing: wo.equipment.wing || null,
          status: wo.equipment.status,
          nextDueDate: wo.equipment.nextDueDate || null,
          lastServiceDate: wo.equipment.lastServiceDate || null,
          dueState: chip.state,
          diffDays: chip.diff,
          daysOverdue: chip.state === 'EXPIRED' ? (chip.days ?? 0) : 0,
          isLinkedToTask: true,
        });
      }

      tasks.push({
        id: wo.id,
        source: 'WORK_ORDER',
        title: wo.title,
        description: wo.description,
        priority: wo.priority || 'MEDIUM',
        status: wo.status, // OPEN, ASSIGNED, IN_PROGRESS
        dueDate: wo.dueDate,
        completedAt: wo.completedAt,
        actionTaken: wo.actionTaken || null,
        notes: wo.notes || null,
        photoUrl: wo.photoUrl || null,
        photos: Array.isArray(wo.photos) ? wo.photos : [],
        dueState,
        diffDays,
        buildingId: wo.buildingId,
        isBuildingAssigned: isAdmin || assignedBuildingIdSet.has(wo.buildingId),
        buildingName: wo.building?.name || 'Assigned Building',
        building: {
          id: wo.building?.id,
          name: wo.building?.name || 'Assigned Building',
          address: wo.building?.address || '',
          city: wo.building?.city || '',
          state: wo.building?.state || '',
          latitude: wo.building?.latitude || null,
          longitude: wo.building?.longitude || null,
        },
        floorZone,
        contactPhone: wo.building?.client?.phone || '',
        contactName: wo.building?.client?.name || '',
        equipmentId: wo.equipmentId,
        equipment: wo.equipment,
        buildingTotalEquipments: 0,
        overdueEquipmentsCount: taskEquipments.filter((e) => e.dueState === 'EXPIRED').length,
        taskEquipments,
      });
    }

    // Sort: Overdue first, then by dueDate ascending. Completed at bottom.
    tasks.sort((a, b) => {
      if (a.status === 'COMPLETED' && b.status !== 'COMPLETED') return 1;
      if (b.status === 'COMPLETED' && a.status !== 'COMPLETED') return -1;
      if (a.dueState === 'EXPIRED' && b.dueState !== 'EXPIRED') return -1;
      if (b.dueState === 'EXPIRED' && a.dueState !== 'EXPIRED') return 1;
      const tA = a.dueDate ? new Date(a.dueDate).getTime() : 9999999999999;
      const tB = b.dueDate ? new Date(b.dueDate).getTime() : 9999999999999;
      return tA - tB;
    });

    // Calculate Today summary counts (excluding CANCELLED and COMPLETED)
    const activeTasks = tasks.filter((t) => t.status !== 'CANCELLED' && t.status !== 'COMPLETED');
    const overdueCount = activeTasks.filter((t) => t.dueState === 'EXPIRED').length;
    const dueSoonCount = activeTasks.filter((t) => t.dueState === 'DUE_SOON').length;
    const okCount = activeTasks.filter((t) => t.dueState === 'OK').length;

    return NextResponse.json(
      {
        success: true,
        tasks,
        todayCounters: {
          overdueCount,
          dueSoonCount,
          okCount,
          totalActive: activeTasks.length,
        },
      },
      { headers: EVIDENCE_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error('Error fetching technician tasks:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await getAuthenticatedActor(request);
    if (!auth || !auth.user) {
      return NextResponse.json({ error: 'UNAUTHORIZED: Authentication required' }, { status: 401 });
    }

    const organizationId = auth.organization?.id;
    if (!organizationId) {
      return NextResponse.json({ error: 'No associated organization found' }, { status: 403 });
    }

    const activeCheck = await checkActiveSubscriptionForWrite(
      organizationId,
      'update field tasks'
    );
    if (!activeCheck.allowed) {
      return NextResponse.json(
        {
          error: activeCheck.message,
          code: activeCheck.code,
          effectiveStatus: activeCheck.effectiveStatus,
          planName: activeCheck.planName,
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const taskId = body.taskId || body.workOrderId;
    const { status, notes, photoUrl, photoRecords } = body;
    const rawActionTaken = body.actionTaken ?? body.action_taken;

    if (!taskId || !status) {
      return NextResponse.json({ error: 'taskId and status are required' }, { status: 400 });
    }

    // Strict server-side photo URL validation (rejects blob:/data:/non-https/cross-org)
    let validatedPhotoUrl: string | undefined;
    if (photoUrl !== undefined && photoUrl !== null && String(photoUrl).trim() !== '') {
      const check = validateStoredPhotoUrl(photoUrl, organizationId);
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: check.status });
      }
      validatedPhotoUrl = check.url;
    }
    const validatedPhotos: Array<{
      clientPhotoId: string;
      photoUrl: string;
      caption: string | null;
      capturedAt: Date;
      dayOfWeek: string | null;
      latitude: number | null;
      longitude: number | null;
      gpsAccuracy: number | null;
      gpsSource: string | null;
    }> = [];
    if (Array.isArray(photoRecords)) {
      for (let i = 0; i < photoRecords.length; i++) {
        const pr = photoRecords[i];
        const rawU = pr?.photoUrl || pr?.storageUrl;
        if (!rawU) continue;
        const check = validateStoredPhotoUrl(rawU, organizationId);
        if (!check.valid) {
          return NextResponse.json({ error: check.error }, { status: check.status });
        }
        const dt = pr?.capturedAt ? new Date(pr.capturedAt) : new Date();
        validatedPhotos.push({
          clientPhotoId: sanitizeIdSegment(pr?.clientPhotoId || `task-${taskId}-${i}`, `task-${taskId}-${i}`),
          photoUrl: check.url,
          caption: pr?.caption || null,
          capturedAt: isNaN(dt.getTime()) ? new Date() : dt,
          dayOfWeek: pr?.dayOfWeek || null,
          latitude: pr?.latitude != null ? Number(pr.latitude) : null,
          longitude: pr?.longitude != null ? Number(pr.longitude) : null,
          gpsAccuracy: pr?.gpsAccuracy != null ? Number(pr.gpsAccuracy) : null,
          gpsSource: pr?.gpsSource || null,
        });
      }
      if (!validatedPhotoUrl && validatedPhotos[0]) {
        validatedPhotoUrl = validatedPhotos[0].photoUrl;
      }
    }

    // Valid statuses: OPEN, ASSIGNED, IN_PROGRESS, COMPLETED, CANCELLED
    const validStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ error: `Invalid status: ${status}` }, { status: 400 });
    }

    if (taskId.startsWith('AMC-')) {
      // For routine AMC items, a status change is informational or handled via inspection submit
      return NextResponse.json({
        success: true,
        message: 'Inspection status updated',
        task: { id: taskId, status },
      });
    }

    const existing = await (db as any).workOrder.findFirst({
      where: { id: taskId, organizationId },
      select: { id: true, title: true, buildingId: true, equipmentId: true, notes: true, assignedToId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Work order not found' }, { status: 404 });
    }

    // Strict authorization check: technicians may ONLY update work orders directly assigned to them
    const patchRole = auth.profile?.role;
    const isPatchAdmin = patchRole === 'ORG_ADMIN' || patchRole === 'SUPER_ADMIN';
    if (!isPatchAdmin && existing.assignedToId !== auth.user.id) {
      return NextResponse.json(
        { error: 'Forbidden: This work order is not assigned to you' },
        { status: 403 }
      );
    }

    const updateData: any = { status };
    if (status === 'COMPLETED' || rawActionTaken !== undefined) {
      const validation = validateTaskCompletionAction(
        rawActionTaken,
        notes !== undefined ? notes : existing.notes
      );
      if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
      updateData.actionTaken = validation.actionTaken;
      if (notes !== undefined) {
        updateData.notes = validation.notes;
      }
    } else if (notes !== undefined) {
      const trimmed = typeof notes === 'string' ? notes.trim() : '';
      updateData.notes = trimmed.length > 0 ? trimmed : null;
    }

    if (status === 'COMPLETED') {
      updateData.completedAt = new Date();
    }
    if (validatedPhotoUrl) {
      updateData.photoUrl = validatedPhotoUrl;
    }

    for (const pr of validatedPhotos) {
      await (db as any).workOrderPhoto.upsert({
        where: { clientPhotoId: pr.clientPhotoId },
        update: { workOrderId: existing.id, photoUrl: pr.photoUrl, caption: pr.caption },
        create: {
          workOrderId: existing.id,
          organizationId,
          clientPhotoId: pr.clientPhotoId,
          photoUrl: pr.photoUrl,
          caption: pr.caption,
          capturedAt: pr.capturedAt,
          dayOfWeek: pr.dayOfWeek,
          latitude: pr.latitude,
          longitude: pr.longitude,
          gpsAccuracy: pr.gpsAccuracy,
          gpsSource: pr.gpsSource,
        },
      });
    }

    const updatedRaw = await (db as any).workOrder.update({
      where: { id: existing.id },
      data: updateData,
      include: {
        building: true,
        equipment: true,
        photos: { orderBy: { createdAt: 'desc' } },
      },
    });
    const [updated] = await signWorkOrderRecords([updatedRaw], organizationId);

    if (status === 'COMPLETED') {
      if (!isPatchAdmin && updated.equipmentId) {
        await logEquipmentHistory({
          equipmentId: updated.equipmentId,
          actorName: auth.profile?.fullName || auth.user.email || 'Field Technician',
          actorRole: 'TECHNICIAN',
          action: 'SERVICE_UPDATE',
          changes: [
            { field: 'Visit Task', old: 'ASSIGNED', new: updated.title || 'Field Service' },
            { field: 'Service Date', old: 'Visit', new: todayCalendarDateString() },
            ...(updated.actionTaken
              ? [{ field: 'Action Taken', old: 'Checked', new: String(updated.actionTaken).replace(/_/g, ' ') }]
              : []),
            ...(updated.notes && String(updated.notes).trim()
              ? [{ field: 'Technician Notes', old: 'Visit', new: String(updated.notes).trim().slice(0, 140) }]
              : []),
          ],
        }).catch(() => null);
      }
      await logAuditActivity({
        organizationId,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: 'WORK_ORDER_COMPLETED',
        entityType: 'WorkOrder',
        entityId: updated.id,
        details: JSON.stringify({
          workOrderId: updated.id,
          title: updated.title,
          buildingId: updated.buildingId,
          buildingName: updated.building?.name || null,
          equipmentId: updated.equipmentId || null,
          status: 'COMPLETED',
          actionTaken: updated.actionTaken || 'NO_ACTION',
          notes: updated.notes || null,
        }),
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      task: updated,
    });
  } catch (error: any) {
    console.error('Error updating task status:', error);
    return NextResponse.json({ error: error.message || 'Failed to update task' }, { status: 500 });
  }
}
