import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedActor } from '@/lib/techSession';
import { checkActiveSubscriptionForWrite } from '@/lib/plans';
import { logAuditActivity } from '@/lib/auth';
import { toDbDate, addCalendarMonths, toDateInputString } from '@/lib/dates';
import { validateTaskCompletionAction } from '@/lib/i18n/taskAction';
import {
  EVIDENCE_NO_STORE_HEADERS,
  parsePhotosField,
  sanitizeIdSegment,
  uploadLegacyDataUrlToEvidenceBucket,
  validateStoredPhotoUrl,
} from '@/lib/evidencePhotos';
import { MAX_SYNC_JSON_BYTES } from '@/lib/imageIntegrity';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

interface NormalizedPhotoInput {
  clientPhotoId: string;
  photoUrl: string;
  category: string;
  caption: string | null;
  capturedAt: Date;
  dayOfWeek: string;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracy: number | null;
  gpsSource: string;
}

const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

class SyncItemError extends Error {
  httpStatus: number;
  code: string;
  retryable: boolean;

  constructor(
    message: string,
    opts: { httpStatus: number; code: string; retryable?: boolean }
  ) {
    super(message);
    this.name = 'SyncItemError';
    this.httpStatus = opts.httpStatus;
    this.code = opts.code;
    this.retryable = opts.retryable ?? opts.httpStatus >= 500;
  }
}

function classifySyncError(err: any): {
  httpStatus: number;
  code: string;
  retryable: boolean;
  message: string;
} {
  if (err instanceof SyncItemError) {
    return {
      httpStatus: err.httpStatus,
      code: err.code,
      retryable: err.retryable,
      message: err.message,
    };
  }
  const msg = String(err?.message || 'Processing failed');
  const isValidation =
    /required|invalid|unknown actiontype|blob: url|cross-organization|cannot be synced|malformed|empty photo url|unsupported image|corrupt|truncated/i.test(
      msg
    );
  const isNotFound = /not found/i.test(msg);
  const isForbidden = /forbidden|not assigned|unauthorized/i.test(msg);

  if (isForbidden) {
    return { httpStatus: 403, code: 'FORBIDDEN', retryable: false, message: msg };
  }
  if (isNotFound) {
    return { httpStatus: 404, code: 'NOT_FOUND', retryable: false, message: msg };
  }
  if (isValidation) {
    return { httpStatus: 400, code: 'VALIDATION_ERROR', retryable: false, message: msg };
  }
  return {
    httpStatus: 500,
    code: String(err?.code || 'TRANSIENT_BACKEND_ERROR'),
    retryable: true,
    message: msg,
  };
}

function parseAuthoritativeDate(raw: unknown, fallback: Date): Date {
  if (!raw) return fallback;
  const asNum = typeof raw === 'number' ? raw : Number(raw);
  const dt = Number.isFinite(asNum) && asNum > 1e11 ? new Date(asNum) : new Date(String(raw));
  return isNaN(dt.getTime()) ? fallback : dt;
}

/**
 * Resolves and validates incoming photo entries:
 * - Already uploaded https:// URLs -> strictly validated via validateStoredPhotoUrl (rejects blob:/data:/http:/cross-org)
 * - Legacy offline recovery `data:image/...` -> uploaded FIRST to private `evidence-photos` bucket (throws on error, NEVER swallowed!)
 * - Any blob: or invalid URL -> throws explicit error so item fails loudly instead of silently losing evidence.
 */
