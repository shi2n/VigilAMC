import { NextResponse } from 'next/server';
import { z } from 'zod';
import * as XLSX from 'xlsx';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  ensureSalesCrmTables,
  newCrmId,
  normalizeEmail,
  normalizePhone,
} from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

const excelImportSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  fileBase64: z.string().min(10).max(15_000_000),
  sheetName: z.string().optional(),
  dryRun: z.boolean().optional().default(false),
  assignToId: z.string().optional(),
  defaultSource: z.string().trim().max(60).optional().default('EXCEL_IMPORT'),
});

export async function POST(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => null);
    const parsed = excelImportSchema.parse(body);

    const buffer = Buffer.from(parsed.fileBase64, 'base64');
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sheetNames = workbook.SheetNames || [];
    if (sheetNames.length === 0) {
      return NextResponse.json(
        { error: 'The Excel workbook contains no sheets.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const activeSheetName =
      parsed.sheetName && sheetNames.includes(parsed.sheetName)
        ? parsed.sheetName
        : sheetNames[0];
    const sheet = workbook.Sheets[activeSheetName];
    const matrix: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

    if (matrix.length < 2) {
      return NextResponse.json(
        { error: 'Worksheet must include a header row and at least one lead row.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const headers = matrix[0].map((h) => String(h || '').trim());
    const headersLower = headers.map((h) => h.toLowerCase());
    const findCol = (aliases: string[]) =>
      headersLower.findIndex((h) => aliases.some((a) => h.includes(a)));

    const cCompany = Math.max(0, findCol(['company', 'agency', 'business', 'organization', 'name']));
    const cContact = findCol(['contact', 'owner', 'person']);
    const cPhone = findCol(['phone', 'mobile', 'tel']);
    const cWhatsapp = findCol(['whatsapp', 'wa']);
    const cEmail = findCol(['email', 'mail']);
    const cCity = findCol(['city', 'location']);
    const cState = findCol(['state']);
    const cSource = findCol(['source']);
    const cPlan = findCol(['plan']);
    const cValue = findCol(['value', 'amount', 'deal']);
    const cNotes = findCol(['note', 'remark']);

    const existing: any[] = await (db as any).$queryRawUnsafe(
      `SELECT phone_normalized, email_normalized, LOWER(company_name) AS comp FROM public.sales_leads`
    );
    const seenPhones = new Set<string>(existing.map((e) => e.phone_normalized).filter(Boolean));
    const seenEmails = new Set<string>(existing.map((e) => e.email_normalized).filter(Boolean));
    const seenCompanies = new Set<string>(existing.map((e) => e.comp).filter(Boolean));

    const dataRows = matrix.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
    let validCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;
    const preview: Array<{ companyName: string; contactName: string; phone: string; status: string }> = [];

    const now = new Date();
    const adminName = admin.fullName || admin.username;
    const assignId = parsed.assignToId || admin.id;

    for (const r of dataRows) {
      const company = String(r[cCompany] || '').trim();
      const contact = cContact >= 0 ? String(r[cContact] || '').trim() : '';
      const phone = cPhone >= 0 ? String(r[cPhone] || '').trim() : '';
      const wa = cWhatsapp >= 0 ? String(r[cWhatsapp] || '').trim() : phone;
      const email = cEmail >= 0 ? String(r[cEmail] || '').trim() : '';

      if (!company) {
        invalidCount += 1;
        if (preview.length < 15) {
          preview.push({ companyName: '(Missing company)', contactName: contact, phone, status: 'INVALID' });
        }
        continue;
      }

      const phoneNorm = normalizePhone(phone || wa);
      const emailNorm = normalizeEmail(email);
      const compLower = company.toLowerCase();

      if (
        (phoneNorm && seenPhones.has(phoneNorm)) ||
        (emailNorm && seenEmails.has(emailNorm)) ||
        seenCompanies.has(compLower)
      ) {
        duplicateCount += 1;
        if (preview.length < 15) {
          preview.push({ companyName: company, contactName: contact, phone, status: 'DUPLICATE' });
        }
        continue;
      }

      validCount += 1;
      if (preview.length < 15) {
        preview.push({ companyName: company, contactName: contact, phone, status: 'READY' });
      }

      if (!parsed.dryRun) {
        const estVal = cValue >= 0 ? parseInt(String(r[cValue] || '0').replace(/\D/g, ''), 10) || 0 : 0;
        await (db as any).$executeRawUnsafe(
          `INSERT INTO public.sales_leads (
            id, company_name, contact_name, phone, phone_normalized, whatsapp, email, email_normalized,
            city, state, interested_plan, estimated_value, source, stage, priority,
            assigned_to_id, assigned_to_name, created_by_id, created_by_name, notes, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'NEW_LEAD','MEDIUM',$14,$15,$14,$15,$16,$17,$17)`,
          newCrmId('lead'),
          company,
          contact || null,
          phone || null,
          phoneNorm,
          wa || null,
          email || null,
          emailNorm,
          cCity >= 0 ? String(r[cCity] || '').trim() || null : null,
          cState >= 0 ? String(r[cState] || '').trim() || null : null,
          cPlan >= 0 ? String(r[cPlan] || '').trim() || null : null,
          estVal,
          cSource >= 0 ? String(r[cSource] || '').trim() || parsed.defaultSource : parsed.defaultSource,
          assignId,
          adminName,
          cNotes >= 0 ? String(r[cNotes] || '').trim() || null : null,
          now
        );
      }

      if (phoneNorm) seenPhones.add(phoneNorm);
      if (emailNorm) seenEmails.add(emailNorm);
      seenCompanies.add(compLower);
    }

    if (!parsed.dryRun) {
      await (db as any).$executeRawUnsafe(
        `INSERT INTO public.sales_import_logs (id, admin_id, admin_name, file_name, total_rows, imported_count, duplicate_count, failed_count, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        newCrmId('imp'),
        admin.id,
        adminName,
        parsed.fileName,
        dataRows.length,
        validCount,
        duplicateCount,
        invalidCount,
        now
      );
    }

    return NextResponse.json(
      {
        success: true,
        dryRun: parsed.dryRun,
        sheetNames,
        activeSheetName,
        headers,
        totalRows: dataRows.length,
        importedCount: validCount,
        duplicateCount,
        failedCount: invalidCount,
        preview,
        message: parsed.dryRun
          ? `Preview ready: ${validCount} new leads, ${duplicateCount} duplicates, ${invalidCount} invalid.`
          : `Imported ${validCount} leads from ${parsed.fileName} (${duplicateCount} duplicates skipped).`,
      },
      { status: parsed.dryRun ? 200 : 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to parse or import Excel file.');
  }
}
