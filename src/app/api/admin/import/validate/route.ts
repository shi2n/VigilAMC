import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { IMPORT_CONFIGS, ImportType, validateRow } from '@/lib/excelImport';
import {
  evaluateBuildingImportRow,
  makeBuildingDedupeKey,
} from '@/lib/jurisdiction/bulk-import';

export const dynamic = 'force-dynamic';

const MAX_VALIDATE_ROWS = 5000;

export async function POST(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status });
    }

    const organizationId = auth.organization.id;

    const body = await request.json();
    const { type, rows, columnMapping, lockedBuildingName, lockedBuildingId } = body as {
      type: ImportType;
      rows: Record<string, any>[];
      columnMapping: Record<string, string | null>;
      lockedBuildingName?: string;
      lockedBuildingId?: string;
    };

    if (!type || !IMPORT_CONFIGS[type]) {
      return NextResponse.json({ error: `Invalid import type: ${type}` }, { status: 400 });
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: 'No rows provided for validation' }, { status: 400 });
    }

    if (rows.length > MAX_VALIDATE_ROWS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_VALIDATE_ROWS} rows can be validated at once.` },
        { status: 400 }
      );
    }

    const config = IMPORT_CONFIGS[type];
    const allowedTargetKeys = new Set(config.fields.map((f: any) => f.key));

    // Fetch existing records for duplicate detection under this organization
    let existingBuildingNames = new Set<string>();
    if (type === 'FIRE_ASSETS') {
      const bldgs = await (db as any).building.findMany({
        where: { organizationId },
        select: { name: true },
      });
      bldgs.forEach((b: any) => {
        if (b.name) existingBuildingNames.add(b.name.trim().toLowerCase());
      });
    }
    let existingIdentifiers = new Set<string>();
    let agencyServiceStates: string[] = [];

    if (type === 'CLIENTS') {
      const existing = await (db as any).client.findMany({
        where: { organizationId },
        select: { name: true, email: true },
      });
      existing.forEach((c: any) => {
        if (c.name) existingIdentifiers.add(c.name.trim().toLowerCase());
        if (c.email) existingIdentifiers.add(c.email.trim().toLowerCase());
      });
    } else if (type === 'BUILDINGS') {
      const [existing, areas] = await Promise.all([
        (db as any).building.findMany({
          where: { organizationId },
          select: { name: true, stateCode: true, state: true },
        }),
        (db as any).agencyServiceArea
          .findMany({
            where: { organizationId },
            select: { stateCode: true },
          })
          .catch(() => []),
      ]);
      agencyServiceStates = Array.from(
        new Set(areas.map((a: any) => String(a.stateCode)))
      ) as string[];
      existing.forEach((b: any) => {
        if (b.name) {
          existingIdentifiers.add(
            makeBuildingDedupeKey(b.name, b.stateCode || b.state || '')
          );
        }
      });
    } else if (type === 'FIRE_ASSETS') {
      const existing = await (db as any).equipment.findMany({
        where: { organizationId },
        select: { qrCode: true },
      });
      existing.forEach((e: any) => {
        if (e.qrCode) existingIdentifiers.add(e.qrCode.trim().toUpperCase());
      });
    } else if (type === 'TECHNICIANS') {
      const existing = await (db as any).userProfile.findMany({
        where: { organizationId },
        select: { email: true, employeeId: true },
      });
      existing.forEach((u: any) => {
        if (u.email) existingIdentifiers.add(u.email.trim().toLowerCase());
        if (u.employeeId) existingIdentifiers.add(u.employeeId.trim().toUpperCase());
      });
    }

    const evaluatedRows: any[] = [];
    const seenInBatch = new Set<string>();

    let validCount = 0;
    let invalidCount = 0;
    let duplicateCount = 0;

    rows.forEach((rawRow, index) => {
      const rowNumber = index + 2; // Accounting for 1-based index and header row

      // Remap raw row keys to schema keys based on columnMapping (guarded against prototype pollution)
      const mappedRow: Record<string, any> = Object.create(null);
      if (rawRow && typeof rawRow === 'object') {
        Object.entries(rawRow).forEach(([rawCol, val]) => {
          const targetKey = columnMapping && Object.prototype.hasOwnProperty.call(columnMapping, rawCol)
            ? columnMapping[rawCol]
            : null;
          if (
            targetKey &&
            typeof targetKey === 'string' &&
            targetKey !== '__proto__' &&
            targetKey !== 'constructor' &&
            targetKey !== 'prototype' &&
            allowedTargetKeys.has(targetKey)
          ) {
            mappedRow[targetKey] = val;
          }
        });
      }

      const validation = validateRow(mappedRow, rowNumber, config);
      let isDuplicate = false;
      const warnings: string[] = [];

      let jurisdictionEval: ReturnType<typeof evaluateBuildingImportRow> | null = null;
      if (type === 'BUILDINGS') {
        jurisdictionEval = evaluateBuildingImportRow(
          validation.parsedData,
          agencyServiceStates
        );
        if (jurisdictionEval.errors.length > 0) {
          validation.isValid = false;
          validation.errors.push(...jurisdictionEval.errors);
        }
        if (jurisdictionEval.warnings.length > 0) {
          warnings.push(...jurisdictionEval.warnings);
        }
        validation.parsedData.stateCode = jurisdictionEval.derivedStateCode;
        validation.parsedData.state = jurisdictionEval.derivedStateName;
        validation.parsedData.city = jurisdictionEval.derivedCity;
        validation.parsedData.district = jurisdictionEval.derivedDistrict;
        validation.parsedData.pincode = jurisdictionEval.derivedPincode;
        validation.parsedData.jurisdictionSource = jurisdictionEval.jurisdictionSource;
        validation.parsedData.jurisdictionNeedsReview =
          jurisdictionEval.jurisdictionNeedsReview;
        validation.parsedData.jurisdictionCode =
          jurisdictionEval.legacyJurisdictionCode;
      }

      // Check duplicates
      let uniqueVal = '';
      if (type === 'CLIENTS') {
        uniqueVal = (validation.parsedData.name || '').trim().toLowerCase();
      } else if (type === 'BUILDINGS') {
        uniqueVal = makeBuildingDedupeKey(
          validation.parsedData.name || '',
          validation.parsedData.stateCode || validation.parsedData.state || ''
        );
      } else if (type === 'FIRE_ASSETS') {
        uniqueVal = (validation.parsedData.qrCode || '').trim().toUpperCase();
      } else if (type === 'TECHNICIANS') {
        uniqueVal = (validation.parsedData.email || '').trim().toLowerCase();
      }

      if (uniqueVal) {
        if (existingIdentifiers.has(uniqueVal)) {
          isDuplicate = true;
          if (type === 'FIRE_ASSETS') {
            validation.isValid = false;
            validation.errors.push(`Duplicate Asset Tag "${uniqueVal}" already exists in database`);
          } else {
            warnings.push(`Existing record already found in database with key "${uniqueVal}"`);
          }
        } else if (seenInBatch.has(uniqueVal)) {
          isDuplicate = true;
          if (type === 'FIRE_ASSETS') {
            validation.isValid = false;
            validation.errors.push(`Duplicate Asset Tag "${uniqueVal}" repeated in this file`);
          } else {
            warnings.push(`Duplicate key "${uniqueVal}" repeated within this file`);
          }
        } else {
          seenInBatch.add(uniqueVal);
        }
      }

      if (type === 'FIRE_ASSETS') {
        let bldName = (validation.parsedData.buildingName || '').trim();
        if (lockedBuildingName) {
          if (!bldName) {
            bldName = lockedBuildingName.trim();
            validation.parsedData.buildingName = bldName;
          } else if (bldName.toLowerCase() !== lockedBuildingName.trim().toLowerCase()) {
            validation.isValid = false;
            validation.errors.push(
              `Building "${bldName}" does not match locked target building "${lockedBuildingName}". Single-building import only accepts rows for this building.`
            );
          }
        }

        if (!bldName) {
          validation.isValid = false;
          validation.errors.push('Building Name is required');
        } else if (!existingBuildingNames.has(bldName.toLowerCase())) {
          validation.isValid = false;
          validation.errors.push(`Unknown Building Name "${bldName}". Please select or register this building first.`);
        }

        const interval = validation.parsedData.serviceIntervalMonths;
        if (interval !== undefined && interval !== null && interval !== '') {
          const num = Number(interval);
          if (isNaN(num) || num <= 0) {
            validation.isValid = false;
            validation.errors.push('Service Interval must be a positive number of months (e.g. 1, 3, 6, or 12)');
          }
        }
      }

      if (isDuplicate) {
        duplicateCount++;
      }

      if (validation.isValid) {
        validCount++;
      } else {
        invalidCount++;
      }

      evaluatedRows.push({
        rowNumber,
        originalData: rawRow,
        parsedData: validation.parsedData,
        isValid: validation.isValid,
        isDuplicate,
        errors: validation.errors,
        warnings,
        suggestedCorrections: validation.suggestedCorrections,
        ...(jurisdictionEval
          ? {
              jurisdictionStatus: jurisdictionEval.status,
              derivedStateCode: jurisdictionEval.derivedStateCode,
              derivedStateName: jurisdictionEval.derivedStateName,
              derivedReportLabel: jurisdictionEval.reportLabel,
            }
          : {}),
      });
    });

    return NextResponse.json({
      success: true,
      totalRows: rows.length,
      validCount,
      invalidCount,
      duplicateCount,
      evaluatedRows,
    });
  } catch (error: any) {
    console.error('Error validating import data:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
