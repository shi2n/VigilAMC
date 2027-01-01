import { NextResponse } from 'next/server';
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
import { ensureSalesCrmTables, newCrmId, normalizeEmail } from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

function extractEmailAddress(headerVal: string): string | null {
  const match = headerVal.match(/<([^>]+)>/);
  const raw = match ? match[1] : headerVal;
  return normalizeEmail(raw);
}

/**
 * Performs real incremental Gmail synchronization using Gmail's historyId cursor.
 * Matches inbound/outbound messages against sales_leads.email_normalized and logs
 * PROVIDER_VERIFIED activities without duplicates.
 */
export async function POST(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => ({}));
    const requestedAccountId = typeof body?.accountId === 'string' ? body.accountId : null;

    const { accountId, accessToken, googleEmail, gmailHistoryId } =
      await getValidGoogleAccessToken(admin.id, requestedAccountId);

    // 1. Fetch current Gmail profile historyId
    const profRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
    const prof = await profRes.json().catch(() => null);
    const latestHistoryId = prof?.historyId ? String(prof.historyId) : null;

    let messageIdsToInspect: string[] = [];

    if (gmailHistoryId) {
      const histRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/history?startHistoryId=${encodeURIComponent(gmailHistoryId)}&historyTypes=messageAdded&maxResults=50`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      );
      if (histRes.ok) {
        const histJson = await histRes.json().catch(() => null);
        const set = new Set<string>();
        for (const h of histJson?.history || []) {
          for (const added of h.messagesAdded || []) {
            if (added?.message?.id) set.add(String(added.message.id));
          }
        }
        messageIdsToInspect = Array.from(set).slice(0, 30);
      }
    }

    // Initial bootstrap (or expired historyId): inspect 20 most recent messages
    if (messageIdsToInspect.length === 0) {
      const listRes = await fetch(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=20',
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      );
      const listJson = await listRes.json().catch(() => null);
      messageIdsToInspect = (listJson?.messages || []).map((m: any) => String(m.id));
    }

    const leads: any[] = await (db as any).$queryRawUnsafe(
      `SELECT id, email_normalized FROM public.sales_leads WHERE email_normalized IS NOT NULL`
    );
    const leadByEmail = new Map<string, string>();
    for (const l of leads || []) {
      if (l.email_normalized) leadByEmail.set(l.email_normalized, l.id);
    }

    let syncedNewActivities = 0;
    const myEmailNorm = normalizeEmail(googleEmail);

    for (const msgId of messageIdsToInspect) {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msgId}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      );
      const m = await msgRes.json().catch(() => null);
      if (!m) continue;
      const headers: Array<{ name: string; value: string }> = m.payload?.headers || [];
      const fromHdr = headers.find((h) => h.name.toLowerCase() === 'from')?.value || '';
      const toHdr = headers.find((h) => h.name.toLowerCase() === 'to')?.value || '';
      const subj = headers.find((h) => h.name.toLowerCase() === 'subject')?.value || '(No Subject)';

      const fromNorm = extractEmailAddress(fromHdr);
      const toNorm = extractEmailAddress(toHdr);
      const isOutbound = fromNorm === myEmailNorm;
      const counterparty = isOutbound ? toNorm : fromNorm;
      const matchedLeadId = counterparty ? leadByEmail.get(counterparty) || null : null;

      if (!matchedLeadId) continue;

      const inserted: number = await (db as any).$executeRawUnsafe(
        `INSERT INTO public.admin_gmail_activity_links (id, gmail_message_id, thread_id, account_id, credential_id, lead_id, direction, subject, counterparty_email, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
         ON CONFLICT (gmail_message_id) DO NOTHING`,
        newCrmId('gml'),
        msgId,
        m.threadId ? String(m.threadId) : null,
        accountId,
        admin.id,
        matchedLeadId,
        isOutbound ? 'OUTBOUND' : 'INBOUND',
        subj,
        counterparty
      );

      if (inserted > 0) {
        await (db as any).$executeRawUnsafe(
          `INSERT INTO public.sales_activities (id, lead_id, admin_id, admin_name, channel, outcome, notes, verification_source, dedupe_key, created_at)
           VALUES ($1,$2,$3,$4,'EMAIL',$5,$6,'PROVIDER_VERIFIED',$7,NOW())
           ON CONFLICT (dedupe_key) DO NOTHING`,
          newCrmId('act'),
          matchedLeadId,
          admin.id,
          admin.fullName || admin.username,
          isOutbound ? 'EMAIL_SENT' : 'REPLIED',
          `Synced Gmail (${isOutbound ? 'Sent' : 'Reply'}): ${subj}`,
          `gmail-sync-${msgId}`
        );
        syncedNewActivities += 1;
      }
    }

    if (latestHistoryId) {
      await (db as any).$executeRawUnsafe(
        `UPDATE public.admin_google_accounts
         SET gmail_history_id = $2, last_gmail_sync_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        accountId,
        latestHistoryId
      );
    }

    return NextResponse.json(
      {
        success: true,
        accountId,
        googleEmail,
        inspectedMessages: messageIdsToInspect.length,
        syncedNewActivities,
        historyId: latestHistoryId,
        message: `Gmail sync complete (${syncedNewActivities} new lead email activities matched).`,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Gmail synchronization failed.');
  }
}
