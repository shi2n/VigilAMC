import { NextResponse } from 'next/server';
import {
  checkSuperAdminSession,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const check = await checkSuperAdminSession(request);
    if (!check.ok) {
      return NextResponse.json(
        { error: 'Unauthorized', code: check.reason },
        { status: check.reason === 'SUSPENDED' ? 403 : 401, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        admin: check.context.admin,
        expiresAt: new Date(check.tokenPayload.exp * 1000).toISOString(),
        issuedAt: new Date(check.tokenPayload.iat * 1000).toISOString(),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to verify session.');
  }
}
