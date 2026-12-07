import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin, logAuditActivity } from '@/lib/auth';
import { notifyOnAssignment } from '@/lib/notify';
import { addCalendarMonths, toDateInputString, toDbDate } from '@/lib/dates';
import { logEquipmentHistory } from '@/lib/equipmentHistory';
import {
  EVIDENCE_NO_STORE_HEADERS,
  parsePhotosField,
  signInspectionRecords,
} from '@/lib/evidencePhotos';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json(
        { error: status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status, headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }

    const { searchParams } = new URL(request.url);
    const statusFilter = (searchParams.get('status') || '').trim().toUpperCase();

    const where: any = {
      organizationId: auth.organization.id,
    };
    if (statusFilter && statusFilter !== 'ALL' && ['PENDING', 'APPROVED', 'RETURNED'].includes(statusFilter)) {
      where.approvalStatus = statusFilter;
    }

    const inspectionsRaw = await (db as any).inspection.findMany({
      where,
      include: {
        building: { select: { id: true, name: true, address: true } },
        equipment: {
          select: { id: true, qrCode: true, type: true, capacity: true, location: true },
        },
        inspectionPhotos: {
          orderBy: { createdAt: 'desc' },
        },
        technician: { select: { id: true, fullName: true, email: true, employeeId: true } },
      },
      orderBy: { date: 'desc' },
      take: 200,
    });

    // Defense-in-depth: if any work-order-derived inspection has no InspectionPhoto rows yet,
    // check its linked WorkOrder / WorkOrderPhoto rows (scoped strictly to organizationId) so
    // photos recovered via WorkOrderPhoto always appear in the Approvals queue.
    const woIdByInspectionId = new Map<string, string>();
    for (const ins of inspectionsRaw) {
      const hasDirectPhotos =
        (Array.isArray(ins.inspectionPhotos) && ins.inspectionPhotos.length > 0) ||
        parsePhotosField(ins.photos).length > 0;
      if (hasDirectPhotos || typeof ins.checklist !== 'string') continue;
      try {
        const parsedChecklist = JSON.parse(ins.checklist);
        if (parsedChecklist?.source === 'WORK_ORDER' && typeof parsedChecklist?.workOrderId === 'string') {
          woIdByInspectionId.set(ins.id, parsedChecklist.workOrderId);
        }
      } catch {}
    }

    let hydratedInspections = inspectionsRaw;
    if (woIdByInspectionId.size > 0) {
      const linkedWoIds = Array.from(new Set(woIdByInspectionId.values()));
      const linkedWos = await (db as any).workOrder
        .findMany({
          where: {
            id: { in: linkedWoIds },
            organizationId: auth.organization.id,
          },
          select: {
            id: true,
            photoUrl: true,
            completedAt: true,
            photos: {
              orderBy: { createdAt: 'desc' },
            },
          },
        })
        .catch(() => []);

      const woById = new Map<string, any>();
      for (const wo of linkedWos) {
        woById.set(wo.id, wo);
      }

      hydratedInspections = inspectionsRaw.map((ins: any) => {
        const woId = woIdByInspectionId.get(ins.id);
        if (!woId) return ins;
        const wo = woById.get(woId);
        if (!wo) return ins;
        const fallbackPhotos = Array.isArray(wo.photos) && wo.photos.length > 0
          ? wo.photos
          : wo.photoUrl
          ? [
              {
                id: `wo-fallback-${wo.id}`,
                photoUrl: wo.photoUrl,
                caption: ins.remarks || null,
                capturedAt: wo.completedAt || ins.date || ins.createdAt,
              },
            ]
          : [];
        if (fallbackPhotos.length === 0) return ins;
        return {
          ...ins,
          inspectionPhotos: fallbackPhotos,
          photos: JSON.stringify(fallbackPhotos.map((p: any) => p.photoUrl).filter(Boolean)),
        };
      });
    }

    const inspections = await signInspectionRecords(hydratedInspections, auth.organization.id);

    return NextResponse.json({ inspections }, { headers: EVIDENCE_NO_STORE_HEADERS });
  } catch (error: any) {
    console.error('Error fetching approval queue:', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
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

    const body = await request.json();
    const { action, inspectionId, inspectionIds, note } = body;

    const orgId = auth.organization.id;
    const now = new Date();

    if (action === 'APPROVE') {
      const ids: string[] = Array.isArray(inspectionIds)
        ? inspectionIds.filter(Boolean)
        : inspectionId
        ? [inspectionId]
        : [];

      if (ids.length === 0) {
        return NextResponse.json({ error: 'No inspection IDs provided' }, { status: 400 });
      }

      const targetRows = await (db as any).inspection.findMany({
        where: {
          id: { in: ids },
          organizationId: orgId,
        },
        include: {
          building: { select: { id: true, name: true } },
          equipment: {
            select: { id: true, qrCode: true, serviceIntervalMonths: true, lastServiceDate: true, nextDueDate: true, status: true },
          },
          technician: {
            select: { fullName: true, role: true },
          },
          inspectionPhotos: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { photoUrl: true },
          },
        },
      });

      if (targetRows.length === 0) {
        return NextResponse.json({ error: 'No matching inspections found' }, { status: 404 });
      }

      await (db as any).inspection.updateMany({
        where: {
          id: { in: targetRows.map((r: any) => r.id) },
          organizationId: orgId,
        },
        data: {
          approvalStatus: 'APPROVED',
          approvalNote: note && String(note).trim() ? String(note).trim() : null,
          approvedAt: now,
          approvedByUserId: auth.user.id,
        },
      });

      const reportLinks: Record<string, string> = {};

      for (const row of targetRows) {
        if (row.buildingId) {
          reportLinks[row.id] = `/report/${row.buildingId}`;
        }

        // Publish equipment compliance dates/status & ServiceLog ONLY upon transition into APPROVED
        if (row.approvalStatus !== 'APPROVED' && row.equipmentId && row.equipment) {
          const authoritativeDate = row.date ? new Date(row.date) : now;
          const months = Number(row.equipment.serviceIntervalMonths) || 12;
          const nextDueStr = addCalendarMonths(toDateInputString(authoritativeDate), months);
          const nextDueDate = toDbDate(nextDueStr);
          const isDefect =
            row.status === 'FAILED' ||
            row.status === 'SERVICE_REQUIRED' ||
            row.status === 'REPLACEMENT_REQUIRED';
          const legacyPhotos = parsePhotosField(row.photos);
          const primaryPhoto = row.inspectionPhotos?.[0]?.photoUrl || legacyPhotos[0] || null;

          await (db as any).equipment
            .updateMany({
              where: { id: row.equipmentId, organizationId: orgId },
              data: {
                lastServiceDate: authoritativeDate,
                nextDueDate: isDefect ? authoritativeDate : nextDueDate,
                status: isDefect ? 'DEFECTIVE' : 'COMPLIANT',
                ...(primaryPhoto ? { photoUrl: primaryPhoto } : {}),
              },
            })
            .catch((err: any) => console.warn('Equipment approval publish warning:', err));

          await (db as any).serviceLog
            .create({
              data: {
                equipmentId: row.equipmentId,
                technicianName: row.technicianName || 'Field Technician',
                servicedAt: authoritativeDate,
                nextDueDate: isDefect ? authoritativeDate : nextDueDate,
                actionType: isDefect
                  ? 'Defect Verified on Admin Approval'
                  : months === 12
                  ? 'Annual Refill & IS 2190 Overhaul (Approved)'
                  : 'Periodic Maintenance Check (Approved)',
                notes:
                  row.remarks ||
                  `Field Inspection approved by ${auth.profile?.fullName || auth.user.email}`,
              },
            })
            .catch((err: any) => console.warn('ServiceLog approval create warning:', err));

          if (!row.technician || row.technician.role === 'TECHNICIAN') {
            const techName = row.technician?.fullName || row.technicianName || 'Field Technician';
            const serviceDateStr = toDateInputString(authoritativeDate);
            await logEquipmentHistory({
              equipmentId: row.equipmentId,
              actorName: techName,
              actorRole: 'TECHNICIAN',
              action: 'SERVICE_UPDATE',
              changes: [
                { field: 'Visit Status', old: row.equipment.status || 'Previous', new: isDefect ? 'DEFECTIVE' : 'COMPLIANT' },
                {
                  field: 'Service Date',
                  old: row.equipment.lastServiceDate ? toDateInputString(row.equipment.lastServiceDate) : 'None',
                  new: serviceDateStr,
                },
                {
                  field: 'Next Service Due',
                  old: row.equipment.nextDueDate ? toDateInputString(row.equipment.nextDueDate) : 'None',
                  new: isDefect ? serviceDateStr : nextDueStr,
                },
                ...(row.remarks && String(row.remarks).trim()
                  ? [{ field: 'Technician Notes', old: 'Visit', new: String(row.remarks).trim().slice(0, 140) }]
                  : []),
              ],
            }).catch((err: any) => console.warn('EquipmentHistory approval log warning:', err));
          }
        }

        await logAuditActivity({
          organizationId: orgId,
          userId: auth.user.id,
          userEmail: auth.user.email,
          action: 'INSPECTION_APPROVED',
          entityType: 'Inspection',
          entityId: row.id,
          details: `Approved inspection for ${row.equipment?.qrCode || 'Facility'} at ${
            row.building?.name || 'Site'
          } (submitted by ${row.technicianName || 'Technician'})`,
        });
      }

      return NextResponse.json(
        {
          success: true,
          approvedCount: targetRows.length,
          approvedIds: targetRows.map((r: any) => r.id),
          reportLinks,
        },
        { headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }

    if (action === 'RETURN') {
      if (!inspectionId) {
        return NextResponse.json({ error: 'Inspection ID is required' }, { status: 400 });
      }
      const cleanNote = typeof note === 'string' ? note.trim() : '';
      if (!cleanNote) {
        return NextResponse.json(
          { error: 'A return reason note is required when returning an inspection.' },
          { status: 400 }
        );
      }

      const row = await (db as any).inspection.findFirst({
        where: { id: inspectionId, organizationId: orgId },
        include: {
          building: { select: { id: true, name: true } },
          equipment: { select: { id: true, qrCode: true } },
        },
      });

      if (!row) {
        return NextResponse.json({ error: 'Inspection not found' }, { status: 404 });
      }

      const updated = await (db as any).inspection.update({
        where: { id: row.id },
        data: {
          approvalStatus: 'RETURNED',
          approvalNote: cleanNote,
          approvedAt: now,
          approvedByUserId: auth.user.id,
        },
      });

      // Notify technician via existing notification mechanism (Module A4)
      const recipientTechId = row.technicianId || auth.user.id;
      await notifyOnAssignment({
        type: 'WORK_ORDER',
        technicianId: recipientTechId,
        organizationId: orgId,
        title: `Inspection Returned — ${row.building?.name || 'Site'}`,
        message: `Inspection returned for ${row.equipment?.qrCode || row.building?.name || 'Asset'}: ${cleanNote}`,
        link: '/technician',
        taskId: row.id,
      });

      await logAuditActivity({
        organizationId: orgId,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: 'INSPECTION_RETURNED',
        entityType: 'Inspection',
        entityId: row.id,
        details: `Returned inspection for ${row.equipment?.qrCode || 'Facility'} at ${
          row.building?.name || 'Site'
        } with note: "${cleanNote}"`,
      });

      return NextResponse.json({
        success: true,
        inspection: updated,
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Error updating inspection approval:', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}
