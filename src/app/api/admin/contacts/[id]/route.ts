import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  userIdParamSchema,
  updateContactStatusSchema,
} from '@/lib/superAdminValidation';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const contactId = userIdParamSchema.parse(context.params.id);

    const body = await request.json().catch(() => null);
    const parsed = updateContactStatusSchema.parse(body);

    const existing = await (db as any).enquiry.findUnique({
      where: { id: contactId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Contact enquiry not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const updated = await (db as any).enquiry.update({
      where: { id: contactId },
      data: { status: parsed.status },
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'UPDATE_CONTACT_STATUS',
      targetType: 'CONTACT',
      targetId: contactId,
      ipAddress,
      actionDetails: {
        email: existing.email,
        name: existing.name,
        source: existing.source,
        previousStatus: existing.status,
        newStatus: parsed.status,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Contact status updated to ${parsed.status}.`,
        enquiry: updated,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update contact status.');
  }
}

export async function DELETE(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const contactId = userIdParamSchema.parse(context.params.id);

    const existing = await (db as any).enquiry.findUnique({
      where: { id: contactId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Contact enquiry not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    await (db as any).enquiry.delete({
      where: { id: contactId },
    });

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'DELETE_CONTACT',
      targetType: 'CONTACT',
      targetId: contactId,
      ipAddress,
      actionDetails: {
        email: existing.email,
        name: existing.name,
        source: existing.source,
        type: existing.type,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Contact enquiry deleted.',
        deletedId: contactId,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to delete contact enquiry.');
  }
}
