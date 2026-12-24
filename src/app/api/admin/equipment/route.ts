import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser, logAuditActivity } from '@/lib/auth';
import { checkPlanLimit } from '@/lib/plans';
import { ensureR2PhotoUrl } from '@/lib/r2';
import { EVIDENCE_NO_STORE_HEADERS, signEquipmentRecords } from '@/lib/evidencePhotos';
import { getCalendarDayDiff, parseCalendarDateToUtc, addCalendarMonths } from '@/lib/dateUtils';
import { isJurisdictionV2Enabled } from '@/lib/jurisdiction/feature-flag';
import {
  validateAssetTagPattern,
  validateEquipmentLocation,
  validateEquipmentNextDueDate,
  validateEquipmentSpec,
} from '@/lib/jurisdiction/equipment-validation';
import { sanitizeEquipmentCapacityForType } from '@/lib/jurisdiction/bulk-import';

export const dynamic = 'force-dynamic';

function deriveEquipmentDbStatus(nextDueDate: Date | string | null | undefined): string {
  const diffDays = getCalendarDayDiff(nextDueDate);
  if (diffDays === null) return 'COMPLIANT';
  if (diffDays < 0) return 'OVERDUE';
  if (diffDays <= 30) return 'DUE_SOON';
  return 'COMPLIANT';
}

