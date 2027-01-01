import crypto from 'crypto';
import { db } from '@/lib/db';
import { getAdminRoleAndPermissions } from '@/lib/salesCrmDb';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

export const GOOGLE_WORKSPACE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
];

export type GoogleAccountScope = 'PERSONAL' | 'CENTRAL_BUSINESS';

let workspaceTablesEnsured = false;

export async function ensureGoogleWorkspaceTables(): Promise<void> {
  if (workspaceTablesEnsured) return;

  // Multi-account table supporting both individual Founder/Co-Founder accounts AND shared Central Business accounts
  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.admin_google_accounts (
      id TEXT PRIMARY KEY,
      credential_id TEXT NOT NULL,
      google_email TEXT NOT NULL,
      google_name TEXT,
      account_scope TEXT NOT NULL DEFAULT 'PERSONAL',
      access_token_enc TEXT NOT NULL,
      refresh_token_enc TEXT,
      scopes TEXT NOT NULL,
      token_expires_at TIMESTAMPTZ,
      gmail_history_id TEXT,
      last_gmail_sync_at TIMESTAMPTZ,
      connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (credential_id, google_email)
    );
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_admin_google_accounts_cred ON public.admin_google_accounts (credential_id);
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_admin_google_accounts_scope ON public.admin_google_accounts (account_scope);
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.admin_google_sheet_syncs (
      id TEXT PRIMARY KEY,
      credential_id TEXT NOT NULL,
      account_id TEXT,
      spreadsheet_id TEXT NOT NULL,
      spreadsheet_name TEXT NOT NULL,
      sheet_tab TEXT,
      sync_direction TEXT NOT NULL DEFAULT 'IMPORT',
      row_count INT NOT NULL DEFAULT 0,
      last_modified_time TEXT,
      last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.admin_gmail_activity_links (
      id TEXT PRIMARY KEY,
      gmail_message_id TEXT NOT NULL UNIQUE,
      thread_id TEXT,
      account_id TEXT,
      credential_id TEXT NOT NULL,
      lead_id TEXT,
      direction TEXT NOT NULL DEFAULT 'OUTBOUND',
      subject TEXT,
      counterparty_email TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  workspaceTablesEnsured = true;
}

export function getGoogleOAuthConfig() {
  const clientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.GOOGLE_OAUTH_CLIENT_ID ||
    ''
  ).trim();
  const clientSecret = (
    process.env.GOOGLE_CLIENT_SECRET ||
    process.env.GOOGLE_OAUTH_CLIENT_SECRET ||
    ''
  ).trim();
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : 'https://www.vigilamc.com')
  ).replace(/\/$/, '');

  const redirectUri = (
    process.env.GOOGLE_OAUTH_REDIRECT_URI ||
    `${baseUrl}/api/admin/google/callback`
  ).trim();

  if (!clientId || !clientSecret) {
    return {
      configured: false as const,
      clientId: '',
      clientSecret: '',
      redirectUri,
    };
  }

  return {
    configured: true as const,
    clientId,
    clientSecret,
    redirectUri,
  };
}

function getEncryptionKey(): Buffer {
  const raw =
    process.env.GOOGLE_WORKSPACE_ENCRYPTION_KEY ||
    process.env.SUPER_ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.DATABASE_URL ||
    'vigilamc-dev-google-workspace-key';
  return crypto.createHash('sha256').update(`vigilamc:gws:v1:${raw}`).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(encoded: string): string {
  const [ivB64, tagB64, dataB64] = encoded.split('.');
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Malformed encrypted token');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(ivB64, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function signOAuthState(payload: {
  credentialId: string;
  accountScope: GoogleAccountScope;
  returnScheme: string;
}): string {
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      nonce: crypto.randomBytes(8).toString('hex'),
      exp: Math.floor(Date.now() / 1000) + 600,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getEncryptionKey())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifyOAuthState(
  state: string
): { credentialId: string; accountScope: GoogleAccountScope; returnScheme: string } | null {
  try {
    const [body, sig] = state.split('.');
    if (!body || !sig) return null;
    const expected = crypto
      .createHmac('sha256', getEncryptionKey())
      .update(body)
      .digest('base64url');
    if (
      sig.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    ) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed?.credentialId || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      credentialId: String(parsed.credentialId),
      accountScope: parsed.accountScope === 'CENTRAL_BUSINESS' ? 'CENTRAL_BUSINESS' : 'PERSONAL',
      returnScheme: String(parsed.returnScheme || 'vigilamcadmin://google-oauth'),
    };
  } catch {
    return null;
  }
}

