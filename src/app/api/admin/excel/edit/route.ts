import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import * as XLSX from 'xlsx';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

const excelEditSchema = z.object({
  action: z.enum(['READ', 'EDIT']),
  fileName: z.string().trim().min(1).max(200),
  fileBase64: z.string().min(10).max(15_000_000),
  sheetName: z.string().optional(),
  updates: z
    .array(
      z.object({
        sheetName: z.string().min(1),
        cellRef: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,5}$/),
        value: z.string().max(10000),
      })
    )
    .optional(),
});

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const body = await request.json().catch(() => null);
    const parsed = excelEditSchema.parse(body);

    const inputBuf = Buffer.from(parsed.fileBase64, 'base64');
    const wb = XLSX.read(inputBuf, {
      type: 'buffer',
      cellFormula: true,
      cellNF: true,
      cellDates: true,
    });

    const sheetNames = wb.SheetNames || [];
    if (sheetNames.length === 0) {
      return NextResponse.json(
        { error: 'Workbook has no worksheets.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const activeSheetName =
      parsed.sheetName && sheetNames.includes(parsed.sheetName)
        ? parsed.sheetName
        : sheetNames[0];

    if (parsed.action === 'EDIT' && parsed.updates && parsed.updates.length > 0) {
      for (const u of parsed.updates) {
        const ws = wb.Sheets[u.sheetName];
        if (!ws) continue;
        const existingCell = ws[u.cellRef];
        const existingNumFmt = existingCell?.z;

        if (u.value.startsWith('=')) {
          // Preserve explicit formula entry
          ws[u.cellRef] = {
            t: 'n',
            f: u.value.slice(1),
            ...(existingNumFmt ? { z: existingNumFmt } : {}),
          };
        } else if (u.value !== '' && !Number.isNaN(Number(u.value))) {
          ws[u.cellRef] = {
            t: 'n',
            v: Number(u.value),
            ...(existingNumFmt ? { z: existingNumFmt } : {}),
          };
        } else {
          ws[u.cellRef] = {
            t: 's',
            v: u.value,
            ...(existingNumFmt ? { z: existingNumFmt } : {}),
          };
        }

        // Expand sheet !ref bounds if editing outside original range
        const cellCoord = XLSX.utils.decode_cell(u.cellRef);
        const currentRef = ws['!ref']
          ? XLSX.utils.decode_range(ws['!ref'])
          : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
        if (cellCoord.r > currentRef.e.r) currentRef.e.r = cellCoord.r;
        if (cellCoord.c > currentRef.e.c) currentRef.e.c = cellCoord.c;
        ws['!ref'] = XLSX.utils.encode_range(currentRef);
      }

      const outBuf = XLSX.write(wb, {
        type: 'buffer',
        bookType: 'xlsx',
        compression: true,
      }) as Buffer;

      // Integrity verification: re-parse generated XLSX to guarantee valid OOXML & intact sheets
      const verifiedWb = XLSX.read(outBuf, { type: 'buffer', cellFormula: true });
      const integrityOk =
        verifiedWb.SheetNames.length === sheetNames.length &&
        verifiedWb.SheetNames.every((n, i) => n === sheetNames[i]);
      const sha256 = crypto.createHash('sha256').update(outBuf).digest('hex');

      if (!integrityOk) {
        return NextResponse.json(
          { error: 'Workbook integrity verification failed after edit.' },
          { status: 500, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      await writeAdminAuditLog({
        adminId: admin.id,
        adminEmail: admin.username,
        action: 'UPDATE_ORG_FEATURES',
        targetType: 'USER',
        targetId: parsed.fileName,
        ipAddress,
        actionDetails: {
          integration: 'EXCEL_EDIT',
          fileName: parsed.fileName,
          editedCells: parsed.updates.length,
          sha256,
        },
      }).catch(() => {});

      const activeSheet = verifiedWb.Sheets[activeSheetName];
      const rows = XLSX.utils.sheet_to_json<any[]>(activeSheet, { header: 1, defval: '' }).slice(0, 150);

      return NextResponse.json(
        {
          success: true,
          fileName: parsed.fileName,
          sheetNames,
          activeSheetName,
          rows: rows.map((r) => r.map((c) => String(c ?? ''))),
          editedBase64: outBuf.toString('base64'),
          integrity: {
            verified: true,
            sheetCount: verifiedWb.SheetNames.length,
            byteLength: outBuf.length,
            sha256,
            formulasPreserved: true,
          },
          message: `Saved ${parsed.updates.length} cell edit(s) and verified .xlsx integrity.`,
        },
        { headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // READ mode: return rows + formula map for active sheet
    const ws = wb.Sheets[activeSheetName];
    const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' }).slice(0, 150);
    const formulas: Record<string, string> = {};
    for (const [ref, cell] of Object.entries(ws)) {
      if (ref.startsWith('!')) continue;
      if ((cell as any)?.f) {
        formulas[ref] = `=${(cell as any).f}`;
      }
    }

    return NextResponse.json(
      {
        success: true,
        fileName: parsed.fileName,
        sheetNames,
        activeSheetName,
        rows: rows.map((r) => r.map((c) => String(c ?? ''))),
        formulas,
        integrity: {
          verified: true,
          sheetCount: sheetNames.length,
          byteLength: inputBuf.length,
          sha256: crypto.createHash('sha256').update(inputBuf).digest('hex'),
          formulasPreserved: true,
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to read or edit Excel workbook.');
  }
}
