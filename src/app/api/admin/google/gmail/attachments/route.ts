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

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureGoogleWorkspaceTables();

    const { searchParams } = new URL(request.url);
    const messageId = searchParams.get('messageId');
    const attachmentId = searchParams.get('attachmentId');
    const accountId = searchParams.get('accountId');
    const filename = (searchParams.get('filename') || 'attachment.bin').replace(/["\r\n/\\]/g, '_');
    const mimeType = searchParams.get('mimeType') || 'application/octet-stream';

    if (!messageId || !attachmentId) {
      return NextResponse.json(
        { error: 'messageId and attachmentId are required.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const { accessToken } = await getValidGoogleAccessToken(admin.id, accountId);

    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.data) {
      return NextResponse.json(
        { error: data?.error?.message || 'Failed to download Gmail attachment.' },
        { status: 502, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const bytes = Buffer.from(
      String(data.data).replace(/-/g, '+').replace(/_/g, '/'),
      'base64'
    );

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        ...SUPER_ADMIN_NO_STORE_HEADERS,
        'Content-Type': mimeType,
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to download Gmail attachment.');
  }
}
