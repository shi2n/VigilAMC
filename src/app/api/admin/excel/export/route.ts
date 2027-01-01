import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  ensureSalesCrmTables,
  getAdminRoleAndPermissions,
} from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const { searchParams } = new URL(request.url);
    const dataset = (searchParams.get('dataset') || 'leads').toLowerCase();

    if (dataset !== 'sample') {
      const caller = await getAdminRoleAndPermissions(admin.id);
      if (!caller.permissions.canExportData) {
        return NextResponse.json(
          { error: 'Export permission is required to download Excel workbooks.', code: 'FORBIDDEN' },
          { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
    }

    const wb = XLSX.utils.book_new();
    let filename = 'vigilamc-export.xlsx';

    if (dataset === 'sample') {
      filename = 'vigilamc-leads-sample-template.xlsx';
      const sampleRows = [
        {
          Company: 'Apex Fire & Safety Pvt Ltd',
          Contact: 'Rajesh Sharma',
          Phone: '+91 98201 12345',
          WhatsApp: '+91 98201 12345',
          Email: 'rajesh@apexfiresafety.in',
          City: 'Mumbai',
          State: 'Maharashtra',
          Source: 'GOOGLE_MAPS',
          Plan: 'PRO',
          'Estimated Value': 2500,
          Notes: 'Manages 35 commercial buildings',
        },
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleRows), 'Leads Template');
    } else if (dataset === 'agencies') {
      filename = 'vigilamc-agencies.xlsx';
      const orgs = await (db as any).organization.findMany({
        include: { subscription: true },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      });
      const rows = orgs.map((o: any) => ({
        'Agency Name': o.name,
        'Contact Person': o.contactPerson || '',
        Email: o.email || '',
        Phone: o.phone || '',
        City: o.city || '',
        State: o.state || '',
        Plan: o.subscription?.plan || o.plan || '',
        Status: o.subscription?.status || o.subscriptionStatus || '',
        Amount: o.subscription?.amount ?? o.monthlyPrice ?? 0,
        'Registered At': o.createdAt ? new Date(o.createdAt).toISOString() : '',
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Agencies');
    } else if (dataset === 'performance') {
      filename = 'vigilamc-team-performance.xlsx';
      const acts: any[] = await (db as any).$queryRawUnsafe(
        `SELECT admin_name, channel, outcome, notes, verification_source, created_at
         FROM public.sales_activities ORDER BY created_at DESC LIMIT 2000`
      );
      const rows = acts.map((a) => ({
        'Team Member': a.admin_name,
        Channel: a.channel,
        Outcome: a.outcome,
        Verification: a.verification_source,
        Notes: a.notes || '',
        Timestamp: a.created_at ? new Date(a.created_at).toISOString() : '',
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Team Activities');
    } else {
      filename = 'vigilamc-sales-leads.xlsx';
      const leads: any[] = await (db as any).$queryRawUnsafe(
        `SELECT company_name, contact_name, phone, whatsapp, email, city, state, stage, source, interested_plan, estimated_value, assigned_to_name, created_by_name, notes, created_at
         FROM public.sales_leads ORDER BY updated_at DESC LIMIT 2000`
      );
      const rows = leads.map((l) => ({
        Company: l.company_name,
        Contact: l.contact_name || '',
        Phone: l.phone || '',
        WhatsApp: l.whatsapp || '',
        Email: l.email || '',
        City: l.city || '',
        State: l.state || '',
        Stage: l.stage,
        Source: l.source,
        Plan: l.interested_plan || '',
        'Estimated Value (INR)': Number(l.estimated_value || 0),
        'Assigned To': l.assigned_to_name || '',
        'Added By': l.created_by_name || '',
        Notes: l.notes || '',
        'Created At': l.created_at ? new Date(l.created_at).toISOString() : '',
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Sales Leads');
    }

    const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    return new NextResponse(new Uint8Array(xlsxBuffer), {
      status: 200,
      headers: {
        ...SUPER_ADMIN_NO_STORE_HEADERS,
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to generate Excel workbook.');
  }
}
