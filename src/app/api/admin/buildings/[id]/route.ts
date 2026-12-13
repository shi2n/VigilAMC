import { NextResponse } from 'next/server';
import { extractCalendarDateParts } from '@/lib/dateUtils';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { EVIDENCE_NO_STORE_HEADERS, signEquipmentRecords } from '@/lib/evidencePhotos';
import { SiteFieldError, siteColumnsFromBody } from '@/lib/jurisdiction/facts';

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

    let siteColumns: Record<string, unknown> = {};
    try {
      siteColumns = siteColumnsFromBody(body);
    } catch (error) {
      if (error instanceof SiteFieldError) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      throw error;
    }

    const updated = await (db as any).building.update({
      where: { id: params.id },
      data: {
        name: name !== undefined ? name.trim() : existing.name,
        address: address !== undefined ? address.trim() : existing.address,
        state: state !== undefined ? (state ? state.trim() : null) : existing.state,
        city: body.city !== undefined ? (body.city ? String(body.city).trim() : null) : existing.city,
        reportingCycle: repCycle,
        complianceRuleName: complianceRuleName !== undefined ? (complianceRuleName ? complianceRuleName.trim() : null) : existing.complianceRuleName,
        complianceCycle: complianceCycle !== undefined ? complianceCycle : (repCycle || existing.complianceCycle),
        cycleIntervalMos: computedInterval || 6,
        nextFilingDueDate: parsedNextFilingDate,
        clientId: resolvedClientId,
        ...siteColumns,
      },
      include: { client: true },
    });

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
