import crypto from 'crypto';
import { SITE_URL } from './siteConfig';

const DEFAULT_SHARE_TTL_DAYS = 90;

export interface ReportSharePayload {
  buildingId: string;
  organizationId: string;
  issuedAt: number;
  expiresAt: number;
}

function getReportShareSecret(): string {
  const dedicated =
    process.env.REPORT_SHARE_SECRET ||
    process.env.PORTAL_SESSION_SECRET ||
    process.env.NEXTAUTH_SECRET;
  if (dedicated) {
    return crypto.createHmac('sha256', 'vigilamc:report-share:v1').update(dedicated).digest('hex');
  }

  const serverBase =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serverBase) {
    return crypto.createHmac('sha256', 'vigilamc:report-share:v1').update(serverBase).digest('hex');
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL: REPORT_SHARE_SECRET or server secret is not configured in production.');
  }
  return 'vigilamc-dev-only-report-share-secret';
}

export function signReportShareToken(params: {
  buildingId: string;
  organizationId?: string | null;
  ttlDays?: number;
}): { token: string; expiresAt: Date } {
  const issuedAt = Date.now();
  const ttlMs = (params.ttlDays ?? DEFAULT_SHARE_TTL_DAYS) * 24 * 60 * 60 * 1000;
  const expiresAt = issuedAt + ttlMs;

  const payload: ReportSharePayload = {
    buildingId: params.buildingId,
    organizationId: params.organizationId || '',
    issuedAt,
    expiresAt,
  };

  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getReportShareSecret())
    .update(b64)
    .digest('base64url');

  return {
    token: `${b64}.${signature}`,
    expiresAt: new Date(expiresAt),
  };
}

export function verifyReportShareToken(
  rawToken: string | null | undefined,
  expectedBuildingId: string,
  expectedOrganizationId?: string | null
): ReportSharePayload | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const trimmed = rawToken.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return null;

  const b64 = trimmed.slice(0, dotIdx);
  const signature = trimmed.slice(dotIdx + 1);
  if (!b64 || !signature || signature.includes('.')) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getReportShareSecret())
      .update(b64)
      .digest('base64url');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as ReportSharePayload;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.buildingId !== expectedBuildingId) return null;

    if (expectedOrganizationId && parsed.organizationId !== expectedOrganizationId) {
      return null;
    }

    if (typeof parsed.expiresAt !== 'number' || Date.now() > parsed.expiresAt) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function extractShareTokenFromRequest(request: Request): string | null {
  try {
    const url = new URL(request.url);
    const fromQuery = url.searchParams.get('token');
    if (fromQuery && fromQuery.trim()) {
      return fromQuery.trim();
    }
  } catch {
    // ignore URL parse error
  }
  const fromHeader = request.headers.get('x-report-share-token');
  if (fromHeader && fromHeader.trim()) {
    return fromHeader.trim();
  }
  return null;
}

export function buildSharedReportUrls(params: {
  baseUrl?: string;
  buildingId: string;
  shareToken: string;
  reportType?: string | null;
  jurisdiction?: string | null;
}): { shareUrl: string; downloadUrl: string } {
  const origin = (params.baseUrl || SITE_URL).replace(/\/+$/, '');
  const qs = new URLSearchParams();
  if (params.reportType) qs.set('reportType', params.reportType);
  if (params.jurisdiction) qs.set('jurisdiction', params.jurisdiction);
  qs.set('token', params.shareToken);
  const query = qs.toString();

  const encodedId = encodeURIComponent(params.buildingId);
  return {
    shareUrl: `${origin}/report/${encodedId}?${query}`,
    downloadUrl: `${origin}/api/report/${encodedId}/pdf?${query}`,
  };
}
