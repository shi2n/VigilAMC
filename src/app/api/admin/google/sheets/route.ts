import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  ensureGoogleWorkspaceTables,
  getValidGoogleAccessToken,
} from '@/lib/googleWorkspace';
import {
  ensureSalesCrmTables,
  getAdminRoleAndPermissions,
  newCrmId,
  normalizeEmail,
  normalizePhone,
} from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

const sheetActionSchema = z.object({
  action: z.enum(['IMPORT_LEADS', 'EXPORT_CRM']),
  spreadsheetId: z.string().optional(),
  spreadsheetName: z.string().optional(),
  range: z.string().optional().default('A1:K500'),
  assignToId: z.string().optional(),
});

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const { accessToken } = await getValidGoogleAccessToken(admin.id);
    const { searchParams } = new URL(request.url);
    const spreadsheetId = searchParams.get('spreadsheetId');
    const range = searchParams.get('range') || 'A1:K25';

    // Preview rows of a specific spreadsheet
    if (spreadsheetId) {
      const valRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      );
      const valJson = await valRes.json().catch(() => null);
      if (!valRes.ok) {
        return NextResponse.json(
          { error: valJson?.error?.message || 'Unable to read Google Sheet.' },
          { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
      const values: string[][] = Array.isArray(valJson?.values) ? valJson.values : [];
      return NextResponse.json(
        {
          success: true,
          spreadsheetId,
          range: valJson?.range || range,
          headers: values[0] || [],
          previewRows: values.slice(1, 21),
          totalPreviewRows: Math.max(0, values.length - 1),
        },
        { headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // List user's Google Spreadsheets via Drive API v3
    const driveParams = new URLSearchParams({
      q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
      fields: 'files(id,name,modifiedTime,webViewLink)',
      orderBy: 'modifiedTime desc',
      pageSize: '25',
    });
    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?${driveParams.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );
    const driveJson = await driveRes.json().catch(() => null);
    if (!driveRes.ok) {
      return NextResponse.json(
        { error: driveJson?.error?.message || 'Failed to list Google Spreadsheets.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        spreadsheets: (driveJson?.files || []).map((f: any) => ({
          id: f.id,
          name: f.name,
          modifiedTime: f.modifiedTime,
          webViewLink: f.webViewLink || null,
        })),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    if (error?.message?.includes('not connected')) {
      return NextResponse.json(
        { error: error.message, code: 'GOOGLE_NOT_CONNECTED' },
        { status: 412, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    return handleSuperAdminError(error, 'Failed to access Google Sheets.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => null);
    const parsed = sheetActionSchema.parse(body);
    const { accessToken } = await getValidGoogleAccessToken(admin.id);

    if (parsed.action === 'IMPORT_LEADS') {
      if (!parsed.spreadsheetId) {
        return NextResponse.json(
          { error: 'spreadsheetId is required for import.' },
          { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      const valRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(parsed.spreadsheetId)}/values/${encodeURIComponent(parsed.range)}`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      );
      const valJson = await valRes.json().catch(() => null);
      if (!valRes.ok) {
        return NextResponse.json(
          { error: valJson?.error?.message || 'Failed to read Google Sheet rows.' },
          { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      const rows: string[][] = Array.isArray(valJson?.values) ? valJson.values : [];
      if (rows.length < 2) {
        return NextResponse.json(
          { error: 'Sheet must contain a header row and at least one lead row.' },
          { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      const headers = rows[0].map((h) => String(h || '').trim().toLowerCase());
      const findCol = (aliases: string[]) =>
        headers.findIndex((h) => aliases.some((a) => h.includes(a)));

      const cCompany = Math.max(0, findCol(['company', 'agency', 'business', 'organization', 'name']));
      const cContact = findCol(['contact', 'owner', 'person']);
      const cPhone = findCol(['phone', 'mobile', 'tel']);
      const cWhatsapp = findCol(['whatsapp', 'wa']);
      const cEmail = findCol(['email', 'mail']);
      const cCity = findCol(['city', 'location']);
      const cState = findCol(['state']);
      const cSource = findCol(['source']);
      const cNotes = findCol(['note', 'remark']);

      const existing: any[] = await (db as any).$queryRawUnsafe(
        `SELECT phone_normalized, email_normalized, LOWER(company_name) AS comp FROM public.sales_leads`
      );
      const seenPhones = new Set<string>(existing.map((e) => e.phone_normalized).filter(Boolean));
      const seenEmails = new Set<string>(existing.map((e) => e.email_normalized).filter(Boolean));
      const seenCompanies = new Set<string>(existing.map((e) => e.comp).filter(Boolean));

      let importedCount = 0;
      let duplicateCount = 0;
      let failedCount = 0;
      const now = new Date();
      const adminName = admin.fullName || admin.username;

      for (const r of rows.slice(1)) {
        const company = String(r[cCompany] || '').trim();
        if (!company) {
          failedCount += 1;
          continue;
        }
        const phone = cPhone >= 0 ? String(r[cPhone] || '').trim() : '';
        const wa = cWhatsapp >= 0 ? String(r[cWhatsapp] || '').trim() : phone;
        const email = cEmail >= 0 ? String(r[cEmail] || '').trim() : '';
        const phoneNorm = normalizePhone(phone || wa);
        const emailNorm = normalizeEmail(email);
        const compLower = company.toLowerCase();

        if (
          (phoneNorm && seenPhones.has(phoneNorm)) ||
          (emailNorm && seenEmails.has(emailNorm)) ||
          seenCompanies.has(compLower)
        ) {
          duplicateCount += 1;
          continue;
        }

        await (db as any).$executeRawUnsafe(
          `INSERT INTO public.sales_leads (
            id, company_name, contact_name, phone, phone_normalized, whatsapp, email, email_normalized,
            city, state, source, stage, priority, assigned_to_id, assigned_to_name, created_by_id, created_by_name, notes, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'NEW_LEAD','MEDIUM',$12,$13,$12,$13,$14,$15,$15)`,
          newCrmId('lead'),
          company,
          cContact >= 0 ? String(r[cContact] || '').trim() || null : null,
          phone || null,
          phoneNorm,
          wa || null,
          email || null,
          emailNorm,
          cCity >= 0 ? String(r[cCity] || '').trim() || null : null,
          cState >= 0 ? String(r[cState] || '').trim() || null : null,
          cSource >= 0 ? String(r[cSource] || '').trim() || 'GOOGLE_SHEETS' : 'GOOGLE_SHEETS',
          parsed.assignToId || admin.id,
          adminName,
          cNotes >= 0 ? String(r[cNotes] || '').trim() || null : null,
          now
        );
        if (phoneNorm) seenPhones.add(phoneNorm);
        if (emailNorm) seenEmails.add(emailNorm);
        seenCompanies.add(compLower);
        importedCount += 1;
      }

      await (db as any).$executeRawUnsafe(
        `INSERT INTO public.admin_google_sheet_syncs (id, credential_id, spreadsheet_id, spreadsheet_name, sheet_tab, sync_direction, row_count, last_synced_at)
         VALUES ($1,$2,$3,$4,$5,'IMPORT',$6,NOW())`,
        newCrmId('gsync'),
        admin.id,
        parsed.spreadsheetId,
        parsed.spreadsheetName || parsed.spreadsheetId,
        parsed.range,
        importedCount
      );

      return NextResponse.json(
        {
          success: true,
          importedCount,
          duplicateCount,
          failedCount,
          message: `Imported ${importedCount} leads from Google Sheets (${duplicateCount} duplicates skipped).`,
        },
        { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // EXPORT_CRM -> enforce canExportData permission
    const caller = await getAdminRoleAndPermissions(admin.id);
    if (!caller.permissions.canExportData) {
      return NextResponse.json(
        { error: 'Export permission is required to export CRM data to Google Sheets.', code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const leads: any[] = await (db as any).$queryRawUnsafe(
      `SELECT company_name, contact_name, phone, email, city, state, stage, source, estimated_value, assigned_to_name, created_at
       FROM public.sales_leads ORDER BY updated_at DESC LIMIT 1000`
    );

    const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: {
          title: parsed.spreadsheetName || `VigilAMC Sales CRM Export`,
        },
        sheets: [{ properties: { title: 'Leads' } }],
      }),
    });
    const created = await createRes.json().catch(() => null);
    if (!createRes.ok || !created?.spreadsheetId) {
      return NextResponse.json(
        { error: created?.error?.message || 'Failed to create Google Sheet.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const values = [
      ['Company', 'Contact', 'Phone', 'Email', 'City', 'State', 'Stage', 'Source', 'Estimated Value (INR)', 'Assigned To', 'Created At'],
      ...leads.map((l) => [
        l.company_name || '',
        l.contact_name || '',
        l.phone || '',
        l.email || '',
        l.city || '',
        l.state || '',
        l.stage || '',
        l.source || '',
        String(l.estimated_value ?? 0),
        l.assigned_to_name || '',
        l.created_at ? new Date(l.created_at).toISOString() : '',
      ]),
    ];

    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values/Leads!A1:K${values.length}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values }),
      }
    );

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.admin_google_sheet_syncs (id, credential_id, spreadsheet_id, spreadsheet_name, sheet_tab, sync_direction, row_count, last_synced_at)
       VALUES ($1,$2,$3,$4,'Leads','EXPORT',$5,NOW())`,
      newCrmId('gsync'),
      admin.id,
      created.spreadsheetId,
      created.properties?.title || 'VigilAMC Sales CRM Export',
      leads.length
    );

    return NextResponse.json(
      {
        success: true,
        spreadsheetId: created.spreadsheetId,
        spreadsheetUrl: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}`,
        exportedCount: leads.length,
        message: `Exported ${leads.length} leads to Google Sheets.`,
      },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    if (error?.message?.includes('not connected')) {
      return NextResponse.json(
        { error: error.message, code: 'GOOGLE_NOT_CONNECTED' },
        { status: 412, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    return handleSuperAdminError(error, 'Google Sheets operation failed.');
  }
}
