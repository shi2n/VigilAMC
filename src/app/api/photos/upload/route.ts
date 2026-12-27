import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAuthenticatedActor } from '@/lib/techSession';
import { checkActiveSubscriptionForWrite } from '@/lib/plans';
import {
  EVIDENCE_NO_STORE_HEADERS,
  MAX_EVIDENCE_PHOTO_BYTES,
  PhotoUploadError,
  uploadEvidencePhotoBuffer,
} from '@/lib/evidencePhotos';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Allow slightly larger Content-Length for multipart boundaries or base64 JSON wrapper
const MAX_REQUEST_ENVELOPE_BYTES = Math.floor(4.4 * 1024 * 1024);

/**
 * POST /api/photos/upload
 * Network-first, idempotent, integrity-verified evidence photo upload to private storage.
 * Accepts:
 * - multipart/form-data (`file`, `clientPhotoId`, `folder`, `capturedAt`, `sha256`, `width`, `height`, `exif`, ...)
 * - JSON (`dataUrl`, `clientPhotoId`, `folder`, `capturedAt`, `sha256`)
 * - Raw image/* or application/octet-stream binary body (with X-Client-Photo-Id / X-Content-SHA256 / X-Photo-Folder headers)
 * Returns confirmed canonical `storageUrl` (https://...) + short-lived `signedUrl` + `sha256`.
 */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const requestId = (
    request.headers.get('x-request-id') || `pho-${crypto.randomUUID().slice(0, 12)}`
  )
    .trim()
    .slice(0, 64);
  const attemptHeader = request.headers.get('x-sync-attempt') || null;
  const responseHeaders = {
    ...EVIDENCE_NO_STORE_HEADERS,
    'X-Request-Id': requestId,
  };
  let telemetryClientPhotoId = (request.headers.get('x-client-photo-id') || '').trim();
  let telemetrySizeBytes = Number(request.headers.get('content-length') || 0);

  try {
    const auth = await getAuthenticatedActor(request);
    const organizationId = auth?.profile?.organizationId || auth?.organization?.id;

    if (!auth || !auth.user || !organizationId) {
      console.warn(
        '[PHOTO_TX_REJECT]',
        JSON.stringify({
          requestId,
          clientPhotoId: telemetryClientPhotoId || null,
          status: 401,
          code: 'UNAUTHORIZED',
          attempt: attemptHeader,
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        { error: 'Unauthorized', requestId },
        { status: 401, headers: responseHeaders }
      );
    }

    const activeCheck = await checkActiveSubscriptionForWrite(
      organizationId,
      'upload inspection photos'
    );
    if (!activeCheck.allowed) {
      return NextResponse.json(
        {
          error: activeCheck.message,
          code: activeCheck.code,
          effectiveStatus: activeCheck.effectiveStatus,
          planName: activeCheck.planName,
          requestId,
        },
        { status: 403, headers: responseHeaders }
      );
    }

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_REQUEST_ENVELOPE_BYTES) {
      console.warn(
        '[PHOTO_TX_REJECT]',
        JSON.stringify({
          requestId,
          userId: auth.user.id,
          organizationId,
          clientPhotoId: telemetryClientPhotoId || null,
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          receivedBytes: contentLength,
          maxBytes: MAX_EVIDENCE_PHOTO_BYTES,
          attempt: attemptHeader,
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        {
          error: `Upload payload exceeds ${(MAX_EVIDENCE_PHOTO_BYTES / (1024 * 1024)).toFixed(1)} MB limit.`,
          code: 'PAYLOAD_TOO_LARGE',
          requestId,
          maxBytes: MAX_EVIDENCE_PHOTO_BYTES,
          receivedBytes: contentLength,
        },
        { status: 413, headers: responseHeaders }
      );
    }

    const contentTypeHeader = (request.headers.get('content-type') || '').toLowerCase();
    const headerSha256 = (request.headers.get('x-content-sha256') || '').trim();

    console.info(
      '[PHOTO_TX_START]',
      JSON.stringify({
        requestId,
        userId: auth.user.id,
        organizationId,
        clientPhotoId: telemetryClientPhotoId || null,
        contentTypeHeader: contentTypeHeader.split(';')[0] || 'unknown',
        contentLength,
        attempt: attemptHeader,
      })
    );

    let buffer: Buffer;
    let declaredMimeType = '';
    let folder = (request.headers.get('x-photo-folder') || 'inspections').trim().toLowerCase();
    let clientPhotoId = (request.headers.get('x-client-photo-id') || '').trim();
    let capturedAtRaw: string | null = (request.headers.get('x-captured-at') || '').trim() || null;
    let expectedSha256 = headerSha256;
    let width: number | null = null;
    let height: number | null = null;
    let originalSizeBytes: number | null = null;
    let originalMimeType: string | null = null;
    let exif: Record<string, unknown> | null = null;

    if (contentTypeHeader.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      const folderField = formData.get('folder');
      const clientIdField = formData.get('clientPhotoId') || formData.get('client_id');
      const capturedAtField = formData.get('capturedAt');
      const shaField = formData.get('sha256');
      const widthField = formData.get('width');
      const heightField = formData.get('height');
      const origSizeField = formData.get('originalSizeBytes');
      const origMimeField = formData.get('originalMimeType');
      const exifField = formData.get('exif');

      if (typeof folderField === 'string' && folderField.trim()) {
        folder = folderField.trim().toLowerCase();
      }
      if (typeof clientIdField === 'string' && clientIdField.trim()) {
        clientPhotoId = clientIdField.trim();
      }
      if (typeof capturedAtField === 'string' && capturedAtField.trim()) {
        capturedAtRaw = capturedAtField.trim();
      }
      if (!expectedSha256 && typeof shaField === 'string' && shaField.trim()) {
        expectedSha256 = shaField.trim();
      }
      if (typeof widthField === 'string' && Number.isFinite(Number(widthField))) {
        width = Number(widthField);
      }
      if (typeof heightField === 'string' && Number.isFinite(Number(heightField))) {
        height = Number(heightField);
      }
      if (typeof origSizeField === 'string' && Number.isFinite(Number(origSizeField))) {
        originalSizeBytes = Number(origSizeField);
      }
      if (typeof origMimeField === 'string' && origMimeField.trim()) {
        originalMimeType = origMimeField.trim().slice(0, 64);
      }
      if (typeof exifField === 'string' && exifField.trim()) {
        try {
          const parsedExif = JSON.parse(exifField);
          if (parsedExif && typeof parsedExif === 'object') {
            exif = parsedExif;
          }
        } catch {}
      }

      if (!file || typeof (file as any).arrayBuffer !== 'function') {
        console.warn(
          '[PHOTO_TX_REJECT]',
          JSON.stringify({
            requestId,
            userId: auth.user.id,
            clientPhotoId: clientPhotoId || null,
            status: 400,
            code: 'MISSING_FILE',
            durationMs: Date.now() - startedAt,
          })
        );
        return NextResponse.json(
          { error: 'File field is required in multipart/form-data.', code: 'MISSING_FILE', requestId },
          { status: 400, headers: responseHeaders }
        );
      }

      const blob = file as File;
      declaredMimeType = (blob.type || '').toLowerCase();
      const arr = await blob.arrayBuffer();
      buffer = Buffer.from(arr);
    } else if (
      contentTypeHeader.startsWith('image/') ||
      contentTypeHeader.startsWith('application/octet-stream')
    ) {
      declaredMimeType = contentTypeHeader.split(';')[0].trim();
      const arr = await request.arrayBuffer();
      buffer = Buffer.from(arr);
    } else {
      const body = await request.json().catch(() => null);
      if (!body || typeof body.dataUrl !== 'string') {
        console.warn(
          '[PHOTO_TX_REJECT]',
          JSON.stringify({
            requestId,
            userId: auth.user.id,
            clientPhotoId: clientPhotoId || null,
            status: 400,
            code: 'BAD_PAYLOAD',
            durationMs: Date.now() - startedAt,
          })
        );
        return NextResponse.json(
          {
            error: 'Provide multipart/form-data with "file", raw image bytes, or JSON with "dataUrl".',
            code: 'BAD_PAYLOAD',
            requestId,
          },
          { status: 400, headers: responseHeaders }
        );
      }
      if (typeof body.folder === 'string' && body.folder.trim()) {
        folder = body.folder.trim().toLowerCase();
      }
      if (typeof body.clientPhotoId === 'string' && body.clientPhotoId.trim()) {
        clientPhotoId = body.clientPhotoId.trim();
      } else if (typeof body.client_id === 'string' && body.client_id.trim()) {
        clientPhotoId = body.client_id.trim();
      }
      if (body.capturedAt) {
        capturedAtRaw = String(body.capturedAt);
      }
      if (!expectedSha256 && typeof body.sha256 === 'string' && body.sha256.trim()) {
        expectedSha256 = body.sha256.trim();
      }

      const match = body.dataUrl.trim().match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
      if (!match) {
        console.warn(
          '[PHOTO_TX_REJECT]',
          JSON.stringify({
            requestId,
            userId: auth.user.id,
            clientPhotoId: clientPhotoId || null,
            status: 400,
            code: 'INVALID_DATA_URL',
            durationMs: Date.now() - startedAt,
          })
        );
        return NextResponse.json(
          { error: 'Invalid base64 image dataUrl format.', code: 'INVALID_DATA_URL', requestId },
          { status: 400, headers: responseHeaders }
        );
      }
      declaredMimeType = match[1].toLowerCase();
      buffer = Buffer.from(match[2], 'base64');
    }

    telemetryClientPhotoId = clientPhotoId || telemetryClientPhotoId;
    telemetrySizeBytes = buffer.byteLength;

    if (buffer.byteLength === 0) {
      console.warn(
        '[PHOTO_TX_REJECT]',
        JSON.stringify({
          requestId,
          userId: auth.user.id,
          clientPhotoId: telemetryClientPhotoId || null,
          status: 400,
          code: 'EMPTY_FILE',
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        { error: 'Uploaded photo is empty.', code: 'EMPTY_FILE', requestId },
        { status: 400, headers: responseHeaders }
      );
    }

    if (buffer.byteLength > MAX_EVIDENCE_PHOTO_BYTES) {
      console.warn(
        '[PHOTO_TX_REJECT]',
        JSON.stringify({
          requestId,
          userId: auth.user.id,
          clientPhotoId: telemetryClientPhotoId || null,
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          receivedBytes: buffer.byteLength,
          maxBytes: MAX_EVIDENCE_PHOTO_BYTES,
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        {
          error: `Photo exceeds ${(MAX_EVIDENCE_PHOTO_BYTES / (1024 * 1024)).toFixed(1)} MB limit (${(
            buffer.byteLength /
            (1024 * 1024)
          ).toFixed(2)} MB received).`,
          code: 'PAYLOAD_TOO_LARGE',
          requestId,
          maxBytes: MAX_EVIDENCE_PHOTO_BYTES,
          receivedBytes: buffer.byteLength,
        },
        { status: 413, headers: responseHeaders }
      );
    }

    const uploaded = await uploadEvidencePhotoBuffer({
      buffer,
      declaredMimeType,
      organizationId,
      folder,
      clientPhotoId: clientPhotoId || undefined,
      expectedSha256: expectedSha256 || undefined,
    });

    // Preserve original capture timestamp (never overwrite with "now" if provided)
    let capturedAtIso: string | null = null;
    if (capturedAtRaw) {
      const asNum = Number(capturedAtRaw);
      const dt = Number.isFinite(asNum) && asNum > 1e11 ? new Date(asNum) : new Date(capturedAtRaw);
      if (!isNaN(dt.getTime())) {
        capturedAtIso = dt.toISOString();
      }
    }

    console.info(
      '[PHOTO_TX_DONE]',
      JSON.stringify({
        requestId,
        userId: auth.user.id,
        organizationId,
        clientPhotoId: uploaded.clientPhotoId,
        folder,
        contentType: uploaded.contentType,
        sizeBytes: uploaded.sizeBytes,
        sha256Prefix: uploaded.sha256.slice(0, 12),
        attempt: attemptHeader,
        durationMs: Date.now() - startedAt,
      })
    );

    return NextResponse.json(
      {
        ok: true,
        success: true,
        requestId,
        clientPhotoId: uploaded.clientPhotoId,
        storagePath: uploaded.storagePath,
        storageUrl: uploaded.storageUrl,
        url: uploaded.storageUrl,
        signedUrl: uploaded.signedUrl,
        contentType: uploaded.contentType,
        sizeBytes: uploaded.sizeBytes,
        sha256: uploaded.sha256,
        capturedAt: capturedAtIso,
        metadata: {
          width,
          height,
          originalSizeBytes,
          originalMimeType,
          exif,
        },
      },
      { status: 200, headers: responseHeaders }
    );
  } catch (error: any) {
    const status =
      error instanceof PhotoUploadError
        ? error.status
        : /invalid image|unsupported image|empty|exceeds|required|corrupt|truncated/i.test(
            error?.message || ''
          )
        ? 400
        : 500;
    const code = error instanceof PhotoUploadError ? error.code : 'PHOTO_UPLOAD_ERROR';
    console.error(
      '[PHOTO_TX_REJECT]',
      JSON.stringify({
        requestId,
        clientPhotoId: telemetryClientPhotoId || null,
        status,
        code,
        sizeBytes: telemetrySizeBytes,
        attempt: attemptHeader,
        error: error?.message || 'Photo upload failed',
        durationMs: Date.now() - startedAt,
      })
    );
    if (error instanceof PhotoUploadError) {
      return NextResponse.json(
        { error: error.message, code: error.code, requestId },
        { status: error.status, headers: responseHeaders }
      );
    }
    const msg = error?.message || 'Photo upload failed';
    return NextResponse.json(
      { error: msg, code, requestId },
      { status, headers: responseHeaders }
    );
  }
}
