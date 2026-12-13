import { z } from 'zod';

export const SupportedStateCodeSchema = z.enum([
  'MH',
  'DL',
  'UP',
  'HR',
  'RJ',
  'GJ',
  'CH',
]);

export type SupportedStateCode = z.infer<typeof SupportedStateCodeSchema>;

export const SourceRefSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).optional(),
  url: z.string().url().optional(),
});

export const PinExceptionSchema = z.object({
  prefix: z.string().min(1).optional(),
  belongs_to: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
});

export const CityRuleSchema = z.object({
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)).optional(),
  pin_prefixes: z.array(z.string().regex(/^[0-9]{3,6}$/)).optional(),
  district: z.string().min(1).optional(),
  priority_first: z.boolean().optional(),
  local_authority: z.string().min(1).optional(),
  free_text: z.boolean().optional(),
});

export const FilingWindowSchema = z.object({
  issue_month: z.number().int().min(1).max(12).optional(),
  covers: z.string().min(1).optional(),
  anchor: z.string().min(1).optional(),
  before_days: z.number().int().positive().optional(),
  before_months: z.number().int().positive().optional(),
  every_months: z.number().int().positive().optional(),
  note: z.string().min(1).optional(),
});

export const SignatoryBlockSchema = z.object({
  role: z.string().min(1),
  fields: z.array(z.string().min(1)).min(1),
  note: z.string().min(1).optional(),
  optional: z.boolean().optional(),
});

export const StatutoryTextStatusSchema = z.enum([
  'LOADED',
  'NEEDS_GAZETTE_COMPARE',
  'NOT_LOADED',
]);

export const StatutoryTextSchema = z.object({
  heading: z.string().min(1).optional(),
  subheading: z.string().min(1).optional(),
  body: z.array(z.string().min(1)).optional(),
  provenance: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  status: StatutoryTextStatusSchema,
});

export const PeriodRuleSchema = z.enum([
  'MH_FIXED_HALF_YEAR',
  'FIXED_HALF_YEAR_JAN_JUL',
  'ROLLING_12M_TO_ANNIVERSARY',
  'ROLLING_6M',
  'ROLLING_12M',
  'CH_YEARLY_TO_JULY',
]);

export type PeriodRule = z.infer<typeof PeriodRuleSchema>;

export const ReportKindSchema = z.enum([
  'STATUTORY_CERTIFICATE',
  'STATUTORY_CERTIFICATE_GATED',
  'OWNER_FILING_WITH_AGENCY_REPORT',
  'SUPPORTING_MAINTENANCE_REPORT',
]);

export const ReportRuleSchema = z.object({
  template_key: z.string().min(1),
  report_kind: ReportKindSchema,
  is_statutory: z.boolean(),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  form_name: z.string().min(1).nullable(),
  form_number: z.string().min(1).nullable(),
  who_files: z.string().min(1),
  who_certifies: z.string().min(1),
  frequency: z.enum(['HALF_YEARLY', 'YEARLY']),
  filing_windows: z.array(FilingWindowSchema).min(1),
  period_rule: PeriodRuleSchema,
  due_rule: z.string().min(1),
  legal_citations: z.array(z.string().min(1)).min(1),
  signatory_blocks: z.array(SignatoryBlockSchema).min(1),
  required_building_fields: z.array(z.string().min(1)).min(1),
  required_agency_fields: z.array(z.string().min(1)).min(1),
  annexures: z.array(z.string().min(1)),
  forbidden_elements: z.array(z.string().min(1)),
  checks: z.array(z.string().min(1)),
  statutory_text: StatutoryTextSchema.optional(),
  ref_format: z.string().min(1),
  fallback_template_key: z.string().min(1).optional(),
  disclaimer: z.string().min(1),
});

export const VerificationSchema = z.object({
  status: z.string().min(1),
  last_reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  todo_verify: z.array(z.string().min(1)),
  sources: z.array(SourceRefSchema),
});

export const StateRuleSchema = z.object({
  code: SupportedStateCodeSchema,
  name: z.string().min(1),
  legacy_codes: z.array(z.string().min(1)),
  gst_code: z.string().regex(/^[0-9]{2}$/),
  pin_ranges: z
    .array(
      z.tuple([
        z.string().regex(/^[1-9][0-9]{5}$/),
        z.string().regex(/^[1-9][0-9]{5}$/),
      ])
    )
    .min(1),
  pin_first_digits: z.array(z.string().regex(/^[1-9][0-9]{1,2}$/)).min(1),
  pin_exceptions: z.array(PinExceptionSchema),
  cities: z.array(CityRuleSchema).min(1),
  report: ReportRuleSchema,
  verification: VerificationSchema,
});

export const UnsupportedPolicySchema = z.object({
  default: z.string().min(1),
  generic_template_key: z.string().min(1),
  generic_title: z.string().min(1),
  generic_banner: z.string().min(1),
  forbidden_words: z.array(z.string().min(1)).min(1),
});

export const GlobalRulesSchema = z.object({
  standards_line: z.string().min(1),
  timezone: z.literal('Asia/Kolkata'),
  date_format: z.literal('DD Mon YYYY'),
  pin_regex: z.string().min(1),
  system_sections: z.array(z.string().min(1)).min(1),
  sources: z.array(SourceRefSchema),
});

export const JurisdictionSeedSchema = z
  .object({
    schema_version: z.literal(2),
    generated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    scope: z.string().min(1),
    disclaimer: z.string().min(1),
    unsupported_policy: UnsupportedPolicySchema,
    global: GlobalRulesSchema,
    states: z.array(StateRuleSchema).length(7),
    templates_shared: z.object({
      SUPPORTING_REPORT_BANNER: z.string().min(1),
    }),
    legacy_jurisdiction_map: z.record(
      z.string(),
      SupportedStateCodeSchema.nullable()
    ),
  })
  .superRefine((data, ctx) => {
    const codes = new Set(data.states.map((s) => s.code));
    if (codes.size !== 7) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Seed must contain exactly 7 unique supported states.',
      });
    }
  });

export type JurisdictionSeed = z.infer<typeof JurisdictionSeedSchema>;
export type StateRule = z.infer<typeof StateRuleSchema>;
export type CityRule = z.infer<typeof CityRuleSchema>;
export type ReportRule = z.infer<typeof ReportRuleSchema>;
export type SignatoryBlock = z.infer<typeof SignatoryBlockSchema>;
export type StatutoryText = z.infer<typeof StatutoryTextSchema>;
export type VerificationInfo = z.infer<typeof VerificationSchema>;

export type PinConfidence = 'CITY' | 'STATE' | 'NONE';

export interface PinSuggestion {
  stateCode?: SupportedStateCode;
  city?: string;
  district?: string;
  confidence: PinConfidence;
  warnings: string[];
}
