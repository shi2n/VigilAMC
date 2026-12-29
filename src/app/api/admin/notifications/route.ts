import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const logs = await (db as any).adminAuditLog.findMany({
      where: { action: 'SUPER_ADMIN_PUSH_EVENT' },
      orderBy: { timestamp: 'desc' },
      take: 60,
    });

    const notifications = logs.map((log: any) => {
      const d = (log.actionDetails || {}) as Record<string, any>;
      return {
        id: log.id,
        eventType: d.eventType || 'SYSTEM',
        title: d.title || 'VigilAMC Admin',
        body: d.body || '',
        route: d.route || 'overview',
        entityId: d.entityId || null,
        read: Boolean(d.read),
        createdAt: log.timestamp,
      };
    });

    const unreadCount = notifications.filter((n: any) => !n.read).length;

    return NextResponse.json(
      {
        success: true,
        notifications,
        unreadCount,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load notification history.');
  }
}