export function buildGoogleOAuthUrl(
  credentialId: string,
  accountScope: GoogleAccountScope = 'PERSONAL',
  returnScheme = 'vigilamcadmin://google-oauth'
): string {
  const cfg = getGoogleOAuthConfig();
  const state = signOAuthState({ credentialId, accountScope, returnScheme });
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: GOOGLE_WORKSPACE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleCodeAndStore(
  code: string,
  credentialId: string,
  accountScope: GoogleAccountScope = 'PERSONAL'
) {
  await ensureGoogleWorkspaceTables();
  const cfg = getGoogleOAuthConfig();
  if (!cfg.configured) {
    throw new Error('Google OAuth credentials are not configured on the server.');
  }

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenJson = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !tokenJson?.access_token) {
    throw new Error(tokenJson?.error_description || tokenJson?.error || 'Google token exchange failed.');
  }

  const userRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const userJson = await userRes.json().catch(() => null);
  const googleEmail = String(userJson?.email || 'connected@gmail.com').toLowerCase();
  const googleName = userJson?.name ? String(userJson.name) : null;

  const expiresAt = new Date(Date.now() + Number(tokenJson.expires_in || 3600) * 1000);
  const accessEnc = encryptSecret(String(tokenJson.access_token));
  const refreshEnc = tokenJson.refresh_token
    ? encryptSecret(String(tokenJson.refresh_token))
    : null;
  const accountId = `gacc_${crypto.randomBytes(10).toString('hex')}`;

  await (db as any).$executeRawUnsafe(
    `INSERT INTO public.admin_google_accounts (
      id, credential_id, google_email, google_name, account_scope, access_token_enc, refresh_token_enc, scopes, token_expires_at, connected_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW(),NOW())
    ON CONFLICT (credential_id, google_email) DO UPDATE SET
      google_name = EXCLUDED.google_name,
      account_scope = EXCLUDED.account_scope,
      access_token_enc = EXCLUDED.access_token_enc,
      refresh_token_enc = COALESCE(EXCLUDED.refresh_token_enc, public.admin_google_accounts.refresh_token_enc),
      scopes = EXCLUDED.scopes,
      token_expires_at = EXCLUDED.token_expires_at,
      updated_at = NOW()`,
    accountId,
    credentialId,
    googleEmail,
    googleName,
    accountScope,
    accessEnc,
    refreshEnc,
    String(tokenJson.scope || GOOGLE_WORKSPACE_SCOPES.join(' ')),
    expiresAt
  );

  return { googleEmail, googleName, accountScope };
}

/**
 * Lists all Google accounts accessible to this administrator:
 * - All of their own PERSONAL accounts
 * - Any CENTRAL_BUSINESS accounts if they have canManageLeads or Founder access
 * Enforces strict multi-admin account isolation.
 */
export async function listAccessibleGoogleAccounts(credentialId: string) {
  await ensureGoogleWorkspaceTables();
  const rolePerm = await getAdminRoleAndPermissions(credentialId);
  const canUseCentral = rolePerm.roleType === 'FOUNDER' || rolePerm.permissions.canManageLeads;

  const rows: any[] = canUseCentral
    ? await (db as any).$queryRawUnsafe(
        `SELECT id, credential_id, google_email, google_name, account_scope, scopes, gmail_history_id, last_gmail_sync_at, connected_at
         FROM public.admin_google_accounts
         WHERE credential_id = $1 OR account_scope = 'CENTRAL_BUSINESS'
         ORDER BY account_scope DESC, connected_at ASC`,
        credentialId
      )
    : await (db as any).$queryRawUnsafe(
        `SELECT id, credential_id, google_email, google_name, account_scope, scopes, gmail_history_id, last_gmail_sync_at, connected_at
         FROM public.admin_google_accounts
         WHERE credential_id = $1
         ORDER BY connected_at ASC`,
        credentialId
      );

  return (rows || []).map((r: any) => ({
    id: r.id,
    credentialId: r.credential_id,
    isOwner: r.credential_id === credentialId,
    googleEmail: r.google_email,
    googleName: r.google_name,
    accountScope: r.account_scope as GoogleAccountScope,
    scopes: String(r.scopes || '').split(' ').filter(Boolean),
    gmailHistoryId: r.gmail_history_id || null,
    lastGmailSyncAt: r.last_gmail_sync_at || null,
    connectedAt: r.connected_at,
  }));
}

