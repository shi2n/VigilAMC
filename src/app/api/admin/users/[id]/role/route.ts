import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  userIdParamSchema,
  updateUserRoleSchema,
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
    const parsed = updateUserRoleSchema.parse(body);

    const targetUser = await (db as any).userProfile.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: 'Target user not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // SELF-PROTECTION: Prevent a SUPER_ADMIN from removing their own SUPER_ADMIN role
    if (targetUser.id === admin.id && parsed.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        {
          error: 'Self-protection active: You cannot remove your own SUPER_ADMIN role.',
          code: 'SELF_PROTECTION_BLOCKED',
        },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const updated = await (db as any).userProfile.update({
      where: { id: targetUserId },
      data: { role: parsed.role },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
      },
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'UPDATE_USER_ROLE',
      targetType: 'USER',
      targetId: targetUserId,
      ipAddress,
      actionDetails: {
        targetEmail: targetUser.email,
        previousRole: targetUser.role,
        newRole: parsed.role,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Role for ${targetUser.email} updated to ${parsed.role}.`,
        user: updated,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update user role.');
  }
}
