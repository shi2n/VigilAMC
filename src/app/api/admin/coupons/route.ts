import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { createCouponSchema } from '@/lib/superAdminValidation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

function serializeCoupon(c: any) {
  const now = Date.now();
  const expiresAtMs = c.expiresAt ? new Date(c.expiresAt).getTime() : null;
  const isExpired = Boolean(expiresAtMs && expiresAtMs <= now);
  const usedCount = Number(c.timesUsed ?? 0);
  const maxUses = c.maxUses !== null && c.maxUses !== undefined ? Number(c.maxUses) : null;
  const isExhausted = maxUses !== null && usedCount >= maxUses;

  return {
    id: c.id,
    code: c.code,
    discountType: String(c.discountType || 'percentage').toUpperCase() as 'PERCENTAGE' | 'FIXED',
    discountValue: Number(c.discountValue),
    applicableCycle: String(c.applicableCycle || 'both').toUpperCase() as 'BOTH' | 'MONTHLY' | 'YEARLY',
    yearlyDiscountValue:
      c.yearlyDiscountValue !== null && c.yearlyDiscountValue !== undefined
        ? Number(c.yearlyDiscountValue)
        : null,
    maxUses,
    usedCount,
    timesUsed: usedCount,
    expiresAt: c.expiresAt,
    isActive: Boolean(c.isActive),
    isExpired,
    isExhausted,
    effectiveStatus: !c.isActive
      ? 'INACTIVE'
      : isExpired
      ? 'EXPIRED'
      : isExhausted
      ? 'EXHAUSTED'
      : 'ACTIVE',
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const coupons = await (db as any).coupon.findMany({
      orderBy: [{ createdAt: 'desc' }],
    });

    return NextResponse.json(
      {
        success: true,
        coupons: coupons.map(serializeCoupon),
        total: coupons.length,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to fetch coupons.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);

    const body = await request.json().catch(() => null);
    const parsed = createCouponSchema.parse(body);

    const existing = await (db as any).coupon.findUnique({
      where: { code: parsed.code },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: `Coupon code "${parsed.code}" already exists.`,
          code: 'DUPLICATE_COUPON',
        },
        { status: 409, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const created = await (db as any).coupon.create({
      data: {
        code: parsed.code,
        discountType: parsed.discountType, // 'percentage' | 'fixed' (matches public.coupons CHECK constraint)
        discountValue: parsed.discountValue,
        applicableCycle: parsed.applicableCycle,
        yearlyDiscountValue:
          parsed.applicableCycle === 'monthly'
            ? null
            : parsed.yearlyDiscountValue ?? null,
        maxUses: parsed.maxUses ?? null,
        expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null,
        isActive: parsed.isActive,
      },
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'CREATE_COUPON',
      targetType: 'COUPON',
      targetId: created.id,
      ipAddress,
      actionDetails: {
        code: created.code,
        discountType: parsed.discountType.toUpperCase(),
        discountValue: Number(created.discountValue),
        applicableCycle: String(created.applicableCycle || 'both').toUpperCase(),
        yearlyDiscountValue:
          created.yearlyDiscountValue !== null && created.yearlyDiscountValue !== undefined
            ? Number(created.yearlyDiscountValue)
            : null,
        maxUses: created.maxUses,
        expiresAt: created.expiresAt,
        isActive: created.isActive,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Coupon "${created.code}" created successfully.`,
        coupon: serializeCoupon(created),
      },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to create coupon.');
  }
}
