import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { ensureR2PhotoUrl, deleteFromR2 } from '@/lib/r2';
import { EVIDENCE_NO_STORE_HEADERS, signEquipmentRecords } from '@/lib/evidencePhotos';
import { getCalendarDayDiff, parseCalendarDateToUtc } from '@/lib/dateUtils';
import { equipmentWriteGuard } from '@/lib/jurisdiction/equipmentGuard';

export const dynamic = 'force-dynamic';

function deriveEquipmentDbStatus(nextDueDate: Date | string | null | undefined): string {
  const diffDays = getCalendarDayDiff(nextDueDate);
  if (diffDays === null) return 'COMPLIANT';
  if (diffDays < 0) return 'OVERDUE';
  if (diffDays <= 30) return 'DUE_SOON';
  return 'COMPLIANT';
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { requireAdmin } = await import('@/lib/auth');
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const equipment = await (db as any).equipment.findFirst({
      where: {
        id: params.id,
        organizationId: auth.organization.id,
      },
      include: {
        building: {
          include: { client: true },
        },
        serviceLogs: {
          orderBy: { servicedAt: 'desc' },
        },
      },
    });

    if (!equipment) {
      return NextResponse.json({ error: 'Equipment not found' }, { status: 404 });
    }

    const [signedEquipment] = await signEquipmentRecords([equipment], auth.organization.id);
    return NextResponse.json({ equipment: signedEquipment }, { headers: EVIDENCE_NO_STORE_HEADERS });
  } catch (error: any) {
    console.error('Error fetching equipment:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { requireAdmin } = await import('@/lib/auth');
    const auth = await requireAdmin(request);
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const {
      qrCode,
      type,
      capacity,
      location,
      lastServiceDate,
      nextDueDate,
      hydroDueDate,
      nextHydroTestDue,
      serviceIntervalMonths,
      status,
      buildingId,
      photoUrl,
    } = body;

    const existing = await (db as any).equipment.findFirst({
      where: {
        id: params.id,
        organizationId: auth.organization.id,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Equipment not found or access denied' }, { status: 404 });
    }

    // Check if asset ID is being changed and if new code already exists
    if (qrCode && qrCode.trim().toUpperCase() !== existing.qrCode) {
      const duplicate = await (db as any).equipment.findUnique({ where: { qrCode: qrCode.trim().toUpperCase() } });
      if (duplicate) {
        return NextResponse.json({ error: `Asset ID '${qrCode}' already in use.` }, { status: 400 });
      }
    }

    const finalLastServiceDate = lastServiceDate ? parseCalendarDateToUtc(lastServiceDate) : existing.lastServiceDate;
    const finalNextDueDate = nextDueDate ? parseCalendarDateToUtc(nextDueDate) : existing.nextDueDate;
    const rawHydro = hydroDueDate !== undefined ? hydroDueDate : nextHydroTestDue;
    const finalHydroDueDate =
      rawHydro === undefined
        ? existing.hydroDueDate
        : rawHydro
        ? parseCalendarDateToUtc(rawHydro)
        : null;
    const derivedStatus = deriveEquipmentDbStatus(finalNextDueDate);
    const guard = await equipmentWriteGuard(auth.organization.id, {
      type: type !== undefined ? type : existing.type,
      capacity: capacity !== undefined ? capacity : existing.capacity,
      location: location !== undefined ? location : existing.location,
      qrCode: qrCode || existing.qrCode,
      lastServiceDate: lastServiceDate || existing.lastServiceDate,
      nextDueDate: nextDueDate || existing.nextDueDate,
      serviceIntervalMonths: serviceIntervalMonths !== undefined ? Number(serviceIntervalMonths) : existing.serviceIntervalMonths,
      nextDueOverrideReason: body.nextDueOverrideReason ?? existing.nextDueOverrideReason,
    });

    // SECURITY: Verify target buildingId belongs to caller's organization
    let resolvedBuildingId = existing.buildingId;
    if (buildingId !== undefined && buildingId !== existing.buildingId) {
      const verifiedBldg = await (db as any).building.findFirst({
        where: { id: String(buildingId).trim(), organizationId: auth.organization.id },
        select: { id: true },
      });
      if (!verifiedBldg) {
        return NextResponse.json({ error: 'Target building not found in your organization' }, { status: 404 });
      }
      resolvedBuildingId = verifiedBldg.id;
    }

    const updated = await (db as any).equipment.update({
      where: { id: params.id },
      data: {
        qrCode: qrCode ? qrCode.trim().toUpperCase() : existing.qrCode,
        type: type !== undefined ? type : existing.type,
        capacity: capacity !== undefined ? capacity : existing.capacity,
        location: location !== undefined ? location : existing.location,
        lastServiceDate: finalLastServiceDate,
        nextDueDate: finalNextDueDate,
        hydroDueDate: finalHydroDueDate,
        serviceIntervalMonths:
          serviceIntervalMonths !== undefined ? Number(serviceIntervalMonths) : existing.serviceIntervalMonths,
        nextDueOverrideReason:
          body.nextDueOverrideReason !== undefined
            ? (body.nextDueOverrideReason ? String(body.nextDueOverrideReason).trim() : null)
            : existing.nextDueOverrideReason,
        status: nextDueDate ? derivedStatus : status !== undefined ? status : derivedStatus,
        buildingId: resolvedBuildingId,
        photoUrl:
          photoUrl !== undefined
            ? await ensureR2PhotoUrl({ photoUrl, organizationId: auth.organization.id, folder: 'equipment' })
            : existing.photoUrl,
      },
    });

    // Note: Admin edits (including manual refill/service date adjustments in Inspect / Edit)
    // intentionally do NOT write to EquipmentHistory or ServiceLog. Service history is
    // recorded only when a technician completes an actual site visit or inspection.

    const [signedUpdated] = await signEquipmentRecords([updated], auth.organization.id);
    return NextResponse.json(
      { success: true, equipment: signedUpdated, tagWarning: guard.tagWarning },
      { headers: EVIDENCE_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error('Error updating equipment:', error);
    const status = error?.status === 400
      ? 400
      : error.message?.startsWith('FORBIDDEN')
        ? 403
        : error.message?.startsWith('UNAUTHORIZED')
          ? 401
          : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  return PUT(request, context);
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { requireAdmin } = await import('@/lib/auth');
    const auth = await requireAdmin(request);
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const existing = await (db as any).equipment.findFirst({
      where: {
        id: params.id,
        organizationId: auth.organization.id,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Equipment not found or access denied' }, { status: 404 });
    }

    if (existing.photoUrl && existing.photoUrl.includes('.r2.dev/')) {
      deleteFromR2(existing.photoUrl, auth.organization.id).catch(() => {});
    }
    await (db as any).equipment.delete({ where: { id: params.id } });

    return NextResponse.json({ success: true, message: 'Equipment deleted' });
  } catch (error: any) {
    console.error('Error deleting equipment:', error);
    const status = error.message?.startsWith('FORBIDDEN') ? 403 : error.message?.startsWith('UNAUTHORIZED') ? 401 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}
