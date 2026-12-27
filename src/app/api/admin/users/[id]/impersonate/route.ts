import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import {
  ADMIN_IMPERSONATION_TTL_SECONDS,
  setImpersonationCookie,
  signImpersonationToken,
} from '@/lib/superAdminImpersonation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const targetUserId = String(context.params?.id || '').trim();

    if (!targetUserId) {
      return NextResponse.json(
        { success: false, error: 'Target user ID is required.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const body = await request.json().catch(() => ({}));
    const reason =
      typeof body?.reason === 'string' && body.reason.trim().length > 0
        ? body.reason.trim().slice(0, 200)
        : 'Super Admin support access';

    const target = await (db as any).userProfile.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        organizationId: true,
        organization: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!target) {
      return NextResponse.json(
        { success: false, error: 'User account not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (target.role === 'SUPER_ADMIN') {
      return NextResponse.json(
        { success: false, error: 'Cannot impersonate another Super Admin account.' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (!target.organizationId || !target.organization) {
      return NextResponse.json(
        {
          success: false,
          error: 'This user does not have a linked agency workspace yet.',
        },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // If a technician or client row was clicked, resolve the agency's primary ORG_ADMIN so /dashboard opens cleanly
    let effectiveTarget = target;
    if (target.role !== 'ORG_ADMIN') {
      const orgAdmin = await (db as any).userProfile.findFirst({
        where: {
          organizationId: target.organizationId,
          role: 'ORG_ADMIN',
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          organizationId: true,
          organization: {
            select: { id: true, name: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      });

      if (!orgAdmin) {
        return NextResponse.json(
          {
            success: false,
            error:
              'No agency administrator account found for this workspace. Select an ORG_ADMIN user.',
          },
          { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }
      effectiveTarget = orgAdmin;
    }

    const { token, expiresAt } = signImpersonationToken(
      {
        adminId: admin.id,
        adminUsername: admin.username,
        targetUserId: effectiveTarget.id,
        targetOrganizationId: effectiveTarget.organizationId,
        targetEmail: effectiveTarget.email,
        reason,
      },
      ADMIN_IMPERSONATION_TTL_SECONDS
    );

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'IMPERSONATE_USER_START',
      targetType: 'USER',
      targetId: effectiveTarget.id,
      ipAddress,
      actionDetails: {
        targetEmail: effectiveTarget.email,
        organizationId: effectiveTarget.organizationId,
        organizationName: effectiveTarget.organization?.name || null,
        reason,
        expiresAt,
      },
    });

    const response = NextResponse.json(
      {
        success: true,
        redirectTo: '/dashboard?support_session=1',
        targetUserId: effectiveTarget.id,
        targetEmail: effectiveTarget.email,
        organizationId: effectiveTarget.organizationId,
        organizationName: effectiveTarget.organization?.name || '',
        expiresAt,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );

    setImpersonationCookie(response, token, ADMIN_IMPERSONATION_TTL_SECONDS);
    return response;
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to start support access session.');
  }
}