export async function GET(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (auth.profile?.role !== 'ORG_ADMIN' && auth.profile?.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Agency administrator access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const buildingId = searchParams.get('buildingId');
    const search = searchParams.get('search');
    const status = searchParams.get('status');

    const where: any = {
      organizationId: auth.organization.id,
    };

    if (buildingId && buildingId !== 'ALL') {
      where.buildingId = buildingId;
    }
    if (status && status !== 'ALL') {
      where.status = status;
    }
    if (search) {
      where.AND = [
        {
          OR: [
            { qrCode: { contains: search, mode: 'insensitive' } },
            { location: { contains: search, mode: 'insensitive' } },
            { capacity: { contains: search, mode: 'insensitive' } },
            { type: { contains: search, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const equipments = await (db as any).equipment.findMany({
      where,
      include: {
        building: {
          select: { id: true, name: true, client: { select: { name: true } } },
        },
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
              select: {
                id: true,
                photoUrl: true,
                capturedAt: true,
                dayOfWeek: true,
              },
            },
          },
        },
        serviceLogs: {
          orderBy: { servicedAt: 'desc' },
          take: 3,
        },
      },
      orderBy: { nextDueDate: 'asc' },
    });

    const { evaluateEquipmentStatus } = await import('@/lib/compliance');
    const now = new Date();
    const evaluatedRaw = equipments.map((eq: any) => {
      const evalResult = evaluateEquipmentStatus(eq, now);
      return {
        ...eq,
        diffDays: evalResult.diffDays,
        liveStatus: evalResult.status,
        complianceStatus: evalResult.status,
        statusLabel: evalResult.label,
        lastVerifiedDate: evalResult.lastVerifiedDate,
        hasGPS: evalResult.hasGPS,
        hasPhoto: evalResult.hasPhoto,
        isImported: evalResult.isImported,
      };
    });

    const evaluated = await signEquipmentRecords(evaluatedRaw, auth.organization.id);

    return NextResponse.json({ equipments: evaluated }, { headers: EVIDENCE_NO_STORE_HEADERS });
  } catch (error: any) {
    console.error('Error querying equipments:', error);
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
      isSingle,
      buildingId,
      qrCode,
      type,
      capacity,
      location,
      prefix,
      count,
      locationBase,
      serviceIntervalMonths,
      lastServiceDate,
      nextDueDate,
      photoUrl,
    } = body;

    const building = await (db as any).building.findFirst({
      where: {
        id: buildingId,
        organizationId: auth.organization.id,
      },
      include: { equipments: true },
    });

    if (!building) {
      return NextResponse.json({ error: 'Building not found or access denied' }, { status: 404 });
    }

    const parsedInterval = Number(serviceIntervalMonths);
    const intervalMos =
      Number.isFinite(parsedInterval) && parsedInterval >= 1
        ? Math.min(120, Math.trunc(parsedInterval))
        : 12;
    const serviceDateObj =
      (lastServiceDate ? parseCalendarDateToUtc(lastServiceDate) : null) ||
      parseCalendarDateToUtc(new Date())!;
    const nextDueObj =
      (nextDueDate ? parseCalendarDateToUtc(nextDueDate) : null) ||
      parseCalendarDateToUtc(addCalendarMonths(serviceDateObj, intervalMos))!;
    const derivedStatus = deriveEquipmentDbStatus(nextDueObj);

    const v2Enabled = isJurisdictionV2Enabled(auth.organization);
    const resolvedType = type || 'Fire Extinguisher';

    if (v2Enabled) {
      const specCheck = validateEquipmentSpec(resolvedType, capacity);
      if (!specCheck.ok) {
        return NextResponse.json({ error: specCheck.error }, { status: 400 });
      }
      const dueCheck = validateEquipmentNextDueDate(
        lastServiceDate || serviceDateObj,
        intervalMos,
        nextDueDate,
        body.manualDueReason
      );
      if (!dueCheck.ok) {
        return NextResponse.json({ error: dueCheck.error }, { status: 400 });
      }
      if (isSingle) {
        const locCheck = validateEquipmentLocation(location);
        if (!locCheck.ok) {
          return NextResponse.json({ error: locCheck.error }, { status: 400 });
        }
        const tagCheck = validateAssetTagPattern(resolvedType, qrCode, true);
        if (!tagCheck.ok) {
          return NextResponse.json({ error: tagCheck.error }, { status: 400 });
        }
      }
    }

    // Single Equipment Creation
    if (isSingle) {
      if (!qrCode) {
        return NextResponse.json({ error: 'Asset ID is required' }, { status: 400 });
      }

      // Enforce Asset Limit for Single Addition
      const limitCheck = await checkPlanLimit(auth.organization.id, 'assets', 1);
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

      const existing = await (db as any).equipment.findUnique({ where: { qrCode: qrCode.trim().toUpperCase() } });
      if (existing) {
        return NextResponse.json({ error: `Asset ID '${qrCode}' already exists in database.` }, { status: 400 });
      }

      const eq = await (db as any).equipment.create({
        data: {
          organizationId: auth.organization.id,
          buildingId: building.id,
          qrCode: qrCode.trim().toUpperCase(),
          type: resolvedType,
          capacity: v2Enabled
            ? sanitizeEquipmentCapacityForType(resolvedType, capacity)
            : capacity || 'ABC Dry Powder 6kg',
          location: location || 'Ground Floor Landing',
          lastServiceDate: serviceDateObj,
          nextDueDate: nextDueObj,
          serviceIntervalMonths: intervalMos,
          status: derivedStatus,
          photoUrl: await ensureR2PhotoUrl({ photoUrl, organizationId: auth.organization.id, folder: 'equipment' }),
        },
      });

      await (db as any).serviceLog.create({
        data: {
          equipmentId: eq.id,
          technicianName: auth.profile?.fullName || 'Shaizan',
          servicedAt: serviceDateObj,
          nextDueDate: nextDueObj,
          actionType: 'Equipment Commissioning & Registration',
          notes: 'Asset registered in database.',
        },
      });

      await logAuditActivity({
        organizationId: auth.organization.id,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: 'ASSET_CREATED',
        entityType: 'Equipment',
        entityId: eq.id,
        details: `Created fire asset "${eq.type} (${eq.capacity})" with Asset ID "${eq.qrCode}" at "${building.name}"`,
      });

      return NextResponse.json({ success: true, count: 1, equipment: eq });
    }

    // Bulk Equipment Creation (capped at 100 per request to prevent DoS)
    const qty = Math.min(100, Math.max(1, Math.floor(Number(count) || 5)));

    // Enforce Asset Limit for Bulk Addition
    const limitCheck = await checkPlanLimit(auth.organization.id, 'assets', qty);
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

    const startIdx = building.equipments.length + 1;
    const tagPrefix = (prefix || building.name.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'EQP').toUpperCase();

    const createdEquipments = [];

    for (let i = 0; i < qty; i++) {
      const num = startIdx + i;
      const tag = `${tagPrefix}-${String(num).padStart(2, '0')}`;
      const floorNum = Math.floor((num - 1) / 3) + 1;
      const loc = locationBase ? `${locationBase} #${num}` : `Floor ${floorNum} - Corridor ${num}`;

      const exists = await (db as any).equipment.findUnique({ where: { qrCode: tag } });
      if (exists) continue;

      const eq = await (db as any).equipment.create({
        data: {
          organizationId: auth.organization.id,
          buildingId: building.id,
          qrCode: tag,
          type: resolvedType,
          capacity: v2Enabled
            ? sanitizeEquipmentCapacityForType(resolvedType, capacity)
            : capacity || 'ABC Dry Powder 6kg',
          location: loc,
          lastServiceDate: serviceDateObj,
          nextDueDate: nextDueObj,
          serviceIntervalMonths: intervalMos,
          status: derivedStatus,
        },
      });

      await (db as any).serviceLog.create({
        data: {
          equipmentId: eq.id,
          technicianName: auth.profile?.fullName || 'Shaizan',
          servicedAt: serviceDateObj,
          nextDueDate: nextDueObj,
          actionType: 'Initial Commissioning & Registration',
          notes: 'Unit registered with auto-generated Asset ID.',
        },
      });

      createdEquipments.push(eq);
    }

    if (createdEquipments.length > 0) {
      await logAuditActivity({
        organizationId: auth.organization.id,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: 'ASSETS_BULK_CREATED',
        entityType: 'Equipment',
        entityId: building.id,
        details: `Bulk created ${createdEquipments.length} fire assets (${type || 'Fire Extinguisher'}) at "${building.name}"`,
      });
    }

    return NextResponse.json({
      success: true,
      count: createdEquipments.length,
      equipments: createdEquipments,
    });
  } catch (error: any) {
    console.error('Error saving equipment:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
