import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  handlePrepareCheckout,
  handlePrepareCheckoutOptions,
  type CouponRow,
  type PrepareCheckoutEnv,
} from '@/lib/prepareCheckoutCore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function readServerEnv(): PrepareCheckoutEnv {
  return {
    SUPABASE_URL: process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
  };
}

async function lookupCouponByCode(code: string): Promise<CouponRow | null> {
  const row = await (db as any).coupon.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      discountType: true,
      discountValue: true,
      applicableCycle: true,
      yearlyDiscountValue: true,
      maxUses: true,
      timesUsed: true,
      expiresAt: true,
      isActive: true,
    },
  });

  if (!row) return null;

  return {
    id: String(row.id),
    code: String(row.code),
    discount_type: String(row.discountType),
    discount_value: Number(row.discountValue),
    applicable_cycle: row.applicableCycle ? String(row.applicableCycle) : 'both',
    yearly_discount_value:
      row.yearlyDiscountValue !== null && row.yearlyDiscountValue !== undefined
        ? Number(row.yearlyDiscountValue)
        : null,
    max_uses: row.maxUses ?? null,
    times_used: row.timesUsed ?? 0,
    expires_at: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    is_active: Boolean(row.isActive),
  };
}

export async function OPTIONS(request: Request): Promise<Response> {
  return handlePrepareCheckoutOptions(request, readServerEnv());
}

export async function POST(request: Request): Promise<Response> {
  // Use the same validated agency session and Prisma database lookup as create-order and redeem-free.
  return handlePrepareCheckout(
    request,
    readServerEnv(),
    async (req) => {
      const actor = await requireAdmin(req).catch(() => null);
      return actor?.user.id ?? null;
    },
    lookupCouponByCode
  );
}
