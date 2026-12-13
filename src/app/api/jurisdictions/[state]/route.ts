import { NextResponse } from 'next/server';
import { getCatalogRule, groupBadge } from '@/lib/jurisdiction/catalog';
import { todayCalendarDateString } from '@/lib/dates';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { state: string } }) {
  const rule = getCatalogRule(params.state, todayCalendarDateString());
  if (!rule) return NextResponse.json({ error: 'Unknown state' }, { status: 404 });
  return NextResponse.json({
    jurisdiction: {
      code: rule.code,
      name: rule.name,
      group: rule.group,
      groupBadge: groupBadge(rule),
      reportKind: rule.reportKind,
      reportLabel: rule.reportLabel,
      formNumber: rule.formNumber,
      frequency: rule.frequency,
      periodRule: rule.periodRule,
      filingWindows: rule.filingWindows,
      statutoryBasis: rule.statutoryBasis,
      requiredFields: rule.requiredFields,
      forbiddenElements: rule.forbiddenElements,
      annexures: rule.annexures,
      verificationStatus: rule.verificationStatus,
      launchBlocked: rule.launchBlocked,
      todoVerify: rule.todoVerify,
      lastReviewed: rule.lastReviewed,
      version: rule.version,
      refFormat: rule.refFormat,
    },
  });
}
