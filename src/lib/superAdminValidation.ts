import { z } from 'zod';

const emptyToNull = (val: unknown) => {
  if (val === undefined || val === null) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  return val;
};

const optionalNullableDateString = z.preprocess(
  emptyToNull,
  z
    .string()
    .refine(
      (s) => {
        const d = new Date(s);
        return Number.isFinite(d.getTime());
      },
      { message: 'Must be a valid ISO or calendar date string' }
    )
    .nullable()
);

const optionalNullablePositiveInt = z.preprocess(
  (val) => {
    if (val === undefined || val === null || val === '') return null;
    if (typeof val === 'string') {
      const n = Number(val.trim());
      return Number.isFinite(n) ? n : val;
    }
    return val;
  },
  z.number().int().positive('Must be a positive whole number').max(1_000_000).nullable()
);

export const userIdParamSchema = z
  .string()
  .trim()
  .min(2, 'Invalid user ID')
  .max(128, 'Invalid user ID')
  .regex(/^[a-zA-Z0-9_-]+$/, 'User ID contains invalid characters');

export const couponIdParamSchema = z
  .string()
  .trim()
  .uuid('Coupon ID must be a valid UUID');

export const userListQuerySchema = z.object({
  status: z
    .enum(['ALL', 'PENDING', 'APPROVED', 'ACTIVE', 'SUSPENDED', 'INACTIVE'])
    .default('ALL'),
  plan: z
    .enum(['ALL', 'FREE', 'BASIC', 'PRO', 'ADVANCED', 'ENTERPRISE', 'NONE'])
    .default('ALL'),
  role: z
    .enum(['ALL', 'ORG_ADMIN', 'SUPER_ADMIN', 'TECHNICIAN', 'CLIENT', 'USER'])
    .default('ALL'),
  search: z.string().trim().max(120).optional().default(''),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

export const updateUserStatusSchema = z.object({
  status: z.enum(['APPROVED', 'SUSPENDED', 'PENDING']),
  reason: z.preprocess(
    emptyToNull,
    z.string().trim().max(500, 'Reason cannot exceed 500 characters').nullable()
  ).optional(),
});

export const superAdminLoginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username is required')
    .max(64, 'Invalid username')
    .transform((s) => s.toLowerCase()),
  password: z
    .string()
    .min(6, 'Password is required')
    .max(128, 'Invalid password'),
});

export const superAdminVerifyOtpSchema = z.object({
  challengeId: z
    .string()
    .trim()
    .min(4, 'Verification session expired. Sign in again.')
    .max(128),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6,8}$/, 'Enter the 6 to 8 digit verification code'),
  trustBrowser: z.boolean().optional().default(true),
});

export const updateUserRoleSchema = z.object({
  role: z.enum(['USER', 'ORG_ADMIN', 'TECHNICIAN', 'CLIENT']),
});

export const createAdminUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid email address')
    .max(160),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .max(128),
  phone: z.preprocess(emptyToNull, z.string().trim().max(32).nullable()).optional(),
  agencyName: z.preprocess(emptyToNull, z.string().trim().max(160).nullable()).optional(),
  city: z.preprocess(emptyToNull, z.string().trim().max(80).nullable()).optional(),
  state: z.preprocess(emptyToNull, z.string().trim().max(80).nullable()).optional(),
  licenseNumber: z.preprocess(emptyToNull, z.string().trim().max(100).nullable()).optional(),
  gstin: z.preprocess(emptyToNull, z.string().trim().max(32).nullable()).optional(),
  role: z.enum(['ORG_ADMIN', 'USER', 'TECHNICIAN', 'CLIENT']).default('ORG_ADMIN'),
  status: z.enum(['APPROVED', 'PENDING']).default('APPROVED'),
  plan: z.enum(['FREE', 'BASIC', 'PRO', 'ADVANCED', 'ENTERPRISE']).default('FREE'),
  expiresAt: optionalNullableDateString.optional().default(null),
});

export const updateContactStatusSchema = z.object({
  status: z.enum(['NEW', 'CONTACTED', 'CONVERTED', 'ARCHIVED']),
});

