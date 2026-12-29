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

const createFollowUpSchema = z.object({
  leadId: z.string().min(1),
  assignedToId: z.string().optional(),
  kind: z.enum(['CALL', 'WHATSAPP', 'EMAIL', 'DEMO', 'TRIAL_EXPIRY', 'PAYMENT']).default('CALL'),
  dueAt: z.string().datetime(),
  notes: z.string().max(1000).nullable().optional(),
});

const patchFollowUpSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['PENDING', 'COMPLETED', 'CANCELLED']).optional(),
  dueAt: z.string().datetime().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const { searchParams } = new URL(request.url);
    const bucket = (searchParams.get('bucket') || 'all').toLowerCase();
    const teamId = searchParams.get('teamId') || 'all';
    const filterAdmin = teamId === 'me' ? admin.id : teamId === 'all' ? null : teamId;

    const rows: any[] = await (db as any).$queryRawUnsafe(
      `SELECT f.*, l.company_name, l.contact_name, l.phone, l.whatsapp, l.stage
       FROM public.sales_follow_ups f
       LEFT JOIN public.sales_leads l ON l.id = f.lead_id
       ORDER BY f.due_at ASC
       LIMIT 300`
    );

    const now = Date.now();
    const istOffset = 5.5 * 3600_000;
    const istNow = new Date(now + istOffset);
    const todayStart = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - istOffset;
    const tomorrowStart = todayStart + 86400_000;
    const dayAfterStart = tomorrowStart + 86400_000;
    const weekEnd = todayStart + 7 * 86400_000;

    const scoped = (rows || []).filter((r: any) =>
      filterAdmin ? r.assigned_to_id === filterAdmin : true
    );

    const mapped = scoped.map((r: any) => {
      const dueMs = new Date(r.due_at).getTime();
      let computedBucket = 'upcoming';
      if (r.status === 'COMPLETED') computedBucket = 'completed';
      else if (dueMs < now) computedBucket = 'overdue';
      else if (dueMs >= todayStart && dueMs < tomorrowStart) computedBucket = 'today';
      else if (dueMs >= tomorrowStart && dueMs < dayAfterStart) computedBucket = 'tomorrow';
      else if (dueMs < weekEnd) computedBucket = 'this_week';

      return {
        id: r.id,
        leadId: r.lead_id,
        companyName: r.company_name || 'Lead',
        contactName: r.contact_name,
        phone: r.phone,
        whatsapp: r.whatsapp,
        leadStage: r.stage,
        assignedToId: r.assigned_to_id,
        assignedToName: r.assigned_to_name,
        kind: r.kind,
        dueAt: r.due_at,
        status: r.status,
        notes: r.notes,
        completedAt: r.completed_at,
        bucket: computedBucket,
      };
    });

    const filtered = bucket === 'all' ? mapped : mapped.filter((m) => m.bucket === bucket);

    return NextResponse.json(
      {
        success: true,
        followUps: filtered,
        counts: {
          overdue: mapped.filter((m) => m.bucket === 'overdue').length,
          today: mapped.filter((m) => m.bucket === 'today').length,
          tomorrow: mapped.filter((m) => m.bucket === 'tomorrow').length,
          thisWeek: mapped.filter((m) => m.bucket === 'this_week').length,
          upcoming: mapped.filter((m) => m.bucket === 'upcoming').length,
          completed: mapped.filter((m) => m.bucket === 'completed').length,
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load follow-ups.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => null);
    const parsed = createFollowUpSchema.parse(body);

    const assignedId = parsed.assignedToId || admin.id;
    let assignedName = admin.fullName || admin.username;
    if (assignedId !== admin.id) {
      const target = await (db as any).superAdminCredential.findUnique({
        where: { id: assignedId },
        select: { displayName: true, username: true },
      });
      if (target) assignedName = target.displayName || target.username;
    }

    const id = newCrmId('fup');
    const dueDate = new Date(parsed.dueAt);

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.sales_follow_ups (id, lead_id, assigned_to_id, assigned_to_name, kind, due_at, status, notes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, NOW())`,
      id,
      parsed.leadId,
      assignedId,
      assignedName,
      parsed.kind,
      dueDate,
      parsed.notes ?? null
    );

    await (db as any).$executeRawUnsafe(
      `UPDATE public.sales_leads SET next_follow_up_at = $2, updated_at = NOW() WHERE id = $1`,
      parsed.leadId,
      dueDate
    );

    return NextResponse.json(
      { success: true, id, message: 'Follow-up scheduled.' },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to create follow-up.');
  }
}

export async function PATCH(request: Request) {
  try {
    await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => null);
    const parsed = patchFollowUpSchema.parse(body);

    const now = new Date();
    const completedAt = parsed.status === 'COMPLETED' ? now : null;

    await (db as any).$executeRawUnsafe(
      `UPDATE public.sales_follow_ups
       SET status = COALESCE($2, status),
           due_at = COALESCE($3, due_at),
           notes = COALESCE($4, notes),
           completed_at = CASE WHEN $2 = 'COMPLETED' THEN $5 ELSE completed_at END
       WHERE id = $1`,
      parsed.id,
      parsed.status ?? null,
      parsed.dueAt ? new Date(parsed.dueAt) : null,
      parsed.notes ?? null,
      completedAt
    );

    return NextResponse.json(
      { success: true, message: 'Follow-up updated.' },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update follow-up.');
  }
}
