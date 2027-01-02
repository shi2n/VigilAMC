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
  sheetTab: z.string().optional(),
  importAllTabs: z.boolean().optional().default(false),
  range: z.string().optional().default('A1:L1000'),
  assignToId: z.string().optional(),
  accountId: z.string().nullable().optional(),
});

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function cleanSheetValue(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const upper = s.toUpperCase();
  if (['NA', 'N/A', 'NOT AVAILABLE', 'NONE', 'NULL', '-', '--'].includes(upper)) {
    return null;
  }
  return s;
}

function extractPrimaryPhone(raw: string | null): string | null {
  if (!raw) return null;
  const first = raw.split(/[;,/|]/)[0]?.trim() || raw.trim();
  return cleanSheetValue(first);
}

function extractPrimaryEmail(raw: string | null): string | null {
  if (!raw) return null;
  const parts = raw.split(/[;,/\s]+/).map((p) => p.trim()).filter(Boolean);
  const found = parts.find((p) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p));
  return found ? found.toLowerCase() : null;
}

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const { accessToken } = await getValidGoogleAccessToken(admin.id, accountId);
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

    // List user's Google Spreadsheets via Drive API v3 (including Shared with me & Shared Drives)
    const driveParams = new URLSearchParams({
      q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
      fields: 'files(id,name,modifiedTime,webViewLink)',
      orderBy: 'modifiedTime desc',
      pageSize: '50',
      includeItemsFromAllDrives: 'true',
      supportsAllDrives: 'true',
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
    const { accessToken } = await getValidGoogleAccessToken(admin.id, parsed.accountId);

    if (parsed.action === 'IMPORT_LEADS') {
      if (!parsed.spreadsheetId) {
        return NextResponse.json(
          { error: 'spreadsheetId is required for import.' },
          { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      // Determine which tabs to import
      const tabsToImport: string[] = [];
      if (parsed.importAllTabs) {
        const metaRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(parsed.spreadsheetId)}?fields=sheets.properties.title`,
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
        );
        const metaJson = await metaRes.json().catch(() => null);
        if (!metaRes.ok) {
          return NextResponse.json(
            { error: metaJson?.error?.message || 'Failed to read spreadsheet tabs.' },
            { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
          );
        }
        const allTitles: string[] = (metaJson?.sheets || [])
          .map((s: any) => String(s?.properties?.title || ''))
          .filter(Boolean);
        // Skip summary tabs like "All State Updates" and prefer city tabs first, then Master Sheet
        const skippedSummary = (t: string) =>
          /all\s*state\s*updates|summary|dashboard|overview/i.test(t.trim());
        for (const t of allTitles) {
          if (!skippedSummary(t)) tabsToImport.push(t);
        }
      } else if (parsed.sheetTab) {
        tabsToImport.push(parsed.sheetTab);
      } else {
        tabsToImport.push('');
      }

      // Fetch tab data in a single batchGet call when tabs are named
      const tabPayloads: Array<{ tabName: string; rows: string[][] }> = [];
      if (tabsToImport.length === 1 && tabsToImport[0] === '') {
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
        tabPayloads.push({
          tabName: String(valJson?.range || 'Sheet1').split('!')[0].replace(/^'|'$/g, ''),
          rows: Array.isArray(valJson?.values) ? valJson.values : [],
        });
      } else {
        const batchParams = new URLSearchParams();
        for (const tab of tabsToImport) {
          const escaped = tab.replace(/'/g, "''");
          batchParams.append('ranges', `'${escaped}'!A1:M1000`);
        }
        const batchRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(parsed.spreadsheetId)}/values:batchGet?${batchParams.toString()}`,
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
        );
        const batchJson = await batchRes.json().catch(() => null);
        if (!batchRes.ok) {
          return NextResponse.json(
            { error: batchJson?.error?.message || 'Failed to read Google Sheet tabs.' },
            { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
          );
        }
        const valueRanges: any[] = Array.isArray(batchJson?.valueRanges) ? batchJson.valueRanges : [];
        for (let i = 0; i < valueRanges.length; i++) {
          const vr = valueRanges[i];
          tabPayloads.push({
            tabName: tabsToImport[i] || String(vr?.range || '').split('!')[0].replace(/^'|'$/g, ''),
            rows: Array.isArray(vr?.values) ? vr.values : [],
          });
        }
      }

      const existing: any[] = await (db as any).$queryRawUnsafe(
        `SELECT phone_normalized, email_normalized, LOWER(company_name) AS comp FROM public.sales_leads`
      );
      const seenPhones = new Set<string>(existing.map((e) => e.phone_normalized).filter(Boolean));
      const seenEmails = new Set<string>(existing.map((e) => e.email_normalized).filter(Boolean));
      const seenCompanies = new Set<string>(existing.map((e) => e.comp).filter(Boolean));

      let importedCount = 0;
      let duplicateCount = 0;
      let skippedCount = 0;
      let failedCount = 0;
      const now = new Date();
      const adminName = admin.fullName || admin.username;

      for (const payload of tabPayloads) {
        const rows = payload.rows;
        if (rows.length < 2) continue;

        const headers = rows[0].map((h) => String(h || '').trim().toLowerCase());
        const findCol = (pred: (h: string) => boolean) => headers.findIndex(pred);

        const cCompany = findCol((h) => /company|agency|business|organization/.test(h) && !/address|website|link/.test(h));
        if (cCompany < 0) continue; // Not a leads tab (e.g. summary tab)

        const cContact = findCol((h) => /person|owner|contact\s*person|contact\s*name/.test(h) && !/no|num|phone|mobile/.test(h));
        const cPhone = findCol((h) => /phone|mobile|tel|contact\s*no|contact\s*num/.test(h));
        const cWhatsapp = findCol((h) => /whatsapp/.test(h) && !/send|msg|status/.test(h));
        const cWaStatus = findCol((h) => /whatsapp/.test(h) && /send|msg|status/.test(h));
        const cEmail = findCol((h) => /email/.test(h) && !/send|date|status/.test(h));
        const cMailStatus = findCol((h) => /mail\s*send|email\s*status|follow.?up/.test(h));
        const cCity = findCol((h) => /city|location/.test(h));
        const cState = findCol((h) => /^state/.test(h));
        const cAddress = findCol((h) => /address/.test(h));
        const cWebsite = findCol((h) => /website|listing/.test(h));
        const cSource = findCol((h) => /source/.test(h));
        const cNotes = findCol((h) => /note|remark/.test(h));

        const statusColLetter =
          cMailStatus >= 0
            ? colIndexToLetter(cMailStatus)
            : cNotes >= 0
              ? colIndexToLetter(cNotes)
              : colIndexToLetter(headers.length);

        const tabCityFallback =
          !/master|all|sheet|leads/i.test(payload.tabName) ? payload.tabName.trim() : null;

        for (let rowIdx = 1; rowIdx < rows.length; rowIdx++) {
          const r = rows[rowIdx];
          const company = cleanSheetValue(r[cCompany]);
          if (!company) {
            failedCount += 1;
            continue;
          }

          const mailStatus = cMailStatus >= 0 ? cleanSheetValue(r[cMailStatus]) : null;
          if (mailStatus && /^skipped\b/i.test(mailStatus)) {
            skippedCount += 1;
            continue;
          }

          const rawPhone = cPhone >= 0 ? cleanSheetValue(r[cPhone]) : null;
          const rawWa = cWhatsapp >= 0 ? cleanSheetValue(r[cWhatsapp]) : rawPhone;
          const rawEmail = cEmail >= 0 ? cleanSheetValue(r[cEmail]) : null;

          const phone = extractPrimaryPhone(rawPhone);
          const wa = extractPrimaryPhone(rawWa) || phone;
          const email = extractPrimaryEmail(rawEmail);
          const phoneNorm = normalizePhone(phone || wa || '');
          const emailNorm = normalizeEmail(email || '');
          const compLower = company.toLowerCase();

          if (
            (phoneNorm && seenPhones.has(phoneNorm)) ||
            (emailNorm && seenEmails.has(emailNorm)) ||
            seenCompanies.has(compLower)
          ) {
            duplicateCount += 1;
            continue;
          }

          const waStatus = cWaStatus >= 0 ? cleanSheetValue(r[cWaStatus]) : null;
          const extraNotes = cNotes >= 0 ? cleanSheetValue(r[cNotes]) : null;
          const noteParts: string[] = [];
          if (mailStatus) noteParts.push(`Mail: ${mailStatus}`);
          if (waStatus) noteParts.push(`WhatsApp: ${waStatus}`);
          if (extraNotes) noteParts.push(extraNotes);
          if (rawPhone && rawPhone !== phone) noteParts.push(`All Phones: ${rawPhone}`);
          if (rawEmail && rawEmail.toLowerCase() !== email) noteParts.push(`All Emails: ${rawEmail}`);

          const initialStage =
            mailStatus && /^sent\b/i.test(mailStatus) ? 'CONTACTED' : 'NEW_LEAD';

          const cityVal = (cCity >= 0 ? cleanSheetValue(r[cCity]) : null) || tabCityFallback;
          const stateVal = cState >= 0 ? cleanSheetValue(r[cState]) : null;
          const addressVal = cAddress >= 0 ? cleanSheetValue(r[cAddress]) : null;
          const websiteVal = cWebsite >= 0 ? cleanSheetValue(r[cWebsite]) : null;
          const contactVal = cContact >= 0 ? cleanSheetValue(r[cContact]) : null;

          await (db as any).$executeRawUnsafe(
            `INSERT INTO public.sales_leads (
              id, company_name, contact_name, phone, phone_normalized, whatsapp, email, email_normalized,
              city, state, website, address, source, stage, priority,
              assigned_to_id, assigned_to_name, created_by_id, created_by_name, notes,
              source_sheet_id, source_sheet_tab, source_sheet_row, source_sheet_status_col,
              created_at, updated_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'MEDIUM',$15,$16,$15,$16,$17,$18,$19,$20,$21,$22,$22)`,
            newCrmId('lead'),
            company,
            contactVal,
            phone,
            phoneNorm,
            wa,
            email,
            emailNorm,
            cityVal,
            stateVal,
            websiteVal,
            addressVal,
            (cSource >= 0 ? cleanSheetValue(r[cSource]) : null) || 'GOOGLE_SHEETS',
            initialStage,
            parsed.assignToId || admin.id,
            adminName,
            noteParts.length > 0 ? noteParts.join('\n') : null,
            parsed.spreadsheetId,
            payload.tabName,
            rowIdx + 1,
            statusColLetter,
            now
          );
          if (phoneNorm) seenPhones.add(phoneNorm);
          if (emailNorm) seenEmails.add(emailNorm);
          seenCompanies.add(compLower);
          importedCount += 1;
        }
      }

      await (db as any).$executeRawUnsafe(
        `INSERT INTO public.admin_google_sheet_syncs (id, credential_id, spreadsheet_id, spreadsheet_name, sheet_tab, sync_direction, row_count, last_synced_at)
         VALUES ($1,$2,$3,$4,$5,'IMPORT',$6,NOW())`,
        newCrmId('gsync'),
        admin.id,
        parsed.spreadsheetId,
        parsed.spreadsheetName || parsed.spreadsheetId,
        parsed.importAllTabs ? 'ALL_TABS' : parsed.sheetTab || parsed.range,
        importedCount
      );

      return NextResponse.json(
        {
          success: true,
          importedCount,
          duplicateCount,
          skippedCount,
          failedCount,
          message: `Imported ${importedCount} leads from Google Sheets (${duplicateCount} duplicates, ${skippedCount} skipped rows).`,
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