export async function getValidGoogleAccessToken(
  credentialId: string,
  accountId?: string | null
): Promise<{
  accountId: string;
  accessToken: string;
  googleEmail: string;
  accountScope: GoogleAccountScope;
  gmailHistoryId: string | null;
}> {
  await ensureGoogleWorkspaceTables();
  const rolePerm = await getAdminRoleAndPermissions(credentialId);
  const canUseCentral = rolePerm.roleType === 'FOUNDER' || rolePerm.permissions.canManageLeads;

  let rows: any[];
  if (accountId) {
    rows = await (db as any).$queryRawUnsafe(
      `SELECT * FROM public.admin_google_accounts WHERE id = $1 LIMIT 1`,
      accountId
    );
    const found = rows?.[0];
    if (!found) {
      throw new Error('Selected Google account not found.');
    }
    const allowed =
      found.credential_id === credentialId ||
      (found.account_scope === 'CENTRAL_BUSINESS' && canUseCentral);
    if (!allowed) {
      throw new Error('FORBIDDEN: You do not have permission to access another administrator’s personal Google account.');
    }
  } else {
    rows = canUseCentral
      ? await (db as any).$queryRawUnsafe(
          `SELECT * FROM public.admin_google_accounts
           WHERE credential_id = $1 OR account_scope = 'CENTRAL_BUSINESS'
           ORDER BY CASE WHEN credential_id = $1 THEN 0 ELSE 1 END, connected_at ASC
           LIMIT 1`,
          credentialId
        )
      : await (db as any).$queryRawUnsafe(
          `SELECT * FROM public.admin_google_accounts WHERE credential_id = $1 ORDER BY connected_at ASC LIMIT 1`,
          credentialId
        );
  }

  const conn = rows?.[0];
  if (!conn) {
    throw new Error('Google Workspace is not connected for this administrator.');
  }

  const expiresMs = conn.token_expires_at ? new Date(conn.token_expires_at).getTime() : 0;
  if (expiresMs > Date.now() + 90_000) {
    return {
      accountId: conn.id,
      accessToken: decryptSecret(conn.access_token_enc),
      googleEmail: conn.google_email,
      accountScope: conn.account_scope,
      gmailHistoryId: conn.gmail_history_id || null,
    };
  }

  if (!conn.refresh_token_enc) {
    throw new Error('Google refresh token missing. Please reconnect this Google account.');
  }

  const cfg = getGoogleOAuthConfig();
  if (!cfg.configured) {
    throw new Error('Google OAuth server credentials are not configured.');
  }

  const refreshToken = decryptSecret(conn.refresh_token_enc);
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    throw new Error('Google session expired. Please reconnect your Google account.');
  }

  const nextExpiresAt = new Date(Date.now() + Number(data.expires_in || 3600) * 1000);
  await (db as any).$executeRawUnsafe(
    `UPDATE public.admin_google_accounts
     SET access_token_enc = $2, token_expires_at = $3, updated_at = NOW()
     WHERE id = $1`,
    conn.id,
    encryptSecret(String(data.access_token)),
    nextExpiresAt
  );

  return {
    accountId: conn.id,
    accessToken: String(data.access_token),
    googleEmail: conn.google_email,
    accountScope: conn.account_scope,
    gmailHistoryId: conn.gmail_history_id || null,
  };
}

export async function disconnectGoogleWorkspace(
  credentialId: string,
  accountId?: string | null
): Promise<void> {
  await ensureGoogleWorkspaceTables();
  const rolePerm = await getAdminRoleAndPermissions(credentialId);

  const rows: any[] = accountId
    ? await (db as any).$queryRawUnsafe(
        `SELECT id, credential_id, account_scope, access_token_enc FROM public.admin_google_accounts WHERE id = $1 LIMIT 1`,
        accountId
      )
    : await (db as any).$queryRawUnsafe(
        `SELECT id, credential_id, account_scope, access_token_enc FROM public.admin_google_accounts WHERE credential_id = $1`,
        credentialId
      );

  for (const row of rows || []) {
    const canDelete =
      row.credential_id === credentialId ||
      (row.account_scope === 'CENTRAL_BUSINESS' && rolePerm.roleType === 'FOUNDER');
    if (!canDelete) {
      throw new Error('FORBIDDEN: Only the account owner or Founder can disconnect this Google account.');
    }
    if (row.access_token_enc) {
      try {
        const token = decryptSecret(row.access_token_enc);
        await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(token)}`, { method: 'POST' });
      } catch {}
    }
    await (db as any).$executeRawUnsafe(
      `DELETE FROM public.admin_google_accounts WHERE id = $1`,
      row.id
    );
  }
}
