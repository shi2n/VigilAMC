import crypto from 'crypto';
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
import { ensureSalesCrmTables, newCrmId } from '@/lib/salesCrmDb';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

const sendGmailSchema = z.object({
  accountId: z.string().nullable().optional(),
  to: z.string().trim().min(3).max(500),
  cc: z.string().trim().max(500).nullable().optional(),
  bcc: z.string().trim().max(500).nullable().optional(),
  subject: z.string().trim().min(1).max(240),
  body: z.string().trim().min(1).max(25000),
  threadId: z.string().trim().max(120).nullable().optional(),
  inReplyTo: z.string().trim().max(240).nullable().optional(),
  references: z.string().trim().max(1000).nullable().optional(),
  leadId: z.string().nullable().optional(),
  attachments: z
    .array(
      z.object({
        filename: z.string().trim().min(1).max(180),
        mimeType: z.string().trim().min(1).max(120),
        contentBase64: z.string().min(1).max(10_000_000),
      })
    )
    .max(5)
    .optional(),
});

function extractHeader(headers: Array<{ name: string; value: string }>, key: string): string {
  return headers.find((h) => h.name.toLowerCase() === key.toLowerCase())?.value || '';
}

function buildMimeMessage(input: {
  from: string;
  to: string;
  cc?: string | null;
  bcc?: string | null;
  subject: string;
  body: string;
  inReplyTo?: string | null;
  references?: string | null;
  attachments?: Array<{ filename: string; mimeType: string; contentBase64: string }>;
}): string {
  const headers = [
    `From: ${input.from}`,
    `To: ${input.to}`,
    ...(input.cc && input.cc.trim() ? [`Cc: ${input.cc.trim()}`] : []),
    ...(input.bcc && input.bcc.trim() ? [`Bcc: ${input.bcc.trim()}`] : []),
    `Subject: =?UTF-8?B?${Buffer.from(input.subject, 'utf8').toString('base64')}?=`,
    ...(input.inReplyTo ? [`In-Reply-To: ${input.inReplyTo}`] : []),
    ...(input.references ? [`References: ${input.references}`] : []),
    'MIME-Version: 1.0',
  ];

  if (!input.attachments || input.attachments.length === 0) {
    return [
      ...headers,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      input.body,
    ].join('\r\n');
  }

  const boundary = `vigil_boundary_${crypto.randomBytes(8).toString('hex')}`;
  const parts: string[] = [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    input.body,
  ];

  for (const att of input.attachments) {
    const safeName = att.filename.replace(/["\r\n]/g, '_');
    parts.push(
      `--${boundary}`,
      `Content-Type: ${att.mimeType}; name="${safeName}"`,
      `Content-Disposition: attachment; filename="${safeName}"`,
      'Content-Transfer-Encoding: base64',
      '',
      att.contentBase64.replace(/\s+/g, '')
    );
  }
  parts.push(`--${boundary}--`);
  return parts.join('\r\n');
}

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const mailbox = (searchParams.get('mailbox') || 'INBOX').toUpperCase(); // INBOX | SENT | ALL
    const q = (searchParams.get('q') || '').trim();
    const leadEmail = (searchParams.get('leadEmail') || '').trim();

    const { accountId: resolvedAccountId, accessToken, googleEmail, accountScope } =
      await getValidGoogleAccessToken(admin.id, accountId);

    const listParams = new URLSearchParams({ maxResults: '25' });
    if (mailbox === 'INBOX') listParams.set('labelIds', 'INBOX');
    else if (mailbox === 'SENT') listParams.set('labelIds', 'SENT');

    const queryStr = leadEmail ? `(from:${leadEmail} OR to:${leadEmail})` : q;
    if (queryStr) listParams.set('q', queryStr);

    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?${listParams.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );
    const listJson = await listRes.json().catch(() => null);
    if (!listRes.ok) {
      return NextResponse.json(
        { error: listJson?.error?.message || 'Failed to read Gmail mailbox.' },
        { status: listRes.status === 401 ? 401 : 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const messageIds: string[] = (listJson?.messages || []).slice(0, 25).map((m: any) => m.id);
    const messages = await Promise.all(
      messageIds.map(async (id) => {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID`,
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
        );
        const m = await msgRes.json().catch(() => null);
        if (!m) return null;
        const headers = m.payload?.headers || [];
        return {
          id: m.id,
          threadId: m.threadId,
          messageIdHeader: extractHeader(headers, 'Message-ID') || null,
          from: extractHeader(headers, 'From'),
          to: extractHeader(headers, 'To'),
          cc: extractHeader(headers, 'Cc') || null,
          subject: extractHeader(headers, 'Subject') || '(No Subject)',
          date: extractHeader(headers, 'Date'),
          snippet: m.snippet || '',
          isUnread: Array.isArray(m.labelIds) && m.labelIds.includes('UNREAD'),
          isSent: Array.isArray(m.labelIds) && m.labelIds.includes('SENT'),
        };
      })
    );

    return NextResponse.json(
      {
        success: true,
        accountId: resolvedAccountId,
        googleEmail,
        accountScope,
        mailbox,
        messages: messages.filter(Boolean),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    if (error?.message?.startsWith('FORBIDDEN')) {
      return NextResponse.json(
        { error: error.message, code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    if (error?.message?.includes('not connected')) {
      return NextResponse.json(
        { error: error.message, code: 'GOOGLE_NOT_CONNECTED' },
        { status: 412, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    return handleSuperAdminError(error, 'Failed to fetch Gmail messages.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => null);
    const parsed = sendGmailSchema.parse(body);

    const { accountId, accessToken, googleEmail } = await getValidGoogleAccessToken(
      admin.id,
      parsed.accountId
    );

    const mime = buildMimeMessage({
      from: googleEmail,
      to: parsed.to,
      cc: parsed.cc,
      bcc: parsed.bcc,
      subject: parsed.subject,
      body: parsed.body,
      inReplyTo: parsed.inReplyTo,
      references: parsed.references || parsed.inReplyTo,
      attachments: parsed.attachments,
    });
    const rawMime = Buffer.from(mime, 'utf8').toString('base64url');

    const sendPayload: Record<string, unknown> = { raw: rawMime };
    if (parsed.threadId) sendPayload.threadId = parsed.threadId;

    const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(sendPayload),
    });
    const sendJson = await sendRes.json().catch(() => null);
    if (!sendRes.ok || !sendJson?.id) {
      return NextResponse.json(
        { error: sendJson?.error?.message || 'Gmail failed to send message.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.admin_gmail_activity_links (id, gmail_message_id, thread_id, account_id, credential_id, lead_id, direction, subject, counterparty_email, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,'OUTBOUND',$7,$8,NOW())
       ON CONFLICT (gmail_message_id) DO NOTHING`,
      newCrmId('gml'),
      String(sendJson.id),
      sendJson.threadId ? String(sendJson.threadId) : parsed.threadId ?? null,
      accountId,
      admin.id,
      parsed.leadId ?? null,
      parsed.subject,
      parsed.to
    );

    if (parsed.leadId) {
      await (db as any).$executeRawUnsafe(
        `INSERT INTO public.sales_activities (id, lead_id, admin_id, admin_name, channel, outcome, notes, verification_source, dedupe_key, created_at)
         VALUES ($1,$2,$3,$4,'EMAIL','EMAIL_SENT',$5,'PROVIDER_VERIFIED',$6,NOW())
         ON CONFLICT (dedupe_key) DO NOTHING`,
        newCrmId('act'),
        parsed.leadId,
        admin.id,
        admin.fullName || admin.username,
        `Gmail (${googleEmail}): ${parsed.subject}`,
        `gmail-${sendJson.id}`
      );
    }

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'UPDATE_ORG_FEATURES',
      targetType: 'USER',
      targetId: parsed.leadId || String(sendJson.id),
      ipAddress,
      actionDetails: {
        integration: 'GMAIL_SEND',
        from: googleEmail,
        to: parsed.to,
        hasCc: Boolean(parsed.cc),
        hasBcc: Boolean(parsed.bcc),
        hasThreadReply: Boolean(parsed.threadId),
        attachmentCount: parsed.attachments?.length ?? 0,
      },
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        gmailMessageId: sendJson.id,
        threadId: sendJson.threadId || parsed.threadId || null,
        message: `Email sent via ${googleEmail}.`,
      },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    if (error?.message?.startsWith('FORBIDDEN')) {
      return NextResponse.json(
        { error: error.message, code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    if (error?.message?.includes('not connected')) {
      return NextResponse.json(
        { error: error.message, code: 'GOOGLE_NOT_CONNECTED' },
        { status: 412, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    return handleSuperAdminError(error, 'Failed to send Gmail message.');
  }
}
