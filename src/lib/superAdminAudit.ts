import { db } from '@/lib/db';

export type AdminAuditAction =
  | 'SUPER_ADMIN_LOGIN'
  | 'SUPER_ADMIN_LOGOUT'
  | 'IMPERSONATE_USER_START'
  | 'IMPERSONATE_USER_STOP'
  | 'CREATE_USER'
  | 'DELETE_USER'
  | 'APPROVE_USER'
  | 'SUSPEND_USER'
  | 'SET_USER_PENDING'
  | 'UPDATE_USER_ROLE'
  | 'CHANGE_SUBSCRIPTION'
  | 'UPDATE_ORG_FEATURES'
  | 'CREATE_COUPON'
  | 'UPDATE_COUPON'
  | 'DELETE_COUPON'
  | 'UPDATE_CONTACT_STATUS'
  | 'DELETE_CONTACT'
  | 'RETRY_FAILED_SYNCS'
  | 'UPDATE_AGENCY_INFO'
  | 'EXTEND_TRIAL'
  | 'SUSPEND_AGENCY'
  | 'REACTIVATE_AGENCY'
  | 'UPDATE_FOUNDER_NOTES'
  | 'TRIGGER_PASSWORD_RESET'
  | 'REVOKE_AGENCY_SESSIONS'
  | 'UPDATE_ENQUIRY_STATUS'
  | 'UPDATE_INVESTOR_STATUS'
  | 'UPDATE_DELETION_REQUEST_STATUS'
  | 'QUEUE_CAMPAIGN'
  | 'SEND_TEST_CAMPAIGN'
  | 'REGISTER_ADMIN_PUSH_TOKEN';

export type AdminAuditTargetType =
  | 'SESSION'
  | 'USER'
  | 'SUBSCRIPTION'
  | 'COUPON'
  | 'ORGANIZATION'
  | 'CONTACT'
  | 'SYNC_QUEUE'
  | 'ENQUIRY'
  | 'INVESTOR'
  | 'DELETION_REQUEST'
  | 'CAMPAIGN'
  | 'DEVICE';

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
