import { NextResponse } from 'next/server';
import {
  checkSuperAdminSession,
  clearSuperAdminSessionCookie,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { clearImpersonationCookie } from '@/lib/superAdminImpersonation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await checkSuperAdminSession(request).catch(() => null);
  if (session && session.ok) {
    await writeAdminAuditLog({
      adminId: session.context.admin.id,
      adminEmail: session.context.admin.username,
      action: 'SUPER_ADMIN_LOGOUT',
      targetType: 'SESSION',
      targetId: session.context.admin.id,
      ipAddress: session.context.ipAddress,
      actionDetails: { username: session.context.admin.username },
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
