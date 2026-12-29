import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { ensureSalesCrmTables, newCrmId } from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

const upsertTemplateSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(40),
  language: z.enum(['EN', 'HI', 'HINGLISH']).default('EN'),
  channel: z.enum(['WHATSAPP', 'EMAIL', 'SMS']).default('WHATSAPP'),
  subject: z.string().trim().max(200).nullable().optional(),
  body: z.string().trim().min(5).max(3000),
});

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const rows: any[] = await (db as any).$queryRawUnsafe(
      `SELECT * FROM public.sales_templates WHERE is_active = TRUE ORDER BY category, language, name`
    );

    return NextResponse.json(
      {
        success: true,
        templates: (rows || []).map((t: any) => ({
          id: t.id,
          name: t.name,
          category: t.category,
          language: t.language,
          channel: t.channel,
          subject: t.subject,
          body: t.body,
          updatedAt: t.updated_at,
        })),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load templates.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();
    const body = await request.json().catch(() => null);
    const parsed = upsertTemplateSchema.parse(body);

    const id = parsed.id || newCrmId('tpl');
    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.sales_templates (id, name, category, language, channel, subject, body, is_active, created_by_id, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8,NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         language = EXCLUDED.language,
         channel = EXCLUDED.channel,
         subject = EXCLUDED.subject,
         body = EXCLUDED.body,
         updated_at = NOW()`,
      id,
      parsed.name,
      parsed.category,
      parsed.language,
      parsed.channel,
      parsed.subject ?? null,
      parsed.body,
      admin.id
    );

    return NextResponse.json(
      { success: true, id, message: 'Template saved.' },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to save template.');
  }
}
