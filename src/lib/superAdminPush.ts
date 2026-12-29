import crypto from 'crypto';
import http2 from 'http2';
import { db } from '@/lib/db';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export type SuperAdminPushEventType =
  | 'NEW_AGENCY_REGISTRATION'
  | 'USER_LOGIN'
  | 'NEW_WEBSITE_ENQUIRY'
  | 'NEW_DEMO_REQUEST'
  | 'NEW_SUBSCRIPTION'
  | 'PAYMENT_RECEIVED'
  | 'PAYMENT_FAILED'
  | 'FREE_TRIAL_STARTED'
  | 'FREE_TRIAL_EXPIRING'
  | 'SUBSCRIPTION_CANCELLED'
  | 'SUBSCRIPTION_RENEWED'
  | 'NEW_SUPPORT_REQUEST'
  | 'NEW_FEEDBACK_RECEIVED'
  | 'ACCOUNT_DELETION_REQUEST'
  | 'CRITICAL_SYSTEM_ERROR';

export interface SuperAdminPushPreferences {
  newAgencyRegistration?: boolean;
  userLogin?: boolean;
  newWebsiteEnquiry?: boolean;
  newDemoRequest?: boolean;
  newSubscription?: boolean;
  paymentReceived?: boolean;
  paymentFailed?: boolean;
  freeTrialStarted?: boolean;
  freeTrialExpiring?: boolean;
  subscriptionCancelled?: boolean;
  subscriptionRenewed?: boolean;
  newSupportRequest?: boolean;
  newFeedbackReceived?: boolean;
  accountDeletionRequest?: boolean;
  criticalSystemError?: boolean;
  loginNotifyOwners?: boolean;
  loginNotifyTechnicians?: boolean;
  loginNotifyClients?: boolean;
  loginFrequency?: 'EVERY_LOGIN' | 'FIRST_OF_DAY';
  privacyFriendlyLockScreen?: boolean;
}

export interface SuperAdminPushInput {
  eventType: SuperAdminPushEventType;
  title: string;
  body: string;
  route: 'overview' | 'agency' | 'revenue' | 'inbox' | 'system_health';
  entityId?: string | null;
  dedupeKey?: string | null;
  loginRole?: 'ORG_ADMIN' | 'TECHNICIAN' | 'CLIENT';
}

const EVENT_TO_PREF_KEY: Record<SuperAdminPushEventType, keyof SuperAdminPushPreferences> = {
  NEW_AGENCY_REGISTRATION: 'newAgencyRegistration',
  USER_LOGIN: 'userLogin',
  NEW_WEBSITE_ENQUIRY: 'newWebsiteEnquiry',
  NEW_DEMO_REQUEST: 'newDemoRequest',
  NEW_SUBSCRIPTION: 'newSubscription',
  PAYMENT_RECEIVED: 'paymentReceived',
  PAYMENT_FAILED: 'paymentFailed',
  FREE_TRIAL_STARTED: 'freeTrialStarted',
  FREE_TRIAL_EXPIRING: 'freeTrialExpiring',
  SUBSCRIPTION_CANCELLED: 'subscriptionCancelled',
  SUBSCRIPTION_RENEWED: 'subscriptionRenewed',
  NEW_SUPPORT_REQUEST: 'newSupportRequest',
  NEW_FEEDBACK_RECEIVED: 'newFeedbackReceived',
  ACCOUNT_DELETION_REQUEST: 'accountDeletionRequest',
  CRITICAL_SYSTEM_ERROR: 'criticalSystemError',
};

const APNS_HOSTS = {
  production: 'https://api.push.apple.com',
  sandbox: 'https://api.sandbox.push.apple.com',
} as const;

let cachedJwt: { token: string; issuedAt: number; keyId: string } | null = null;

