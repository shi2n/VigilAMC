import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getBaseUrl } from '@/lib/siteConfig';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GOOGLE_OAUTH_STATE_COOKIE = 'vigil_google_oauth_state';

function getOAuthStateSecret(): string {
  const base =
    process.env.GOOGLE_CLIENT_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXTAUTH_SECRET;
  if (base) {
    return crypto.createHmac('sha256', 'vigilamc:google-oauth-state:v1').update(base).digest('hex');
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL: Missing OAuth state signing secret in production.');
  }
  return 'vigilamc-dev-only-oauth-state-secret';
}

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//') || rawNext.includes('\\')) {
    return '/dashboard';
  }
  try {
    const resolved = new URL(rawNext, 'https://vigilamc.com');
    if (resolved.origin !== 'https://vigilamc.com') return '/dashboard';
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return '/dashboard';
  }
}

function getCallbackOrigin(request: Request): string {
  return getBaseUrl(request);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const configured = Boolean(clientId && clientSecret);
  const origin = getCallbackOrigin(request);
  const redirectUri = `${origin}/api/auth/google/callback`;

  // Lightweight capability check used by /login so Google Sign-In never breaks before env vars are set
  if (url.searchParams.get('check') === '1') {
    return NextResponse.json(
      { configured, redirectUri },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!configured) {
    return NextResponse.redirect(`${origin}/login?error=google_not_configured`);
  }

  const next = sanitizeNextPath(url.searchParams.get('next'));
  const state = crypto.randomBytes(24).toString('hex');
  const rawNonce = crypto.randomBytes(24).toString('hex');
  const hashedNonce = crypto.createHash('sha256').update(rawNonce).digest('hex');

  const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  googleAuthUrl.searchParams.set('client_id', clientId);
  googleAuthUrl.searchParams.set('redirect_uri', redirectUri);
  googleAuthUrl.searchParams.set('response_type', 'code');
  googleAuthUrl.searchParams.set('scope', 'openid email profile');
  googleAuthUrl.searchParams.set('access_type', 'offline');
  googleAuthUrl.searchParams.set('prompt', 'select_account');
  googleAuthUrl.searchParams.set('state', state);
  googleAuthUrl.searchParams.set('nonce', hashedNonce);

  const payloadB64 = Buffer.from(
    JSON.stringify({
      state,
      rawNonce,
      next,
      redirectUri,
      exp: Date.now() + 10 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOAuthStateSecret())
    .update(payloadB64)
    .digest('base64url');
  const cookiePayload = `${payloadB64}.${sig}`;

  const response = NextResponse.redirect(googleAuthUrl.toString(), 302);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, cookiePayload, {
    httpOnly: true,
    secure: origin.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/google',
    maxAge: 600,
  });

  return response;
}
