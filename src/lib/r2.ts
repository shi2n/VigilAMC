import crypto from 'crypto';

function getR2Config() {
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim();
  const publicUrl = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();

  return {
    bucketName,
    publicUrl,
    accountId,
    accessKeyId,
    secretAccessKey,
    isConfigured: Boolean(bucketName && publicUrl && accountId && accessKeyId && secretAccessKey),
  };
}

export function isR2Configured(): boolean {
  return getR2Config().isConfigured;
}

export function isR2PrivateConfigured(): boolean {
  const { bucketName, accountId, accessKeyId, secretAccessKey } = getR2Config();
  return Boolean(bucketName && accountId && accessKeyId && secretAccessKey);
}

export function buildR2PrivateObjectUrl(key: string): string {
  const { bucketName, accountId } = getR2Config();
  const cleanKey = key.replace(/^\/+/, '');
  const encodedKey = encodeR2Path(cleanKey);
  return `https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${encodedKey}`;
}

export function extractR2PrivateKey(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('..')) return null;

  const { bucketName } = getR2Config();

  // Support relative private R2 paths stored directly in DB (e.g. "private-evidence/orgs/..." or "/private-evidence/orgs/...")
  const strippedLeading = trimmed.replace(/^\/+/, '');
  if (strippedLeading.startsWith('private-evidence/')) {
    return strippedLeading;
  }
  if (bucketName && strippedLeading.startsWith(`${bucketName}/private-evidence/`)) {
    return strippedLeading.slice(bucketName.length + 1);
  }

  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname.endsWith('.r2.cloudflarestorage.com')) return null;
    const pathname = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
    if (bucketName && pathname.startsWith(`${bucketName}/`)) {
      const rel = pathname.slice(bucketName.length + 1).replace(/^\/+/, '');
      if (rel && !rel.includes('..')) return rel;
    }
    const firstSlash = pathname.indexOf('/');
    if (firstSlash > 0) {
      const rel = pathname.slice(firstSlash + 1).replace(/^\/+/, '');
      if (rel && !rel.includes('..')) return rel;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Mint a short-lived AWS SigV4 presigned GET URL directly against R2's private S3 endpoint.
 * Zero extra network calls (<1ms local HMAC signing). Expires in `expiresSec` (default 900s = 15m).
 */
export function presignR2GetUrl(key: string, expiresSec = 900): string | null {
  const { bucketName, accountId, accessKeyId, secretAccessKey } = getR2Config();
  if (!bucketName || !accountId || !accessKeyId || !secretAccessKey) return null;

  const cleanKey = key.replace(/^\/+/, '');
  const encodedKey = encodeR2Path(cleanKey);
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${bucketName}/${encodedKey}`;
  const { amzDate, dateStamp } = formatAmzDate();
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const encParam = (s: string) =>
    encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

  const queryPairs: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(Math.max(60, Math.min(3600, expiresSec)))],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  const canonicalQuery = queryPairs.map(([k, v]) => `${encParam(k)}=${encParam(v)}`).join('&');
  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');
  const signingKey = getSigningKey(secretAccessKey, dateStamp, 'auto', 's3');
  const signature = hmacHex(signingKey, stringToSign);

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * Upload private evidence photo bytes to R2 private S3 endpoint (returns canonical private https:// URL + presigned read URL).
 */
export async function uploadPrivateToR2(params: {
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
  expiresSec?: number;
}): Promise<{ key: string; storageUrl: string; signedUrl: string | null }> {
  const { bucketName, accountId, accessKeyId, secretAccessKey } = getR2Config();
  if (!bucketName || !accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('Cloudflare R2 private storage credentials are not configured.');
  }

  const cleanKey = params.key.replace(/^\/+/, '');
  const encodedKey = encodeR2Path(cleanKey);
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${bucketName}/${encodedKey}`;
  const endpoint = `https://${host}${canonicalUri}`;

  const bufferBody = Buffer.isBuffer(params.body) ? params.body : Buffer.from(params.body);
  const payloadHash = sha256Hex(bufferBody);
  const { amzDate, dateStamp } = formatAmzDate();
  const cacheControl = 'private, max-age=31536000, immutable';

  const headersToSign: Record<string, string> = {
    'cache-control': cacheControl,
    'content-type': params.contentType,
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headersToSign[k].trim()}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSigningKey(secretAccessKey, dateStamp, 'auto', 's3');
  const signature = hmacHex(signingKey, stringToSign);
  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      Authorization: authorization,
      'Cache-Control': cacheControl,
      'Content-Type': params.contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    },
    body: new Uint8Array(bufferBody),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Private R2 storage upload failed (HTTP ${res.status}): ${errText.slice(0, 300)}`);
  }

  return {
    key: cleanKey,
    storageUrl: buildR2PrivateObjectUrl(cleanKey),
    signedUrl: presignR2GetUrl(cleanKey, params.expiresSec ?? 900),
  };
}

function sha256Hex(data: Buffer | Uint8Array | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function hmacHex(key: Buffer | string, data: string): string {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest('hex');
}

function getSigningKey(secretAccessKey: string, dateStamp: string, region = 'auto', service = 's3'): Buffer {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

function encodeR2Path(key: string): string {
  return key
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    )
    .join('/');
}

function formatAmzDate(date = new Date()): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

export interface UploadToR2Params {
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
  cacheControl?: string;
}

export async function uploadToR2({
  key,
  body,
  contentType,
  cacheControl = 'public, max-age=31536000, immutable',
}: UploadToR2Params): Promise<{ key: string; url: string }> {
  const { bucketName, publicUrl, accountId, accessKeyId, secretAccessKey, isConfigured } = getR2Config();

  if (!isConfigured) {
    throw new Error('Cloudflare R2 credentials are not configured in environment variables.');
  }

  const cleanKey = key.replace(/^\/+/, '');
  const encodedKey = encodeR2Path(cleanKey);
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${bucketName}/${encodedKey}`;
  const endpoint = `https://${host}${canonicalUri}`;

  const bufferBody = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const payloadHash = sha256Hex(bufferBody);
  const { amzDate, dateStamp } = formatAmzDate();

  const headersToSign: Record<string, string> = {
    'cache-control': cacheControl,
    'content-type': contentType,
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headersToSign[k].trim()}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSigningKey(secretAccessKey, dateStamp, 'auto', 's3');
  const signature = hmacHex(signingKey, stringToSign);
  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      Authorization: authorization,
      'Cache-Control': cacheControl,
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    },
    body: new Uint8Array(bufferBody),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloudflare R2 upload failed (HTTP ${res.status}): ${errText.slice(0, 300)}`);
  }

  return {
    key: cleanKey,
    url: `${publicUrl}/${encodedKey}`,
  };
}

export async function deleteFromR2(keyOrUrl: string, organizationId?: string): Promise<void> {
  const { bucketName, publicUrl, accountId, accessKeyId, secretAccessKey, isConfigured } = getR2Config();

  if (!isConfigured || !keyOrUrl || !organizationId) return;

  const safeOrgId = String(organizationId).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeOrgId) return;

  let cleanKey = keyOrUrl.trim();
  if (cleanKey.startsWith(publicUrl)) {
    cleanKey = cleanKey.slice(publicUrl.length);
  } else if (cleanKey.startsWith('http://') || cleanKey.startsWith('https://')) {
    try {
      const parsed = new URL(cleanKey);
      const allowedPublicHost = publicUrl ? new URL(publicUrl).host.toLowerCase() : '';
      const privateR2Host = `${accountId}.r2.cloudflarestorage.com`.toLowerCase();
      const targetHost = parsed.host.toLowerCase();
      if (targetHost !== allowedPublicHost && targetHost !== privateR2Host) {
        return; // Refuse to parse/delete keys from untrusted external hosts
      }
      cleanKey = parsed.pathname;
    } catch {
      return;
    }
  }
  cleanKey = cleanKey.replace(/^\/+/, '');
  if (!cleanKey || cleanKey.includes('..')) return;

  // SECURITY: Enforce strict tenant prefix ownership before issuing DELETE
  const allowedOrgPrefix = `orgs/${safeOrgId}/`;
  const allowedPrivatePrefix = `private-evidence/orgs/${safeOrgId}/`;
  if (!cleanKey.startsWith(allowedOrgPrefix) && !cleanKey.startsWith(allowedPrivatePrefix)) {
    return;
  }

  const encodedKey = encodeR2Path(cleanKey);
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${bucketName}/${encodedKey}`;
  const endpoint = `https://${host}${canonicalUri}`;

  const payloadHash = sha256Hex('');
  const { amzDate, dateStamp } = formatAmzDate();

  const headersToSign: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headersToSign[k].trim()}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    'DELETE',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSigningKey(secretAccessKey, dateStamp, 'auto', 's3');
  const signature = hmacHex(signingKey, stringToSign);
  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: 'DELETE',
    headers: {
      Authorization: authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    },
  });

  if (!res.ok && res.status !== 404) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloudflare R2 delete failed (HTTP ${res.status}): ${errText.slice(0, 300)}`);
  }
}

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
};

/**
 * Automatic fallback helper: if a caller passes a `data:image/...;base64,...` string
 * and R2 is configured, decodes it, uploads to Cloudflare R2 under a tenant-isolated key,
 * and returns the clean public CDN URL. If already an https:// URL, returns it as-is.
 */
export async function ensureR2PhotoUrl(params: {
  photoUrl?: string | null;
  organizationId: string;
  folder?: 'inspections' | 'equipment' | 'defects';
}): Promise<string | null> {
  const { photoUrl, organizationId, folder = 'equipment' } = params;
  if (!photoUrl || typeof photoUrl !== 'string') return null;

  const trimmed = photoUrl.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  // Never persist temporary local browser/device URLs to the database
  if (
    lower.startsWith('blob:') ||
    lower.startsWith('file:') ||
    lower.startsWith('content:') ||
    lower.startsWith('capacitor:')
  ) {
    throw new Error('Local device/blob photo URLs cannot be saved. Upload the photo to storage first.');
  }

  // Strip expiring SigV4 signature query params from private R2 URLs so canonical permanent URLs are saved
  const r2PrivateKey = extractR2PrivateKey(trimmed);
  if (r2PrivateKey && isR2PrivateConfigured()) {
    return buildR2PrivateObjectUrl(r2PrivateKey);
  }

  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    // Strip Supabase Storage expiring signed URL query params back to canonical object URL if applicable
    try {
      const parsed = new URL(trimmed);
      if (parsed.pathname.includes('/storage/v1/object/sign/evidence-photos/')) {
        const cleanPath = parsed.pathname.replace(
          '/storage/v1/object/sign/evidence-photos/',
          '/storage/v1/object/evidence-photos/'
        );
        return `${parsed.origin}${cleanPath}`;
      }
    } catch {
      // ignore URL parse error
    }
    return trimmed;
  }

  if (trimmed.startsWith('data:image/') && isR2Configured()) {
    const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
    if (!match) {
      throw new Error('Invalid base64 image format.');
    }

    const mimeType = match[1].toLowerCase();
    const ext = ALLOWED_MIME_EXT[mimeType];
    if (!ext) {
      throw new Error(`Unsupported image type: ${mimeType}. Allowed: WebP, JPEG, PNG.`);
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength === 0) {
      throw new Error('Uploaded image is empty (0 bytes).');
    }
    if (buffer.byteLength > 4 * 1024 * 1024) {
      throw new Error('Image exceeds maximum allowed size of 4 MB.');
    }

    // SECURITY: Verify real image magic bytes (JPEG/PNG/WebP) to prevent HTML/SVG/polyglot uploads
    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a;
    const isWebp =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const verifiedMime = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : isWebp ? 'image/webp' : null;
    if (!verifiedMime) {
      throw new Error('Invalid image file contents. Only authentic JPEG, PNG, and WebP images are permitted.');
    }
    const verifiedExt = ALLOWED_MIME_EXT[verifiedMime];

    const safeOrgId = (organizationId || 'common').replace(/[^a-zA-Z0-9_-]/g, '');
    const safeFolder = ['inspections', 'equipment', 'defects'].includes(folder) ? folder : 'equipment';
    const key = `orgs/${safeOrgId}/${safeFolder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${verifiedExt}`;

    const uploaded = await uploadToR2({
      key,
      body: buffer,
      contentType: verifiedMime,
    });
    return uploaded.url;
  }

  return trimmed;
}
