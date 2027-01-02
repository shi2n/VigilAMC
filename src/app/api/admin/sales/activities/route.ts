import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { ensureSalesCrmTables, newCrmId } from '@/lib/salesCrmDb';
import { getValidGoogleAccessToken } from '@/lib/googleWorkspace';

export const dynamic = 'force-dynamic';

const createActivitySchema = z.object({
  leadId: z.string().min(1),
  channel: z.enum(['CALL', 'WHATSAPP', 'EMAIL', 'SMS', 'DEMO', 'TRIAL', 'NOTE']),
  outcome: z.string().trim().min(1).max(60),
  notes: z.string().max(2000).nullable().optional(),
  nextFollowUpAt: z.string().datetime().nullable().optional(),
  verificationSource: z.enum(['MANUAL_CONFIRMED', 'PROVIDER_VERIFIED']).optional().default('MANUAL_CONFIRMED'),
  dedupeKey: z.string().trim().max(120).nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => null);
    const parsed = createActivitySchema.parse(body);

    // Duplicate activity prevention
    if (parsed.dedupeKey) {
      const dup: any[] = await (db as any).$queryRawUnsafe(
        `SELECT id FROM public.sales_activities WHERE dedupe_key = $1 LIMIT 1`,
        parsed.dedupeKey
      );
      if (dup && dup.length > 0) {
        return NextResponse.json(
          { success: true, duplicate: true, message: 'Activity already logged.' },
          { headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
    }

    const now = new Date();
    const actId = newCrmId('act');
    const adminName = admin.fullName || admin.username;
    const nextFollowUp = parsed.nextFollowUpAt ? new Date(parsed.nextFollowUpAt) : null;

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.sales_activities (
        id, lead_id, admin_id, admin_name, channel, outcome, notes, next_follow_up_at, verification_source, dedupe_key, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      actId,
      parsed.leadId,
      admin.id,
      adminName,
      parsed.channel,
      parsed.outcome,
      parsed.notes ?? null,
      nextFollowUp,
      parsed.verificationSource,
      parsed.dedupeKey ?? null,
      now
    );

    // Update lead updated_at + next_follow_up_at + smart stage progression on explicit outcomes
    const outcomeUpper = parsed.outcome.toUpperCase();
    let suggestedStage: string | null = null;
    if (outcomeUpper === 'DEMO_BOOKED') suggestedStage = 'DEMO_SCHEDULED';
    else if (outcomeUpper === 'INTERESTED') suggestedStage = 'INTERESTED';
    else if (outcomeUpper === 'NOT_INTERESTED') suggestedStage = 'NOT_INTERESTED';
    else if (outcomeUpper === 'TRIAL_STARTED') suggestedStage = 'FREE_TRIAL_STARTED';
    else if (['MESSAGE_SENT', 'EMAIL_SENT', 'CALL_CONNECTED'].includes(outcomeUpper)) {
      suggestedStage = 'CONTACTED';
    }

    if (suggestedStage) {
      await (db as any).$executeRawUnsafe(
        `UPDATE public.sales_leads
         SET stage = CASE WHEN stage IN ('CONVERTED','LOST') THEN stage ELSE $2 END,
             next_follow_up_at = COALESCE($3, next_follow_up_at),
             updated_at = $4
         WHERE id = $1`,
        parsed.leadId,
        suggestedStage,
        nextFollowUp,
        now
      );
    } else if (nextFollowUp) {
      await (db as any).$executeRawUnsafe(
        `UPDATE public.sales_leads SET next_follow_up_at = $2, updated_at = $3 WHERE id = $1`,
        parsed.leadId,
        nextFollowUp,
        now
      );
    }

    if (nextFollowUp) {
      await (db as any).$executeRawUnsafe(
        `INSERT INTO public.sales_follow_ups (id, lead_id, assigned_to_id, assigned_to_name, kind, due_at, status, notes, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8)`,
        newCrmId('fup'),
        parsed.leadId,
        admin.id,
        adminName,
        parsed.channel === 'NOTE' ? 'CALL' : parsed.channel,
        nextFollowUp,
        parsed.notes ?? `Follow-up after ${parsed.outcome}`,
        now
      );
    }

    // Best-effort two-way sync back to the linked Google Sheet row (non-blocking for CRM save)
    let sheetSynced = false;
    try {
      const leadRows: any[] = await (db as any).$queryRawUnsafe(
        `SELECT source_sheet_id, source_sheet_tab, source_sheet_row, source_sheet_status_col
         FROM public.sales_leads WHERE id = $1 LIMIT 1`,
        parsed.leadId
      );
      const linked = leadRows?.[0];
      if (linked?.source_sheet_id && linked?.source_sheet_tab && linked?.source_sheet_row) {
        const { accessToken } = await getValidGoogleAccessToken(admin.id);
        const col = String(linked.source_sheet_status_col || 'G').toUpperCase();
        const escapedTab = String(linked.source_sheet_tab).replace(/'/g, "''");
        const cellRange = `'${escapedTab}'!${col}${Number(linked.source_sheet_row)}`;

        const existingRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(linked.source_sheet_id)}/values/${encodeURIComponent(cellRange)}`,
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
        );
        const existingJson = await existingRes.json().catch(() => null);
        const prevText = String(existingJson?.values?.[0]?.[0] || '').trim();
        const istStamp = new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }).format(now);
        const entry = `[${parsed.channel}: ${parsed.outcome} by ${adminName} @ ${istStamp}${parsed.notes ? ` — ${parsed.notes.slice(0, 80)}` : ''}]`;
        const nextText = prevText ? `${prevText} | ${entry}` : entry;

        const writeRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(linked.source_sheet_id)}/values/${encodeURIComponent(cellRange)}?valueInputOption=USER_ENTERED`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ values: [[nextText]] }),
          }
        );
        if (writeRes.ok) sheetSynced = true;
      }
    } catch {
      // Never fail CRM activity save if Google OAuth is disconnected or sheet is unavailable
      sheetSynced = false;
    }

    return NextResponse.json(
      {
        success: true,
        activityId: actId,
        sheetSynced,
        message: sheetSynced
          ? 'Activity recorded and synced back to Google Sheet.'
          : 'Activity confirmed and recorded.',
      },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to log sales activity.');
  }
}
