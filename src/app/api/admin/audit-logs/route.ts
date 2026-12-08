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

    const [logs, total] = await Promise.all([
      (db as any).adminAuditLog.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        take: parsed.limit,
        skip: parsed.offset,
      }),
      (db as any).adminAuditLog.count({ where }),
    ]);

    return NextResponse.json(
      {
        success: true,
        logs,
        total,
        limit: parsed.limit,
        offset: parsed.offset,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to fetch audit logs.');
  }
}
