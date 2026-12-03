import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const clients = await (db as any).client.findMany({
      where: {
        organizationId: auth.organization.id,
      },
      include: {
        buildings: {
          include: {
            equipments: {
              select: { id: true, status: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const enriched = clients.map((c: any) => {
      const totalEquipments = c.buildings.reduce((sum: number, b: any) => sum + b.equipments.length, 0);
      return {
        id: c.id,
        name: c.name,
        contactPerson: c.contactPerson,
        phone: c.phone,
        email: c.email,
        buildingCount: c.buildings.length,
        totalEquipments,
        buildings: c.buildings.map((b: any) => ({
          id: b.id,
          name: b.name,
          address: b.address,
          equipmentCount: b.equipments.length,
        })),
        createdAt: c.createdAt,
      };
    });

    return NextResponse.json({ clients: enriched });
  } catch (error: any) {
    console.error('Error fetching clients:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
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
    const { name, contactPerson, phone, email } = body;

    if (!name || !phone) {
      return NextResponse.json({ error: 'Client name and phone are required' }, { status: 400 });
    }

    const client = await (db as any).client.create({
      data: {
        organizationId: auth.organization.id,
        name: name.trim(),
        contactPerson: (contactPerson || 'Facility Manager').trim(),
        phone: phone.trim(),
        email: email ? email.trim() : null,
      },
    });

    return NextResponse.json({ success: true, client });
  } catch (error: any) {
    console.error('Error creating client:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
