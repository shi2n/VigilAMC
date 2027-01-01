import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  ensureGoogleWorkspaceTables,
  getValidGoogleAccessToken,
} from '@/lib/googleWorkspace';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

const sheetPatchSchema = z.object({
  accountId: z.string().nullable().optional(),
  action: z.enum(['UPDATE_CELLS', 'APPEND_ROW', 'DELETE_ROW']),
  sheetTitle: z.string().trim().min(1).max(120),
  sheetId: z.number().int().optional(),
  expectedModifiedTime: z.string().nullable().optional(),
  forceOverwrite: z.boolean().optional().default(false),
  updates: z
    .array(
      z.object({
        a1Cell: z.string().trim().min(2).max(20), // e.g. "B3"
        value: z.string().max(10000),
      })
    )
    .optional(),
  rowValues: z.array(z.string().max(10000)).optional(),
  deleteRowIndex: z.number().int().min(1).optional(), // 0-indexed row to delete (must be >= 1 to protect header)
});

async function fetchDriveModifiedTime(fileId: string, accessToken: string): Promise<{
  modifiedTime: string | null;
  version: string | null;
}> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=modifiedTime,version`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
  );
  const json = await res.json().catch(() => null);
  return {
    modifiedTime: json?.modifiedTime ? String(json.modifiedTime) : null,
    version: json?.version ? String(json.version) : null,
  };
}

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const spreadsheetId = context.params.id;
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const requestedTab = searchParams.get('tab');

    const { accessToken, accountId: resolvedAccountId } = await getValidGoogleAccessToken(
      admin.id,
      accountId
    );

    const [metaRes, driveMeta] = await Promise.all([
      fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,sheets.properties`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      ),
      fetchDriveModifiedTime(spreadsheetId, accessToken),
    ]);

    const metaJson = await metaRes.json().catch(() => null);
    if (!metaRes.ok || !metaJson) {
      return NextResponse.json(
        { error: metaJson?.error?.message || 'Unable to load spreadsheet metadata.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const tabs = (metaJson.sheets || []).map((s: any) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title || 'Sheet1'),
      rowCount: Number(s.properties?.gridProperties?.rowCount ?? 0),
      columnCount: Number(s.properties?.gridProperties?.columnCount ?? 0),
    }));

    const activeTab =
      (requestedTab && tabs.find((t: any) => t.title === requestedTab)) || tabs[0];
    const safeRange = `'${String(activeTab?.title || 'Sheet1').replace(/'/g, "''")}'!A1:Z200`;

    const [formattedRes, formulaRes] = await Promise.all([
      fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}?valueRenderOption=FORMATTED_VALUE`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      ),
      fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}?valueRenderOption=FORMULA`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      ),
    ]);

    const formattedJson = await formattedRes.json().catch(() => ({ values: [] }));
    const formulaJson = await formulaRes.json().catch(() => ({ values: [] }));

    return NextResponse.json(
      {
        success: true,
        accountId: resolvedAccountId,
        spreadsheetId,
        title: String(metaJson.properties?.title || 'Untitled Spreadsheet'),
        modifiedTime: driveMeta.modifiedTime,
        version: driveMeta.version,
        tabs,
        activeTab: activeTab?.title || 'Sheet1',
        activeSheetId: activeTab?.sheetId ?? 0,
        rows: Array.isArray(formattedJson?.values) ? formattedJson.values : [],
        formulas: Array.isArray(formulaJson?.values) ? formulaJson.values : [],
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to read Google Spreadsheet.');
  }
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const spreadsheetId = context.params.id;
    const body = await request.json().catch(() => null);
    const parsed = sheetPatchSchema.parse(body);

    const { accessToken } = await getValidGoogleAccessToken(admin.id, parsed.accountId);

    // 1. External Modification Conflict Detection
    const liveMeta = await fetchDriveModifiedTime(spreadsheetId, accessToken);
    if (
      !parsed.forceOverwrite &&
      parsed.expectedModifiedTime &&
      liveMeta.modifiedTime &&
      liveMeta.modifiedTime !== parsed.expectedModifiedTime
    ) {
      return NextResponse.json(
        {
          error:
            'This Google Sheet was modified externally since you loaded it. Reload to review latest changes or confirm overwrite.',
          code: 'EXTERNAL_MODIFICATION_CONFLICT',
          expectedModifiedTime: parsed.expectedModifiedTime,
          currentModifiedTime: liveMeta.modifiedTime,
        },
        { status: 409, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const escapedTab = `'${parsed.sheetTitle.replace(/'/g, "''")}'`;

    if (parsed.action === 'UPDATE_CELLS') {
      if (!parsed.updates || parsed.updates.length === 0) {
        return NextResponse.json(
          { error: 'At least one cell update is required.' },
          { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      const batchRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: parsed.updates.map((u) => ({
              range: `${escapedTab}!${u.a1Cell}`,
              values: [[u.value]],
            })),
          }),
        }
      );
      const batchJson = await batchRes.json().catch(() => null);
      if (!batchRes.ok) {
        return NextResponse.json(
          { error: batchJson?.error?.message || 'Failed to update Google Sheet cells.' },
          { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
    } else if (parsed.action === 'APPEND_ROW') {
      if (!parsed.rowValues || parsed.rowValues.length === 0) {
        return NextResponse.json(
          { error: 'rowValues is required to append a row.' },
          { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      const appendRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ values: [parsed.rowValues] }),
        }
      );
      const appendJson = await appendRes.json().catch(() => null);
      if (!appendRes.ok) {
        return NextResponse.json(
          { error: appendJson?.error?.message || 'Failed to append row.' },
          { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
    } else if (parsed.action === 'DELETE_ROW') {
      if (parsed.sheetId === undefined || parsed.deleteRowIndex === undefined) {
        return NextResponse.json(
          { error: 'sheetId and deleteRowIndex are required to delete a row.' },
          { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      const delRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: [
              {
                deleteDimension: {
                  range: {
                    sheetId: parsed.sheetId,
                    dimension: 'ROWS',
                    startIndex: parsed.deleteRowIndex,
                    endIndex: parsed.deleteRowIndex + 1,
                  },
                },
              },
            ],
          }),
        }
      );
      const delJson = await delRes.json().catch(() => null);
      if (!delRes.ok) {
        return NextResponse.json(
          { error: delJson?.error?.message || 'Failed to delete row.' },
          { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
    }

    const updatedMeta = await fetchDriveModifiedTime(spreadsheetId, accessToken);

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'UPDATE_ORG_FEATURES',
      targetType: 'USER',
      targetId: spreadsheetId,
      ipAddress,
      actionDetails: {
        integration: 'GOOGLE_SHEETS_WRITE',
        sheetAction: parsed.action,
        sheetTitle: parsed.sheetTitle,
        updatedCells: parsed.updates?.length ?? 0,
      },
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        modifiedTime: updatedMeta.modifiedTime,
        version: updatedMeta.version,
        message: 'Saved directly to the original Google Sheet.',
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to modify Google Sheet.');
  }
}
