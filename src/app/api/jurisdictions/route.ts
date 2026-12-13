import { NextResponse } from 'next/server';
import { listJurisdictionRules, groupBadge } from '@/lib/jurisdiction/catalog';

export const dynamic = 'force-dynamic';

export async function GET() {
  const jurisdictions = listJurisdictionRules().map((rule) => ({
    code: rule.code,
    name: rule.name,
    type: rule.type,
    gstCode: rule.gstCode,
    group: rule.group,
    groupBadge: groupBadge(rule),
    reportKind: rule.reportKind,
    reportLabel: rule.reportLabel,
    formNumber: rule.formNumber,
    frequency: rule.frequency,
    verificationStatus: rule.verificationStatus,
    launchBlocked: rule.launchBlocked,
    todoVerify: rule.todoVerify,
    lastReviewed: rule.lastReviewed,
    version: rule.version,
  }));
  return NextResponse.json({ jurisdictions });
}
