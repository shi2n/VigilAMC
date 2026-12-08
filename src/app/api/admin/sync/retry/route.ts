import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);

    const failedItems = await (db as any).syncQueue.findMany({
      where: { status: 'FAILED' },
      select: { id: true, actionType: true },
    });

    if (failedItems.length === 0) {
      return NextResponse.json(
        {
          success: true,
          retriedCount: 0,
          message: 'No failed sync jobs to retry.',
        },
        { headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const result = await (db as any).syncQueue.updateMany({
      where: { status: 'FAILED' },
      data: {
        status: 'PENDING',
        errorMessage: null,
      },
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'RETRY_FAILED_SYNCS',
      targetType: 'SYNC_QUEUE',
      targetId: 'BATCH',
      ipAddress,
      actionDetails: {
        retriedCount: result.count,
        sampleIds: failedItems.slice(0, 10).map((f: any) => f.id),
      },
    });

    return NextResponse.json(
      {
        success: true,
        retriedCount: result.count,
        message: `Queued ${result.count} failed sync job${result.count === 1 ? '' : 's'} for retry.`,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to retry sync jobs.');
  }
}