function base64url(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input) : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function getSuperAdminApnsConfig() {
  const keyId = (process.env.APNS_KEY_ID || '').trim();
  const teamId = (process.env.APNS_TEAM_ID || '').trim();
  const bundleId = (
    process.env.APNS_SUPER_ADMIN_BUNDLE_ID ||
    process.env.APNS_BUNDLE_ID ||
    'com.vigilamc.superadmin'
  ).trim();
  let privateKey = (process.env.APNS_PRIVATE_KEY || '').trim();

  if (!keyId || !teamId || !privateKey) return null;

  if (!privateKey.includes('BEGIN PRIVATE KEY')) {
    try {
      privateKey = Buffer.from(privateKey, 'base64').toString('utf8').trim();
    } catch {
      return null;
    }
  }
  privateKey = privateKey.replace(/\\n/g, '\n');

  return { keyId, teamId, bundleId, privateKey };
}

export function isSuperAdminApnsConfigured(): boolean {
  return getSuperAdminApnsConfig() !== null;
}

function getProviderJwt(cfg: NonNullable<ReturnType<typeof getSuperAdminApnsConfig>>): string {
  const now = Math.floor(Date.now() / 1000);
  if (cachedJwt && cachedJwt.keyId === cfg.keyId && now - cachedJwt.issuedAt < 50 * 60) {
    return cachedJwt.token;
  }
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: cfg.keyId }));
  const claims = base64url(JSON.stringify({ iss: cfg.teamId, iat: now }));
  const signingInput = `${header}.${claims}`;
  const sig = crypto.sign('sha256', Buffer.from(signingInput), {
    key: cfg.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  const token = `${signingInput}.${base64url(sig)}`;
  cachedJwt = { token, issuedAt: now, keyId: cfg.keyId };
  return token;
}

function postApnsHttp2(
  env: 'production' | 'sandbox',
  deviceToken: string,
  headers: Record<string, string>,
  payloadJson: string
): Promise<{ ok: boolean; status: number; reason?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const client = http2.connect(APNS_HOSTS[env]);
    const finish = (res: { ok: boolean; status: number; reason?: string }) => {
      if (settled) return;
      settled = true;
      client.close();
      resolve(res);
    };
    client.on('error', (err) => finish({ ok: false, status: 0, reason: err.message }));
    client.setTimeout(10_000, () => {
      client.destroy();
      finish({ ok: false, status: 0, reason: 'TIMEOUT' });
    });

    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${deviceToken}`,
      ...headers,
    });
    let status = 0;
    let raw = '';
    req.setEncoding('utf8');
    req.on('response', (h) => {
      status = Number(h[':status']) || 0;
    });
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      let reason: string | undefined;
      try {
        reason = raw ? JSON.parse(raw).reason : undefined;
      } catch {}
      finish({ ok: status === 200, status, reason });
    });
    req.on('error', (err) => finish({ ok: false, status: 0, reason: err.message }));
    req.end(payloadJson);
  });
}

export async function getRegisteredSuperAdminDevices(): Promise<
  Array<{
    token: string;
    deviceName: string;
    apsEnvironment: 'production' | 'sandbox';
    preferences: SuperAdminPushPreferences;
  }>
> {
  const logs = await (db as any).adminAuditLog.findMany({
    where: { action: 'REGISTER_ADMIN_PUSH_TOKEN' },
    orderBy: { timestamp: 'desc' },
    take: 25,
  });

  const byToken = new Map<
    string,
    {
      token: string;
      deviceName: string;
      apsEnvironment: 'production' | 'sandbox';
      preferences: SuperAdminPushPreferences;
    }
  >();

  for (const log of logs) {
    const details = (log.actionDetails || {}) as Record<string, any>;
    const token = typeof details.apnsToken === 'string' ? details.apnsToken.trim() : '';
    if (!token || byToken.has(token)) continue;
    byToken.set(token, {
      token,
      deviceName: details.deviceName || 'iPhone',
      apsEnvironment: details.apsEnvironment === 'production' ? 'production' : 'sandbox',
      preferences: (details.preferences || {}) as SuperAdminPushPreferences,
    });
  }

  return Array.from(byToken.values());
}

function shouldNotifyDevice(
  prefs: SuperAdminPushPreferences,
  input: SuperAdminPushInput
): boolean {
  const key = EVENT_TO_PREF_KEY[input.eventType];
  if (prefs[key] === false) return false;

  if (input.eventType === 'USER_LOGIN' && input.loginRole) {
    if (input.loginRole === 'ORG_ADMIN' && prefs.loginNotifyOwners === false) return false;
    if (input.loginRole === 'TECHNICIAN' && prefs.loginNotifyTechnicians === false) return false;
    if (input.loginRole === 'CLIENT' && prefs.loginNotifyClients === false) return false;
  }
  return true;
}

/**
 * Dispatches a real-time Super Admin APNs push + records notification history.
 * Deduplicates by `dedupeKey` within 24 hours so retries/webhooks never double-fire.
 */
export async function sendSuperAdminPushEvent(
  input: SuperAdminPushInput,
  explicitToken?: string
): Promise<{
  recorded: boolean;
  deliveredCount: number;
  apnsConfigured: boolean;
  reason?: string;
}> {
  // 1. Deduplication check
  if (input.dedupeKey) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const existing = await (db as any).adminAuditLog.findFirst({
      where: {
        action: 'SUPER_ADMIN_PUSH_EVENT',
        targetId: input.dedupeKey,
        timestamp: { gte: since },
      },
      select: { id: true },
    });
    if (existing) {
      return {
        recorded: false,
        deliveredCount: 0,
        apnsConfigured: isSuperAdminApnsConfigured(),
        reason: 'DUPLICATE_SUPPRESSED',
      };
    }
  }

  // 2. Persist in Super Admin notification history (never exposed to agencies)
  await writeAdminAuditLog({
    adminId: 'system-push',
    adminEmail: 'system',
    action: 'SUPER_ADMIN_PUSH_EVENT' as any,
    targetType: 'NOTIFICATION' as any,
    targetId: input.dedupeKey || `${input.eventType}-${Date.now()}`,
    actionDetails: {
      eventType: input.eventType,
      title: input.title,
      body: input.body,
      route: input.route,
      entityId: input.entityId || null,
      read: false,
    },
  });

  // 3. Deliver via APNs HTTP/2 if configured
  const cfg = getSuperAdminApnsConfig();
  if (!cfg) {
    return {
      recorded: true,
      deliveredCount: 0,
      apnsConfigured: false,
      reason: 'APNS_NOT_CONFIGURED',
    };
  }

  const devices = explicitToken
    ? [
        {
          token: explicitToken,
          deviceName: 'iPhone',
          apsEnvironment: 'sandbox' as const,
          preferences: {} as SuperAdminPushPreferences,
        },
      ]
    : await getRegisteredSuperAdminDevices();

  if (devices.length === 0) {
    return {
      recorded: true,
      deliveredCount: 0,
      apnsConfigured: true,
      reason: 'NO_REGISTERED_DEVICES',
    };
  }

  const jwt = getProviderJwt(cfg);
  let deliveredCount = 0;

  for (const device of devices) {
    if (!explicitToken && !shouldNotifyDevice(device.preferences, input)) {
      continue;
    }

    const lockScreenPrivacy = Boolean(device.preferences.privacyFriendlyLockScreen);
    const alertPayload = lockScreenPrivacy
      ? { title: 'VigilAMC Admin', body: 'New administrative update available.' }
      : { title: input.title, body: input.body };

    const bodyJson = JSON.stringify({
      aps: {
        alert: alertPayload,
        sound: 'default',
        badge: 1,
        'mutable-content': 1,
      },
      eventType: input.eventType,
      route: input.route,
      entityId: input.entityId || '',
    });

    const headers = {
      authorization: `bearer ${jwt}`,
      'apns-topic': cfg.bundleId,
      'apns-push-type': 'alert',
      'apns-priority': '10',
    };

    // Try device's reported environment first, then fallback to the other APNs environment
    const primaryEnv = device.apsEnvironment;
    const secondaryEnv = primaryEnv === 'production' ? 'sandbox' : 'production';
    let res = await postApnsHttp2(primaryEnv, device.token, headers, bodyJson);
    if (!res.ok && res.reason === 'BadDeviceToken') {
      res = await postApnsHttp2(secondaryEnv, device.token, headers, bodyJson);
    }
    if (res.ok) deliveredCount += 1;
  }

  return {
    recorded: true,
    deliveredCount,
    apnsConfigured: true,
  };
}
