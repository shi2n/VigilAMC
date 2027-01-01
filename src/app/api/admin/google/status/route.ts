import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  ensureGoogleWorkspaceTables,
  getGoogleOAuthConfig,
  listAccessibleGoogleAccounts,
} from '@/lib/googleWorkspace';
import { getAdminRoleAndPermissions } from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const cfg = getGoogleOAuthConfig();
    const [accounts, rolePerm, syncRows] = await Promise.all([
      listAccessibleGoogleAccounts(admin.id),
      getAdminRoleAndPermissions(admin.id),
      (db as any).$queryRawUnsafe(
        `SELECT id, spreadsheet_id, spreadsheet_name, sheet_tab, sync_direction, row_count, last_synced_at
         FROM public.admin_google_sheet_syncs
         WHERE credential_id = $1
         ORDER BY last_synced_at DESC
         LIMIT 15`,
        admin.id
      ),
    ]);

    const primary = accounts[0] || null;

    return NextResponse.json(
      {
        success: true,
        oauthConfigured: cfg.configured,
        redirectUri: cfg.redirectUri,
        canConnectCentralBusiness: rolePerm.roleType === 'FOUNDER' || rolePerm.permissions.canManageTeam,
        connected: accounts.length > 0,
        accounts,
        connection: primary
          ? {
              googleEmail: primary.googleEmail,
              googleName: primary.googleName,
              scopes: primary.scopes,
              connectedAt: primary.connectedAt,
            }
          : null,
        recentSheetSyncs: (syncRows || []).map((s: any) => ({
          id: s.id,
          spreadsheetId: s.spreadsheet_id,
          spreadsheetName: s.spreadsheet_name,
          sheetTab: s.sheet_tab,
          syncDirection: s.sync_direction,
          rowCount: Number(s.row_count || 0),
          lastSyncedAt: s.last_synced_at,
        })),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to check Google Workspace status.');
  }
}
