import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  userIdParamSchema,
  updateUserStatusSchema,
} from '@/lib/superAdminValidation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const targetUserId = userIdParamSchema.parse(context.params.id);

    const body = await request.json().catch(() => null);
    const parsed = updateUserStatusSchema.parse(body);

    const targetUser = await (db as any).userProfile.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        organizationId: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: 'Target user not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // SELF-PROTECTION: Prevent a SUPER_ADMIN from suspending or locking themselves out
    if (targetUser.id === admin.id && parsed.status !== 'APPROVED') {
      return NextResponse.json(
        {
          error: 'Self-protection active: You cannot suspend or move your own Super Admin account to pending.',
          code: 'SELF_PROTECTION_BLOCKED',
        },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const now = new Date();
    const updateData: Record<string, any> = {
      status: parsed.status,
    };

    if (parsed.status === 'APPROVED') {
      updateData.approvedAt = now;
      updateData.approvedById = admin.id;
      updateData.suspendedAt = null;
      updateData.suspensionReason = null;
    } else if (parsed.status === 'SUSPENDED') {
      updateData.suspendedAt = now;
      updateData.suspensionReason = parsed.reason || null;
    } else if (parsed.status === 'PENDING') {
      updateData.approvedAt = null;
      updateData.approvedById = null;
      updateData.suspendedAt = null;
      updateData.suspensionReason = null;
    }

    const updated = await (db as any).userProfile.update({
      where: { id: targetUserId },
      data: updateData,
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        approvedAt: true,
        approvedById: true,
        suspendedAt: true,
        suspensionReason: true,
      },
    });

    const auditAction =
      parsed.status === 'APPROVED'
        ? 'APPROVE_USER'
        : parsed.status === 'SUSPENDED'
        ? 'SUSPEND_USER'
        : 'SET_USER_PENDING';

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: auditAction,
      targetType: 'USER',
      targetId: targetUserId,
      ipAddress,
      actionDetails: {
        targetEmail: targetUser.email,
        targetName: targetUser.fullName,
        previousStatus: targetUser.status,
        newStatus: parsed.status,
        reason: parsed.reason || null,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message:
          parsed.status === 'APPROVED'
            ? `${targetUser.email} has been approved.`
            : parsed.status === 'SUSPENDED'
            ? `${targetUser.email} has been suspended.`
            : `${targetUser.email} has been moved to pending review.`,
        user: updated,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update user status.');
  }
}
