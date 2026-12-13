import { z } from 'zod';
import type { SupportedStateCode } from './types';

const optionalTrimmedString = z
  .string()
  .trim()
  .max(200)
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

const optionalDateIsoString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD')
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));

export const BaseStateFieldsSchema = z.object({
  ownerName: optionalTrimmedString,
  occupancyGroup: optionalTrimmedString,
  provisionalApprovalNo: optionalTrimmedString,
  fireSafetyOfficerName: optionalTrimmedString,
  fsoCategory: z.enum(['G', 'A', 'S']).nullable().optional(),
  fsoRegistrationNo: optionalTrimmedString,
  lastFsoInspectionDate: optionalDateIsoString,
  electricalSafetyAuditRef: optionalTrimmedString,
  liftSafetyAuditRef: optionalTrimmedString,
  dscSerial: optionalTrimmedString,
  iotFormB1Enabled: z.boolean().optional(),
  agencyIsEmpanelledAuditor: z.boolean().optional(),
  empanelmentNumber: optionalTrimmedString,
});

export type BuildingStateFields = z.infer<typeof BaseStateFieldsSchema>;

export const STATE_FIELDS_SCHEMAS: Record<
  SupportedStateCode,
  z.ZodType<Partial<BuildingStateFields>>
> = {
  MH: BaseStateFieldsSchema.pick({
    ownerName: true,
    provisionalApprovalNo: true,
    dscSerial: true,
    iotFormB1Enabled: true,
  }),
  DL: BaseStateFieldsSchema.pick({
    ownerName: true,
    occupancyGroup: true,
    agencyIsEmpanelledAuditor: true,
  }),
  UP: BaseStateFieldsSchema.pick({
    ownerName: true,
    occupancyGroup: true,
    fireSafetyOfficerName: true,
    electricalSafetyAuditRef: true,
    liftSafetyAuditRef: true,
  }),
  HR: BaseStateFieldsSchema.pick({
    ownerName: true,
    empanelmentNumber: true,
  }),
  RJ: BaseStateFieldsSchema.pick({
    ownerName: true,
    empanelmentNumber: true,
  }),
  GJ: BaseStateFieldsSchema.pick({
    ownerName: true,
    fireSafetyOfficerName: true,
    fsoCategory: true,
    fsoRegistrationNo: true,
    lastFsoInspectionDate: true,
  }),
  CH: BaseStateFieldsSchema.pick({
    ownerName: true,
    fireSafetyOfficerName: true,
  }),
};

export function parseBuildingStateFields(
  stateCode: SupportedStateCode | null | undefined,
  raw: unknown
): BuildingStateFields {
  if (!raw || typeof raw !== 'object') return {};
  const schema = stateCode ? STATE_FIELDS_SCHEMAS[stateCode] : BaseStateFieldsSchema;
  const parsed = schema.safeParse(raw);
  if (parsed.success) {
    return parsed.data as BuildingStateFields;
  }
  // Fallback to stripping unknown/invalid keys rather than crashing reads of historical JSON
  const loose = BaseStateFieldsSchema.safeParse(raw);
  return loose.success ? loose.data : {};
}