async function resolveConfirmedPhotoUrl(params: {
  rawUrl: string;
  organizationId: string;
  folder: 'inspections' | 'tasks' | 'reports';
  clientPhotoId: string;
}): Promise<string> {
  const trimmed = String(params.rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Empty photo URL');
  }

  if (trimmed.toLowerCase().startsWith('blob:')) {
    throw new Error('Local blob: URLs cannot be synced. Photo must be uploaded first.');
  }

  // Legacy offline recovery path: upload base64 to private bucket FIRST; throw on failure (never swallow!)
  if (trimmed.toLowerCase().startsWith('data:image/')) {
    const uploaded = await uploadLegacyDataUrlToEvidenceBucket({
      dataUrl: trimmed,
      organizationId: params.organizationId,
      folder: params.folder,
      clientPhotoId: params.clientPhotoId,
    });
    return uploaded.storageUrl;
  }

  const check = validateStoredPhotoUrl(trimmed, params.organizationId);
  if (!check.valid) {
    throw new Error(check.error);
  }
  return check.url;
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const requestId = (
    request.headers.get('x-request-id') || `srv-${crypto.randomUUID().slice(0, 12)}`
  )
    .trim()
    .slice(0, 64);
  const attemptHeader = request.headers.get('x-sync-attempt') || null;
  const clientSyncHeader = request.headers.get('x-client-sync-id') || null;
  const responseHeaders = {
    ...EVIDENCE_NO_STORE_HEADERS,
    'X-Request-Id': requestId,
  };

  try {
    // 1. Session Verification
    const auth = await getAuthenticatedActor(request);
    if (!auth || !auth.user) {
      console.warn(
        '[SYNC_TX_REJECT]',
        JSON.stringify({
          requestId,
          status: 401,
          code: 'UNAUTHORIZED',
          clientSyncHeader,
          attempt: attemptHeader,
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        { error: 'UNAUTHORIZED: Authentication required', requestId },
        { status: 401, headers: responseHeaders }
      );
    }
    const userId = auth.user.id;
    const organizationId = auth.organization?.id;
    const isSyncAdmin = auth.profile?.role === 'ORG_ADMIN' || auth.profile?.role === 'SUPER_ADMIN';
    if (!organizationId) {
      console.warn(
        '[SYNC_TX_REJECT]',
        JSON.stringify({
          requestId,
          userId,
          status: 403,
          code: 'NO_ORGANIZATION',
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        { error: 'No associated organization found', requestId },
        { status: 403, headers: responseHeaders }
      );
    }

    // Enforce agency subscription status before applying field sync mutations
    const activeCheck = await checkActiveSubscriptionForWrite(
      organizationId,
      'sync field inspections and tasks'
    );
    if (!activeCheck.allowed) {
      console.warn(
        '[SYNC_TX_REJECT]',
        JSON.stringify({
          requestId,
          userId,
          organizationId,
          status: 403,
          code: 'SUBSCRIPTION_INACTIVE',
          effectiveStatus: activeCheck.effectiveStatus,
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        {
          status: 'FAILED',
          code: 'SUBSCRIPTION_INACTIVE',
          retryable: false,
          effectiveStatus: activeCheck.effectiveStatus,
          planName: activeCheck.planName,
          error: activeCheck.message,
          requestId,
        },
        { status: 403, headers: responseHeaders }
      );
    }

    // 2. Size Guard: reject oversize request bodies (>3.5MB, safe headroom under Vercel 4.5MB limit)
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_SYNC_JSON_BYTES) {
      console.warn(
        '[SYNC_TX_REJECT]',
        JSON.stringify({
          requestId,
          userId,
          organizationId,
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          contentLength,
          maxBytes: MAX_SYNC_JSON_BYTES,
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        {
          status: 'FAILED',
          code: 'PAYLOAD_TOO_LARGE',
          requestId,
          maxBytes: MAX_SYNC_JSON_BYTES,
          receivedBytes: contentLength,
          error: `Payload too large (>${(MAX_SYNC_JSON_BYTES / (1024 * 1024)).toFixed(1)} MB limit). Please upload photos via /api/photos/upload first.`,
        },
        { status: 413, headers: responseHeaders }
      );
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      console.warn(
        '[SYNC_TX_REJECT]',
        JSON.stringify({
          requestId,
          userId,
          organizationId,
          status: 400,
          code: 'MALFORMED_JSON',
          contentLength,
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        { error: 'Malformed JSON payload', requestId },
        { status: 400, headers: responseHeaders }
      );
    }

    // Accept either an array of items or a single item
    const items: any[] = Array.isArray(body?.items)
      ? body.items
      : body?.clientSyncId
      ? [body]
      : [];

    if (items.length === 0) {
      console.warn(
        '[SYNC_TX_REJECT]',
        JSON.stringify({
          requestId,
          userId,
          organizationId,
          status: 400,
          code: 'EMPTY_SYNC_BATCH',
          durationMs: Date.now() - startedAt,
        })
      );
      return NextResponse.json(
        { error: 'No sync items provided', requestId },
        { status: 400, headers: responseHeaders }
      );
    }

    console.info(
      '[SYNC_TX_START]',
      JSON.stringify({
        requestId,
        userId,
        organizationId,
        role: auth.profile?.role || 'TECHNICIAN',
        itemCount: items.length,
        actionTypes: items.map((i) => i?.actionType || 'COMPLETE_INSPECTION'),
        clientSyncIds: items.map((i) => i?.clientSyncId || null),
        contentLength,
        attempt: attemptHeader,
      })
    );

    const results: any[] = [];

    // 3. Process items with HARD per-item isolation
    for (const item of items) {
      const clientSyncId = item?.clientSyncId;
      if (!clientSyncId) {
        results.push({
          status: 'FAILED',
          code: 'MISSING_CLIENT_SYNC_ID',
          httpStatus: 400,
          retryable: false,
          error: 'Missing clientSyncId',
        });
        continue;
      }

      const actionType = item.actionType || 'COMPLETE_INSPECTION';
      const rawPayload = item.payload;
      const createdAt = item.createdAt;

      let ledgerId: string | null = null;

      try {
        // A. Idempotency Check in SyncQueue (reject cross-user collision on clientSyncId)
        const existingQueueItem = await (db as any).syncQueue.findUnique({
          where: { clientSyncId },
        });
        if (existingQueueItem && existingQueueItem.technicianId !== userId && !isSyncAdmin) {
          console.warn(
            '[SYNC_TX_REJECT]',
            JSON.stringify({
              requestId,
              userId,
              clientSyncId,
              actionType,
              httpStatus: 409,
              code: 'SYNC_ID_CONFLICT',
              retryable: false,
            })
          );
          results.push({
            clientSyncId,
            status: 'FAILED',
            code: 'SYNC_ID_CONFLICT',
            httpStatus: 409,
            retryable: false,
            error: 'Sync ID conflict',
          });
          continue;
        }

        if (existingQueueItem && existingQueueItem.status === 'SYNCED') {
          let existingEntityId: string | null = null;
          try {
            const parsedPrev = JSON.parse(existingQueueItem.payload || '{}');
            existingEntityId = parsedPrev?.createdEntityId || null;
          } catch {}
          results.push({
            clientSyncId,
            status: 'SYNCED',
            deduplicated: true,
            entityId: existingEntityId,
            message: 'Already synced (idempotent duplicate skipped)',
            syncedAt: existingQueueItem.syncedAt,
          });
          continue;
        }

        // B. Upsert SyncQueue ledger entry as PENDING
        // Strip raw base64 blobs from SyncQueue storage after parsing so DB stays lean
        const data = typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload || {};
        const ledgerPayloadForInit = { ...data };
        if (typeof ledgerPayloadForInit.photoDataUrl === 'string' && ledgerPayloadForInit.photoDataUrl.startsWith('data:')) {
          ledgerPayloadForInit.photoDataUrl = '[uploading]';
        }

        const ledger = await (db as any).syncQueue.upsert({
          where: { clientSyncId },
          update: {
            actionType,
            payload: JSON.stringify(ledgerPayloadForInit),
            status: 'PENDING',
          },
          create: {
            technicianId: userId,
            clientSyncId,
            actionType,
            payload: JSON.stringify(ledgerPayloadForInit),
            status: 'PENDING',
            createdAt: createdAt ? new Date(createdAt) : new Date(),
          },
        });
        ledgerId = ledger.id;

        let createdEntityId: string | null = null;

        if (actionType === 'COMPLETE_INSPECTION') {
          const {
            buildingId,
            equipmentId,
            workOrderId,
            status = 'PASSED',
            checklist,
            remarks,
            pressureGauge,
            overallCondition,
            customerName,
            customerDesignation,
            customerSignature,
            technicianSignature,
            photoDataUrl,
            photoUrl,
            photos,
            photoRecords,
            latitude,
            longitude,
            gpsAccuracy,
            gpsSource,
            capturedAt,
            dayOfWeek,
            technicianName,
          } = data;

          // FK & Assignment Safety: Verify Building belongs to organization AND is assigned to technician
          const isSyncAdmin =
            auth.profile?.role === 'ORG_ADMIN' || auth.profile?.role === 'SUPER_ADMIN';
          let validBuildingId = buildingId;
          if (validBuildingId) {
            const bldgExists = await (db as any).building.findFirst({
              where: {
                id: validBuildingId,
                organizationId,
                ...(!isSyncAdmin
                  ? {
                      OR: [
                        { technicianAssignments: { some: { technicianId: userId } } },
                        { workOrders: { some: { assignedToId: userId } } },
                      ],
                    }
                  : {}),
              },
              select: { id: true },
            });
            if (!bldgExists) {
              validBuildingId = null;
            }
          }
          if (!validBuildingId) {
            throw new Error(
              `Building ID '${buildingId || 'unknown'}' not found or not assigned to your account`
            );
          }

          // FK Safety: Verify Equipment
          let validEquipmentId: string | null = null;
          let eqLookupId = equipmentId;
          if (eqLookupId && typeof eqLookupId === 'string' && eqLookupId.startsWith('AMC-')) {
            eqLookupId = eqLookupId.substring(4);
          }
          if (eqLookupId) {
            const eqExists = await (db as any).equipment.findFirst({
              where: { id: eqLookupId, organizationId, buildingId: validBuildingId },
              select: { id: true, qrCode: true, serviceIntervalMonths: true },
            });
            if (eqExists) {
              validEquipmentId = eqExists.id;
            }
          }

          const fallbackDate = createdAt ? new Date(createdAt) : new Date();
          const authoritativeDate = parseAuthoritativeDate(capturedAt, fallbackDate);
          const derivedDay = dayOfWeek || DAY_NAMES[authoritativeDate.getDay()];

          // Collect & confirm ALL photos BEFORE saving the inspection record (ZERO swallowed failures!)
          const confirmedPhotos: NormalizedPhotoInput[] = [];
          const seenClientPhotoIds = new Set<string>();
          const seenUrls = new Set<string>();

          if (Array.isArray(photoRecords) && photoRecords.length > 0) {
            for (let idx = 0; idx < photoRecords.length; idx++) {
              const pr = photoRecords[idx];
              const rawU = pr?.photoUrl || pr?.storageUrl || pr?.photoDataUrl;
              if (!rawU || typeof rawU !== 'string') continue;
              const cpid = sanitizeIdSegment(
                pr?.clientPhotoId || pr?.client_id || `${clientSyncId}-p${idx}`,
                `${clientSyncId}-p${idx}`
              );
              if (seenClientPhotoIds.has(cpid)) continue;
              const confirmedUrl = await resolveConfirmedPhotoUrl({
                rawUrl: rawU,
                organizationId,
                folder: 'inspections',
                clientPhotoId: cpid,
              });
              const pDate = parseAuthoritativeDate(pr?.capturedAt, authoritativeDate);
              seenClientPhotoIds.add(cpid);
              seenUrls.add(confirmedUrl);
              confirmedPhotos.push({
                clientPhotoId: cpid,
                photoUrl: confirmedUrl,
                category: pr?.category || data.photoCategory || 'GAUGE',
                caption: pr?.caption || data.caption || remarks || null,
                capturedAt: pDate,
                dayOfWeek: pr?.dayOfWeek || DAY_NAMES[pDate.getDay()],
                latitude: pr?.latitude !== undefined && pr?.latitude !== null ? Number(pr.latitude) : latitude != null ? Number(latitude) : null,
                longitude: pr?.longitude !== undefined && pr?.longitude !== null ? Number(pr.longitude) : longitude != null ? Number(longitude) : null,
                gpsAccuracy: pr?.gpsAccuracy !== undefined && pr?.gpsAccuracy !== null ? Number(pr.gpsAccuracy) : gpsAccuracy != null ? Number(gpsAccuracy) : null,
                gpsSource: pr?.gpsSource || gpsSource || (data.isBasementCached ? 'BASEMENT_CACHED' : 'LIVE'),
              });
            }
          }

          // Also process legacy photoUrl / photos / photoDataUrl fields (if photoRecords was not provided)
          if (confirmedPhotos.length === 0) {
            const rawList: string[] = [];
            if (Array.isArray(photos)) {
              for (const p of photos) {
                if (typeof p === 'string' && p.trim() && !rawList.includes(p.trim())) rawList.push(p.trim());
              }
            }
            if (typeof photoUrl === 'string' && photoUrl.trim() && !rawList.includes(photoUrl.trim())) {
              rawList.push(photoUrl.trim());
            }
            if (typeof photoDataUrl === 'string' && photoDataUrl.trim() && !rawList.includes(photoDataUrl.trim())) {
              rawList.push(photoDataUrl.trim());
            }

            for (let idx = 0; idx < rawList.length; idx++) {
              const cpid = sanitizeIdSegment(
                data.clientPhotoId || `${clientSyncId}-p${idx}`,
                `${clientSyncId}-p${idx}`
              );
              const confirmedUrl = await resolveConfirmedPhotoUrl({
                rawUrl: rawList[idx],
                organizationId,
                folder: 'inspections',
                clientPhotoId: cpid,
              });
              if (seenUrls.has(confirmedUrl)) continue;
              seenClientPhotoIds.add(cpid);
              seenUrls.add(confirmedUrl);
              confirmedPhotos.push({
                clientPhotoId: cpid,
                photoUrl: confirmedUrl,
                category: data.photoCategory || 'GAUGE',
                caption: data.caption || remarks || null,
                capturedAt: authoritativeDate,
                dayOfWeek: derivedDay,
                latitude: latitude !== undefined && latitude !== null ? Number(latitude) : null,
                longitude: longitude !== undefined && longitude !== null ? Number(longitude) : null,
                gpsAccuracy: gpsAccuracy !== undefined && gpsAccuracy !== null ? Number(gpsAccuracy) : null,
                gpsSource: gpsSource || (data.isBasementCached ? 'BASEMENT_CACHED' : 'LIVE'),
              });
            }
          }

          const uploadedPhotoUrls = confirmedPhotos.map((p) => p.photoUrl);
          const primaryPhoto = uploadedPhotoUrls[0] || null;

          const safeStatus = ['PASSED', 'FAILED', 'SERVICE_REQUIRED', 'REPLACEMENT_REQUIRED'].includes(status)
            ? status
            : 'PASSED';

          // Create Inspection in PENDING approval state so it lands in Agency Dashboard -> Approvals
          // for manual review before publishing to Field Inspections or Form B reports.
          const inspection = await (db as any).inspection.create({
            data: {
              organizationId,
              buildingId: validBuildingId,
              equipmentId: validEquipmentId,
              technicianId: userId,
              technicianName: technicianName || auth.profile?.fullName || 'Field Technician',
              status: safeStatus,
              approvalStatus: 'PENDING',
              approvedAt: null,
              approvedByUserId: null,
              checklist: typeof checklist === 'string' ? checklist : JSON.stringify(checklist || {}),
              pressureGauge: pressureGauge || (safeStatus === 'FAILED' ? 'LOW' : 'NORMAL'),
              overallCondition: overallCondition || (safeStatus === 'FAILED' ? 'NEEDS_ATTENTION' : 'GOOD'),
              remarks: remarks || '',
              customerName: customerName || null,
              customerDesignation: customerDesignation || null,
              customerSignature: customerSignature || null,
              technicianSignature: technicianSignature || null,
              photos: uploadedPhotoUrls.length > 0 ? JSON.stringify(uploadedPhotoUrls) : null,
              latitude: latitude !== undefined && latitude !== null ? Number(latitude) : null,
              longitude: longitude !== undefined && longitude !== null ? Number(longitude) : null,
              gpsAccuracy: gpsAccuracy !== undefined && gpsAccuracy !== null ? Number(gpsAccuracy) : null,
              date: authoritativeDate,
            },
          });

          createdEntityId = inspection.id;
          data.createdEntityId = inspection.id;
          data.photoUrl = primaryPhoto;
          data.photoDataUrl = undefined;
          data.photos = uploadedPhotoUrls;

          // Upsert InspectionPhoto records idempotently by clientPhotoId (ZERO duplicates, ZERO swallowed errors!)
          for (const cp of confirmedPhotos) {
            await (db as any).inspectionPhoto.upsert({
              where: { clientPhotoId: cp.clientPhotoId },
              update: {
                inspectionId: inspection.id,
                equipmentId: validEquipmentId,
                photoUrl: cp.photoUrl,
                caption: cp.caption,
                // Retain original capturedAt (never overwrite with now!)
              },
              create: {
                inspectionId: inspection.id,
                equipmentId: validEquipmentId,
                clientPhotoId: cp.clientPhotoId,
                category: cp.category,
                photoUrl: cp.photoUrl,
                caption: cp.caption,
                capturedAt: cp.capturedAt,
                dayOfWeek: cp.dayOfWeek,
                latitude: cp.latitude,
                longitude: cp.longitude,
                gpsAccuracy: cp.gpsAccuracy,
                gpsSource: cp.gpsSource,
              },
            });
          }

          // NOTE: Equipment compliance dates/status and ServiceLog are updated ONLY when an agency
          // admin explicitly approves this inspection via POST /api/admin/approvals.

          // If linked to a work order, verify tenant & technician assignment before completing
          if (workOrderId) {
            const linkedWo = await (db as any).workOrder.findFirst({
              where: {
                id: workOrderId,
                organizationId,
                ...(!isSyncAdmin ? { assignedToId: userId } : {}),
              },
              select: { id: true },
            });
            if (linkedWo) {
              await (db as any).workOrder
                .update({
                  where: { id: linkedWo.id },
                  data: {
                    status: 'COMPLETED',
                    completedAt: authoritativeDate,
                    ...(primaryPhoto ? { photoUrl: primaryPhoto } : {}),
                  },
                })
                .catch(() => {});
            }
          }

          await logAuditActivity({
            organizationId,
            userId,
            userEmail: auth.user.email,
            action: 'INSPECTION_COMPLETED',
            entityType: 'Inspection',
            entityId: inspection.id,
            details: JSON.stringify({
              buildingId: validBuildingId,
              equipmentId: validEquipmentId,
              status: safeStatus,
              photoCount: uploadedPhotoUrls.length,
              syncedFromField: true,
              capturedAt: authoritativeDate.toISOString(),
            }),
          }).catch(() => {});
        } else if (actionType === 'UPDATE_STATUS' || actionType === 'COMPLETE_WORK_ORDER') {
          const {
            workOrderId,
            status: woStatus,
            notes,
            completedAt,
            photoDataUrl,
            photoUrl,
            photoRecords,
            latitude,
            longitude,
            gpsAccuracy,
            gpsSource,
            capturedAt,
            dayOfWeek,
          } = data;
          const rawActionTaken = data.actionTaken ?? data.action_taken;
          if (!workOrderId) {
            throw new Error('workOrderId is required for work order status update');
          }

          if (typeof workOrderId === 'string' && workOrderId.startsWith('AMC-')) {
            createdEntityId = workOrderId;
          } else {
            const existingWo = await (db as any).workOrder.findFirst({
              where: {
                id: workOrderId,
                organizationId,
              },
              select: {
                id: true,
                title: true,
                buildingId: true,
                equipmentId: true,
                assignedToId: true,
                notes: true,
                photoUrl: true,
                building: { select: { name: true } },
              },
            });

            if (!existingWo) {
              throw new SyncItemError(`Work order '${workOrderId}' not found in database`, {
                httpStatus: 404,
                code: 'WORK_ORDER_NOT_FOUND',
                retryable: false,
              });
            }

            if (!isSyncAdmin && existingWo.assignedToId !== userId) {
              // Allow claiming an unassigned work order ONLY if the technician is assigned to its building
              let allowedByBuilding = false;
              if (!existingWo.assignedToId && existingWo.buildingId) {
                const buildingAssignment = await (db as any).technicianBuildingAssignment.findFirst({
                  where: {
                    technicianId: userId,
                    buildingId: existingWo.buildingId,
                  },
                  select: { id: true },
                });
                allowedByBuilding = Boolean(buildingAssignment);
              }
              if (!allowedByBuilding) {
                throw new SyncItemError(
                  `Work order '${workOrderId}' is assigned to another technician and cannot be modified`,
                  {
                    httpStatus: 403,
                    code: 'WORK_ORDER_FORBIDDEN',
                    retryable: false,
                  }
                );
              }
            }

            const isCompleting = woStatus === 'COMPLETED' || actionType === 'COMPLETE_WORK_ORDER';
            const updateData: any = {};
            if (!isSyncAdmin && !existingWo.assignedToId) {
              updateData.assignedToId = userId;
            }
            if (woStatus) {
              const validWoStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
              if (validWoStatuses.includes(woStatus)) {
                updateData.status = woStatus;
              }
            }
            if (isCompleting) {
              const validation = validateTaskCompletionAction(
                rawActionTaken,
                notes !== undefined ? notes : existingWo.notes
              );
              if (!validation.ok) {
                throw new Error(validation.error);
              }
              updateData.status = 'COMPLETED';
              updateData.completedAt = completedAt ? new Date(completedAt) : new Date();
              updateData.actionTaken = validation.actionTaken;
              if (notes !== undefined) {
                updateData.notes = validation.notes;
              }
            } else {
              if (rawActionTaken !== undefined) {
                const validation = validateTaskCompletionAction(rawActionTaken, notes ?? existingWo.notes);
                if (!validation.ok) {
                  throw new Error(validation.error);
                }
                updateData.actionTaken = validation.actionTaken;
              }
              if (notes !== undefined) {
                const trimmed = typeof notes === 'string' ? notes.trim() : '';
                updateData.notes = trimmed.length > 0 ? trimmed : null;
              }
            }

            const fallbackDate = completedAt
              ? new Date(completedAt)
              : createdAt
              ? new Date(createdAt)
              : new Date();
            const authoritativeDate = parseAuthoritativeDate(capturedAt, fallbackDate);
            const derivedDay = dayOfWeek || DAY_NAMES[authoritativeDate.getDay()];

            // Resolve & confirm ALL work-order photos FIRST (ZERO swallowed errors!)
            const confirmedPhotos: NormalizedPhotoInput[] = [];
            const seenIds = new Set<string>();

            if (Array.isArray(photoRecords) && photoRecords.length > 0) {
              for (let idx = 0; idx < photoRecords.length; idx++) {
                const pr = photoRecords[idx];
                const rawU = pr?.photoUrl || pr?.storageUrl || pr?.photoDataUrl;
                if (!rawU || typeof rawU !== 'string') continue;
                const cpid = sanitizeIdSegment(
                  pr?.clientPhotoId || pr?.client_id || `${clientSyncId}-wo-p${idx}`,
                  `${clientSyncId}-wo-p${idx}`
                );
                if (seenIds.has(cpid)) continue;
                const confirmedUrl = await resolveConfirmedPhotoUrl({
                  rawUrl: rawU,
                  organizationId,
                  folder: 'tasks',
                  clientPhotoId: cpid,
                });
                const pDate = parseAuthoritativeDate(pr?.capturedAt, authoritativeDate);
                seenIds.add(cpid);
                confirmedPhotos.push({
                  clientPhotoId: cpid,
                  photoUrl: confirmedUrl,
                  category: 'TASK_COMPLETION',
                  caption: pr?.caption || updateData.notes || existingWo.title || null,
                  capturedAt: pDate,
                  dayOfWeek: pr?.dayOfWeek || DAY_NAMES[pDate.getDay()],
                  latitude: pr?.latitude != null ? Number(pr.latitude) : latitude != null ? Number(latitude) : null,
                  longitude: pr?.longitude != null ? Number(pr.longitude) : longitude != null ? Number(longitude) : null,
                  gpsAccuracy: pr?.gpsAccuracy != null ? Number(pr.gpsAccuracy) : gpsAccuracy != null ? Number(gpsAccuracy) : null,
                  gpsSource: pr?.gpsSource || gpsSource || 'LIVE',
                });
              }
            } else {
              const rawTaskPhoto = photoUrl || photoDataUrl;
              if (typeof rawTaskPhoto === 'string' && rawTaskPhoto.trim()) {
                const cpid = sanitizeIdSegment(
                  data.clientPhotoId || `${clientSyncId}-wo-p0`,
                  `${clientSyncId}-wo-p0`
                );
                const confirmedUrl = await resolveConfirmedPhotoUrl({
                  rawUrl: rawTaskPhoto,
                  organizationId,
                  folder: 'tasks',
                  clientPhotoId: cpid,
                });
                confirmedPhotos.push({
                  clientPhotoId: cpid,
                  photoUrl: confirmedUrl,
                  category: 'TASK_COMPLETION',
                  caption: updateData.notes || existingWo.title || null,
                  capturedAt: authoritativeDate,
                  dayOfWeek: derivedDay,
                  latitude: latitude != null ? Number(latitude) : null,
                  longitude: longitude != null ? Number(longitude) : null,
                  gpsAccuracy: gpsAccuracy != null ? Number(gpsAccuracy) : null,
                  gpsSource: gpsSource || 'LIVE',
                });
              }
            }

            const primaryPhotoUrl = confirmedPhotos[0]?.photoUrl || null;
            if (primaryPhotoUrl) {
              updateData.photoUrl = primaryPhotoUrl;
            }

            const updated = await (db as any).workOrder.update({
              where: { id: existingWo.id },
              data: updateData,
            });
            createdEntityId = updated.id;
            data.createdEntityId = updated.id;
            data.photoUrl = primaryPhotoUrl || existingWo.photoUrl || null;
            data.photoDataUrl = undefined;

            // Persist WorkOrderPhoto rows idempotently by clientPhotoId (ZERO duplicates!)
            for (const cp of confirmedPhotos) {
              await (db as any).workOrderPhoto.upsert({
                where: { clientPhotoId: cp.clientPhotoId },
                update: {
                  workOrderId: updated.id,
                  photoUrl: cp.photoUrl,
                  caption: cp.caption,
                },
                create: {
                  workOrderId: updated.id,
                  organizationId,
                  clientPhotoId: cp.clientPhotoId,
                  photoUrl: cp.photoUrl,
                  caption: cp.caption,
                  capturedAt: cp.capturedAt,
                  dayOfWeek: cp.dayOfWeek,
                  latitude: cp.latitude,
                  longitude: cp.longitude,
                  gpsAccuracy: cp.gpsAccuracy,
                  gpsSource: cp.gpsSource,
                },
              });
            }

            // When a technician completes a work order / repair, queue a PENDING Inspection record
            // with all confirmed photo proof so it appears in Agency Dashboard -> Approvals for review
            // before publishing to Field Inspections / Form B reports.
            if (isCompleting && existingWo.buildingId) {
              const woPhotoUrls = confirmedPhotos.map((p) => p.photoUrl);
              const woRemarksParts = [
                existingWo.title ? `[Task] ${existingWo.title}` : '[Task Completion]',
                updated.actionTaken ? `Action: ${updated.actionTaken}` : null,
                updated.notes || null,
              ].filter(Boolean);
              const woRemarks = woRemarksParts.join(' • ');

              const existingPendingInspection = await (db as any).inspection
                .findFirst({
                  where: {
                    organizationId,
                    buildingId: existingWo.buildingId,
                    equipmentId: existingWo.equipmentId || null,
                    technicianId: userId,
                    date: authoritativeDate,
                  },
                  select: { id: true },
                })
                .catch(() => null);

              const pendingInspection =
                existingPendingInspection ||
                (await (db as any).inspection.create({
                  data: {
                    organizationId,
                    buildingId: existingWo.buildingId,
                    equipmentId: existingWo.equipmentId || null,
                    technicianId: userId,
                    technicianName: auth.profile?.fullName || auth.user.email || 'Field Technician',
                    status: 'PASSED',
                    approvalStatus: 'PENDING',
                    approvedAt: null,
                    approvedByUserId: null,
                    checklist: JSON.stringify({
                      source: 'WORK_ORDER',
                      workOrderId: updated.id,
                      actionTaken: updated.actionTaken || 'NO_ACTION',
                    }),
                    pressureGauge: 'NORMAL',
                    overallCondition: 'GOOD',
                    remarks: woRemarks,
                    photos: woPhotoUrls.length > 0 ? JSON.stringify(woPhotoUrls) : null,
                    latitude: latitude != null ? Number(latitude) : null,
                    longitude: longitude != null ? Number(longitude) : null,
                    gpsAccuracy: gpsAccuracy != null ? Number(gpsAccuracy) : null,
                    date: authoritativeDate,
                  },
                  select: { id: true },
                }));

              if (existingPendingInspection && woPhotoUrls.length > 0) {
                await (db as any).inspection
                  .update({
                    where: { id: existingPendingInspection.id },
                    data: { photos: JSON.stringify(woPhotoUrls) },
                  })
                  .catch(() => {});
              }

              data.createdInspectionId = pendingInspection.id;

              for (let idx = 0; idx < confirmedPhotos.length; idx++) {
                const cp = confirmedPhotos[idx];
                const inspPhotoClientId = sanitizeIdSegment(
                  `wo-insp-${cp.clientPhotoId}`,
                  `wo-insp-${updated.id}-${idx}`
                );
                await (db as any).inspectionPhoto.upsert({
                  where: { clientPhotoId: inspPhotoClientId },
                  update: {
                    inspectionId: pendingInspection.id,
                    equipmentId: existingWo.equipmentId || null,
                    photoUrl: cp.photoUrl,
                    caption: cp.caption,
                  },
                  create: {
                    inspectionId: pendingInspection.id,
                    equipmentId: existingWo.equipmentId || null,
                    clientPhotoId: inspPhotoClientId,
                    category: cp.category || 'TASK_COMPLETION',
                    photoUrl: cp.photoUrl,
                    caption: cp.caption,
                    capturedAt: cp.capturedAt,
                    dayOfWeek: cp.dayOfWeek,
                    latitude: cp.latitude,
                    longitude: cp.longitude,
                    gpsAccuracy: cp.gpsAccuracy,
                    gpsSource: cp.gpsSource,
                  },
                });
              }

              await logAuditActivity({
                organizationId,
                userId,
                userEmail: auth.user.email,
                action: 'WORK_ORDER_COMPLETED',
                entityType: 'WorkOrder',
                entityId: updated.id,
                details: JSON.stringify({
                  workOrderId: updated.id,
                  pendingInspectionId: pendingInspection.id,
                  title: existingWo.title,
                  buildingId: existingWo.buildingId,
                  buildingName: existingWo.building?.name || null,
                  equipmentId: existingWo.equipmentId || null,
                  status: 'COMPLETED',
                  approvalStatus: 'PENDING',
                  actionTaken: updated.actionTaken || 'NO_ACTION',
                  notes: updated.notes || null,
                  photoUrl: primaryPhotoUrl,
                  photoCount: confirmedPhotos.length,
                  syncedFromField: true,
                  clientSyncId,
                }),
              }).catch(() => {});
            } else if (isCompleting) {
              await logAuditActivity({
                organizationId,
                userId,
                userEmail: auth.user.email,
                action: 'WORK_ORDER_COMPLETED',
                entityType: 'WorkOrder',
                entityId: updated.id,
                details: JSON.stringify({
                  workOrderId: updated.id,
                  title: existingWo.title,
                  buildingId: existingWo.buildingId,
                  buildingName: existingWo.building?.name || null,
                  equipmentId: existingWo.equipmentId || null,
                  status: 'COMPLETED',
                  actionTaken: updated.actionTaken || 'NO_ACTION',
                  notes: updated.notes || null,
                  photoUrl: primaryPhotoUrl,
                  photoCount: confirmedPhotos.length,
                  syncedFromField: true,
                  clientSyncId,
                }),
              }).catch(() => {});
            }
          }
        } else if (actionType === 'UPLOAD_PHOTO') {
          const {
            photoUrl,
            photoDataUrl,
            category = 'GAUGE',
            caption,
            inspectionId,
            workOrderId,
            parentClientSyncId,
            equipmentId,
            latitude,
            longitude,
            gpsAccuracy,
            gpsSource,
            capturedAt,
            dayOfWeek,
            clientPhotoId: rawClientPhotoId,
          } = data;

          const raw = photoUrl || photoDataUrl;
          if (!raw || typeof raw !== 'string') {
            throw new Error('photoUrl or photoDataUrl is required for UPLOAD_PHOTO');
          }

          const clientPhotoId = sanitizeIdSegment(rawClientPhotoId || clientSyncId, clientSyncId);
          const folder: 'tasks' | 'inspections' = workOrderId ? 'tasks' : 'inspections';
          const finalPhotoUrl = await resolveConfirmedPhotoUrl({
            rawUrl: raw,
            organizationId,
            folder,
            clientPhotoId,
          });

          const authoritativeDate = parseAuthoritativeDate(
            capturedAt,
            createdAt ? new Date(createdAt) : new Date()
          );
          const derivedDay = dayOfWeek || DAY_NAMES[authoritativeDate.getDay()];

          if (workOrderId) {
            const woExists = await (db as any).workOrder.findFirst({
              where: {
                id: workOrderId,
                organizationId,
                ...(!isSyncAdmin ? { assignedToId: userId } : {}),
              },
              select: { id: true, buildingId: true, equipmentId: true, completedAt: true },
            });
            if (!woExists) {
              throw new Error(`Work order '${workOrderId}' not found or not assigned to your account`);
            }

            const existingWoPhoto = await (db as any).workOrderPhoto
              .findUnique({ where: { clientPhotoId }, select: { organizationId: true } })
              .catch(() => null);
            if (existingWoPhoto && existingWoPhoto.organizationId !== organizationId) {
              throw new Error('Photo sync identifier conflict');
            }

            await (db as any).workOrderPhoto.upsert({
              where: { clientPhotoId },
              update: {
                workOrderId: woExists.id,
                photoUrl: finalPhotoUrl,
                caption: caption || null,
              },
              create: {
                workOrderId: woExists.id,
                organizationId,
                clientPhotoId,
                photoUrl: finalPhotoUrl,
                caption: caption || null,
                capturedAt: authoritativeDate,
                dayOfWeek: derivedDay,
                latitude: latitude != null ? Number(latitude) : null,
                longitude: longitude != null ? Number(longitude) : null,
                gpsAccuracy: gpsAccuracy != null ? Number(gpsAccuracy) : null,
                gpsSource: gpsSource || 'LIVE',
              },
            });

            await (db as any).workOrder.update({
              where: { id: woExists.id },
              data: { photoUrl: finalPhotoUrl },
            });

            if (woExists.equipmentId) {
              await (db as any).equipment
                .updateMany({ where: { id: woExists.equipmentId, organizationId }, data: { photoUrl: finalPhotoUrl } })
                .catch(() => {});
            }

            // Also attach this photo to any Inspection record created from this work order so Approvals displays it
            if (woExists.buildingId) {
              const linkedInspection = await (db as any).inspection
                .findFirst({
                  where: {
                    organizationId,
                    buildingId: woExists.buildingId,
                    checklist: { contains: woExists.id },
                  },
                  orderBy: { createdAt: 'desc' },
                  select: { id: true, photos: true },
                })
                .catch(() => null);

              if (linkedInspection) {
                const inspPhotoClientId = sanitizeIdSegment(
                  `wo-insp-${clientPhotoId}`,
                  `wo-insp-${woExists.id}`
                );
                await (db as any).inspectionPhoto
                  .upsert({
                    where: { clientPhotoId: inspPhotoClientId },
                    update: {
                      inspectionId: linkedInspection.id,
                      equipmentId: woExists.equipmentId || null,
                      photoUrl: finalPhotoUrl,
                      caption: caption || null,
                    },
                    create: {
                      inspectionId: linkedInspection.id,
                      equipmentId: woExists.equipmentId || null,
                      clientPhotoId: inspPhotoClientId,
                      category: category || 'TASK_COMPLETION',
                      photoUrl: finalPhotoUrl,
                      caption: caption || null,
                      capturedAt: authoritativeDate,
                      dayOfWeek: derivedDay,
                      latitude: latitude != null ? Number(latitude) : null,
                      longitude: longitude != null ? Number(longitude) : null,
                      gpsAccuracy: gpsAccuracy != null ? Number(gpsAccuracy) : null,
                      gpsSource: gpsSource || 'LIVE',
                    },
                  })
                  .catch(() => {});

                let existingUrls: string[] = [];
                try {
                  const parsed = linkedInspection.photos ? JSON.parse(linkedInspection.photos) : [];
                  if (Array.isArray(parsed)) existingUrls = parsed.filter((u) => typeof u === 'string');
                } catch {}
                if (!existingUrls.includes(finalPhotoUrl)) {
                  existingUrls.push(finalPhotoUrl);
                  await (db as any).inspection
                    .update({
                      where: { id: linkedInspection.id },
                      data: { photos: JSON.stringify(existingUrls) },
                    })
                    .catch(() => {});
                }
              }
            }
          } else {
            let resolvedInspectionId = inspectionId;
            let resolvedEquipmentId = equipmentId;

            if (!resolvedInspectionId && parentClientSyncId) {
              const parentQueue = await (db as any).syncQueue.findFirst({
                where: {
                  clientSyncId: parentClientSyncId,
                  ...(!isSyncAdmin ? { technicianId: userId } : {}),
                },
              });
              if (parentQueue?.payload) {
                try {
                  const parentData = JSON.parse(parentQueue.payload);
                  if (parentData.createdEntityId) {
                    resolvedInspectionId = parentData.createdEntityId;
                  }
                  if (!resolvedEquipmentId && parentData.equipmentId) {
                    resolvedEquipmentId = parentData.equipmentId;
                  }
                } catch {}
              }
            }

            if (!resolvedInspectionId) {
              const latestInsp = await (db as any).inspection.findFirst({
                where: { organizationId, technicianId: userId },
                orderBy: { date: 'desc' },
                select: { id: true, equipmentId: true },
              });
              if (latestInsp) {
                resolvedInspectionId = latestInsp.id;
                if (!resolvedEquipmentId) resolvedEquipmentId = latestInsp.equipmentId;
              }
            }

            if (!resolvedInspectionId) {
              throw new Error('Parent inspection not yet synced; retry UPLOAD_PHOTO after inspection syncs');
            }

            // SECURITY: Verify parent inspection belongs to caller's organization (and technician if non-admin)
            const verifiedInsp = await (db as any).inspection.findFirst({
              where: {
                id: resolvedInspectionId,
                organizationId,
                ...(!isSyncAdmin ? { technicianId: userId } : {}),
              },
              select: { id: true, buildingId: true, photos: true },
            });
            if (!verifiedInsp) {
              throw new Error('Parent inspection not found or access denied');
            }

            // SECURITY: Verify equipment belongs to caller's organization & the inspection's building
            let verifiedEquipmentId: string | null = null;
            if (resolvedEquipmentId) {
              const eqCheck = await (db as any).equipment.findFirst({
                where: { id: resolvedEquipmentId, organizationId, buildingId: verifiedInsp.buildingId },
                select: { id: true },
              });
              verifiedEquipmentId = eqCheck?.id || null;
            }

            const existingInspPhoto = await (db as any).inspectionPhoto
              .findUnique({
                where: { clientPhotoId },
                include: { inspection: { select: { organizationId: true } } },
              })
              .catch(() => null);
            if (existingInspPhoto && existingInspPhoto.inspection?.organizationId !== organizationId) {
              throw new Error('Photo sync identifier conflict');
            }

            await (db as any).inspectionPhoto.upsert({
              where: { clientPhotoId },
              update: {
                inspectionId: verifiedInsp.id,
                equipmentId: verifiedEquipmentId,
                photoUrl: finalPhotoUrl,
                caption: caption || null,
              },
              create: {
                inspectionId: verifiedInsp.id,
                equipmentId: verifiedEquipmentId,
                clientPhotoId,
                category,
                photoUrl: finalPhotoUrl,
                caption: caption || null,
                capturedAt: authoritativeDate,
                dayOfWeek: derivedDay,
                latitude: latitude != null ? Number(latitude) : null,
                longitude: longitude != null ? Number(longitude) : null,
                gpsAccuracy: gpsAccuracy != null ? Number(gpsAccuracy) : null,
                gpsSource: gpsSource || 'LIVE',
              },
            });

            // Sync parent Inspection.photos column so EVERY dashboard view reads the full confirmed URL!
            const existingList = parsePhotosField(verifiedInsp.photos);
            if (!existingList.includes(finalPhotoUrl)) {
              existingList.unshift(finalPhotoUrl);
            }
            await (db as any).inspection.update({
              where: { id: verifiedInsp.id },
              data: { photos: JSON.stringify(existingList) },
            });

            if (verifiedEquipmentId) {
              await (db as any).equipment
                .updateMany({
                  where: { id: verifiedEquipmentId, organizationId },
                  data: { photoUrl: finalPhotoUrl },
                })
                .catch(() => {});
            }
          }

          data.photoUrl = finalPhotoUrl;
          data.photoDataUrl = undefined;
          createdEntityId = finalPhotoUrl;
        } else if (actionType === 'VISIT_STAMP') {
          const {
            buildingId,
            taskId,
            latitude,
            longitude,
            gpsAccuracy,
            arrivedAt,
            deviceId,
          } = data;

          let buildingName = 'Building Premises';
          if (buildingId) {
            const bldg = await (db as any).building.findFirst({
              where: { id: buildingId, organizationId },
              select: { name: true },
            });
            if (bldg) buildingName = bldg.name;
          }

          const authoritativeDate = arrivedAt ? new Date(arrivedAt) : new Date();

          await (db as any).activityLog
            .create({
              data: {
                organizationId,
                userId,
                userEmail: auth.user.email,
                action: 'VISIT_STAMP',
                entityType: 'Building',
                entityId: buildingId || null,
                details: JSON.stringify({
                  buildingName,
                  taskId: taskId || null,
                  latitude: latitude !== undefined && latitude !== null ? Number(latitude) : null,
                  longitude: longitude !== undefined && longitude !== null ? Number(longitude) : null,
                  accuracy:
                    gpsAccuracy !== undefined && gpsAccuracy !== null ? Math.round(Number(gpsAccuracy)) : 8,
                  arrivedAt: authoritativeDate.toISOString(),
                  deviceId: deviceId || 'MOBILE_PWA',
                }),
                createdAt: authoritativeDate,
              },
            })
            .catch((err: any) => console.warn('Failed to insert activityLog for VISIT_STAMP:', err));

          createdEntityId = buildingId || 'VISIT_RECORDED';
        } else {
          throw new Error(`Unknown actionType: '${actionType}'`);
        }

        // Mark ledger as SYNCED
        const now = new Date();
        if (ledgerId) {
          await (db as any).syncQueue.update({
            where: { id: ledgerId },
            data: {
              status: 'SYNCED',
              syncedAt: now,
              payload: JSON.stringify(data),
              errorMessage: null,
            },
          });
        }

        results.push({
          clientSyncId,
          status: 'SYNCED',
          entityId: createdEntityId,
          syncedAt: now.toISOString(),
        });
      } catch (applyErr: any) {
        const classified = classifySyncError(applyErr);
        console.error(
          '[SYNC_TX_REJECT]',
          JSON.stringify({
            requestId,
            userId,
            organizationId,
            clientSyncId,
            actionType,
            httpStatus: classified.httpStatus,
            code: classified.code,
            retryable: classified.retryable,
            error: classified.message,
          })
        );

        if (ledgerId) {
          await (db as any).syncQueue
            .update({
              where: { id: ledgerId },
              data: {
                status: 'FAILED',
                errorMessage: classified.message,
              },
            })
            .catch(() => {});
        }

        results.push({
          clientSyncId,
          status: 'FAILED',
          code: classified.code,
          httpStatus: classified.httpStatus,
          retryable: classified.retryable,
          error: classified.message,
        });
      }
    }

    const syncedCount = results.filter((r) => r.status === 'SYNCED' && !r.deduplicated).length;
    const deduplicatedCount = results.filter((r) => r.status === 'SYNCED' && r.deduplicated).length;
    const failedCount = results.filter((r) => r.status === 'FAILED').length;
    console.info(
      '[SYNC_TX_DONE]',
      JSON.stringify({
        requestId,
        userId,
        organizationId,
        syncedCount,
        deduplicatedCount,
        failedCount,
        durationMs: Date.now() - startedAt,
      })
    );

    return NextResponse.json(
      {
        success: true,
        requestId,
        results,
      },
      { status: 200, headers: responseHeaders }
    );
  } catch (error: any) {
    console.error(
      '[SYNC_TX_REJECT]',
      JSON.stringify({
        requestId,
        status: 500,
        code: 'FATAL_SYNC_ERROR',
        error: error?.message || 'Sync endpoint error',
        durationMs: Date.now() - startedAt,
      })
    );
    return NextResponse.json(
      { error: error.message || 'Sync endpoint error', requestId },
      { status: 500, headers: responseHeaders }
    );
  }
}
