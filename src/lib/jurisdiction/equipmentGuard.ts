import { db } from '@/lib/db';
import { isJurisdictionEngineV2Enabled, locationAcceptable, resolveNextDue, tagConforms, validateTypeSpec, expectedTagPrefix } from './engine';
import { isoDate } from './facts';

export async function equipmentWriteGuard(
  organizationId: string,
  input: {
    type?: string | null;
    capacity?: string | null;
    location?: string | null;
    qrCode?: string | null;
    lastServiceDate?: string | null;
    nextDueDate?: string | null;
    serviceIntervalMonths?: number | null;
    nextDueOverrideReason?: string | null;
  }
): Promise<{ tagWarning: string | null }> {
  const org = await (db as any).organization.findUnique({
    where: { id: organizationId },
    select: { jurisdictionEngineV2: true },
  });
  if (!isJurisdictionEngineV2Enabled(org)) return { tagWarning: null };

  const spec = validateTypeSpec(input.type, input.capacity);
  if (!spec.ok) {
    const error = new Error(spec.message);
    (error as any).status = 400;
    throw error;
  }
  if (input.location) {
    const location = locationAcceptable(input.location);
    if (!location.ok) {
      const error = new Error(location.message);
      (error as any).status = 400;
      throw error;
    }
  }
  const due = resolveNextDue({
    lastServiceDate: isoDate(input.lastServiceDate),
    intervalMonths: input.serviceIntervalMonths,
    storedNextDue: isoDate(input.nextDueDate),
    overrideReason: input.nextDueOverrideReason,
  });
  if (due.corrected) {
    const error = new Error(
      'Next due must equal the last service date plus the service cycle. To keep a different date, add an override reason.'
    );
    (error as any).status = 400;
    throw error;
  }
  const prefix = expectedTagPrefix(input.type);
  const tagWarning =
    input.qrCode && prefix && !tagConforms(input.qrCode, input.type)
      ? `Tag ${input.qrCode} does not match ${prefix}-001. It was not renamed.`
      : null;
  return { tagWarning };
}
