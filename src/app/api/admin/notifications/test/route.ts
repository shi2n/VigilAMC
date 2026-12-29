import { NextResponse } from 'next/server';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  isSuperAdminApnsConfigured,
  sendSuperAdminPushEvent,
} from '@/lib/superAdminPush';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    await requireSuperAdmin(request);
    const body = await request.json().catch(() => ({}));
    const explicitToken =
      typeof body?.apnsToken === 'string' && body.apnsToken.trim().length >= 32
        ? body.apnsToken.trim()
        : undefined;

    const apnsConfigured = isSuperAdminApnsConfigured();

    const result = await sendSuperAdminPushEvent(
      {
        eventType: 'NEW_AGENCY_REGISTRATION',
        title: '🎉 VigilAMC Admin Push Verified',
        body: 'Real-time APNs notifications are active on your iPhone 14 Pro.',
        route: 'overview',
      },
      explicitToken
    );

    if (!apnsConfigured) {
      return NextResponse.json(
        {
          success: true,
          delivered: false,
          apnsConfigured: false,
          message:
            'Recorded in notification history, but APNS_KEY_ID / APNS_TEAM_ID / APNS_PRIVATE_KEY are not yet configured on the server.',
        },
        { headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        delivered: result.deliveredCount > 0,
        apnsConfigured: true,
        message:
          result.deliveredCount > 0
            ? `Test push delivered to ${result.deliveredCount} registered Super Admin device(s).`
            : `Push not delivered (${result.reason || 'check device token & APNs environment'}).`,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to send test push.');
  }
}
