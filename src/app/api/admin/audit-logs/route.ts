import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { auditLogQuerySchema } from '@/lib/superAdminValidation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const { searchParams } = new URL(request.url);
    const parsed = auditLogQuerySchema.parse({
      action: (searchParams.get('action') || 'ALL').toUpperCase(),
      limit: searchParams.get('limit') || 50,
      offset: searchParams.get('offset') || 0,
    });

    const where: Record<string, any> = {};
    if (parsed.action && parsed.action !== 'ALL') {
      where.action = parsed.action;
    }

    const [logs, total, syncItems] = await Promise.all([
      (db as any).adminAuditLog.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        take: parsed.limit,
        skip: parsed.offset,
      }),
      (db as any).adminAuditLog.count({ where }),
      (db as any).syncQueue.findMany({
        where: { status: { in: ['FAILED', 'PENDING'] } },
        include: {
          technician: {
            select: {
              id: true,
              fullName: true,
              email: true,
              organization: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
    ]);

    const formattedSyncItems = syncItems.map((item: any) => ({
      id: item.id,
      actionType: item.actionType,
      status: item.status,
      errorMessage: item.errorMessage || null,
      technicianName: item.technician?.fullName || item.technician?.email || 'Technician',
      organizationName: item.technician?.organization?.name || 'Agency',
      createdAt: item.createdAt,
      syncedAt: item.syncedAt,
    }));

    return NextResponse.json(
      {
        success: true,
        logs,
        total,
        syncItems: formattedSyncItems,
        limit: parsed.limit,
        offset: parsed.offset,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to fetch audit logs.');
  }
}