export const updateUserSubscriptionSchema = z.object({
  plan: z.enum(['FREE', 'BASIC', 'PRO', 'ADVANCED', 'ENTERPRISE']),
  status: z
    .enum(['ACTIVE', 'TRIAL', 'INACTIVE', 'PAST_DUE', 'HALTED', 'CANCELLED', 'EXPIRED'])
    .default('ACTIVE'),
  billingCycle: z.enum(['MONTHLY', 'ANNUAL']).default('MONTHLY'),
  expiresAt: optionalNullableDateString.optional(),
  amount: z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === '') return undefined;
      return typeof val === 'string' ? Number(val.trim()) : val;
    },
    z.number().int().min(0).max(10_000_000).optional()
  ),
  notes: z.preprocess(
    emptyToNull,
    z.string().trim().max(500, 'Notes cannot exceed 500 characters').nullable()
  ).optional(),
  customTechnicians: optionalNullablePositiveInt.optional(),
  customTowers: optionalNullablePositiveInt.optional(),
  customAssets: optionalNullablePositiveInt.optional(),
});

const couponCycleSchema = z
  .string()
  .trim()
  .transform((s) => {
    const low = s.toLowerCase();
    return low === 'annual' ? 'yearly' : low;
  })
  .refine(
    (s): s is 'both' | 'monthly' | 'yearly' =>
      s === 'both' || s === 'monthly' || s === 'yearly',
    'Billing cycle must be BOTH, MONTHLY, or YEARLY'
  );

const optionalNullablePositiveNumber = z.preprocess(
  (val) => {
    if (val === '' || val === null || val === undefined) return null;
    const num = typeof val === 'string' ? Number(val.trim()) : val;
    return Number.isNaN(num) ? val : num;
  },
  z.number().positive('Discount value must be greater than 0').max(1_000_000, 'Discount value is too large').nullable()
);

export const createCouponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .transform((s) => s.toUpperCase())
      .refine(
        (s) => /^[A-Z0-9_-]{3,32}$/.test(s),
        'Code must be 3 to 32 characters (letters, numbers, hyphens, or underscores)'
      ),
    discountType: z
      .string()
      .trim()
      .transform((s) => s.toLowerCase())
      .refine(
        (s): s is 'percentage' | 'fixed' => s === 'percentage' || s === 'fixed',
        'Discount type must be PERCENTAGE or FIXED'
      ),
    discountValue: z.coerce
      .number()
      .positive('Discount value must be greater than 0')
      .max(1_000_000, 'Discount value is too large'),
    applicableCycle: couponCycleSchema.optional().default('both'),
    yearlyDiscountValue: optionalNullablePositiveNumber.optional().default(null),
    maxUses: optionalNullablePositiveInt.optional().default(null),
    expiresAt: optionalNullableDateString.optional().default(null),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.discountType === 'percentage' && data.discountValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discountValue'],
        message: 'Percentage discount cannot exceed 100%',
      });
    }
    if (
      data.discountType === 'percentage' &&
      data.yearlyDiscountValue !== null &&
      data.yearlyDiscountValue > 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['yearlyDiscountValue'],
        message: 'Yearly percentage discount cannot exceed 100%',
      });
    }
  });

export const updateCouponSchema = z
  .object({
    isActive: z.boolean().optional(),
    maxUses: optionalNullablePositiveInt.optional(),
    expiresAt: optionalNullableDateString.optional(),
    applicableCycle: couponCycleSchema.optional(),
    yearlyDiscountValue: optionalNullablePositiveNumber.optional(),
    discountType: z
      .string()
      .trim()
      .transform((s) => s.toLowerCase())
      .refine(
        (s): s is 'percentage' | 'fixed' => s === 'percentage' || s === 'fixed',
        'Discount type must be PERCENTAGE or FIXED'
      )
      .optional(),
    discountValue: z.coerce
      .number()
      .positive('Discount value must be greater than 0')
      .max(1_000_000)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.discountType === 'percentage' &&
      typeof data.discountValue === 'number' &&
      data.discountValue > 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discountValue'],
        message: 'Percentage discount cannot exceed 100%',
      });
    }
  });

export const updateOrgFeaturesSchema = z.object({
  clientPortalEnabled: z.boolean().optional(),
  publicVerificationEnabled: z.boolean().optional(),
  jurisdictionV2Enabled: z.boolean().optional(),
}).refine(
  (d) =>
    d.clientPortalEnabled !== undefined ||
    d.publicVerificationEnabled !== undefined ||
    d.jurisdictionV2Enabled !== undefined,
  { message: 'Provide at least one feature flag to update.' }
);

export const auditLogQuerySchema = z.object({
  action: z.string().trim().max(64).optional().default('ALL'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
