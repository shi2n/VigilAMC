import { db } from '@/lib/db';

export type AdminAuditAction =
  | 'APPROVE_USER'
  | 'SUSPEND_USER'
  | 'SET_USER_PENDING'
  | 'UPDATE_USER_ROLE'
  | 'CHANGE_SUBSCRIPTION'
  | 'CREATE_COUPON'
  | 'UPDATE_COUPON'
  | 'DELETE_COUPON';

export type AdminAuditTargetType = 'USER' | 'SUBSCRIPTION' | 'COUPON';

export interface WriteAuditLogInput {
  adminId: string;
  adminEmail?: string | null;
  action: AdminAuditAction;
  targetType: AdminAuditTargetType;
  targetId: string;
  actionDetails?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

/**
 * Persists an immutable audit log entry for every critical Super Admin action.
 */
export async function writeAdminAuditLog(input: WriteAuditLogInput) {
  return (db as any).adminAuditLog.create({
    data: {
      adminId: input.adminId,
      adminEmail: input.adminEmail || null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      actionDetails: input.actionDetails ?? undefined,
      ipAddress: input.ipAddress || null,
    },
  });
}
