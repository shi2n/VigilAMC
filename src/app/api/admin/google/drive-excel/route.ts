import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import * as XLSX from 'xlsx';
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

const driveExcelPatchSchema = z.object({
  accountId: z.string().nullable().optional(),
  fileId: z.string().min(1),
  expectedModifiedTime: z.string().nullable().optional(),
  expectedMd5: z.string().nullable().optional(),
  forceOverwrite: z.boolean().optional().default(false),
  updates: z
    .array(
      z.object({
        sheetName: z.string().min(1),
        cellRef: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,5}$/),
        value: z.string().max(10000),
      })
    )
    .min(1),
});

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const fileId = searchParams.get('fileId');
    const requestedSheet = searchParams.get('sheetName');

    const { accessToken, accountId: resolvedAccountId } = await getValidGoogleAccessToken(
      admin.id,
      accountId
    );

    if (fileId) {
      const [metaRes, binRes] = await Promise.all([
        fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,modifiedTime,md5Checksum,size`,
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
        ),
        fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
        ),
      ]);

      const meta = await metaRes.json().catch(() => null);
      if (!metaRes.ok || !binRes.ok) {
        return NextResponse.json(
          { error: meta?.error?.message || 'Failed to download Excel file from Google Drive.' },
          { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      const buf = Buffer.from(await binRes.arrayBuffer());
      const wb = XLSX.read(buf, { type: 'buffer', cellFormula: true, cellNF: true });
      const sheetNames = wb.SheetNames || [];
      const activeSheetName =
        requestedSheet && sheetNames.includes(requestedSheet) ? requestedSheet : sheetNames[0];
      const ws = wb.Sheets[activeSheetName];
      const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' }).slice(0, 150);

      return NextResponse.json(
        {
          success: true,
          accountId: resolvedAccountId,
          file: {
            id: meta.id,
            name: meta.name,
            modifiedTime: meta.modifiedTime || null,
            md5Checksum: meta.md5Checksum || null,
          },
          sheetNames,
          activeSheetName,
          rows: rows.map((r) => r.map((c) => String(c ?? ''))),
        },
        { headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // List all .xlsx / .xls files in Google Drive
    const params = new URLSearchParams({
      q: "(mimeType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType='application/vnd.ms-excel') and trashed=false",
      fields: 'files(id,name,modifiedTime,md5Checksum,size,webViewLink)',
      orderBy: 'modifiedTime desc',
      pageSize: '25',
    });
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );
    const listJson = await listRes.json().catch(() => null);
    if (!listRes.ok) {
      return NextResponse.json(
        { error: listJson?.error?.message || 'Failed to list Google Drive Excel files.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        accountId: resolvedAccountId,
        files: (listJson?.files || []).map((f: any) => ({
          id: f.id,
          name: f.name,
          modifiedTime: f.modifiedTime || null,
          md5Checksum: f.md5Checksum || null,
          size: f.size ? Number(f.size) : null,
          webViewLink: f.webViewLink || null,
        })),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to read Google Drive Excel files.');
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const body = await request.json().catch(() => null);
    const parsed = driveExcelPatchSchema.parse(body);
    const { accessToken } = await getValidGoogleAccessToken(admin.id, parsed.accountId);

    // 1. Fetch live metadata for external modification conflict detection
    const metaRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(parsed.fileId)}?fields=id,name,modifiedTime,md5Checksum`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );
    const meta = await metaRes.json().catch(() => null);
    if (!metaRes.ok || !meta) {
      return NextResponse.json(
        { error: meta?.error?.message || 'Could not verify Drive file version.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const modifiedChanged =
      parsed.expectedModifiedTime && meta.modifiedTime && meta.modifiedTime !== parsed.expectedModifiedTime;
    const md5Changed =
      parsed.expectedMd5 && meta.md5Checksum && meta.md5Checksum !== parsed.expectedMd5;

    if (!parsed.forceOverwrite && (modifiedChanged || md5Changed)) {
      return NextResponse.json(
        {
          error:
            'This Excel file on Google Drive was modified externally since you opened it. Reload to avoid overwriting external edits.',
          code: 'EXTERNAL_MODIFICATION_CONFLICT',
          currentModifiedTime: meta.modifiedTime,
          currentMd5: meta.md5Checksum,
        },
        { status: 409, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // 2. Download current binary, apply cell edits preserving formulas/sheets, and verify integrity
    const binRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(parsed.fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );
    if (!binRes.ok) {
      return NextResponse.json(
        { error: 'Failed to download current Excel file before update.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const origBuf = Buffer.from(await binRes.arrayBuffer());
    const wb = XLSX.read(origBuf, { type: 'buffer', cellFormula: true, cellNF: true });
    for (const u of parsed.updates) {
      const ws = wb.Sheets[u.sheetName];
      if (!ws) continue;
      const existingNumFmt = ws[u.cellRef]?.z;
      if (u.value.startsWith('=')) {
        ws[u.cellRef] = { t: 'n', f: u.value.slice(1), ...(existingNumFmt ? { z: existingNumFmt } : {}) };
      } else if (u.value !== '' && !Number.isNaN(Number(u.value))) {
        ws[u.cellRef] = { t: 'n', v: Number(u.value), ...(existingNumFmt ? { z: existingNumFmt } : {}) };
      } else {
        ws[u.cellRef] = { t: 's', v: u.value, ...(existingNumFmt ? { z: existingNumFmt } : {}) };
      }
    }

    const outBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer;

    // Integrity verification
    const verifyWb = XLSX.read(outBuf, { type: 'buffer', cellFormula: true });
    if (verifyWb.SheetNames.length !== wb.SheetNames.length) {
      return NextResponse.json(
        { error: 'Integrity check failed before uploading to Google Drive.' },
        { status: 500, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    const sha256 = crypto.createHash('sha256').update(outBuf).digest('hex');

    // 3. Upload edited workbook directly to the ORIGINAL Google Drive fileId
    const uploadRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(parsed.fileId)}?uploadType=media&fields=id,name,modifiedTime,md5Checksum`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
        body: new Uint8Array(outBuf),
      }
    );
    const uploaded = await uploadRes.json().catch(() => null);
    if (!uploadRes.ok) {
      return NextResponse.json(
        { error: uploaded?.error?.message || 'Failed to upload edited workbook to Google Drive.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'UPDATE_ORG_FEATURES',
      targetType: 'USER',
      targetId: parsed.fileId,
      ipAddress,
      actionDetails: {
        integration: 'GOOGLE_DRIVE_EXCEL_UPLOAD',
        fileName: meta.name,
        editedCells: parsed.updates.length,
        sha256,
      },
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        fileId: uploaded.id,
        modifiedTime: uploaded.modifiedTime,
        md5Checksum: uploaded.md5Checksum,
        sha256,
        message: `Uploaded verified edits directly to "${meta.name}" on Google Drive.`,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to save Excel edits to Google Drive.');
  }
}
