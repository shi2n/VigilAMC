import { NextResponse } from 'next/server';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  ensureGoogleWorkspaceTables,
  getValidGoogleAccessToken,
} from '@/lib/googleWorkspace';

export const dynamic = 'force-dynamic';

function extractHeader(headers: Array<{ name: string; value: string }>, key: string): string {
  return headers.find((h) => h.name.toLowerCase() === key.toLowerCase())?.value || '';
}

function decodeBase64Url(data?: string): string {
  if (!data) return '';
  try {
    return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function walkParts(
  part: any,
  out: {
    plainText: string;
    htmlText: string;
    attachments: Array<{
      attachmentId: string;
      filename: string;
      mimeType: string;
      size: number;
    }>;
  }
) {
  if (!part) return;
  const filename = String(part.filename || '').trim();
  if (filename && part.body?.attachmentId) {
    out.attachments.push({
      attachmentId: String(part.body.attachmentId),
      filename,
      mimeType: String(part.mimeType || 'application/octet-stream'),
      size: Number(part.body.size || 0),
    });
  } else if (part.mimeType === 'text/plain' && part.body?.data && !out.plainText) {
    out.plainText = decodeBase64Url(part.body.data);
  } else if (part.mimeType === 'text/html' && part.body?.data && !out.htmlText) {
    out.htmlText = decodeBase64Url(part.body.data);
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      walkParts(child, out);
    }
  }
}

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const { accountId: resolvedAccountId, accessToken, googleEmail } =
      await getValidGoogleAccessToken(admin.id, accountId);

    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(context.params.id)}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );
    const msg = await res.json().catch(() => null);
    if (!res.ok || !msg) {
      return NextResponse.json(
        { error: msg?.error?.message || 'Failed to load Gmail message.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const headers = msg.payload?.headers || [];
    const extracted = { plainText: '', htmlText: '', attachments: [] as any[] };
    walkParts(msg.payload, extracted);

    const bodyText =
      extracted.plainText ||
      extracted.htmlText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() ||
      msg.snippet ||
      '';

    return NextResponse.json(
      {
        success: true,
        accountId: resolvedAccountId,
        googleEmail,
        message: {
          id: msg.id,
          threadId: msg.threadId,
          messageIdHeader: extractHeader(headers, 'Message-ID') || null,
          referencesHeader: extractHeader(headers, 'References') || null,
          from: extractHeader(headers, 'From'),
          to: extractHeader(headers, 'To'),
          cc: extractHeader(headers, 'Cc') || null,
          subject: extractHeader(headers, 'Subject') || '(No Subject)',
          date: extractHeader(headers, 'Date'),
          bodyText,
          attachments: extracted.attachments,
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to fetch Gmail message details.');
  }
}
