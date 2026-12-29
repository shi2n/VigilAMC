import { NextResponse } from 'next/server';
import { z } from 'zod';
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

const importLeadsSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  assignToId: z.string().optional(),
  defaultSource: z.string().trim().max(60).optional().default('OTHER'),
  rows: z
    .array(
      z.object({
        companyName: z.string().trim().optional(),
        contactName: z.string().trim().optional(),
        phone: z.string().trim().optional(),
        whatsapp: z.string().trim().optional(),
        email: z.string().trim().optional(),
        city: z.string().trim().optional(),
        state: z.string().trim().optional(),
        source: z.string().trim().optional(),
        interestedPlan: z.string().trim().optional(),
        estimatedValue: z.number().int().min(0).optional(),
        notes: z.string().trim().optional(),
      })
    )
    .max(2000),
});

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const logs: any[] = await (db as any).$queryRawUnsafe(
      `SELECT * FROM public.sales_import_logs ORDER BY created_at DESC LIMIT 30`
    );

    return NextResponse.json(
      {
        success: true,
        imports: (logs || []).map((l: any) => ({
          id: l.id,
          adminName: l.admin_name,
          fileName: l.file_name,
          totalRows: Number(l.total_rows),
          importedCount: Number(l.imported_count),
          duplicateCount: Number(l.duplicate_count),
          failedCount: Number(l.failed_count),
          createdAt: l.created_at,
        })),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load import history.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => null);
    const parsed = importLeadsSchema.parse(body);

    const assignedId = parsed.assignToId || admin.id;
    let assignedName = admin.fullName || admin.username;
    if (assignedId !== admin.id) {
      const target = await (db as any).superAdminCredential.findUnique({
        where: { id: assignedId },
        select: { displayName: true, username: true },
      });
      if (target) assignedName = target.displayName || target.username;
    }

    const existing: any[] = await (db as any).$queryRawUnsafe(
      `SELECT phone_normalized, email_normalized, LOWER(company_name) AS comp FROM public.sales_leads`
    );
    const seenPhones = new Set<string>(existing.map((e) => e.phone_normalized).filter(Boolean));
    const seenEmails = new Set<string>(existing.map((e) => e.email_normalized).filter(Boolean));
    const seenCompanies = new Set<string>(existing.map((e) => e.comp).filter(Boolean));

    let importedCount = 0;
    let duplicateCount = 0;
    let failedCount = 0;
    const now = new Date();

    for (const row of parsed.rows) {
      const company = (row.companyName || '').trim();
      if (!company) {
        failedCount += 1;
        continue;
      }

      const phoneNorm = normalizePhone(row.phone || row.whatsapp);
      const emailNorm = normalizeEmail(row.email);
      const compLower = company.toLowerCase();

      if (
        (phoneNorm && seenPhones.has(phoneNorm)) ||
        (emailNorm && seenEmails.has(emailNorm)) ||
        seenCompanies.has(compLower)
      ) {
        duplicateCount += 1;
        continue;
      }

      const id = newCrmId('lead');
      await (db as any).$executeRawUnsafe(
        `INSERT INTO public.sales_leads (
          id, company_name, contact_name, phone, phone_normalized, whatsapp, email, email_normalized,
          city, state, interested_plan, estimated_value, source, stage, priority,
          assigned_to_id, assigned_to_name, created_by_id, created_by_name, notes, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'NEW_LEAD','MEDIUM',$14,$15,$16,$17,$18,$19,$19)`,
        id,
        company,
        row.contactName || null,
        row.phone || null,
        phoneNorm,
        row.whatsapp || row.phone || null,
        row.email || null,
        emailNorm,
        row.city || null,
        row.state || null,
        row.interestedPlan || null,
        row.estimatedValue ?? 0,
        row.source || parsed.defaultSource,
        assignedId,
        assignedName,
        admin.id,
        admin.fullName || admin.username,
        row.notes || null,
        now
      );

      if (phoneNorm) seenPhones.add(phoneNorm);
      if (emailNorm) seenEmails.add(emailNorm);
      seenCompanies.add(compLower);
      importedCount += 1;
    }

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.sales_import_logs (id, admin_id, admin_name, file_name, total_rows, imported_count, duplicate_count, failed_count, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      newCrmId('imp'),
      admin.id,
      admin.fullName || admin.username,
      parsed.fileName,
      parsed.rows.length,
      importedCount,
      duplicateCount,
      failedCount,
      now
    );

    return NextResponse.json(
      {
        success: true,
        totalRows: parsed.rows.length,
        importedCount,
        duplicateCount,
        failedCount,
        message: `Imported ${importedCount} leads (${duplicateCount} duplicates skipped, ${failedCount} invalid).`,
      },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Bulk lead import failed.');
  }
}
