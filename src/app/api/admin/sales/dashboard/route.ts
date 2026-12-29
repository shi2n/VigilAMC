import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  ensureSalesCrmTables,
  getAdminRoleAndPermissions,
  SALES_STAGES,
} from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function startOfIstDay(date: Date): Date {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const utc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 0, 0, 0, 0);
  return new Date(utc - IST_OFFSET_MS);
}

function resolveSalesWindow(range: string, fromParam?: string | null, toParam?: string | null) {
  const now = new Date();
  const todayStart = startOfIstDay(now);
  const todayEnd = new Date(todayStart.getTime() + 86400_000 - 1);
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);

  let start = todayStart;
  let end = todayEnd;

  switch (range) {
    case 'yesterday':
      start = new Date(todayStart.getTime() - 86400_000);
      end = new Date(todayStart.getTime() - 1);
      break;
    case '7d':
      start = new Date(todayStart.getTime() - 6 * 86400_000);
      break;
    case 'this_month':
      start = new Date(
        Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), 1, 0, 0, 0, 0) - IST_OFFSET_MS
      );
      break;
    case 'last_month':
      start = new Date(
        Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth() - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS
      );
      end = new Date(
        Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), 1, 0, 0, 0, 0) - 1 - IST_OFFSET_MS
      );
      break;
    case 'custom': {
      const f = fromParam ? new Date(fromParam) : null;
      const t = toParam ? new Date(toParam) : null;
      if (f && !Number.isNaN(f.getTime())) start = startOfIstDay(f);
      if (t && !Number.isNaN(t.getTime())) {
        end = new Date(startOfIstDay(t).getTime() + 86400_000 - 1);
      }
      break;
    }
    case 'today':
    default:
      break;
  }

  return { start, end };
}

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const { searchParams } = new URL(request.url);
    const range = (searchParams.get('range') || 'today').toLowerCase();
    const teamId = searchParams.get('teamId') || 'all';
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');

    const { start, end } = resolveSalesWindow(range, fromParam, toParam);
    const filterAdminId = teamId === 'me' ? admin.id : teamId === 'all' ? null : teamId;

    const [
      callerPerms,
      teamCredentials,
      allLeads,
      activitiesInRange,
      followUps,
      targets,
      activeOrgTrials,
      recentActivities,
    ] = await Promise.all([
      getAdminRoleAndPermissions(admin.id),
      (db as any).superAdminCredential.findMany({
        where: { isActive: true },
        select: { id: true, username: true, displayName: true },
        orderBy: { createdAt: 'asc' },
      }),
      (db as any).$queryRawUnsafe(
        `SELECT id, company_name, contact_name, source, stage, estimated_value, assigned_to_id, assigned_to_name, created_by_id, linked_organization_id, converted_at, converted_revenue, created_at
         FROM public.sales_leads`
      ),
      (db as any).$queryRawUnsafe(
        `SELECT id, lead_id, admin_id, admin_name, channel, outcome, notes, verification_source, created_at
         FROM public.sales_activities
         WHERE created_at >= $1 AND created_at <= $2
         ORDER BY created_at DESC`,
        start,
        end
      ),
      (db as any).$queryRawUnsafe(
        `SELECT id, lead_id, assigned_to_id, assigned_to_name, kind, due_at, status, completed_at
         FROM public.sales_follow_ups`
      ),
      (db as any).$queryRawUnsafe(
        `SELECT admin_id, period, new_leads_target, whatsapp_target, emails_target, calls_target, interested_target, demos_target, trials_target
         FROM public.sales_targets
         WHERE period = 'DAILY'`
      ),
      (db as any).organization.count({
        where: {
          OR: [
            { subscriptionStatus: 'TRIAL' },
            { subscription: { status: 'TRIAL' } },
          ],
        },
      }),
      (db as any).$queryRawUnsafe(
        `SELECT a.id, a.lead_id, l.company_name, a.admin_id, a.admin_name, a.channel, a.outcome, a.notes, a.created_at
         FROM public.sales_activities a
         LEFT JOIN public.sales_leads l ON l.id = a.lead_id
         ORDER BY a.created_at DESC
         LIMIT 25`
      ),
    ]);

    const leadsForScope = (allLeads || []).filter((l: any) =>
      filterAdminId ? l.assigned_to_id === filterAdminId || l.created_by_id === filterAdminId : true
    );
    const actsForScope = (activitiesInRange || []).filter((a: any) =>
      filterAdminId ? a.admin_id === filterAdminId : true
    );
    const fupsForScope = (followUps || []).filter((f: any) =>
      filterAdminId ? f.assigned_to_id === filterAdminId : true
    );

    const startMs = start.getTime();
    const endMs = end.getTime();

    const newLeadsAdded = leadsForScope.filter((l: any) => {
      const t = new Date(l.created_at).getTime();
      return t >= startMs && t <= endMs;
    }).length;

    const totalLeads = leadsForScope.length;
    const uniqueContactedSet = new Set<string>();
    let whatsappSent = 0;
    let emailsSent = 0;
    let callsMade = 0;
    let connectedCalls = 0;
    let repliesReceived = 0;
    let demosScheduled = 0;
    let demosCompleted = 0;
    let trialsStarted = 0;

    for (const act of actsForScope) {
      const ch = String(act.channel || '').toUpperCase();
      const out = String(act.outcome || '').toUpperCase();
      if (['CALL', 'WHATSAPP', 'EMAIL', 'SMS'].includes(ch)) {
        uniqueContactedSet.add(act.lead_id);
      }
      if (ch === 'WHATSAPP' && out !== 'FAILED') whatsappSent += 1;
      if (ch === 'EMAIL' && out !== 'FAILED') emailsSent += 1;
      if (ch === 'CALL') {
        callsMade += 1;
        if (['CALL_CONNECTED', 'INTERESTED', 'DEMO_BOOKED', 'ASKED_TO_CALL_LATER'].includes(out)) {
          connectedCalls += 1;
        }
      }
      if (['REPLIED', 'INTERESTED', 'DEMO_BOOKED', 'ASKED_TO_CALL_LATER', 'CALL_CONNECTED'].includes(out)) {
        repliesReceived += 1;
      }
      if (out === 'DEMO_BOOKED' || (ch === 'DEMO' && out === 'SCHEDULED')) demosScheduled += 1;
      if (ch === 'DEMO' && out === 'COMPLETED') demosCompleted += 1;
      if (ch === 'TRIAL' || out === 'TRIAL_STARTED') trialsStarted += 1;
    }

    const interestedCustomers = leadsForScope.filter((l: any) =>
      ['INTERESTED', 'DEMO_SCHEDULED', 'DEMO_COMPLETED', 'FREE_TRIAL_STARTED', 'NEGOTIATION', 'PAYMENT_PENDING'].includes(l.stage)
    ).length;

    // Deduplicated conversion & revenue attribution (by linked_organization_id or lead.id)
    const seenConvertedKeys = new Set<string>();
    let paidConversions = 0;
    let revenueGenerated = 0;
    for (const l of leadsForScope) {
      if (l.stage === 'CONVERTED' && l.converted_at) {
        const cMs = new Date(l.converted_at).getTime();
        if (cMs >= startMs && cMs <= endMs) {
          const dedupe = l.linked_organization_id || l.id;
          if (!seenConvertedKeys.has(dedupe)) {
            seenConvertedKeys.add(dedupe);
            paidConversions += 1;
            revenueGenerated += Number(l.converted_revenue || l.estimated_value || 0);
          }
        }
      }
    }

    const followUpsCompleted = fupsForScope.filter((f: any) => {
      if (f.status !== 'COMPLETED' || !f.completed_at) return false;
      const t = new Date(f.completed_at).getTime();
      return t >= startMs && t <= endMs;
    }).length;
    const pendingFollowUps = fupsForScope.filter((f: any) => f.status === 'PENDING').length;

    const conversionPercentage =
      totalLeads > 0 ? Math.round((paidConversions / totalLeads) * 1000) / 10 : 0;

    // Daily Target Progress (for selected admin or combined team)
    const targetMap = new Map<string, any>();
    for (const t of targets || []) targetMap.set(t.admin_id, t);

    const activeTargetAdminIds = filterAdminId
      ? [filterAdminId]
      : teamCredentials.map((c: any) => c.id);

    const aggregatedTarget = activeTargetAdminIds.reduce(
      (acc: any, id: string) => {
        const t = targetMap.get(id);
        return {
          newLeads: acc.newLeads + Number(t?.new_leads_target ?? 50),
          whatsapp: acc.whatsapp + Number(t?.whatsapp_target ?? 30),
          emails: acc.emails + Number(t?.emails_target ?? 20),
          calls: acc.calls + Number(t?.calls_target ?? 15),
          interested: acc.interested + Number(t?.interested_target ?? 5),
          demos: acc.demos + Number(t?.demos_target ?? 3),
          trials: acc.trials + Number(t?.trials_target ?? 2),
        };
      },
      { newLeads: 0, whatsapp: 0, emails: 0, calls: 0, interested: 0, demos: 0, trials: 0 }
    );

    // Team Performance Comparison (Founder vs Co-Founder vs every active member)
    const teamComparison = teamCredentials.map((member: any) => {
      const mLeads = (allLeads || []).filter(
        (l: any) => l.assigned_to_id === member.id || l.created_by_id === member.id
      );
      const mActs = (activitiesInRange || []).filter((a: any) => a.admin_id === member.id);
      const mFups = (followUps || []).filter((f: any) => f.assigned_to_id === member.id);
      const mUnique = new Set<string>();
      let mWa = 0, mEmail = 0, mCalls = 0, mReplies = 0, mDemos = 0, mTrials = 0;

      for (const a of mActs) {
        const ch = String(a.channel || '').toUpperCase();
        const out = String(a.outcome || '').toUpperCase();
        if (['CALL', 'WHATSAPP', 'EMAIL', 'SMS'].includes(ch)) mUnique.add(a.lead_id);
        if (ch === 'WHATSAPP') mWa += 1;
        if (ch === 'EMAIL') mEmail += 1;
        if (ch === 'CALL') mCalls += 1;
        if (['REPLIED', 'INTERESTED', 'DEMO_BOOKED', 'CALL_CONNECTED'].includes(out)) mReplies += 1;
        if (out === 'DEMO_BOOKED') mDemos += 1;
        if (ch === 'TRIAL' || out === 'TRIAL_STARTED') mTrials += 1;
      }

      const mNewLeads = mLeads.filter((l: any) => {
        const t = new Date(l.created_at).getTime();
        return t >= startMs && t <= endMs;
      }).length;

      const mPaid = mLeads.filter((l: any) => l.stage === 'CONVERTED').length;
      const mRev = mLeads
        .filter((l: any) => l.stage === 'CONVERTED')
        .reduce((s: number, l: any) => s + Number(l.converted_revenue || l.estimated_value || 0), 0);

      const mTarget = targetMap.get(member.id);
      const totalTargetUnits =
        Number(mTarget?.whatsapp_target ?? 30) +
        Number(mTarget?.emails_target ?? 20) +
        Number(mTarget?.calls_target ?? 15);
      const completedUnits = mWa + mEmail + mCalls;
      const targetPct =
        totalTargetUnits > 0 ? Math.min(100, Math.round((completedUnits / totalTargetUnits) * 100)) : 0;

      return {
        adminId: member.id,
        name: member.displayName || member.username,
        username: member.username,
        leadsAdded: mNewLeads,
        uniqueContacted: mUnique.size,
        whatsappSent: mWa,
        emailsSent: mEmail,
        callsMade: mCalls,
        repliesReceived: mReplies,
        demosBooked: mDemos,
        trialsStarted: mTrials,
        paidConversions: mPaid,
        revenueAttributed: callerPerms.permissions.canViewRevenue ? mRev : null,
        followUpsCompleted: mFups.filter((f: any) => f.status === 'COMPLETED').length,
        pendingFollowUps: mFups.filter((f: any) => f.status === 'PENDING').length,
        conversionRate: mLeads.length > 0 ? Math.round((mPaid / mLeads.length) * 1000) / 10 : 0,
        targetCompletionPct: targetPct,
      };
    });

    // Pipeline stage summary (all 13 stages)
    const pipelineSummary = SALES_STAGES.map((stage) => {
      const stageLeads = leadsForScope.filter((l: any) => l.stage === stage);
      return {
        stage,
        count: stageLeads.length,
        estimatedValue: stageLeads.reduce((sum: number, l: any) => sum + Number(l.estimated_value || 0), 0),
      };
    });

    // Best performing lead sources
    const sourceMap = new Map<string, { source: string; count: number; converted: number }>();
    for (const l of leadsForScope) {
      const src = l.source || 'OTHER';
      const entry = sourceMap.get(src) || { source: src, count: 0, converted: 0 };
      entry.count += 1;
      if (l.stage === 'CONVERTED') entry.converted += 1;
      sourceMap.set(src, entry);
    }
    const topSources = Array.from(sourceMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    return NextResponse.json(
      {
        success: true,
        timezone: 'Asia/Kolkata',
        syncedAt: new Date().toISOString(),
        currentAdmin: {
          id: admin.id,
          username: admin.username,
          name: admin.fullName || admin.username,
          roleType: callerPerms.roleType,
          permissions: callerPerms.permissions,
        },
        teamMembers: teamCredentials.map((c: any) => ({
          id: c.id,
          username: c.username,
          name: c.displayName || c.username,
        })),
        metrics: {
          newLeadsAdded,
          totalLeads,
          uniquePeopleContacted: uniqueContactedSet.size,
          whatsappSent,
          emailsSent,
          callsMade,
          connectedCalls,
          repliesReceived,
          interestedCustomers,
          demosScheduled,
          demosCompleted,
          trialsStarted,
          activeFreeTrials: activeOrgTrials,
          paidConversions,
          revenueGenerated: callerPerms.permissions.canViewRevenue ? revenueGenerated : null,
          followUpsCompleted,
          pendingFollowUps,
          conversionPercentage,
        },
        targetProgress: {
          newLeads: { done: newLeadsAdded, target: aggregatedTarget.newLeads },
          whatsapp: { done: whatsappSent, target: aggregatedTarget.whatsapp },
          emails: { done: emailsSent, target: aggregatedTarget.emails },
          calls: { done: callsMade, target: aggregatedTarget.calls },
          interested: { done: interestedCustomers, target: aggregatedTarget.interested },
          demos: { done: demosScheduled, target: aggregatedTarget.demos },
          trials: { done: trialsStarted, target: aggregatedTarget.trials },
        },
        pipelineSummary,
        teamComparison,
        topSources,
        sharedTimeline: (recentActivities || []).map((a: any) => ({
          id: a.id,
          leadId: a.lead_id,
          companyName: a.company_name || 'Lead',
          adminName: a.admin_name,
          channel: a.channel,
          outcome: a.outcome,
          notes: a.notes,
          createdAt: a.created_at,
        })),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load sales dashboard.');
  }
}
