import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  userIdParamSchema,
  updateOrgFeaturesSchema,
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
    const parsed = updateOrgFeaturesSchema.parse(body);

    const targetUser = await (db as any).userProfile.findUnique({
      where: { id: targetUserId },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            clientPortalEnabled: true,
            publicVerificationEnabled: true,
            jurisdictionV2Enabled: true,
          },
        },
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: 'Target user not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (!targetUser.organization) {
      return NextResponse.json(
        { error: 'This user has no linked agency organization.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const updateData: Record<string, boolean> = {};
    if (parsed.clientPortalEnabled !== undefined) {
      updateData.clientPortalEnabled = parsed.clientPortalEnabled;
    }
    if (parsed.publicVerificationEnabled !== undefined) {
      updateData.publicVerificationEnabled = parsed.publicVerificationEnabled;
    }
    if (parsed.jurisdictionV2Enabled !== undefined) {
      updateData.jurisdictionV2Enabled = parsed.jurisdictionV2Enabled;
    }

    const updatedOrg = await (db as any).organization.update({
      where: { id: targetUser.organization.id },
      data: updateData,
      select: {
        id: true,
        name: true,
        clientPortalEnabled: true,
        publicVerificationEnabled: true,
      },
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'UPDATE_ORG_FEATURES',
      targetType: 'ORGANIZATION',
      targetId: targetUserId,
      ipAddress,
      actionDetails: {
        organizationId: updatedOrg.id,
        organizationName: updatedOrg.name,
        targetEmail: targetUser.email,
        previous: {
          clientPortalEnabled: targetUser.organization.clientPortalEnabled,
          publicVerificationEnabled: targetUser.organization.publicVerificationEnabled,
          jurisdictionV2Enabled: targetUser.organization.jurisdictionV2Enabled,
        },
        updated: updateData,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Updated feature flags for ${updatedOrg.name}.`,
        organization: updatedOrg,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update agency feature flags.');
  }
}
