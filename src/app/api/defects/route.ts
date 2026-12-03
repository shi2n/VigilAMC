import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { ensureR2PhotoUrl } from '@/lib/r2';
import { EVIDENCE_NO_STORE_HEADERS, resolveSignedEvidenceUrlMap } from '@/lib/evidencePhotos';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    const where: any = {
      organizationId: auth.organization.id,
    };
    if (auth.profile?.role === 'TECHNICIAN') {
      const assigned = await (db as any).technicianBuildingAssignment.findMany({
        where: { technicianId: auth.user.id },
        select: { buildingId: true },
      });
      where.buildingId = { in: assigned.map((a: any) => a.buildingId) };
    }
    if (status && status !== 'ALL') {
      where.status = status;
    }

    const defects = await (db as any).defect.findMany({
      where,
      include: {
        building: { select: { id: true, name: true } },
        equipment: { select: { id: true, qrCode: true, type: true, location: true } },
      },
      orderBy: { reportedAt: 'desc' },
    });

    const signedMap = await resolveSignedEvidenceUrlMap(
      defects.map((d: any) => d.photoUrl),
      auth.organization.id
    );
    const signedDefects = defects.map((d: any) => ({
      ...d,
      photoUrl: d.photoUrl ? signedMap.get(String(d.photoUrl).trim()) ?? null : null,
    }));

    return NextResponse.json({ defects: signedDefects }, { headers: EVIDENCE_NO_STORE_HEADERS });
  } catch (error: any) {
    console.error('Error fetching defects:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth || !auth.organization) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { buildingId, equipmentId, description, severity, photoUrl } = body;

    if (!buildingId || !description) {
      return NextResponse.json({ error: 'Building ID and description are required' }, { status: 400 });
    }

    const verifiedBuilding = await (db as any).building.findFirst({
      where: { id: buildingId, organizationId: auth.organization.id },
      select: { id: true },
    });
    if (!verifiedBuilding) {
      return NextResponse.json({ error: 'Building not found or access denied' }, { status: 404 });
    }

    if (auth.profile?.role === 'TECHNICIAN') {
      const assigned = await (db as any).technicianBuildingAssignment
        .findFirst({ where: { technicianId: auth.user.id, buildingId: verifiedBuilding.id } })
        .catch(() => null);
      if (!assigned) {
        return NextResponse.json({ error: 'Forbidden: Building not assigned to your account' }, { status: 403 });
      }
    }

    let verifiedEquipmentId: string | null = null;
    if (equipmentId) {
      const verifiedEq = await (db as any).equipment.findFirst({
        where: { id: equipmentId, buildingId: verifiedBuilding.id, organizationId: auth.organization.id },
        select: { id: true },
      });
      if (!verifiedEq) {
        return NextResponse.json({ error: 'Equipment not found in this building' }, { status: 404 });
      }
      verifiedEquipmentId = verifiedEq.id;
    }

    const defect = await (db as any).defect.create({
      data: {
        organizationId: auth.organization.id,
        buildingId: verifiedBuilding.id,
        equipmentId: verifiedEquipmentId,
        description: String(description).trim(),
        severity: severity || 'MEDIUM',
        status: 'OPEN',
        photoUrl: await ensureR2PhotoUrl({
          photoUrl,
          organizationId: auth.organization.id,
          folder: 'defects',
        }),
      },
    });

    if (verifiedEquipmentId) {
      await (db as any).equipment.updateMany({
        where: { id: verifiedEquipmentId, organizationId: auth.organization.id },
        data: { status: 'DEFECTIVE' },
      });
    }

    return NextResponse.json({ success: true, defect });
  } catch (error: any) {
    console.error('Error reporting defect:', error);
    return NextResponse.json({ error: 'Failed to report defect' }, { status: 500 });
  }
}
