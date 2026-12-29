import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { isEmailConfigured } from '@/lib/email';
import { isApnsConfigured } from '@/lib/apns';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const dbStart = Date.now();
    let dbConnected = false;
    let dbLatencyMs: number | null = null;
    try {
      await db.$queryRaw`SELECT 1`;
      dbConnected = true;
      dbLatencyMs = Date.now() - dbStart;
    } catch {
      dbConnected = false;
    }

    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [syncFailedCount, syncPendingCount, syncTotal24h, syncSynced24h, failedPushCount] =
      await Promise.all([
        (db as any).syncQueue.count({ where: { status: 'FAILED' } }).catch(() => 0),
        (db as any).syncQueue.count({ where: { status: 'PENDING' } }).catch(() => 0),
        (db as any).syncQueue
          .count({ where: { createdAt: { gte: twentyFourHoursAgo } } })
          .catch(() => 0),
        (db as any).syncQueue
          .count({ where: { createdAt: { gte: twentyFourHoursAgo }, status: 'SYNCED' } })
          .catch(() => 0),
        (db as any).notification
          .count({ where: { pushSent: false, createdAt: { gte: twentyFourHoursAgo } } })
          .catch(() => 0),
      ]);

    const razorpayConfigured = Boolean(
      (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID) &&
        process.env.RAZORPAY_KEY_SECRET
    );
    const razorpayWebhookConfigured = Boolean(process.env.RAZORPAY_WEBHOOK_SECRET);

    return NextResponse.json(
      {
        success: true,
        checkedAt: new Date().toISOString(),
        environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
        region: process.env.VERCEL_REGION || 'local',
        services: {
          api: { status: 'HEALTHY', detail: 'Next.js App Router responding' },
          database: {
            status: dbConnected ? 'HEALTHY' : 'DEGRADED',
            latencyMs: dbLatencyMs,
            detail: dbConnected ? `PostgreSQL connected (${dbLatencyMs}ms)` : 'Database unreachable',
          },
          razorpay: {
            status: razorpayConfigured && razorpayWebhookConfigured ? 'HEALTHY' : 'NOT_CONFIGURED',
            detail: razorpayConfigured
              ? razorpayWebhookConfigured
                ? 'API + Webhook secret configured'
                : 'API configured; webhook secret missing'
              : 'Razorpay server keys not configured',
          },
          email: {
            status: isEmailConfigured() ? 'HEALTHY' : 'NOT_CONFIGURED',
            detail: isEmailConfigured() ? 'Resend mailer configured' : 'Resend API key missing',
          },
          pushApns: {
            status: isApnsConfigured() ? 'HEALTHY' : 'NOT_CONFIGURED',
            detail: isApnsConfigured() ? 'APNs HTTP/2 token auth configured' : 'APNs credentials not configured',
          },
        },
        queues: {
          syncTotal24h,
          syncSynced24h,
          syncFailedCount,
          syncPendingCount,
          unsentPush24h: failedPushCount,
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to check system health.');
  }
}
