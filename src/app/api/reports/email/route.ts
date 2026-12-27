import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generateFormBReportPdf } from '@/lib/pdf/generateFormBReport';
import { buildFormBReportPayload } from '@/lib/pdf/buildFormBReportData';
import { sendFormBReportEmail, EmailSenderInfo } from '@/lib/email';
import { toCalendarDateInput } from '@/lib/dateUtils';
import { checkMonthlyReportQuota } from '@/lib/plans';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { requireAdmin } = await import('@/lib/auth');
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const body = await request.json().catch(() => ({}));
    const { buildingId, to, cc, subject, message } = body;

    if (!buildingId || typeof buildingId !== 'string') {
      return NextResponse.json({ error: 'buildingId is required' }, { status: 400 });
    }

    const EMAIL_REGEX = /^[^\s@,;\r\n<>]+@[^\s@,;\r\n<>]+\.[^\s@,;\r\n<>]+$/;
    const cleanTo = typeof to === 'string' ? to.trim() : '';
    if (!cleanTo || !EMAIL_REGEX.test(cleanTo) || cleanTo.length > 254) {
      return NextResponse.json({ error: 'A single valid recipient email (to) is required' }, { status: 400 });
    }
    if (cc && typeof cc === 'string' && cc.trim()) {
      const ccList = cc.split(',').map((s: string) => s.trim()).filter(Boolean);
      if (ccList.length > 3 || ccList.some((addr: string) => !EMAIL_REGEX.test(addr) || addr.length > 254)) {
        return NextResponse.json({ error: 'CC must contain at most 3 valid email addresses' }, { status: 400 });
      }
    }

    const orgId = auth.organization.id;

    // Enforce plan-based monthly email report quota & active subscription status
    const emailQuota = await checkMonthlyReportQuota(orgId, 'email');
    if (!emailQuota.allowed) {
      return NextResponse.json(
        {
          error: emailQuota.message,
          code: emailQuota.code || 'PLAN_QUOTA_EXCEEDED',
          used: emailQuota.used,
          max: emailQuota.max,
          planName: emailQuota.planName,
        },
        { status: 403 }
      );
    }

    // Persistent per-organization rate limit (max 40 outbound emails per hour)
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentSentCount = await (db as any).emailLog
      .count({ where: { organizationId: orgId, createdAt: { gte: oneHourAgo } } })
      .catch(() => 0);
    if (recentSentCount >= 40) {
      return NextResponse.json(
        { error: 'Hourly email limit reached for your organization. Please try again later.' },
        { status: 429 }
      );
    }

    const org = auth.organization || {};
    const profile = auth.profile || {};

    const built = await buildFormBReportPayload({
      buildingId,
      organizationId: orgId,
      orgOverride: org,
      profileOverride: profile,
      userEmailOverride: auth.user?.email || null,
    });

    if (!built) {
      return NextResponse.json({ error: 'Building not found' }, { status: 404 });
    }

    const { building, reportData, pdfFilename, refNum, companyData } = built;

    const pdfBuffer = await generateFormBReportPdf(reportData);
    const safeDateStr = toCalendarDateInput(new Date());

    const rawInspectedDate = reportData.latestGpsInspection?.inspectedAt
      ? new Date(reportData.latestGpsInspection.inspectedAt)
      : new Date();
    const inspectionDateFormatted = !isNaN(rawInspectedDate.getTime())
      ? rawInspectedDate.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : safeDateStr;

    const encodedId = encodeURIComponent(building.id);
    const viewReportUrl = `https://www.vigilamc.com/report/${encodedId}`;
    const downloadPdfUrl = `https://www.vigilamc.com/api/report/${encodedId}/pdf`;

    const sender: EmailSenderInfo = {
      name: profile.fullName || auth.user.email.split('@')[0],
      role: profile.role === 'ORG_ADMIN' ? 'Authorized Agency Signatory' : (profile.role || 'Service Manager'),
      agencyName: companyData.name,
      phone: profile.phone || companyData.phone,
      email: auth.user.email,
    };

    const defaultSubject = `VigilAMC — Form B Report: ${building.name} · ${safeDateStr}`.slice(0, 120);
    const finalSubject = (subject && typeof subject === 'string' && subject.trim()) ? subject.trim().slice(0, 120) : defaultSubject;

    const emailResult = await sendFormBReportEmail({
      to: to.trim(),
      cc: cc === undefined ? 'vigil.amc@vigilamc.com' : (typeof cc === 'string' && cc.trim() ? cc.trim() : null),
      subject: finalSubject,
      message: (message && typeof message === 'string') ? message.trim() : null,
      buildingId: building.id,
      buildingName: building.name,
      reportRef: refNum,
      inspectionDate: inspectionDateFormatted,
      pdfBuffer,
      pdfFilename,
      viewReportUrl,
      downloadPdfUrl,
      sender,
      organizationId: orgId,
      createdById: profile.id || null,
    });

    if (!emailResult.success) {
      const errStatus =
        emailResult.errorCode === 'CONFIG_MISSING'
          ? 503
          : emailResult.errorCode === 'INVALID_ADDRESS'
          ? 400
          : emailResult.errorCode === 'QUOTA_EXCEEDED'
          ? 429
          : 502;
      return NextResponse.json(
        {
          error: emailResult.message || 'Failed to dispatch email via Resend',
          errorCode: emailResult.errorCode,
        },
        { status: errStatus }
      );
    }

    return NextResponse.json({
      success: true,
      messageId: emailResult.messageId,
      isDevSimulation: Boolean(emailResult.isDevSimulation),
      sentAt: new Date().toISOString(),
      filename: pdfFilename,
      size: pdfBuffer.length,
      refNum,
    });
  } catch (error: any) {
    console.error('[API /api/reports/email Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error while processing Form B email' },
      { status: 500 }
    );
  }
}
