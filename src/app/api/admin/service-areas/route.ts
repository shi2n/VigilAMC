import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { toDbDate } from '@/lib/dates';
import {
  STATES_REQUIRING_LICENCE,
  checkServiceAreaRemovalImpact,
  validateServiceAreas,
} from '@/lib/jurisdiction/service-areas';
import { SupportedStateCodeSchema } from '@/lib/jurisdiction/types';

export const dynamic = 'force-dynamic';

const StateLicenceInputSchema = z.object({
  stateCode: SupportedStateCodeSchema,
  licenseNumber: z
    .string()
    .trim()
    .max(120)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
  expiryDate: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
  issuingAuthority: z
    .string()
    .trim()
    .max(200)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
});

const PutServiceAreasBodySchema = z.object({
  serviceAreas: z.array(z.unknown()),
  stateLicences: z.array(StateLicenceInputSchema).optional(),
  forceRemoveWithBuildings: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '';
      const status = msg.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json(
        { error: status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status }
      );
    }

    const orgId = auth.organization.id;
    const [serviceAreas, buildings, credentials] = await Promise.all([
      (db as any).agencyServiceArea.findMany({
        where: { organizationId: orgId },
        orderBy: [{ isHq: 'desc' }, { stateCode: 'asc' }, { cityName: 'asc' }],
      }),
      (db as any).building.findMany({
        where: { organizationId: orgId },
        select: { stateCode: true, city: true },
      }),
      (db as any).agencyCredential.findMany({
        where: {
          organizationId: orgId,
          stateCode: { in: [...STATES_REQUIRING_LICENCE] },
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    const buildingCounts: Record<string, number> = {};
    for (const b of buildings) {
      if (!b.stateCode || !b.city) continue;
      const key = `${String(b.stateCode).trim().toUpperCase()}::${String(b.city).trim().toLowerCase()}`;
      buildingCounts[key] = (buildingCounts[key] || 0) + 1;
    }

    return NextResponse.json({
      serviceAreas,
      buildingCounts,
      stateLicences: credentials.map((c: any) => ({
        id: c.id,
        stateCode: c.stateCode,
        licenseNumber: c.licenseNumber ?? '',
        expiryDate: c.expiryDate ? new Date(c.expiryDate).toISOString() : null,
        issuingAuthority: c.issuingAuthority ?? '',
        verificationStatus: c.verificationStatus,
      })),
    });
  } catch (error) {
    console.error('GET /api/admin/service-areas error:', error);
    return NextResponse.json(
      { error: 'Failed to load service areas' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '';
      const status = msg.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json(
        { error: status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status }
      );
    }

    const role = auth.profile?.role;
    if (role !== 'ORG_ADMIN' && role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Forbidden: ORG_ADMIN access required' },
        { status: 403 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsedBody = PutServiceAreasBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: 'Invalid request payload for service areas' },
        { status: 400 }
      );
    }

    const validation = validateServiceAreas(parsedBody.data.serviceAreas);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const orgId = auth.organization.id;
    const [existingAreas, buildings] = await Promise.all([
      (db as any).agencyServiceArea.findMany({
        where: { organizationId: orgId },
      }),
      (db as any).building.findMany({
        where: { organizationId: orgId },
        select: { stateCode: true, city: true },
      }),
    ]);

    const conflicts = checkServiceAreaRemovalImpact(
      existingAreas,
      validation.data.areas,
      buildings
    );
    if (conflicts.length > 0 && !parsedBody.data.forceRemoveWithBuildings) {
      return NextResponse.json(
        {
          error: conflicts[0].message,
          conflicts,
        },
        { status: 409 }
      );
    }

    const { areas, hq, hqStateName } = validation.data;
    const licences = parsedBody.data.stateLicences ?? [];

    const result = await (db as any).$transaction(async (tx: any) => {
      await tx.agencyServiceArea.deleteMany({
        where: { organizationId: orgId },
      });

      await tx.agencyServiceArea.createMany({
        data: areas.map((a) => ({
          organizationId: orgId,
          stateCode: a.stateCode,
          cityName: a.cityName,
          isHq: a.isHq,
        })),
      });

      const updatedOrg = await tx.organization.update({
        where: { id: orgId },
        data: {
          city: hq.cityName,
          state: hqStateName,
        },
      });

      // Upsert per-state AgencyCredential rows for MH / CH / UP
      for (const lic of licences) {
        if (!STATES_REQUIRING_LICENCE.includes(lic.stateCode)) continue;
        const cleanLic = lic.licenseNumber ? lic.licenseNumber.trim() : null;
        const parsedExpiry = lic.expiryDate ? toDbDate(lic.expiryDate) : null;
        const cleanAuth = lic.issuingAuthority ? lic.issuingAuthority.trim() : null;

        const existingCred = await tx.agencyCredential.findFirst({
          where: { organizationId: orgId, stateCode: lic.stateCode },
        });

        if (existingCred) {
          await tx.agencyCredential.update({
            where: { id: existingCred.id },
            data: {
              licenseNumber: cleanLic,
              expiryDate: parsedExpiry,
              issuingAuthority: cleanAuth,
              verificationStatus: cleanLic ? 'PENDING_VERIFICATION' : 'NOT_PROVIDED',
            },
          });
        } else if (cleanLic) {
          await tx.agencyCredential.create({
            data: {
              organizationId: orgId,
              legalName: auth.organization.name || 'Agency',
              stateCode: lic.stateCode,
              licenseNumber: cleanLic,
              expiryDate: parsedExpiry,
              issuingAuthority: cleanAuth,
              verificationStatus: 'PENDING_VERIFICATION',
            },
          });
        }
      }

      const freshAreas = await tx.agencyServiceArea.findMany({
        where: { organizationId: orgId },
        orderBy: [{ isHq: 'desc' }, { stateCode: 'asc' }, { cityName: 'asc' }],
      });

      return { updatedOrg, freshAreas };
    });

    return NextResponse.json({
      success: true,
      serviceAreas: result.freshAreas,
      hq: { city: hq.cityName, state: hqStateName, stateCode: hq.stateCode },
    });
  } catch (error) {
    console.error('PUT /api/admin/service-areas error:', error);
    return NextResponse.json(
      { error: 'Failed to save service areas' },
      { status: 500 }
    );
  }
}
