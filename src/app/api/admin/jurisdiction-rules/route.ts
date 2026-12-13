import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getCatalogRule, listJurisdictionRules } from '@/lib/jurisdiction/catalog';
import { calendarNoon } from '@/lib/jurisdiction/facts';
import { isAuth, readAdmin } from '@/lib/jurisdiction/routeAuth';
import { activeRule } from '@/lib/jurisdiction/service';
import { todayCalendarDateString } from '@/lib/dates';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const rows = await (db as any).jurisdictionRule.findMany({ orderBy: [{ stateCode: 'asc' }, { version: 'desc' }] }).catch(() => []);
  return NextResponse.json({
    versions: rows,
    catalog: listJurisdictionRules().map((rule) => ({
      code: rule.code,
      name: rule.name,
      version: rule.version,
      group: rule.group,
      verificationStatus: rule.verificationStatus,
      todoVerify: rule.todoVerify,
      launchBlocked: rule.launchBlocked,
      formNumber: rule.formNumber,
    })),
  });
}

export async function POST(request: Request) {
  const gate = await readAdmin(request);
  if (!isAuth(gate)) return gate.response;
  const body = await request.json().catch(() => ({}));
  const stateCode = String(body.stateCode || '').toUpperCase();
  const asOf = todayCalendarDateString();
  const current = (await activeRule(stateCode, asOf)).rule || getCatalogRule(stateCode, asOf);
  if (!current) return NextResponse.json({ error: 'Unknown state' }, { status: 400 });
  const latest = await (db as any).jurisdictionRule.findFirst({
    where: { stateCode },
    orderBy: { version: 'desc' },
  }).catch(() => null);
  const version = Math.max(current.version, latest?.version || 0) + 1;
  const merged = { ...current, ...(body.rules || {}), version };
  const created = await (db as any).jurisdictionRule.create({
    data: {
      stateCode,
      version,
      effectiveFrom: calendarNoon(String(body.effectiveFrom || asOf).slice(0, 10)) || new Date(),
      effectiveTo: null,
      groupCode: merged.group,
      reportKind: merged.reportKind,
      reportLabel: merged.reportLabel,
      formNumber: merged.formNumber,
      rules: merged,
      verificationStatus: body.verificationStatus || merged.verificationStatus,
      lastReviewed: new Date(),
      reviewedBy: gate.auth.user.email,
    },
  });
  await (db as any).jurisdictionAuditLog.create({
    data: {
      organizationId: gate.auth.organization.id,
      actorId: gate.auth.user.id,
      entity: 'JurisdictionRule',
      entityId: created.id,
      action: 'RULE_VERSION_CREATED',
      before: { version: current.version },
      after: { version, stateCode },
      reason: body.reason || 'New rule version',
    },
  });
  return NextResponse.json({ success: true, rule: created });
}
