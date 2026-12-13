import { NextResponse } from 'next/server';
import { extractCalendarDateParts } from '@/lib/dateUtils';
import { db } from '@/lib/db';
import { getCurrentUser, logAuditActivity } from '@/lib/auth';
import { EVIDENCE_NO_STORE_HEADERS, signEquipmentRecords } from '@/lib/evidencePhotos';
import { isJurisdictionV2Enabled } from '@/lib/jurisdiction/feature-flag';
import { normalizeBuildingJurisdictionInput } from '@/lib/jurisdiction/building-input';

export const dynamic = 'force-dynamic';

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

    const building = await (db as any).building.findFirst({
      where: {
        id: params.id,
        organizationId: auth.organization.id,
      },
      include: {
        client: true,
        equipments: {
          orderBy: { location: 'asc' },
        },
        reports: {
          orderBy: { generatedAt: 'desc' },
        },
      },
    });

    if (!building) {
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    const signedEquipments = await signEquipmentRecords(
      building.equipments || [],
      auth.organization.id
    );

    return NextResponse.json(
      { building: { ...building, equipments: signedEquipments } },
      { headers: EVIDENCE_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error('Error fetching building:', error);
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
    const { name, address, state, reportingCycle, complianceRuleName, complianceCycle, cycleIntervalMos, nextFilingDueDate, clientId } = body;

    const existing = await (db as any).building.findFirst({
      where: {
        id: params.id,
        organizationId: auth.organization.id,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Building not found or access denied' }, { status: 404 });
    }

    const intervalMap: Record<string, number> = {
      Monthly: 1,
      Quarterly: 3,
      'Half-Yearly': 6,
      Yearly: 12,
    };
    const repCycle = reportingCycle !== undefined ? reportingCycle : existing.reportingCycle;
    const computedInterval = cycleIntervalMos !== undefined ? Number(cycleIntervalMos) : (repCycle ? intervalMap[repCycle] : existing.cycleIntervalMos);

    // SECURITY: Validate clientId belongs to caller's organization before attaching
    let resolvedClientId = existing.clientId;
    if (clientId !== undefined) {
      if (clientId === null || String(clientId).trim() === '') {
        resolvedClientId = null;
      } else {
        const verifiedClient = await (db as any).client.findFirst({
          where: { id: String(clientId).trim(), organizationId: auth.organization.id },
          select: { id: true },
        });
        if (!verifiedClient) {
          return NextResponse.json({ error: 'Client not found in your organization' }, { status: 404 });
        }
        resolvedClientId = verifiedClient.id;
      }
    }

    const parsedNextFilingDate = nextFilingDueDate
      ? (() => {
          const p = extractCalendarDateParts(nextFilingDueDate);
          const d = p ? new Date(Date.UTC(p.year, p.month - 1, p.day)) : new Date(nextFilingDueDate);
          return isNaN(d.getTime()) ? existing.nextFilingDueDate : d;
        })()
      : existing.nextFilingDueDate;

    const hasV2Patch =
      body.stateCode !== undefined ||
      body.pincode !== undefined ||
      body.district !== undefined ||
      body.city !== undefined ||
      body.fscDate !== undefined ||
      body.stateFields !== undefined ||
      isJurisdictionV2Enabled(auth.organization);

    let v2Patch: Record<string, unknown> = {};
    let stateChangedFromTo: { from: string | null; to: string | null } | null = null;
    if (hasV2Patch && (body.stateCode !== undefined || body.pincode !== undefined || body.district !== undefined || body.city !== undefined || body.state !== undefined || body.fscDate !== undefined || body.stateFields !== undefined)) {
      const orgAreas = await (db as any).agencyServiceArea
        .findMany({
          where: { organizationId: auth.organization.id },
          select: { stateCode: true },
        })
        .catch(() => []);
      const serviceStates = Array.from(
        new Set(orgAreas.map((a: any) => String(a.stateCode)))
      ) as string[];

      const merged = {
        stateCode: body.stateCode !== undefined ? body.stateCode : existing.stateCode,
        state: body.state !== undefined ? body.state : existing.state,
        city: body.city !== undefined ? body.city : existing.city,
        pincode: body.pincode !== undefined ? body.pincode : existing.pincode,
        district: body.district !== undefined ? body.district : existing.district,
        jurisdictionSource: body.jurisdictionSource,
        jurisdictionNeedsReview: body.jurisdictionNeedsReview,
        fscDate: body.fscDate !== undefined ? body.fscDate : undefined,
        fscValidityDate: body.fscValidityDate !== undefined ? body.fscValidityDate : undefined,
        fireNocIssueDate: body.fireNocIssueDate !== undefined ? body.fireNocIssueDate : undefined,
        fireNocExpiryDate: body.fireNocExpiryDate !== undefined ? body.fireNocExpiryDate : undefined,
        stateFields: body.stateFields !== undefined ? body.stateFields : undefined,
      };
      const norm = normalizeBuildingJurisdictionInput(merged, serviceStates);
      if (!norm.ok) {
        return NextResponse.json({ error: norm.error }, { status: 400 });
      }
      v2Patch = {
        stateCode: norm.data.stateCode,
        state: norm.data.state,
        city: norm.data.city,
        pincode: norm.data.pincode,
        district: norm.data.district,
        jurisdictionSource: norm.data.jurisdictionSource,
        jurisdictionNeedsReview: norm.data.jurisdictionNeedsReview,
        jurisdictionCode: norm.data.jurisdictionCode,
        ...(body.fscDate !== undefined ? { fscDate: norm.data.fscDate } : {}),
        ...(body.fscValidityDate !== undefined ? { fscValidityDate: norm.data.fscValidityDate } : {}),
        ...(body.fireNocIssueDate !== undefined ? { fireNocIssueDate: norm.data.fireNocIssueDate } : {}),
        ...(body.fireNocExpiryDate !== undefined ? { fireNocExpiryDate: norm.data.fireNocExpiryDate } : {}),
        ...(body.stateFields !== undefined ? { stateFields: norm.data.stateFields } : {}),
      };
      if (existing.stateCode !== norm.data.stateCode) {
        stateChangedFromTo = { from: existing.stateCode ?? null, to: norm.data.stateCode ?? null };
      }
      // Phase 10: apply state default due date if user did not customize nextFilingDueDate / reportingCycle
      if (
        stateChangedFromTo &&
        nextFilingDueDate === undefined &&
        reportingCycle === undefined &&
        norm.data.defaultCycle
      ) {
        if (norm.data.defaultCycle.nextFilingDueDate) {
          v2Patch.nextFilingDueDate = norm.data.defaultCycle.nextFilingDueDate;
        }
        v2Patch.reportingCycle = norm.data.defaultCycle.reportingCycle;
        v2Patch.complianceCycle = norm.data.defaultCycle.complianceCycle;
        v2Patch.cycleIntervalMos = norm.data.defaultCycle.cycleIntervalMos;
      }
    }

    const updated = await (db as any).building.update({
      where: { id: params.id },
      data: {
        name: name !== undefined ? name.trim() : existing.name,
        address: address !== undefined ? address.trim() : existing.address,
        state: state !== undefined ? (state ? state.trim() : null) : existing.state,
        ...(body.occupancyType !== undefined ? { occupancyType: body.occupancyType ? String(body.occupancyType).trim() : null } : {}),
        ...(body.buildingHeight !== undefined ? { buildingHeight: body.buildingHeight ? String(body.buildingHeight).trim() : null } : {}),
        ...(body.fscNumber !== undefined ? { fscNumber: body.fscNumber ? String(body.fscNumber).trim() : null } : {}),
        ...(body.fireNocNumber !== undefined ? { fireNocNumber: body.fireNocNumber ? String(body.fireNocNumber).trim() : null } : {}),
        reportingCycle: repCycle,
        complianceRuleName: complianceRuleName !== undefined ? (complianceRuleName ? complianceRuleName.trim() : null) : existing.complianceRuleName,
        complianceCycle: complianceCycle !== undefined ? complianceCycle : (repCycle || existing.complianceCycle),
        cycleIntervalMos: computedInterval || 6,
        nextFilingDueDate: parsedNextFilingDate,
        clientId: resolvedClientId,
        ...v2Patch,
      },
      include: { client: true },
    });

    if (stateChangedFromTo) {
      await logAuditActivity({
        organizationId: auth.organization.id,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: 'BUILDING_STATE_CHANGED',
        entityType: 'Building',
        entityId: updated.id,
        details: `Building "${updated.name}" state changed from ${stateChangedFromTo.from ?? 'unset'} to ${stateChangedFromTo.to ?? 'unset'}`,
      });
    }

    return NextResponse.json({ success: true, building: updated });
  } catch (error: any) {
    console.error('Error updating building:', error);
    const status = error.message?.startsWith('FORBIDDEN') ? 403 : error.message?.startsWith('UNAUTHORIZED') ? 401 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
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

    const existing = await (db as any).building.findFirst({
      where: {
        id: params.id,
        organizationId: auth.organization.id,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Building not found or access denied' }, { status: 404 });
    }

    await (db as any).building.delete({ where: { id: params.id } });

    return NextResponse.json({ success: true, message: 'Building and associated equipment deleted' });
  } catch (error: any) {
    console.error('Error deleting building:', error);
    const status = error.message?.startsWith('FORBIDDEN') ? 403 : error.message?.startsWith('UNAUTHORIZED') ? 401 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}

export const PATCH = PUT;
