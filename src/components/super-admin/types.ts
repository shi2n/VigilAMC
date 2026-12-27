export interface SuperAdminIdentity {
  id: string;
  username?: string;
  email: string;
  fullName: string | null;
  role: 'SUPER_ADMIN';
  status: string;
}

export interface SyncHealthMetrics {
  total24h: number;
  synced24h: number;
  failedCount: number;
  pendingCount: number;
  syncRatePct: number;
}

export interface OverviewMetrics {
  totalUsers: number;
  totalAgencies: number;
  pendingApprovals: number;
  unpaidSignups?: number;
  lapsedSubscriptions?: number;
  approvedUsers: number;
  suspendedUsers: number;
  activeTechnicians: number;
  activeSubscriptions: number;
  paidSubscriptions: number;
  trialSubscriptions: number;
  expiringSoonCount: number;
  monthlyMrr: number;
  totalSubscriptions: number;
  activeCoupons: number;
  pausedCoupons: number;
  totalCoupons: number;
  totalCouponRedemptions: number;
  adminEvents24h: number;
  totalContactsCount?: number;
  newContactsCount?: number;
  syncHealth: SyncHealthMetrics;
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
    gstin?: string | null;
    licenseNumber?: string | null;
    clientPortalEnabled?: boolean;
    publicVerificationEnabled?: boolean;
    jurisdictionV2Enabled?: boolean;
    counts?: {
      clients?: number;
      buildings?: number;
      equipments?: number;
      inspections?: number;
      workOrders?: number;
      users?: number;
      portalUsers?: number;
      technicians?: number;
    };
  } | null;
  subscription: AdminUserSubscription;
}

export interface AgencyTechnicianRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  employeeId: string | null;
  assignedRegion: string | null;
  status: 'PENDING' | 'APPROVED' | 'SUSPENDED';
  lastLoginAt: string | null;
  createdAt: string;
  inspectionsCount: number;
  jobsCount: number;
  buildingsCount: number;
}

export interface AgencyPortalUserRow {
  id: string;
  name: string;
  email: string;
  lastLoginAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  clientName: string | null;
  clientContact: string | null;
  clientPhone: string | null;
  reportAcksCount: number;
}

export interface AgencyTeamMemberRow {
  id: string;
  fullName: string;
  email: string;
  role: string;
  phone: string | null;
  status: 'PENDING' | 'APPROVED' | 'SUSPENDED';
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AgencyClientRow {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string | null;
  createdAt: string;
  buildingsCount: number;
  portalUsersCount: number;
}

export interface AgencyDetailsPayload {
  technicians: AgencyTechnicianRow[];
  portalUsers: AgencyPortalUserRow[];
  portalRoleUsers: Array<{
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    status: 'PENDING' | 'APPROVED' | 'SUSPENDED';
    lastLoginAt: string | null;
    createdAt: string;
  }>;
  teamMembers: AgencyTeamMemberRow[];
  clients: AgencyClientRow[];
}

export interface AdminCouponRow {
  id: string;
  code: string;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  applicableCycle?: 'BOTH' | 'MONTHLY' | 'YEARLY';
  yearlyDiscountValue?: number | null;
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

export interface SyncQueueRow {
  id: string;
  actionType: string;
  status: string;
  errorMessage: string | null;
  technicianName: string;
  organizationName: string;
  createdAt: string;
  syncedAt: string | null;
}

export interface ContactEnquiryRow {
  id: string;
  type: string; // DEMO, CONTACT, QUICK_INQUIRY, NEWSLETTER
  name: string | null;
  company: string | null;
  email: string;
  phone: string | null;
  city: string | null;
  message: string | null;
  facilityType: string | null;
  assetCount: string | null;
  preferredDate: string | null;
  preferredTime: string | null;
  source: string | null;
  status: 'NEW' | 'CONTACTED' | 'CONVERTED' | 'ARCHIVED' | string;
  createdAt: string;
  updatedAt: string;
}

export interface InvestorLeadRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  city: string | null;
  country: string | null;
  investorType: string;
  organization: string | null;
  investmentRange: string | null;
  investmentTimeline: string | null;
  interestMessage: string | null;
  status: string;
  createdAt: string;
}

export interface NewsletterRow {
  id: string;
  email: string;
  source: string;
  createdAt: string;
}

export function formatRelativeTime(value?: string | null): string {
  if (!value) return '';
  const ts = new Date(value).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths}mo ago`;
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

export function formatIstTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return `${d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  })} IST`;
}

export function formatInrAmount(amount?: number | null): string {
  const safe = Number.isFinite(Number(amount)) ? Math.max(0, Math.round(Number(amount))) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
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

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
