import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  couponIdParamSchema,
  updateCouponSchema,
} from '@/lib/superAdminValidation';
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

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const couponId = couponIdParamSchema.parse(context.params.id);

    const body = await request.json().catch(() => null);
    const parsed = updateCouponSchema.parse(body);

    const existing = await (db as any).coupon.findUnique({
      where: { id: couponId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Coupon not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const nextType = parsed.discountType || existing.discountType;
    const nextValue =
      parsed.discountValue !== undefined
        ? parsed.discountValue
        : Number(existing.discountValue);

    const nextYearlyValue =
      parsed.yearlyDiscountValue !== undefined
        ? parsed.yearlyDiscountValue
        : existing.yearlyDiscountValue !== null && existing.yearlyDiscountValue !== undefined
        ? Number(existing.yearlyDiscountValue)
        : null;

    if (nextType === 'percentage' && nextValue > 100) {
      return NextResponse.json(
        { error: 'Percentage discount cannot exceed 100%.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }
    if (nextType === 'percentage' && nextYearlyValue !== null && nextYearlyValue > 100) {
      return NextResponse.json(
        { error: 'Yearly percentage discount cannot exceed 100%.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const updateData: Record<string, any> = {};
    if (parsed.isActive !== undefined) updateData.isActive = parsed.isActive;
    if (parsed.maxUses !== undefined) updateData.maxUses = parsed.maxUses;
    if (parsed.expiresAt !== undefined) {
      updateData.expiresAt = parsed.expiresAt ? new Date(parsed.expiresAt) : null;
    }
    if (parsed.discountType !== undefined) updateData.discountType = parsed.discountType;
    if (parsed.discountValue !== undefined) updateData.discountValue = parsed.discountValue;
    if (parsed.applicableCycle !== undefined) updateData.applicableCycle = parsed.applicableCycle;
    if (parsed.yearlyDiscountValue !== undefined) {
      updateData.yearlyDiscountValue = parsed.yearlyDiscountValue;
    }

    const updated = await (db as any).coupon.update({
      where: { id: couponId },
      data: updateData,
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'UPDATE_COUPON',
      targetType: 'COUPON',
      targetId: couponId,
      ipAddress,
      actionDetails: {
        code: updated.code,
        previousIsActive: existing.isActive,
        newIsActive: updated.isActive,
        changes: updateData,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Coupon "${updated.code}" updated.`,
        coupon: serializeCoupon(updated),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update coupon.');
  }
}

export async function DELETE(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const couponId = couponIdParamSchema.parse(context.params.id);

    const existing = await (db as any).coupon.findUnique({
      where: { id: couponId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Coupon not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    await (db as any).coupon.delete({
      where: { id: couponId },
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'DELETE_COUPON',
      targetType: 'COUPON',
      targetId: couponId,
      ipAddress,
      actionDetails: {
        code: existing.code,
        discountType: String(existing.discountType).toUpperCase(),
        discountValue: Number(existing.discountValue),
        usedCount: Number(existing.timesUsed ?? 0),
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Coupon "${existing.code}" permanently deleted.`,
        deletedId: couponId,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to delete coupon.');
  }
}
