import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getAuthenticatedActor } from '@/lib/techSession';
import { toDateInputString } from '@/lib/dates';

export const dynamic = 'force-dynamic';

interface HistoryEntry {
  id: string;
  equipmentId: string;
  actorName: string;
  actorRole: string;
  action: string;
  changes: Array<{ field: string; old: any; new: any }>;
  createdAt: Date | string;
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const auth = (await getCurrentUser(request)) || (await getAuthenticatedActor(request));
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = params;
    if (!id) {
      return NextResponse.json({ error: 'Equipment ID is required' }, { status: 400 });
    }

    const equipment = await (db as any).equipment.findFirst({
      where: { id, organizationId: auth.organization.id },
      select: { id: true },
    });

    if (!equipment) {
      return NextResponse.json({ error: 'Equipment not found' }, { status: 404 });
    }

    // Only technician visits belong in service history; admin refill-date/detail edits are excluded.
    const [techHistoryRows, approvedInspections, completedWorkOrders] = await Promise.all([
      (db as any).equipmentHistory.findMany({
        where: {
          equipmentId: id,
          actorRole: 'TECHNICIAN',
          action: 'SERVICE_UPDATE',
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      (db as any).inspection.findMany({
        where: {
          equipmentId: id,
          organizationId: auth.organization.id,
          approvalStatus: 'APPROVED',
        },
        select: {
          id: true,
          date: true,
          status: true,
          technicianId: true,
          technicianName: true,
          remarks: true,
          pressureGauge: true,
          overallCondition: true,
          checklist: true,
          approvedAt: true,
          technician: { select: { fullName: true, role: true } },
        },
        orderBy: { date: 'desc' },
        take: 50,
      }),
      (db as any).workOrder.findMany({
        where: {
          equipmentId: id,
          organizationId: auth.organization.id,
          status: 'COMPLETED',
          assignedTo: { role: 'TECHNICIAN' },
        },
        select: {
          id: true,
          title: true,
          actionTaken: true,
          notes: true,
          completedAt: true,
          updatedAt: true,
          assignedTo: { select: { fullName: true } },
        },
        orderBy: { completedAt: 'desc' },
        take: 50,
      }),
    ]);

    const combined: HistoryEntry[] = (techHistoryRows || []).map((row: any) => ({
      id: row.id,
      equipmentId: row.equipmentId,
      actorName: row.actorName || 'Field Technician',
      actorRole: 'TECHNICIAN',
      action: 'SERVICE_UPDATE',
      changes: Array.isArray(row.changes) ? row.changes : [],
      createdAt: row.createdAt,
    }));

    const hasNearbyVisit = (targetDate: Date, actorName: string, serviceDateStr: string) => {
      const targetMs = targetDate.getTime();
      const normActor = actorName.trim().toLowerCase();
      return combined.some((entry) => {
        const entryMs = new Date(entry.createdAt).getTime();
        if (Math.abs(entryMs - targetMs) <= 5 * 60 * 1000) return true;
        const entryActor = (entry.actorName || '').trim().toLowerCase();
        if (entryActor === normActor && serviceDateStr) {
          const matchesServiceDate = entry.changes.some(
            (c) =>
              (c.field === 'Service Date' || c.field === 'Last Serviced') &&
              String(c.new || '') === serviceDateStr
          );
          if (matchesServiceDate) return true;
        }
        return false;
      });
    };

    const coveredWorkOrderIds = new Set<string>();

    for (const ins of approvedInspections || []) {
      // Exclude admin-only logged inspections (only technician field visits)
      if (ins.technician && ins.technician.role !== 'TECHNICIAN') continue;

      if (typeof ins.checklist === 'string') {
        try {
          const parsed = JSON.parse(ins.checklist);
          if (parsed?.source === 'WORK_ORDER' && typeof parsed?.workOrderId === 'string') {
            coveredWorkOrderIds.add(parsed.workOrderId);
          }
        } catch {}
      }

      const actorName = ins.technician?.fullName || ins.technicianName || 'Field Technician';
      const visitDate = ins.date ? new Date(ins.date) : new Date();
      const approvedDate = ins.approvedAt ? new Date(ins.approvedAt) : visitDate;
      const serviceDateStr = toDateInputString(visitDate);

      if (hasNearbyVisit(approvedDate, actorName, serviceDateStr) || hasNearbyVisit(visitDate, actorName, serviceDateStr)) {
        continue;
      }

      const changes: Array<{ field: string; old: any; new: any }> = [
        { field: 'Visit Status', old: 'Scheduled', new: ins.status || 'PASSED' },
        { field: 'Service Date', old: 'Visit', new: serviceDateStr },
      ];
      if (ins.pressureGauge) {
        changes.push({ field: 'Pressure Gauge', old: 'Checked', new: ins.pressureGauge });
      }
      if (ins.overallCondition) {
        changes.push({ field: 'Condition', old: 'Checked', new: ins.overallCondition });
      }
      if (ins.remarks && String(ins.remarks).trim()) {
        changes.push({ field: 'Technician Notes', old: 'Visit', new: String(ins.remarks).trim().slice(0, 140) });
      }

      combined.push({
        id: `insp-${ins.id}`,
        equipmentId: id,
        actorName,
        actorRole: 'TECHNICIAN',
        action: 'SERVICE_UPDATE',
        changes,
        createdAt: visitDate,
      });
    }

    for (const wo of completedWorkOrders || []) {
      if (coveredWorkOrderIds.has(wo.id)) continue;
      const actorName = wo.assignedTo?.fullName || 'Field Technician';
      const completedDate = wo.completedAt ? new Date(wo.completedAt) : new Date(wo.updatedAt);
      const serviceDateStr = toDateInputString(completedDate);

      if (hasNearbyVisit(completedDate, actorName, serviceDateStr)) {
        continue;
      }

      const changes: Array<{ field: string; old: any; new: any }> = [
        { field: 'Visit Task', old: 'ASSIGNED', new: wo.title || 'Field Service' },
        { field: 'Service Date', old: 'Visit', new: serviceDateStr },
      ];
      if (wo.actionTaken) {
        changes.push({ field: 'Action Taken', old: 'Checked', new: String(wo.actionTaken).replace(/_/g, ' ') });
      }
      if (wo.notes && String(wo.notes).trim()) {
        changes.push({ field: 'Technician Notes', old: 'Visit', new: String(wo.notes).trim().slice(0, 140) });
      }

      combined.push({
        id: `wo-${wo.id}`,
        equipmentId: id,
        actorName,
        actorRole: 'TECHNICIAN',
        action: 'SERVICE_UPDATE',
        changes,
        createdAt: completedDate,
      });
    }

    combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return NextResponse.json({ history: combined.slice(0, 50) });
  } catch (error: any) {
    console.error('Error fetching equipment history:', error);
    return NextResponse.json({ error: error?.message || 'Failed to fetch history' }, { status: 500 });
  }
}
