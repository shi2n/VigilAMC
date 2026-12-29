import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { ensureSalesCrmTables } from '@/lib/salesCrmDb';
import { sendSuperAdminPushEvent } from '@/lib/superAdminPush';
import { todayCalendarDateString } from '@/lib/dates';

export const dynamic = 'force-dynamic';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export async function GET(request: Request) {
  return POST(request);
}

export async function POST(request: Request) {
  try {
    // Allow either authenticated Super Admin trigger OR Vercel Cron secret
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get('authorization') || '';
    const isValidCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
    if (!isValidCron) {
      await requireSuperAdmin(request);
    }

    await ensureSalesCrmTables();

    const now = new Date();
    const istNow = new Date(now.getTime() + IST_OFFSET_MS);
    const todayStart = new Date(
      Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - IST_OFFSET_MS
    );
    const dayKey = todayCalendarDateString();

    const [leadsToday, activitiesToday] = await Promise.all([
      (db as any).$queryRawUnsafe(
        `SELECT id, stage, converted_revenue, estimated_value FROM public.sales_leads WHERE created_at >= $1`,
        todayStart
      ),
      (db as any).$queryRawUnsafe(
        `SELECT lead_id, channel, outcome FROM public.sales_activities WHERE created_at >= $1`,
        todayStart
      ),
    ]);

    const uniqueContacted = new Set<string>();
    let wa = 0, email = 0, calls = 0, demos = 0, trials = 0;
    for (const a of activitiesToday || []) {
      const ch = String(a.channel || '').toUpperCase();
      const out = String(a.outcome || '').toUpperCase();
      if (['CALL', 'WHATSAPP', 'EMAIL', 'SMS'].includes(ch)) uniqueContacted.add(a.lead_id);
      if (ch === 'WHATSAPP') wa += 1;
      if (ch === 'EMAIL') email += 1;
      if (ch === 'CALL') calls += 1;
      if (out === 'DEMO_BOOKED') demos += 1;
      if (ch === 'TRIAL' || out === 'TRIAL_STARTED') trials += 1;
    }

    const paid = (leadsToday || []).filter((l: any) => l.stage === 'CONVERTED');
    const revenue = paid.reduce((s: number, l: any) => s + Number(l.converted_revenue || l.estimated_value || 0), 0);

    const summaryBody = `Leads: ${leadsToday.length} | Contacted: ${uniqueContacted.size} | WA: ${wa} | Emails: ${email} | Calls: ${calls} | Demos: ${demos} | Trials: ${trials} | Paid: ${paid.length} (₹${revenue.toLocaleString('en-IN')})`;

    const pushResult = await sendSuperAdminPushEvent({
      eventType: 'NEW_AGENCY_REGISTRATION',
      title: 'VigilAMC — Daily Sales Report',
      body: summaryBody,
      route: 'overview',
      dedupeKey: `daily-sales-summary-${dayKey}`,
    });

    return NextResponse.json(
      {
        success: true,
        dayKey,
        summary: summaryBody,
        pushResult,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to dispatch daily sales summary.');
  }
}
