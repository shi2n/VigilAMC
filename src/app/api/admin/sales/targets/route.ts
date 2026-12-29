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
  getAdminRoleAndPermissions,
  newCrmId,
} from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

const upsertTargetSchema = z.object({
  adminId: z.string().min(1),
  period: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']).default('DAILY'),
  newLeadsTarget: z.number().int().min(0).max(5000),
  whatsappTarget: z.number().int().min(0).max(5000),
  emailsTarget: z.number().int().min(0).max(5000),
  callsTarget: z.number().int().min(0).max(5000),
  interestedTarget: z.number().int().min(0).max(1000),
  demosTarget: z.number().int().min(0).max(500),
  trialsTarget: z.number().int().min(0).max(500),
});

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const [members, rows] = await Promise.all([
      (db as any).superAdminCredential.findMany({
        where: { isActive: true },
        select: { id: true, username: true, displayName: true },
        orderBy: { createdAt: 'asc' },
      }),
      (db as any).$queryRawUnsafe(`SELECT * FROM public.sales_targets ORDER BY period, admin_id`),
    ]);

    return NextResponse.json(
      {
        success: true,
        members: members.map((m: any) => ({
          id: m.id,
          username: m.username,
          name: m.displayName || m.username,
        })),
        targets: (rows || []).map((t: any) => ({
          id: t.id,
          adminId: t.admin_id,
          period: t.period,
          newLeadsTarget: Number(t.new_leads_target),
          whatsappTarget: Number(t.whatsapp_target),
          emailsTarget: Number(t.emails_target),
          callsTarget: Number(t.calls_target),
          interestedTarget: Number(t.interested_target),
          demosTarget: Number(t.demos_target),
          trialsTarget: Number(t.trials_target),
        })),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load sales targets.');
  }
}

export async function PUT(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    const caller = await getAdminRoleAndPermissions(admin.id);
    if (!caller.permissions.canManageTargets) {
      return NextResponse.json(
        { error: 'Only Founders can edit team sales targets.', code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    await ensureSalesCrmTables();
    const body = await request.json().catch(() => null);
    const parsed = upsertTargetSchema.parse(body);

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.sales_targets (
        id, admin_id, period, new_leads_target, whatsapp_target, emails_target, calls_target,
        interested_target, demos_target, trials_target, updated_by_id, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
      ON CONFLICT (admin_id, period) DO UPDATE SET
        new_leads_target = EXCLUDED.new_leads_target,
        whatsapp_target = EXCLUDED.whatsapp_target,
        emails_target = EXCLUDED.emails_target,
        calls_target = EXCLUDED.calls_target,
        interested_target = EXCLUDED.interested_target,
        demos_target = EXCLUDED.demos_target,
        trials_target = EXCLUDED.trials_target,
        updated_by_id = EXCLUDED.updated_by_id,
        updated_at = NOW()`,
      newCrmId('tgt'),
      parsed.adminId,
      parsed.period,
      parsed.newLeadsTarget,
      parsed.whatsappTarget,
      parsed.emailsTarget,
      parsed.callsTarget,
      parsed.interestedTarget,
      parsed.demosTarget,
      parsed.trialsTarget,
      admin.id
    );

    return NextResponse.json(
      { success: true, message: 'Sales targets saved.' },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to save sales targets.');
  }
}
