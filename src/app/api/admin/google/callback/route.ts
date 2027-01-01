import { NextResponse } from 'next/server';
import {
  exchangeGoogleCodeAndStore,
  verifyOAuthState,
} from '@/lib/googleWorkspace';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import { extractClientIp } from '@/lib/superAdminAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const errorParam = searchParams.get('error');

  if (errorParam) {
    return NextResponse.redirect(
      `vigilamcadmin://google-oauth?status=error&message=${encodeURIComponent(errorParam)}`
    );
  }

  if (!code || !state) {
    return NextResponse.json(
      { error: 'Missing OAuth authorization code or state.' },
      { status: 400 }
    );
  }

  const verified = verifyOAuthState(state);
  if (!verified) {
    return NextResponse.redirect(
      'vigilamcadmin://google-oauth?status=error&message=Invalid%20or%20expired%20OAuth%20state'
    );
  }

  try {
    const result = await exchangeGoogleCodeAndStore(
      code,
      verified.credentialId,
      verified.accountScope
    );

    await writeAdminAuditLog({
      adminId: verified.credentialId,
      adminEmail: result.googleEmail,
      action: 'UPDATE_ORG_FEATURES',
      targetType: 'USER',
      targetId: verified.credentialId,
      ipAddress: extractClientIp(request),
      actionDetails: {
        integration: 'GOOGLE_WORKSPACE',
        googleEmail: result.googleEmail,
      },
    }).catch(() => {});

    const separator = verified.returnScheme.includes('?') ? '&' : '?';
    return NextResponse.redirect(
      `${verified.returnScheme}${separator}status=connected&email=${encodeURIComponent(result.googleEmail)}`
    );
  } catch (err: any) {
    const msg = err?.message || 'Google Workspace connection failed';
    const separator = verified.returnScheme.includes('?') ? '&' : '?';
    return NextResponse.redirect(
      `${verified.returnScheme}${separator}status=error&message=${encodeURIComponent(msg)}`
    );
  }
}
