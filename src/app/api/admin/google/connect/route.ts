import { NextResponse } from 'next/server';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  buildGoogleOAuthUrl,
  getGoogleOAuthConfig,
  type GoogleAccountScope,
} from '@/lib/googleWorkspace';
import { getAdminRoleAndPermissions } from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    const cfg = getGoogleOAuthConfig();

    if (!cfg.configured) {
      return NextResponse.json(
        {
          error:
            'Google Workspace OAuth is not yet configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel environment variables.',
          code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
          redirectUri: cfg.redirectUri,
        },
        { status: 503, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const { searchParams } = new URL(request.url);
    const returnScheme = searchParams.get('returnScheme') || 'vigilamcadmin://google-oauth';
    const requestedScope = (searchParams.get('scope') || 'PERSONAL').toUpperCase();
    const accountScope: GoogleAccountScope =
      requestedScope === 'CENTRAL_BUSINESS' ? 'CENTRAL_BUSINESS' : 'PERSONAL';

    if (accountScope === 'CENTRAL_BUSINESS') {
      const rolePerm = await getAdminRoleAndPermissions(admin.id);
      if (rolePerm.roleType !== 'FOUNDER' && !rolePerm.permissions.canManageTeam) {
        return NextResponse.json(
          { error: 'Only Founders can connect a Central Business Google Workspace account.', code: 'FORBIDDEN' },
          { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
    }

    const authUrl = buildGoogleOAuthUrl(admin.id, accountScope, returnScheme);

    return NextResponse.json(
      {
        success: true,
        authUrl,
        accountScope,
        redirectUri: cfg.redirectUri,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to initiate Google OAuth.');
  }
}
