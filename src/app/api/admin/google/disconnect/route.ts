import { NextResponse } from 'next/server';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { disconnectGoogleWorkspace } from '@/lib/googleWorkspace';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const body = await request.json().catch(() => ({}));
    const accountId = typeof body?.accountId === 'string' ? body.accountId : null;

    await disconnectGoogleWorkspace(admin.id, accountId);

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'UPDATE_ORG_FEATURES',
      targetType: 'USER',
      targetId: accountId || admin.id,
      ipAddress,
      actionDetails: { integration: 'GOOGLE_WORKSPACE_DISCONNECT', accountId },
    }).catch(() => {});

    return NextResponse.json(
      { success: true, message: 'Google account disconnected.' },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    if (error?.message?.startsWith('FORBIDDEN')) {
      return NextResponse.json(
        { error: error.message, code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    return handleSuperAdminError(error, 'Failed to disconnect Google Workspace.');
  }
}
