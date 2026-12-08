export interface SuperAdminIdentity {
  id: string;
  email: string;
  fullName: string | null;
  role: 'SUPER_ADMIN';
  status: string;
}

export interface OverviewMetrics {
  totalUsers: number;
  pendingApprovals: number;
  approvedUsers: number;
  suspendedUsers: number;
  activeSubscriptions: number;
  totalSubscriptions: number;
  activeCoupons: number;
  totalCoupons: number;
  totalCouponRedemptions: number;
}

export interface PlanPermissionsView {
  messagingIncluded: boolean;
  clientPortalIncluded: boolean;
  emailReportsPerMonth: number;
  whatsappReportsPerMonth: number;
  bulkExcelImport: boolean;
  customBranding: boolean;
}

export interface AdminUserSubscription {
  id: string | null;
  plan: 'FREE' | 'BASIC' | 'PRO' | 'ADVANCED' | 'ENTERPRISE';
  planName: string;
  status: string;
  effectiveStatus: string;
  isActive: boolean;
  billingCycle: string;
  startedAt?: string | null;
  expiresAt: string | null;
  renewalDate: string | null;
  amount: number;
  currency: string;
  customTechnicians?: number | null;
  customTowers?: number | null;
  customAssets?: number | null;
  notes?: string | null;
  limits?: {
    maxTechnicians: number;
    maxTowers: number;
    maxAssets: number;
  };
  permissions: PlanPermissionsView;
}

export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  rawStatus: string;
  status: 'PENDING' | 'APPROVED' | 'SUSPENDED';
  phone: string | null;
  employeeId: string | null;
  approvedAt: string | null;
  approvedById: string | null;
  suspendedAt: string | null;
  suspensionReason: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  organization: {
    id: string;
    name: string;
    city: string | null;
    state: string | null;
    counts?: {
      clients?: number;
      buildings?: number;
      equipments?: number;
      inspections?: number;
      workOrders?: number;
      users?: number;
    };
  } | null;
  subscription: AdminUserSubscription;
}

export interface AdminCouponRow {
  id: string;
  code: string;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  maxUses: number | null;
  usedCount: number;
  timesUsed: number;
  expiresAt: string | null;
  isActive: boolean;
  isExpired: boolean;
  isExhausted: boolean;
  effectiveStatus: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'EXHAUSTED';
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuditLogRow {
  id: string;
  adminId: string;
  adminEmail: string | null;
  action: string;
  targetType: string;
  targetId: string;
  actionDetails: Record<string, any> | null;
  ipAddress: string | null;
  timestamp: string;
}

export function formatAdminDate(value?: string | null, emptyLabel = 'Not set'): string {
  if (!value) return emptyLabel;
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return emptyLabel;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatAdminDateTime(value?: string | null, emptyLabel = 'Never'): string {
  if (!value) return emptyLabel;
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return emptyLabel;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDateInputValue(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
