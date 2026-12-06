import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAuthenticatedActor } from '@/lib/techSession';
import { uploadToR2 } from '@/lib/r2';
import {
  EVIDENCE_NO_STORE_HEADERS,
  MAX_EVIDENCE_PHOTO_BYTES,
  PhotoUploadError,
  detectImageMimeFromBuffer,
  uploadEvidencePhotoBuffer,
} from '@/lib/evidencePhotos';
import { validateImageBytes } from '@/lib/imageIntegrity';

export const dynamic = 'force-dynamic';

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
};

const PRIVATE_EVIDENCE_FOLDERS = new Set(['inspections', 'tasks', 'defects', 'reports']);
const ALLOWED_FOLDERS = new Set(['inspections', 'tasks', 'reports', 'equipment', 'defects', 'branding']);
const MAX_BRANDING_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB for agency branding/equipment

export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedActor(request);
    const organizationId = auth?.profile?.organizationId || auth?.organization?.id;

    if (!auth || !auth.user || !organizationId) {
      return NextResponse.json(
        { error: 'Unauthorized: Valid authentication required' },
        { status: 401, headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }

    const contentTypeHeader = (request.headers.get('content-type') || '').toLowerCase();

    let buffer: Buffer;
    let mimeType = '';
    let requestedFolder = (request.headers.get('x-photo-folder') || 'inspections').trim().toLowerCase();
    let clientPhotoId = (request.headers.get('x-client-photo-id') || '').trim();
    let expectedSha256 = (request.headers.get('x-content-sha256') || '').trim();

    if (contentTypeHeader.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      const folderField = formData.get('folder');
      const clientIdField = formData.get('clientPhotoId') || formData.get('client_id');
      const shaField = formData.get('sha256');
      if (typeof folderField === 'string' && folderField.trim()) {
        requestedFolder = folderField.trim().toLowerCase();
      }
      if (typeof clientIdField === 'string' && clientIdField.trim()) {
        clientPhotoId = clientIdField.trim();
      }
      if (!expectedSha256 && typeof shaField === 'string' && shaField.trim()) {
        expectedSha256 = shaField.trim();
      }

      if (!file || typeof (file as any).arrayBuffer !== 'function') {
        return NextResponse.json(
          { error: 'File field is required in multipart/form-data' },
          { status: 400, headers: EVIDENCE_NO_STORE_HEADERS }
        );
      }

      const blob = file as File;
      mimeType = (blob.type || '').toLowerCase();
      const arrayBuf = await blob.arrayBuffer();
      buffer = Buffer.from(arrayBuf);
    } else if (
      contentTypeHeader.startsWith('image/') ||
      contentTypeHeader.startsWith('application/octet-stream')
    ) {
      mimeType = contentTypeHeader.split(';')[0].trim();
      const arrayBuf = await request.arrayBuffer();
      buffer = Buffer.from(arrayBuf);
    } else {
      const body = await request.json().catch(() => null);
      if (!body || typeof body.dataUrl !== 'string') {
        return NextResponse.json(
          { error: 'Provide multipart/form-data with "file", raw image bytes, or JSON with "dataUrl"' },
          { status: 400, headers: EVIDENCE_NO_STORE_HEADERS }
        );
      }

      if (typeof body.folder === 'string' && body.folder.trim()) {
        requestedFolder = body.folder.trim().toLowerCase();
      }
      if (typeof body.clientPhotoId === 'string' && body.clientPhotoId.trim()) {
        clientPhotoId = body.clientPhotoId.trim();
      }
      if (!expectedSha256 && typeof body.sha256 === 'string' && body.sha256.trim()) {
        expectedSha256 = body.sha256.trim();
      }

      const match = body.dataUrl.trim().match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
      if (!match) {
        return NextResponse.json(
          { error: 'Invalid base64 image dataUrl format' },
          { status: 400, headers: EVIDENCE_NO_STORE_HEADERS }
        );
      }

      mimeType = match[1].toLowerCase();
      buffer = Buffer.from(match[2], 'base64');
    }

    const safeFolder = ALLOWED_FOLDERS.has(requestedFolder) ? requestedFolder : 'inspections';

    // Route all evidence photos (inspections, tasks, defects, reports) into private storage
    if (PRIVATE_EVIDENCE_FOLDERS.has(safeFolder)) {
      if (buffer.byteLength > MAX_EVIDENCE_PHOTO_BYTES) {
        return NextResponse.json(
          {
            error: `Image exceeds maximum size limit of ${(MAX_EVIDENCE_PHOTO_BYTES / (1024 * 1024)).toFixed(1)} MB (received ${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB)`,
            code: 'PAYLOAD_TOO_LARGE',
            maxBytes: MAX_EVIDENCE_PHOTO_BYTES,
            receivedBytes: buffer.byteLength,
          },
          { status: 413, headers: EVIDENCE_NO_STORE_HEADERS }
        );
      }
      const uploaded = await uploadEvidencePhotoBuffer({
        buffer,
        declaredMimeType: mimeType,
        organizationId,
        folder: safeFolder,
        clientPhotoId: clientPhotoId || undefined,
        expectedSha256: expectedSha256 || undefined,
      });
      return NextResponse.json(
        {
          success: true,
          ok: true,
          url: uploaded.storageUrl,
          storageUrl: uploaded.storageUrl,
          signedUrl: uploaded.signedUrl,
          clientPhotoId: uploaded.clientPhotoId,
          key: uploaded.storagePath,
          sizeBytes: uploaded.sizeBytes,
          sha256: uploaded.sha256,
        },
        { status: 200, headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }

    // Branding & equipment catalog photos continue using R2 public CDN
    if (safeFolder === 'branding' && auth.profile?.role !== 'ORG_ADMIN' && auth.profile?.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Forbidden: Only agency admins may upload branding assets.' },
        { status: 403, headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }

    if (buffer.byteLength === 0) {
      return NextResponse.json(
        { error: 'Uploaded image file is empty' },
        { status: 400, headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }

    if (buffer.byteLength > MAX_BRANDING_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `Image exceeds maximum size limit of 4 MB (received ${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB)`,
          code: 'PAYLOAD_TOO_LARGE',
          maxBytes: MAX_BRANDING_SIZE_BYTES,
          receivedBytes: buffer.byteLength,
        },
        { status: 413, headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }

    // SECURITY & INTEGRITY: Verify magic bytes AND structural completeness instead of trusting client headers
    const integrity = validateImageBytes(buffer, { maxBytes: MAX_BRANDING_SIZE_BYTES });
    const detectedMime = integrity.detectedMime || detectImageMimeFromBuffer(buffer);
    if (!integrity.valid || !detectedMime || !ALLOWED_MIME_TYPES[detectedMime]) {
      return NextResponse.json(
        { error: integrity.error || 'Invalid or corrupted image file contents. Allowed: authentic JPEG, PNG, or WebP images only.' },
        { status: 400, headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }
    if (expectedSha256 && /^[a-f0-9]{64}$/i.test(expectedSha256)) {
      const actualSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      if (actualSha256 !== expectedSha256.toLowerCase()) {
        return NextResponse.json(
          { error: 'Image corrupted in transit (checksum mismatch). Please retry.', code: 'CHECKSUM_MISMATCH' },
          { status: 422, headers: EVIDENCE_NO_STORE_HEADERS }
        );
      }
    }
    const ext = ALLOWED_MIME_TYPES[detectedMime];

    const safeOrgId = String(organizationId).replace(/[^a-zA-Z0-9_-]/g, '');
    const key = `orgs/${safeOrgId}/${safeFolder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

    const { url } = await uploadToR2({
      key,
      body: buffer,
      contentType: detectedMime,
      cacheControl: 'public, max-age=31536000, immutable',
    });

    return NextResponse.json(
      {
        success: true,
        url,
        key,
        sizeBytes: buffer.byteLength,
      },
      { status: 200, headers: EVIDENCE_NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error('Error in POST /api/upload:', error);
    if (error instanceof PhotoUploadError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: EVIDENCE_NO_STORE_HEADERS }
      );
    }
    const msg = error?.message || 'Photo upload failed';
    const isClientErr = /invalid image|unsupported image|empty|exceeds|required|corrupt|truncated/i.test(msg);
    return NextResponse.json(
      { error: isClientErr ? msg : 'Photo upload failed' },
      { status: isClientErr ? 400 : 500, headers: EVIDENCE_NO_STORE_HEADERS }
    );
  }
}
