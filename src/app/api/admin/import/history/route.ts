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
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status });
    }

    const organizationId = auth.organization.id;

    const logs = await (db as any).activityLog.findMany({
      where: {
        organizationId,
        action: 'IMPORT_BATCH',
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const history = logs.map((log: any) => {
      let parsedDetails: any = {};
      try {
        parsedDetails = JSON.parse(log.details || '{}');
      } catch (e) {
        parsedDetails = { raw: log.details };
      }

      return {
        id: log.id,
        userEmail: log.userEmail,
        createdAt: log.createdAt,
        entityType: log.entityType,
        ...parsedDetails,
      };
    });

    return NextResponse.json({ success: true, history });
  } catch (error: any) {
    console.error('Error fetching import history:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
