import { NextResponse } from 'next/server';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  listTrustedDeviceSessions,
  revokeTrustedDeviceSession,
} from '@/lib/superAdminDeviceSessions';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    const sessions = await listTrustedDeviceSessions(admin.id);
    return NextResponse.json(
      { success: true, sessions },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to list trusted devices.');
  }
}

export async function DELETE(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('sessionId') || undefined;
    const revokeAll = searchParams.get('all') === 'true';

    await revokeTrustedDeviceSession({
      credentialId: admin.id,
      sessionId,
      revokeAll,
      reason: revokeAll ? 'REVOKED_ALL_BY_ADMIN' : 'REVOKED_BY_ADMIN',
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'SUPER_ADMIN_LOGOUT',
      targetType: 'SESSION',
      targetId: sessionId || 'ALL_DEVICES',
      ipAddress,
      actionDetails: { revokeAll, sessionId: sessionId || null },
    });

    return NextResponse.json(
      {
        success: true,
        message: revokeAll
          ? 'Signed out all trusted devices.'
          : 'Trusted device session revoked.',
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to revoke session.');
  }
}
