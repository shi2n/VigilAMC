import { NextResponse } from 'next/server';
import {
  extractClientIp,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import {
  clearImpersonationCookie,
  resolveVerifiedImpersonation,
} from '@/lib/superAdminImpersonation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const active = await resolveVerifiedImpersonation(request).catch(() => null);
    if (active) {
      await writeAdminAuditLog({
        adminId: active.adminId,
        adminEmail: active.adminUsername,
        action: 'IMPERSONATE_USER_STOP',
        targetType: 'USER',
        targetId: active.targetUserId,
        ipAddress: extractClientIp(request),
        actionDetails: {
          targetEmail: active.targetEmail,
          organizationId: active.targetOrganizationId,
        },
      }).catch(() => {});
    }

    const response = NextResponse.json(
      {
        success: true,
        redirectTo: '/super-admin',
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
    clearImpersonationCookie(response);
    return response;
  } catch (error: any) {
    const response = NextResponse.json(
      {
        success: false,
        error: error?.message || 'Failed to exit support access session.',
      },
      { status: 500, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
    clearImpersonationCookie(response);
    return response;
  }
}
