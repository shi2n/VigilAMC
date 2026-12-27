import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin, logAuditActivity } from '@/lib/auth';
import { checkPlanFeatureAccess, checkPlanLimit } from '@/lib/plans';
import { ImportType, DuplicateStrategy } from '@/lib/excelImport';
import { logEquipmentHistory } from '@/lib/equipmentHistory';
import {
  evaluateBuildingImportRow,
  makeBuildingDedupeKey,
  sanitizeEquipmentCapacityForType,
} from '@/lib/jurisdiction/bulk-import';
import { addCalendarMonths, toDbDate, fromDbDate, todayCalendarDateString } from '@/lib/dates';

export const dynamic = 'force-dynamic';

const MAX_BATCH_ROWS = 500;

export async function POST(request: Request) {
  try {
    let auth: any;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status });
    }

    const organizationId = auth.organization.id;

    const body = await request.json();
    const {
      type,
      duplicateStrategy = 'SKIP',
      rows,
      filename,
      isFinalChunk = false,
      batchSummary,
      lockedBuildingId,
      lockedBuildingName,
    } = body as {
      type: ImportType;
      duplicateStrategy: DuplicateStrategy;
      rows: Array<{
        rowNumber: number;
        originalData: Record<string, any>;
        parsedData: Record<string, any>;
      }>;
      filename?: string;
      isFinalChunk?: boolean;
      batchSummary?: {
        totalRows: number;
        cumulativeImported: number;
        cumulativeUpdated: number;
        cumulativeSkipped: number;
        cumulativeFailed: number;
      };
      lockedBuildingId?: string;
      lockedBuildingName?: string;
    };

    if (!type || !Array.isArray(rows)) {
      return NextResponse.json({ error: 'Invalid batch payload' }, { status: 400 });
    }

    if (rows.length > MAX_BATCH_ROWS) {
      return NextResponse.json(
        { error: `Batch size exceeds maximum limit of ${MAX_BATCH_ROWS} rows per request.` },
        { status: 400 }
      );
    }

    // Enforce active subscription + Bulk Excel Import entitlement + tier capacity limits
    const importAccess = await checkPlanFeatureAccess(organizationId, 'bulkExcelImport');
    if (!importAccess.allowed) {
      return NextResponse.json(
        {
          error: importAccess.message,
          code: importAccess.code || 'PLAN_FEATURE_LOCKED',
          planName: importAccess.planName,
        },
        { status: 403 }
      );
    }

    if (type === 'BUILDINGS' && rows.length > 0) {
      const limitCheck = await checkPlanLimit(organizationId, 'towers', rows.length);
      if (!limitCheck.allowed) {
        return NextResponse.json(
          {
            error: limitCheck.message,
            code: 'PLAN_LIMIT_EXCEEDED',
            current: limitCheck.current,
            max: limitCheck.max,
            planName: limitCheck.planName,
          },
          { status: 403 }
        );
      }
    } else if (type === 'FIRE_ASSETS' && rows.length > 0) {
      const limitCheck = await checkPlanLimit(organizationId, 'assets', rows.length);
      if (!limitCheck.allowed) {
        return NextResponse.json(
          {
            error: limitCheck.message,
            code: 'PLAN_LIMIT_EXCEEDED',
            current: limitCheck.current,
            max: limitCheck.max,
            planName: limitCheck.planName,
          },
          { status: 403 }
        );
      }
    } else if (type === 'TECHNICIANS' && rows.length > 0) {
      const limitCheck = await checkPlanLimit(organizationId, 'technicians', rows.length);
      if (!limitCheck.allowed) {
        return NextResponse.json(
          {
            error: limitCheck.message,
            code: 'PLAN_LIMIT_EXCEEDED',
            current: limitCheck.current,
            max: limitCheck.max,
            planName: limitCheck.planName,
          },
          { status: 403 }
        );
      }
    }

    let importedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const errors: Array<{
      rowNumber: number;
      originalData: Record<string, any>;
      errorReason: string;
      suggestedCorrection: string;
    }> = [];

    // Pre-cache existing clients and buildings for fast resolution
    const [existingClients, existingBuildings] = await Promise.all([
      (db as any).client.findMany({
        where: { organizationId },
        select: { id: true, name: true, email: true },
      }),
      (db as any).building.findMany({
        where: { organizationId },
        select: { id: true, name: true, clientId: true, stateCode: true, state: true },
      }),
    ]);

    const clientMapByName = new Map<string, any>();
    existingClients.forEach((c: any) => clientMapByName.set(c.name.trim().toLowerCase(), c));

    const buildingMapByName = new Map<string, any>();
    existingBuildings.forEach((b: any) => {
      const stateKey = b.stateCode || b.state || '';
      buildingMapByName.set(makeBuildingDedupeKey(b.name, stateKey), b);
      if (!buildingMapByName.has(b.name.trim().toLowerCase())) {
        buildingMapByName.set(b.name.trim().toLowerCase(), b);
      }
    });

    // Helper: get or create client
    async function getOrCreateClient(name: string, contactPerson?: string, phone?: string, email?: string) {
      const cleanName = (name || 'General Client').trim();
      const lower = cleanName.toLowerCase();
      if (clientMapByName.has(lower)) {
        return clientMapByName.get(lower);
      }
      const created = await (db as any).client.create({
        data: {
          organizationId,
          name: cleanName,
          contactPerson: contactPerson || 'Facility Manager',
          phone: phone || '',
          email: email || null,
        },
      });
      clientMapByName.set(lower, created);
      return created;
    }

    // Helper: get or create building (no hardcoded 'Delhi NCR' defaults)
    async function getOrCreateBuilding(
      buildingName: string,
      clientName?: string,
      address?: string,
      city?: string,
      stateCode?: string | null
    ) {
      const cleanBldName = (buildingName || 'Main Facility').trim();
      const dedupeKey = makeBuildingDedupeKey(cleanBldName, stateCode || '');
      const lowerBld = cleanBldName.toLowerCase();
      if (buildingMapByName.has(dedupeKey)) {
        return buildingMapByName.get(dedupeKey);
      }
      if (buildingMapByName.has(lowerBld)) {
        return buildingMapByName.get(lowerBld);
      }
      const client = await getOrCreateClient(clientName || `${cleanBldName} Management`);
      const fallbackCity = (city || auth.organization?.city || '').trim() || null;
      const created = await (db as any).building.create({
        data: {
          organizationId,
          clientId: client.id,
          name: cleanBldName,
          address: (address || '').trim() || cleanBldName,
          city: fallbackCity,
          complianceCycle: 'Half-Yearly',
          cycleIntervalMos: 6,
          nextFilingDueDate: toDbDate(addCalendarMonths(todayCalendarDateString(), 6)),
        },
      });
      buildingMapByName.set(dedupeKey, created);
      buildingMapByName.set(lowerBld, created);
      return created;
    }

    // Process rows sequentially
    for (const item of rows) {
      const { rowNumber, originalData, parsedData } = item;

      try {
        if (type === 'CLIENTS') {
          const clientName = (parsedData.name || '').trim();
          if (!clientName) {
            throw new Error('Client name cannot be empty');
          }

          const existing = clientMapByName.get(clientName.toLowerCase());
          if (existing) {
            if (duplicateStrategy === 'SKIP') {
              skippedCount++;
              continue;
            } else if (duplicateStrategy === 'UPDATE') {
              await (db as any).client.update({
                where: { id: existing.id },
                data: {
                  contactPerson: parsedData.contactPerson || existing.contactPerson,
                  phone: parsedData.phone || existing.phone,
                  email: parsedData.email || existing.email,
                },
              });
              updatedCount++;
              continue;
            }
          }

          // Create new client
          const newClient = await (db as any).client.create({
            data: {
              organizationId,
              name: clientName,
              contactPerson: parsedData.contactPerson || 'Facility SPOC',
              phone: parsedData.phone || '',
              email: parsedData.email || null,
            },
          });
          clientMapByName.set(clientName.toLowerCase(), newClient);
          importedCount++;
        } else if (type === 'BUILDINGS') {
          const buildingName = (parsedData.name || '').trim();
          if (!buildingName) {
            throw new Error('Building name cannot be empty');
          }

          const evalRes = evaluateBuildingImportRow(parsedData, []);
          const stateKey = evalRes.derivedStateCode || evalRes.derivedStateName || '';
          const dedupeKey = makeBuildingDedupeKey(buildingName, stateKey);

          const existing =
            buildingMapByName.get(dedupeKey) ||
            (!stateKey ? buildingMapByName.get(buildingName.toLowerCase()) : undefined);

          if (existing) {
            if (duplicateStrategy === 'SKIP') {
              skippedCount++;
              continue;
            } else if (duplicateStrategy === 'UPDATE') {
              await (db as any).building.update({
                where: { id: existing.id },
                data: {
                  address: parsedData.address || existing.address,
                  city: evalRes.derivedCity ?? existing.city,
                  state: evalRes.derivedStateName ?? existing.state,
                  stateCode: evalRes.derivedStateCode ?? existing.stateCode,
                  pincode: evalRes.derivedPincode ?? existing.pincode,
                  district: evalRes.derivedDistrict ?? existing.district,
                  buildingHeight: parsedData.buildingHeight
                    ? String(parsedData.buildingHeight).trim()
                    : existing.buildingHeight,
                  occupancyType: parsedData.occupancyType
                    ? String(parsedData.occupancyType).trim()
                    : existing.occupancyType,
                  jurisdictionSource: evalRes.jurisdictionSource,
                  jurisdictionNeedsReview: evalRes.jurisdictionNeedsReview,
                  jurisdictionCode: evalRes.legacyJurisdictionCode,
                  complianceCycle: parsedData.complianceCycle || existing.complianceCycle,
                },
              });
              updatedCount++;
              continue;
            }
          }

          const client = await getOrCreateClient(parsedData.clientName || `${buildingName} Management`);
          const newBuilding = await (db as any).building.create({
            data: {
              organizationId,
              clientId: client.id,
              name: buildingName,
              address: (parsedData.address || '').trim() || buildingName,
              city: evalRes.derivedCity,
              state: evalRes.derivedStateName,
              stateCode: evalRes.derivedStateCode,
              pincode: evalRes.derivedPincode,
              district: evalRes.derivedDistrict,
              buildingHeight: parsedData.buildingHeight
                ? String(parsedData.buildingHeight).trim()
                : null,
              occupancyType: parsedData.occupancyType
                ? String(parsedData.occupancyType).trim()
                : null,
              jurisdictionSource: evalRes.jurisdictionSource,
              jurisdictionNeedsReview: evalRes.jurisdictionNeedsReview,
              jurisdictionCode: evalRes.legacyJurisdictionCode,
              complianceCycle: parsedData.complianceCycle || 'Half-Yearly',
              cycleIntervalMos: 6,
              nextFilingDueDate: toDbDate(addCalendarMonths(todayCalendarDateString(), 6)),
            },
          });
          buildingMapByName.set(dedupeKey, newBuilding);
          importedCount++;
        } else if (type === 'FIRE_ASSETS') {
          const qrCode = (parsedData.qrCode || '').trim().toUpperCase();
          if (!qrCode) {
            throw new Error('Asset Tag is required');
          }

          let buildingName = (parsedData.buildingName || '').trim();
          if (lockedBuildingName) {
            if (buildingName && buildingName.toLowerCase() !== lockedBuildingName.trim().toLowerCase()) {
              throw new Error(
                `Building "${buildingName}" does not match locked building "${lockedBuildingName}"`
              );
            }
            buildingName = lockedBuildingName.trim();
          }

          if (!buildingName && !lockedBuildingId) {
            throw new Error('Building Name is required');
          }

          let targetBuilding: any = null;
          if (lockedBuildingId) {
            targetBuilding = existingBuildings.find((b: any) => b.id === lockedBuildingId);
            if (!targetBuilding) {
              targetBuilding = await (db as any).building.findFirst({
                where: { id: lockedBuildingId, organizationId },
              });
            }
          }

          if (!targetBuilding && buildingName) {
            const bldLower = buildingName.toLowerCase();
            targetBuilding = buildingMapByName.get(bldLower);
            if (!targetBuilding) {
              targetBuilding = await (db as any).building.findFirst({
                where: {
                  organizationId,
                  name: { equals: buildingName, mode: 'insensitive' },
                },
              });
              if (targetBuilding) {
                buildingMapByName.set(bldLower, targetBuilding);
              }
            }
          }

          if (!targetBuilding) {
            throw new Error(`Unknown Building Name "${buildingName || lockedBuildingId}". Please register the building first.`);
          }

          const existing = await (db as any).equipment.findFirst({
            where: {
              organizationId,
              qrCode,
            },
          });

          if (existing) {
            if (duplicateStrategy === 'SKIP') {
              skippedCount++;
              continue;
            } else if (duplicateStrategy === 'UPDATE') {
              const lastServ = parsedData.lastServiceDate ? toDbDate(fromDbDate(parsedData.lastServiceDate)) : existing.lastServiceDate;
              const intervalMonths = Number(parsedData.serviceIntervalMonths) || existing.serviceIntervalMonths || 12;
              const nextDue = parsedData.nextDueDate
                ? toDbDate(fromDbDate(parsedData.nextDueDate))
                : toDbDate(addCalendarMonths(fromDbDate(lastServ), intervalMonths));

              const locCombined = [parsedData.unitFloorZone, parsedData.location].filter(Boolean).join(' - ') || existing.location;

              await (db as any).equipment.update({
                where: { id: existing.id },
                data: {
                  buildingId: targetBuilding.id,
                  type: parsedData.type || existing.type,
                  capacity: parsedData.capacity || existing.capacity,
                  location: locCombined,
                  serviceIntervalMonths: intervalMonths,
                  lastServiceDate: lastServ,
                  nextDueDate: nextDue,
                },
              });

              await logEquipmentHistory({
                equipmentId: existing.id,
                actorName: auth.profile?.fullName || 'Admin',
                actorRole: 'ADMIN',
                action: 'EDIT',
                changes: [
                  { field: 'Excel Update', old: null, new: 'Imported from Excel' },
                ],
              }).catch(() => null);

              updatedCount++;
              continue;
            }
          }

          const intervalMonths = Number(parsedData.serviceIntervalMonths) || 12;
          const lastServ = parsedData.lastServiceDate ? toDbDate(fromDbDate(parsedData.lastServiceDate)) : toDbDate(todayCalendarDateString());
          const nextDue = parsedData.nextDueDate
            ? toDbDate(fromDbDate(parsedData.nextDueDate))
            : toDbDate(addCalendarMonths(fromDbDate(lastServ), intervalMonths));

          const locCombined = [parsedData.unitFloorZone, parsedData.location].filter(Boolean).join(' - ') || 'Building Floor';

          const created = await (db as any).equipment.create({
            data: {
              organizationId,
              buildingId: targetBuilding.id,
              qrCode,
              type: parsedData.type || 'Fire Extinguisher',
              capacity: sanitizeEquipmentCapacityForType(
                parsedData.type || 'Fire Extinguisher',
                parsedData.capacity
              ),
              location: locCombined,
              serviceIntervalMonths: intervalMonths,
              lastServiceDate: lastServ,
              nextDueDate: nextDue,
              status: 'VERIFIED',
            },
          });

          await logEquipmentHistory({
            equipmentId: created.id,
            actorName: auth.profile?.fullName || 'Admin',
            actorRole: 'ADMIN',
            action: 'CREATE',
            changes: [
              { field: 'Asset Created', old: null, new: `Tag: ${qrCode} (${created.type})` },
              { field: 'Building', old: null, new: targetBuilding.name },
              { field: 'Service Cycle', old: null, new: `${intervalMonths}-month service` },
            ],
          }).catch(() => null);

          importedCount++;
        } else if (type === 'TECHNICIANS') {
          const email = (parsedData.email || '').trim().toLowerCase();
          if (!email) {
            throw new Error('Technician email is required');
          }

          const existing = await (db as any).userProfile.findUnique({
            where: { email },
          });

          if (existing) {
            // SECURITY: Never allow updating or reassigning a UserProfile belonging to another organization or non-technician role
            if (existing.organizationId !== organizationId || existing.role !== 'TECHNICIAN') {
              throw new Error('Email is already registered to another account');
            }
            if (duplicateStrategy === 'SKIP') {
              skippedCount++;
              continue;
            } else if (duplicateStrategy === 'UPDATE') {
              await (db as any).userProfile.update({
                where: { id: existing.id },
                data: {
                  fullName: parsedData.fullName || existing.fullName,
                  phone: parsedData.phone || existing.phone,
                  employeeId: parsedData.employeeId || existing.employeeId,
                  assignedRegion: parsedData.assignedRegion || existing.assignedRegion,
                },
              });
              updatedCount++;
              continue;
            }
          }

          // Generate unique ID for technician profile
          const techId = `tech_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
          await (db as any).userProfile.create({
            data: {
              id: techId,
              email,
              fullName: parsedData.fullName || 'Field Technician',
              role: 'TECHNICIAN',
              phone: parsedData.phone || '',
              employeeId: parsedData.employeeId || `EMP-${Date.now().toString().slice(-4)}`,
              assignedRegion: parsedData.assignedRegion || auth.organization?.city || null,
              organizationId,
            },
          });
          importedCount++;
        } else if (type === 'INSPECTIONS') {
          const qrCode = (parsedData.equipmentQrCode || '').trim().toUpperCase();
          if (!qrCode) {
            throw new Error('Equipment QR Code is required');
          }

          let equipment = await (db as any).equipment.findFirst({
            where: { organizationId, qrCode },
            include: { building: true },
          });

          let buildingId: string;
          let equipmentId: string | null = null;

          if (equipment) {
            equipmentId = equipment.id;
            buildingId = equipment.buildingId;
          } else {
            // Auto provision equipment & building
            const bld = await getOrCreateBuilding(parsedData.buildingName || 'Main Facility');
            buildingId = bld.id;
            const newEq = await (db as any).equipment.create({
              data: {
                organizationId,
                buildingId,
                qrCode,
                type: 'Fire Extinguisher',
                capacity: '',
                location: 'Inspection Location',
                lastServiceDate: parsedData.date ? toDbDate(fromDbDate(parsedData.date)) : toDbDate(todayCalendarDateString()),
                nextDueDate: toDbDate(addCalendarMonths(todayCalendarDateString(), 12)),
                status: parsedData.status === 'PASSED' ? 'VERIFIED' : 'OVERDUE',
              },
            });
            equipmentId = newEq.id;
          }

          await (db as any).inspection.create({
            data: {
              organizationId,
              buildingId,
              equipmentId,
              technicianName: parsedData.technicianName || 'Field Technician',
              status: parsedData.status || 'PASSED',
              date: parsedData.date ? new Date(parsedData.date) : new Date(),
              pressureGauge: parsedData.pressureGauge || 'NORMAL',
              overallCondition: parsedData.overallCondition || 'GOOD',
              remarks: parsedData.remarks || 'Spreadsheet batch audit record.',
            },
          });
          importedCount++;
        } else if (type === 'WORK_ORDERS') {
          const title = (parsedData.title || '').trim();
          if (!title) {
            throw new Error('Work order title is required');
          }

          const building = await getOrCreateBuilding(parsedData.buildingName || 'Main Facility');
          let equipmentId: string | null = null;

          if (parsedData.equipmentQrCode) {
            const eq = await (db as any).equipment.findFirst({
              where: {
                organizationId,
                qrCode: parsedData.equipmentQrCode.trim().toUpperCase(),
              },
            });
            if (eq) equipmentId = eq.id;
          }

          await (db as any).workOrder.create({
            data: {
              organizationId,
              buildingId: building.id,
              equipmentId,
              title,
              description: parsedData.description || 'Imported maintenance task from spreadsheet.',
              priority: parsedData.priority || 'MEDIUM',
              status: parsedData.status || 'OPEN',
              dueDate: parsedData.dueDate ? new Date(parsedData.dueDate) : null,
            },
          });
          importedCount++;
        }
      } catch (err: any) {
        failedCount++;
        errors.push({
          rowNumber,
          originalData,
          errorReason: err.message || 'Failed to process row',
          suggestedCorrection: 'Check mandatory fields and ensure relationship keys are valid.',
        });
      }
    }

    // If final chunk or standalone request, write an audit log entry
    if (isFinalChunk || !batchSummary) {
      const totalImported = (batchSummary?.cumulativeImported || 0) + importedCount;
      const totalUpdated = (batchSummary?.cumulativeUpdated || 0) + updatedCount;
      const totalSkipped = (batchSummary?.cumulativeSkipped || 0) + skippedCount;
      const totalFailed = (batchSummary?.cumulativeFailed || 0) + failedCount;
      const totalProcessed = batchSummary?.totalRows || rows.length;

      await logAuditActivity({
        organizationId,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: 'IMPORT_BATCH',
        entityType: type,
        details: JSON.stringify({
          filename: filename || 'Direct Upload.xlsx',
          type,
          strategy: duplicateStrategy,
          totalRows: totalProcessed,
          imported: totalImported,
          updated: totalUpdated,
          skipped: totalSkipped,
          failed: totalFailed,
          timestamp: new Date().toISOString(),
        }),
      });
    }

    return NextResponse.json({
      success: true,
      importedCount,
      updatedCount,
      skippedCount,
      failedCount,
      errors,
    });
  } catch (error: any) {
    console.error('Error executing batch import:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
