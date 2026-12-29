import crypto from 'crypto';
import { db } from '@/lib/db';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const TRUSTED_DEVICE_TTL_DAYS = 90;
export const TRUSTED_DEVICE_TTL_SECONDS = TRUSTED_DEVICE_TTL_DAYS * 24 * 60 * 60;
export const NATIVE_ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15-minute short-lived access token

export interface DeviceSessionRecord {
  id: string;
  credentialId: string;
  familyId: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  tokenHash: string;
  previousTokenHash: string | null;
  expiresAt: Date;
  lastUsedAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

let tableEnsured = false;

export async function ensureSuperAdminDeviceSessionsTable(): Promise<void> {
  if (tableEnsured) return;
  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.super_admin_device_sessions (
      id TEXT PRIMARY KEY,
      credential_id TEXT NOT NULL,
      family_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      device_name TEXT NOT NULL DEFAULT 'iPhone',
      platform TEXT NOT NULL DEFAULT 'ios',
      token_hash TEXT NOT NULL UNIQUE,
      previous_token_hash TEXT,
      expires_at TIMESTAMPTZ NOT NULL,
      last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMPTZ,
      revoked_reason TEXT,
      ip_address TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sa_dev_sessions_cred ON public.super_admin_device_sessions (credential_id);
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sa_dev_sessions_family ON public.super_admin_device_sessions (family_id);
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sa_dev_sessions_prev_hash ON public.super_admin_device_sessions (previous_token_hash);
  `);
  tableEnsured = true;
}

export function generateRefreshToken(): string {
  return `vsa_rt_${crypto.randomBytes(32).toString('hex')}`;
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createTrustedDeviceSession(input: {
  credentialId: string;
  deviceId: string;
  deviceName: string;
  ipAddress: string | null;
}): Promise<{
  sessionId: string;
  refreshToken: string;
  expiresAt: Date;
}> {
  await ensureSuperAdminDeviceSessionsTable();

  const sessionId = `sads_${crypto.randomBytes(12).toString('hex')}`;
  const familyId = `fam_${crypto.randomBytes(12).toString('hex')}`;
  const refreshToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(refreshToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + TRUSTED_DEVICE_TTL_SECONDS * 1000);

  // Revoke any older active session for the exact same deviceId so each physical iPhone has one clean trusted slot
  await (db as any).$executeRawUnsafe(
    `UPDATE public.super_admin_device_sessions
     SET revoked_at = $1, revoked_reason = 'REPLACED_BY_NEW_LOGIN'
     WHERE credential_id = $2 AND device_id = $3 AND revoked_at IS NULL`,
    now,
    input.credentialId,
    input.deviceId
  );

  await (db as any).$executeRawUnsafe(
    `INSERT INTO public.super_admin_device_sessions
      (id, credential_id, family_id, device_id, device_name, platform, token_hash, previous_token_hash, expires_at, last_used_at, ip_address, created_at)
     VALUES ($1, $2, $3, $4, $5, 'ios', $6, NULL, $7, $8, $9, $8)`,
    sessionId,
    input.credentialId,
    familyId,
    input.deviceId,
    input.deviceName || 'iPhone',
    tokenHash,
    expiresAt,
    now,
    input.ipAddress
  );

  return { sessionId, refreshToken, expiresAt };
}

export type RotateRefreshResult =
  | {
      ok: true;
      sessionId: string;
      credentialId: string;
      username: string;
      displayName: string;
      newRefreshToken: string;
      expiresAt: Date;
    }
  | {
      ok: false;
      status: 401 | 403;
      code:
        | 'INVALID_REFRESH_TOKEN'
        | 'REFRESH_TOKEN_REUSE'
        | 'SESSION_REVOKED'
        | 'SESSION_EXPIRED'
        | 'ACCOUNT_DISABLED';
      message: string;
    };

/**
 * Validates and rotates a Super Admin trusted-device refresh token.
 * Detects replay/reuse of previously rotated tokens and revokes the entire token family.
 */
export async function rotateTrustedDeviceRefreshToken(input: {
  refreshToken: string;
  ipAddress: string | null;
}): Promise<RotateRefreshResult> {
  await ensureSuperAdminDeviceSessionsTable();

  const raw = input.refreshToken.trim();
  if (!raw.startsWith('vsa_rt_') || raw.length < 40) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
      message: 'Refresh token is invalid. Please sign in again.',
    };
  }

  const incomingHash = hashRefreshToken(raw);
  const now = new Date();

  const rows: any[] = await (db as any).$queryRawUnsafe(
    `SELECT id, credential_id, family_id, device_id, device_name, token_hash, previous_token_hash, expires_at, revoked_at, revoked_reason
     FROM public.super_admin_device_sessions
     WHERE token_hash = $1 OR previous_token_hash = $1
     LIMIT 1`,
    incomingHash
  );

  const session = rows?.[0];
  if (!session) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
      message: 'Trusted device session not found. Please sign in again.',
    };
  }

  // Reuse detection: an already-rotated token was replayed -> revoke entire family!
  if (session.previous_token_hash === incomingHash && session.token_hash !== incomingHash) {
    await (db as any).$executeRawUnsafe(
      `UPDATE public.super_admin_device_sessions
       SET revoked_at = $1, revoked_reason = 'REFRESH_TOKEN_REUSE_DETECTED'
       WHERE family_id = $2 AND revoked_at IS NULL`,
      now,
      session.family_id
    );
    await writeAdminAuditLog({
      adminId: session.credential_id,
      adminEmail: 'super_admin',
      action: 'REVOKE_AGENCY_SESSIONS',
      targetType: 'SESSION',
      targetId: session.id,
      ipAddress: input.ipAddress,
      actionDetails: {
        securityEvent: 'REFRESH_TOKEN_REUSE_DETECTED',
        familyId: session.family_id,
        deviceName: session.device_name,
      },
    }).catch(() => {});

    return {
      ok: false,
      status: 401,
      code: 'REFRESH_TOKEN_REUSE',
      message: 'Security alert: this session was revoked due to token reuse. Please sign in again.',
    };
  }

  if (session.revoked_at) {
    return {
      ok: false,
      status: 401,
      code: 'SESSION_REVOKED',
      message: 'This trusted device session has been revoked. Please sign in again.',
    };
  }

  if (new Date(session.expires_at).getTime() <= now.getTime()) {
    return {
      ok: false,
      status: 401,
      code: 'SESSION_EXPIRED',
      message: 'Trusted device session expired after inactivity. Please sign in again.',
    };
  }

  // Verify SuperAdminCredential is still active in PostgreSQL
  const credential = await (db as any).superAdminCredential.findUnique({
    where: { id: session.credential_id },
    select: { id: true, username: true, displayName: true, isActive: true },
  });

  if (!credential) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
      message: 'Administrator account not found.',
    };
  }

  if (!credential.isActive) {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_DISABLED',
      message: 'Super Admin account is disabled.',
    };
  }

  // Rotate token & slide 90-day inactivity expiration forward
  const newRefreshToken = generateRefreshToken();
  const newHash = hashRefreshToken(newRefreshToken);
  const nextExpiresAt = new Date(now.getTime() + TRUSTED_DEVICE_TTL_SECONDS * 1000);

  const updatedCount: number = await (db as any).$executeRawUnsafe(
    `UPDATE public.super_admin_device_sessions
     SET previous_token_hash = token_hash,
         token_hash = $1,
         expires_at = $2,
         last_used_at = $3,
         ip_address = $4
     WHERE id = $5 AND token_hash = $6 AND revoked_at IS NULL`,
    newHash,
    nextExpiresAt,
    now,
    input.ipAddress,
    session.id,
    incomingHash
  );

  if (updatedCount !== 1) {
    return {
      ok: false,
      status: 401,
      code: 'REFRESH_TOKEN_REUSE',
      message: 'Session was rotated concurrently. Please sign in again.',
    };
  }

  return {
    ok: true,
    sessionId: session.id,
    credentialId: credential.id,
    username: credential.username,
    displayName: credential.displayName || 'Super Admin',
    newRefreshToken,
    expiresAt: nextExpiresAt,
  };
}

export async function listTrustedDeviceSessions(credentialId: string) {
  await ensureSuperAdminDeviceSessionsTable();
  const rows: any[] = await (db as any).$queryRawUnsafe(
    `SELECT id, device_id, device_name, platform, expires_at, last_used_at, revoked_at, revoked_reason, ip_address, created_at
     FROM public.super_admin_device_sessions
     WHERE credential_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
     ORDER BY last_used_at DESC
     LIMIT 30`,
    credentialId
  );
  return rows.map((r) => ({
    id: r.id,
    deviceId: r.device_id,
    deviceName: r.device_name,
    platform: r.platform,
    expiresAt: r.expires_at,
    lastUsedAt: r.last_used_at,
    ipAddress: r.ip_address,
    createdAt: r.created_at,
  }));
}

export async function revokeTrustedDeviceSession(input: {
  credentialId: string;
  sessionId?: string;
  refreshToken?: string;
  revokeAll?: boolean;
  reason?: string;
}) {
  await ensureSuperAdminDeviceSessionsTable();
  const now = new Date();
  const reason = input.reason || 'USER_LOGOUT';

  if (input.revokeAll) {
    await (db as any).$executeRawUnsafe(
      `UPDATE public.super_admin_device_sessions
       SET revoked_at = $1, revoked_reason = $2
       WHERE credential_id = $3 AND revoked_at IS NULL`,
      now,
      reason,
      input.credentialId
    );
    return;
  }

  if (input.sessionId) {
    await (db as any).$executeRawUnsafe(
      `UPDATE public.super_admin_device_sessions
       SET revoked_at = $1, revoked_reason = $2
       WHERE credential_id = $3 AND id = $4 AND revoked_at IS NULL`,
      now,
      reason,
      input.credentialId,
      input.sessionId
    );
    return;
  }

  if (input.refreshToken) {
    const hash = hashRefreshToken(input.refreshToken.trim());
    await (db as any).$executeRawUnsafe(
      `UPDATE public.super_admin_device_sessions
       SET revoked_at = $1, revoked_reason = $2
       WHERE (token_hash = $3 OR previous_token_hash = $3) AND revoked_at IS NULL`,
      now,
      reason,
      hash
    );
  }
}
