import { NextResponse } from 'next/server';
import {
  checkSuperAdminSession,
  clearSuperAdminSessionCookie,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { clearImpersonationCookie } from '@/lib/superAdminImpersonation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import { revokeTrustedDeviceSession } from '@/lib/superAdminDeviceSessions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const refreshToken = typeof body?.refreshToken === 'string' ? body.refreshToken : undefined;
  const deviceSessionId = typeof body?.deviceSessionId === 'string' ? body.deviceSessionId : undefined;

  const session = await checkSuperAdminSession(request).catch(() => null);
  if (session && session.ok) {
    if (refreshToken || deviceSessionId) {
      await revokeTrustedDeviceSession({
        credentialId: session.context.admin.id,
        sessionId: deviceSessionId,
        refreshToken,
        reason: 'USER_LOGOUT',
      }).catch(() => {});
    }

    await writeAdminAuditLog({
      adminId: session.context.admin.id,
      adminEmail: session.context.admin.username,
      action: 'SUPER_ADMIN_LOGOUT',
      targetType: 'SESSION',
      targetId: deviceSessionId || session.context.admin.id,
      ipAddress: session.context.ipAddress,
      actionDetails: {
        username: session.context.admin.username,
        revokedTrustedDevice: Boolean(refreshToken || deviceSessionId),
      },
    }).catch(() => {});
  } else if (refreshToken) {
    // Even if the short-lived access token already expired, still revoke the refresh token!
    await revokeTrustedDeviceSession({
      credentialId: '',
      refreshToken,
      reason: 'USER_LOGOUT',
    }).catch(() => {});
  }

  const response = NextResponse.json(
    { success: true, message: 'Signed out.' },
    { headers: SUPER_ADMIN_NO_STORE_HEADERS }
  );
  clearSuperAdminSessionCookie(response);
  clearImpersonationCookie(response);
  return response;
}
