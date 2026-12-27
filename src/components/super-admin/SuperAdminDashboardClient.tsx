'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  LayoutDashboard,
  CreditCard,
  Building2,
  Ticket,
  Activity,
  Search,
  Plus,
  Menu,
  X,
  IndianRupee,
  Cloud,
  Download,
  AlertCircle,
  LogIn,
  LogOut,
  Loader2,
  CheckCircle2,
  Lock,
  MessageSquare,
  UserPlus,
  Trash2,
  Wrench,
  Globe,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AdminAuditLogRow,
  AdminCouponRow,
  AdminUserRow,
  ContactEnquiryRow,
  InvestorLeadRow,
  NewsletterRow,
  OverviewMetrics,
  SuperAdminIdentity,
  SyncQueueRow,
  downloadTextFile,
  formatAdminDate,
  formatInrAmount,
} from './types';
import { todayCalendarDateString } from '@/lib/dates';
import { StitchSwitch } from './StitchSwitch';
import { CreateCouponModal } from './CreateCouponModal';
import { CreateUserModal } from './CreateUserModal';
import { ApprovalsSplitView } from './ApprovalsSplitView';
import { CouponsManager } from './CouponsManager';
import { ContactsLeadsView } from './ContactsLeadsView';
import { SyncAuditView } from './SyncAuditView';
import { ConfirmActionDialog } from './ConfirmActionDialog';
import { UserDetailDrawer, DrawerTab } from './UserDetailDrawer';

type SuperAdminSection = 'OVERVIEW' | 'APPROVALS' | 'AGENCIES' | 'CONTACTS' | 'COUPONS' | 'AUDIT';

interface SuperAdminDashboardClientProps {
  currentAdmin: SuperAdminIdentity;
}

export function SuperAdminDashboardClient({
  currentAdmin,
}: SuperAdminDashboardClientProps) {
  const [activeSection, setActiveSection] = useState<SuperAdminSection>('OVERVIEW');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Overview state
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [planBreakdown, setPlanBreakdown] = useState<Record<string, number>>({});
  const [planMrr, setPlanMrr] = useState<Record<string, number>>({});
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Users / Agencies state
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [tenantFilter, setTenantFilter] = useState<'ALL' | 'PAID' | 'TRIAL' | 'UNPAID' | 'SUSPENDED'>('ALL');
  const [planFilter, setPlanFilter] = useState<'ALL' | 'FREE' | 'BASIC' | 'PRO' | 'ADVANCED' | 'ENTERPRISE'>('ALL');
  const [quickPlanBusyId, setQuickPlanBusyId] = useState<string | null>(null);
  const [impersonatingUserId, setImpersonatingUserId] = useState<string | null>(null);
  const [featureBusyKey, setFeatureBusyKey] = useState<string | null>(null);

  // Coupons state
  const [coupons, setCoupons] = useState<AdminCouponRow[]>([]);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const [couponsError, setCouponsError] = useState<string | null>(null);
  const [couponTogglingId, setCouponTogglingId] = useState<string | null>(null);
  const [couponModalOpen, setCouponModalOpen] = useState(false);

  // Contacts & Leads state
  const [enquiries, setEnquiries] = useState<ContactEnquiryRow[]>([]);
  const [investors, setInvestors] = useState<InvestorLeadRow[]>([]);
  const [subscribers, setSubscribers] = useState<NewsletterRow[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);

  // Sync & Audit state
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRow[]>([]);
  const [syncItems, setSyncItems] = useState<SyncQueueRow[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  // Drawers, modals & confirmation dialogs
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedDrawerTab, setSelectedDrawerTab] = useState<DrawerTab>('OVERVIEW');
  const [createUserModalOpen, setCreateUserModalOpen] = useState(false);
  const [deleteUserTarget, setDeleteUserTarget] = useState<AdminUserRow | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [deleteUserError, setDeleteUserError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    user: AdminUserRow;
    targetStatus: 'APPROVED' | 'SUSPENDED';
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    // Super Admin API routes authenticate strictly via the HttpOnly vigil_super_admin_session cookie
    return {};
  }, []);

  const fetchOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/overview', { headers, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.href = '/super-admin';
        return;
      }
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load platform overview.');
      }
      setMetrics(json.metrics);
      setPlanBreakdown(json.planBreakdown || {});
      setPlanMrr(json.planMrr || {});
    } catch (err: any) {
      setOverviewError(err?.message || 'Unable to load platform overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, [getAuthHeaders]);

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/users?limit=200', { headers, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.href = '/super-admin';
        return;
      }
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load user directory.');
      }
      setUsers(json.users || []);
    } catch (err: any) {
      setUsersError(err?.message || 'Unable to load agencies and users.');
    } finally {
      setUsersLoading(false);
    }
  }, [getAuthHeaders]);

  const fetchCoupons = useCallback(async () => {
    setCouponsLoading(true);
    setCouponsError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/coupons', { headers, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load coupons.');
      }
      setCoupons(json.coupons || []);
    } catch (err: any) {
      setCouponsError(err?.message || 'Unable to load coupons.');
    } finally {
      setCouponsLoading(false);
    }
  }, [getAuthHeaders]);

  const fetchContacts = useCallback(async () => {
    setContactsLoading(true);
    setContactsError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/contacts', { headers, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.href = '/super-admin';
        return;
      }
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load contacts and leads.');
      }
      setEnquiries(json.enquiries || []);
      setInvestors(json.investors || []);
      setSubscribers(json.subscribers || []);
    } catch (err: any) {
      setContactsError(err?.message || 'Unable to load contacts and leads.');
    } finally {
      setContactsLoading(false);
    }
  }, [getAuthHeaders]);

  const fetchAuditAndSync = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/audit-logs?limit=100', {
        headers,
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load sync & audit logs.');
      }
      setAuditLogs(json.logs || []);
      setSyncItems(json.syncItems || []);
    } catch (err: any) {
      setAuditError(err?.message || 'Unable to load sync & audit logs.');
    } finally {
      setAuditLoading(false);
    }
  }, [getAuthHeaders]);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      fetchOverview(),
      fetchUsers(),
      fetchCoupons(),
      fetchContacts(),
      fetchAuditAndSync(),
    ]);
  }, [fetchOverview, fetchUsers, fetchCoupons, fetchContacts, fetchAuditAndSync]);

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Deduplicate to 1 primary agency row per organization (technicians & client portal users live inside the agency drawer)
  const agencyRows = useMemo(() => {
    const rolePriority = (role: string) => {
      if (role === 'ORG_ADMIN') return 0;
      if (role === 'USER') return 1;
      if (role === 'TECHNICIAN') return 2;
      if (role === 'CLIENT') return 3;
      return 4;
    };

    const byOrg = new Map<string, AdminUserRow>();
    const standalone: AdminUserRow[] = [];

    for (const u of users) {
      if (!u.organization?.id) {
        if (u.role !== 'TECHNICIAN' && u.role !== 'CLIENT') {
          standalone.push(u);
        }
        continue;
      }
      const orgId = u.organization.id;
      const existing = byOrg.get(orgId);
      if (!existing) {
        byOrg.set(orgId, u);
        continue;
      }
      const existingPrio = rolePriority(existing.role);
      const nextPrio = rolePriority(u.role);
      if (nextPrio < existingPrio) {
        byOrg.set(orgId, u);
      } else if (nextPrio === existingPrio) {
        // Prefer approved owner or earlier-created primary admin
        const existingApproved = existing.status === 'APPROVED' ? 0 : 1;
        const nextApproved = u.status === 'APPROVED' ? 0 : 1;
        if (nextApproved < existingApproved) {
          byOrg.set(orgId, u);
        }
      }
    }

    return [...Array.from(byOrg.values()), ...standalone].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [users]);

  const unpaidAgencyRows = useMemo(
    () =>
      agencyRows.filter((u) => {
        if (u.status === 'SUSPENDED') return false;
        const eff = String(u.subscription.effectiveStatus || u.subscription.status || '').toUpperCase();
        return eff === 'INACTIVE' || eff === 'PENDING';
      }),
    [agencyRows]
  );

  const tenantCounts = useMemo(() => {
    let paid = 0;
    let trial = 0;
    let unpaid = 0;
    let suspended = 0;
    for (const u of agencyRows) {
      const eff = String(u.subscription.effectiveStatus || u.subscription.status || '').toUpperCase();
      if (u.status === 'SUSPENDED') suspended += 1;
      if (eff === 'INACTIVE' || eff === 'PENDING') unpaid += 1;
      else if (u.subscription.status === 'TRIAL' || u.subscription.plan === 'FREE') trial += 1;
      else if (u.subscription.isActive) paid += 1;
    }
    return { all: agencyRows.length, paid, trial, unpaid, suspended };
  }, [agencyRows]);

  const filteredTenants = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return agencyRows.filter((u) => {
      const eff = String(u.subscription.effectiveStatus || u.subscription.status || '').toUpperCase();
      if (tenantFilter === 'PAID') {
        if (u.subscription.status === 'TRIAL' || u.subscription.plan === 'FREE' || !u.subscription.isActive) {
          return false;
        }
      } else if (tenantFilter === 'TRIAL') {
        if (eff === 'INACTIVE' || eff === 'PENDING') return false;
        if (u.subscription.status !== 'TRIAL' && u.subscription.plan !== 'FREE') return false;
      } else if (tenantFilter === 'UNPAID') {
        if (eff !== 'INACTIVE' && eff !== 'PENDING') return false;
      } else if (tenantFilter === 'SUSPENDED') {
        if (u.status !== 'SUSPENDED') return false;
      }

      if (planFilter !== 'ALL' && u.subscription.plan !== planFilter) return false;

      if (q) {
        const hay = `${u.fullName} ${u.email} ${u.phone || ''} ${u.organization?.name || ''} ${u.organization?.licenseNumber || ''} ${u.organization?.gstin || ''} ${u.organization?.city || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [agencyRows, tenantFilter, planFilter, globalSearch]);

  const openAgencyDrawer = (userId: string, tab: DrawerTab = 'OVERVIEW') => {
    setSelectedDrawerTab(tab);
    setSelectedUserId(userId);
  };

  const handleImpersonateAgency = async (user: AdminUserRow) => {
    if (impersonatingUserId) return;
    if (user.role === 'SUPER_ADMIN') {
      toast.error('Cannot impersonate another Super Admin account.');
      return;
    }
    if (!user.organization?.id) {
      toast.error('This user does not have a linked agency workspace.');
      return;
    }

    setImpersonatingUserId(user.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/impersonate`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: `Support access initiated from Super Admin for ${user.organization.name}`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not start support access session.');
      }

      // Clear any previous dashboard cache so the target agency loads cleanly
      try {
        const lastOrg = sessionStorage.getItem('vigilamc_dash_last_org');
        if (lastOrg) {
          sessionStorage.removeItem(`vigilamc_dash_cache_${lastOrg}`);
          sessionStorage.removeItem(`vigilamc_dash_cache_ts_${lastOrg}`);
        }
        sessionStorage.removeItem('vigilamc_dash_last_org');
      } catch {}

      toast.success(
        `Opening ${json.organizationName || user.organization.name} in Support Access mode...`
      );
      window.location.href = json.redirectTo || '/dashboard?support_session=1';
    } catch (err: any) {
      setImpersonatingUserId(null);
      toast.error(err?.message || 'Unable to open agency workspace.');
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    if (deleteUserTarget.id === currentAdmin.id || deleteUserTarget.role === 'SUPER_ADMIN') {
      const msg = 'Protected Super Admin accounts cannot be deleted.';
      setDeleteUserError(msg);
      toast.error(msg);
      return;
    }

    setDeletingUser(true);
    setDeleteUserError(null);
    const snapshot = users;
    const removedId = deleteUserTarget.id;
    const removedEmail = deleteUserTarget.email;
    setUsers((prev) => prev.filter((row) => row.id !== removedId));

    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/users/${encodeURIComponent(removedId)}`, {
        method: 'DELETE',
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to delete user account.');
      }
      toast.success(json.message || `Removed ${removedEmail}.`);
      setDeleteUserTarget(null);
      if (selectedUserId === removedId) {
        setSelectedUserId(null);
      }
      await Promise.all([fetchOverview(), fetchUsers(), fetchAuditAndSync()]);
    } catch (err: any) {
      setUsers(snapshot);
      const msg = err?.message || 'Could not remove user account.';
      setDeleteUserError(msg);
      toast.error(msg);
      await fetchUsers();
    } finally {
      setDeletingUser(false);
    }
  };

  const handleConfirmStatusChange = async (reason?: string) => {
    if (!confirmState) return;
    const { user, targetStatus } = confirmState;
    if (user.id === currentAdmin.id && targetStatus !== 'APPROVED') {
      const msg = 'Self-protection active: You cannot suspend your own Super Admin account.';
      setConfirmError(msg);
      toast.error(msg);
      return;
    }

    setConfirmBusy(true);
    setConfirmError(null);
    const snapshot = users;
    setUsers((prev) =>
      prev.map((row) =>
        row.id === user.id ? { ...row, status: targetStatus } : row
      )
    );

    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/status`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: targetStatus,
          reason: reason || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update account status.');
      }
      toast.success(json.message || `${user.email} status updated to ${targetStatus}.`);
      setConfirmState(null);
      await Promise.all([fetchOverview(), fetchUsers(), fetchAuditAndSync()]);
    } catch (err: any) {
      setUsers(snapshot);
      const msg = err?.message || 'Could not update account status.';
      setConfirmError(msg);
      toast.error(msg);
      await fetchUsers();
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleQuickPlanChange = async (
    user: AdminUserRow,
    nextPlan: 'FREE' | 'BASIC' | 'PRO' | 'ADVANCED' | 'ENTERPRISE'
  ) => {
    if (nextPlan === user.subscription.plan) return;
    setQuickPlanBusyId(user.id);
    const snapshot = users;
    setUsers((prev) =>
      prev.map((row) =>
        row.id === user.id
          ? {
              ...row,
              subscription: { ...row.subscription, plan: nextPlan, status: 'ACTIVE' },
            }
          : row
      )
    );

    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(user.id)}/subscription`,
        {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            plan: nextPlan,
            status: 'ACTIVE',
            billingCycle:
              user.subscription.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY',
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update subscription plan.');
      }
      toast.success(json.message || `Updated ${user.email} to ${nextPlan}.`);
      await Promise.all([fetchOverview(), fetchUsers(), fetchAuditAndSync()]);
    } catch (err: any) {
      setUsers(snapshot);
      toast.error(err?.message || 'Could not update subscription plan.');
      await fetchUsers();
    } finally {
      setQuickPlanBusyId(null);
    }
  };

  const handleToggleOrgFeature = async (
    user: AdminUserRow,
    field: 'clientPortalEnabled' | 'publicVerificationEnabled' | 'jurisdictionV2Enabled',
    nextVal: boolean
  ) => {
    if (!user.organization) {
      toast.error('This user does not have a linked agency organization yet.');
      return;
    }
    const busyKey = `${user.id}:${field}`;
    setFeatureBusyKey(busyKey);
    const snapshot = users;
    setUsers((prev) =>
      prev.map((row) =>
        row.id === user.id && row.organization
          ? {
              ...row,
              organization: { ...row.organization, [field]: nextVal },
            }
          : row
      )
    );

    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/features`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: nextVal }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update feature flag.');
      }
      toast.success(json.message || 'Feature flag updated.');
      await fetchAuditAndSync();
    } catch (err: any) {
      setUsers(snapshot);
      toast.error(err?.message || 'Could not update feature flag.');
      await fetchUsers();
    } finally {
      setFeatureBusyKey(null);
    }
  };

  const handleToggleQuickCoupon = async (coupon: AdminCouponRow) => {
    setCouponTogglingId(coupon.id);
    const snapshot = coupons;
    const nextActive = !coupon.isActive;
    setCoupons((prev) =>
      prev.map((c) => (c.id === coupon.id ? { ...c, isActive: nextActive } : c))
    );
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/coupons/${encodeURIComponent(coupon.id)}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update coupon.');
      }
      toast.success(`Coupon "${coupon.code}" ${nextActive ? 'activated' : 'paused'}.`);
      await Promise.all([fetchOverview(), fetchCoupons(), fetchAuditAndSync()]);
    } catch (err: any) {
      setCoupons(snapshot);
      toast.error(err?.message || 'Could not toggle coupon.');
      await fetchCoupons();
    } finally {
      setCouponTogglingId(null);
    }
  };

  const handleExportTenantsCsv = () => {
    const header = 'Agency,UserName,Email,Phone,Role,Status,Plan,SubStatus,AmountINR,ExpiresAt,Buildings,Assets\n';
    const rows = filteredTenants
      .map(
        (u) =>
          `"${(u.organization?.name || '').replace(/"/g, '""')}","${(u.fullName || '').replace(
            /"/g,
            '""'
          )}","${u.email}","${u.phone || ''}","${u.role}","${u.status}","${u.subscription.plan}","${
            u.subscription.status
          }",${u.subscription.amount},"${u.subscription.expiresAt || ''}",${
            u.organization?.counts?.buildings ?? 0
          },${u.organization?.counts?.equipments ?? 0}`
      )
      .join('\n');
    downloadTextFile(
      `vigilamc-agencies-billing-${todayCalendarDateString()}.csv`,
      header + rows,
      'text/csv;charset=utf-8'
    );
    toast.success(`Exported ${filteredTenants.length} agency & user billing records (CSV).`);
  };

  const handleSignOut = async () => {
    await fetch('/api/admin/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/super-admin';
  };

  const adminDisplayName =
    currentAdmin.fullName?.trim() || currentAdmin.username || 'Super Admin';
  const adminHandle = `@${currentAdmin.username || 'owner'}`;
  const adminInitials = adminDisplayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('') || 'SA';

  const newContactsCount = useMemo(
    () => enquiries.filter((e) => e.status === 'NEW').length,
    [enquiries]
  );

  const unpaidSignupsCount = metrics?.unpaidSignups ?? unpaidAgencyRows.length;

  const navItems: Array<{
    id: SuperAdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeTone?: 'dark' | 'error';
  }> = [
    { id: 'OVERVIEW', label: 'Overview & Billing', icon: LayoutDashboard },
    {
      id: 'APPROVALS',
      label: 'Unpaid Signups',
      icon: CreditCard,
      badge: unpaidSignupsCount,
      badgeTone: 'dark',
    },
    { id: 'AGENCIES', label: 'Agencies & Plans', icon: Building2 },
    {
      id: 'CONTACTS',
      label: 'Contacts & Leads',
      icon: MessageSquare,
      badge: metrics?.newContactsCount ?? newContactsCount,
      badgeTone: 'dark',
    },
    { id: 'COUPONS', label: 'Coupons', icon: Ticket },
    {
      id: 'AUDIT',
      label: 'Sync & Audit Logs',
      icon: Activity,
      badge: metrics?.syncHealth?.failedCount ?? 0,
      badgeTone: 'error',
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between">
      <div className="flex flex-col gap-6 p-5">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.jpg"
              alt="VigilAMC logo"
              className="w-9 h-9 rounded-xl object-cover shrink-0 border border-[#FED7AA] shadow-xs"
            />
            <div className="flex flex-col min-w-0">
              <span className="font-display text-base font-bold text-[#1C1917] leading-tight truncate">
                VigilAMC
              </span>
              <span className="font-mono text-[10px] font-bold text-[#C2410C] tracking-wider uppercase">
                SUPER ADMIN
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 rounded-xl text-[#44403C] hover:bg-white/70"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Primary Navigation */}
        <nav aria-label="Super Admin Sections" className="flex flex-col gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileNavOpen(false);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'lg-nav-active text-[#C2410C]'
                    : 'text-[#44403C] hover:bg-white/60 hover:text-[#1C1917]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-[#EA580C]' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums ${
                      item.badgeTone === 'error'
                        ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                        : isActive
                        ? 'bg-[#EA580C] text-white'
                        : 'bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Founder / Super Admin Identity Footer */}
      <div className="p-4 border-t border-[#FED7AA]/45 space-y-3 bg-white/35">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#C2410C] text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-xs">
            {adminInitials}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-bold text-[#1C1917] truncate">
              {adminDisplayName}
            </span>
            <span className="text-xs text-[#44403C] truncate">
              {adminHandle} · Control Plane
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="btn-liquid-secondary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 text-[#EA580C]" />
          Sign Out
        </button>
      </div>
    </div>
  );

  const renderTenantsTable = (compactLimit?: number) => {
    const displayRows = compactLimit ? filteredTenants.slice(0, compactLimit) : filteredTenants;
    return (
      <section className="lg-table-shell rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#FED7AA]/50 bg-white/45 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-display text-lg font-bold text-[#1C1917]">
              Agencies &amp; Subscription Plans
            </h2>
            <p className="text-xs text-[#44403C]">
              Click any agency to inspect its technicians, client portal users, feature flags, and subscription overrides.
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['ALL', `All (${tenantCounts.all})`],
                ['PAID', `Paid (${tenantCounts.paid})`],
                ['TRIAL', `Trial / Free (${tenantCounts.trial})`],
                ['UNPAID', `Unpaid (${tenantCounts.unpaid})`],
                ['SUSPENDED', `Suspended (${tenantCounts.suspended})`],
              ] as Array<[typeof tenantFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTenantFilter(key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  tenantFilter === key ? 'lg-chip-active' : 'lg-chip'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Secondary Tier Filter when on full Agencies screen */}
        {!compactLimit && (
          <div className="px-5 py-3 bg-[#FFF8F2]/60 border-b border-[#FED7AA]/40 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value as any)}
                aria-label="Filter by subscription tier"
                className="rounded-xl border border-[#FED7AA] px-3 py-1.5 text-xs font-semibold text-[#1C1917]"
              >
                <option value="ALL">Tier: All Plans</option>
                <option value="FREE">FREE</option>
                <option value="BASIC">BASIC</option>
                <option value="PRO">PRO</option>
                <option value="ADVANCED">ADVANCED</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
              </select>
            </div>
            <span className="text-xs text-[#44403C] tabular-nums">
              Showing {filteredTenants.length} of {agencyRows.length} agencies
            </span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#FFF8F2]/75 border-b border-[#FED7AA]/45">
              <tr className="text-xs font-semibold text-[#44403C]">
                <th className="px-4 py-3">Agency</th>
                <th className="px-4 py-3">Billing &amp; Plan</th>
                <th className="px-4 py-3">Expiry / Renewal</th>
                <th className="px-4 py-3">Buildings, Techs &amp; Portal</th>
                <th className="px-4 py-3 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FED7AA]/35 text-sm">
              {usersLoading && users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    Loading agencies directory...
                  </td>
                </tr>
              ) : displayRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    No agencies match your active search or filters.
                  </td>
                </tr>
              ) : (
                displayRows.map((u) => {
                  const isSelf = u.id === currentAdmin.id;
                  const techCount = u.organization?.counts?.technicians ?? 0;
                  const portalCount = u.organization?.counts?.portalUsers ?? 0;
                  const subEff = String(u.subscription.effectiveStatus || u.subscription.status || '').toUpperCase();
                  const isUnpaid = subEff === 'INACTIVE' || subEff === 'PENDING';
                  return (
                    <tr
                      key={u.id}
                      onClick={() => openAgencyDrawer(u.id, 'OVERVIEW')}
                      className="hover:bg-white/60 transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-3.5">
                        <div className="text-left flex flex-col max-w-[280px] group">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-[#1C1917] group-hover:text-[#EA580C] truncate">
                              {u.organization?.name || u.fullName || u.email}
                            </span>
                            {isSelf && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#1C1917] text-white text-[9px] font-bold">
                                <Lock className="w-2.5 h-2.5" />
                                YOU
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs text-[#44403C] truncate">
                            {u.email}
                          </span>
                          <span className="text-[11px] text-[#64748B] truncate">
                            {u.fullName || 'Agency Owner'}
                            {u.organization?.city ? ` · ${u.organization.city}` : ''}
                          </span>
                        </div>
                      </td>

                      <td
                        className="px-4 py-3.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                u.status === 'SUSPENDED'
                                  ? 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                                  : isUnpaid
                                  ? 'bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]'
                                  : u.subscription.isActive
                                  ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                                  : 'bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]'
                              }`}
                            >
                              {u.status === 'SUSPENDED'
                                ? 'SUSPENDED'
                                : isUnpaid
                                ? 'UNPAID'
                                : subEff || 'ACTIVE'}
                            </span>
                            <span className="text-xs font-medium text-[#44403C] tabular-nums">
                              {formatInrAmount(u.subscription.amount)}/mo
                            </span>
                          </div>
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={u.subscription.plan}
                              disabled={quickPlanBusyId === u.id}
                              aria-label={`Change plan for ${u.organization?.name || u.email}`}
                              onChange={(e) =>
                                handleQuickPlanChange(u, e.target.value as any)
                              }
                              className="rounded-lg border border-[#FED7AA] px-2 py-1 text-xs font-semibold text-[#1C1917] disabled:opacity-50"
                            >
                              <option value="FREE">FREE</option>
                              <option value="BASIC">BASIC</option>
                              <option value="PRO">PRO</option>
                              <option value="ADVANCED">ADVANCED</option>
                              <option value="ENTERPRISE">ENTERPRISE</option>
                            </select>
                            {quickPlanBusyId === u.id && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EA580C]" />
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-[#1C1917] tabular-nums">
                        <div>{formatAdminDate(u.subscription.expiresAt || u.subscription.renewalDate, 'No expiry')}</div>
                        <div className="text-[11px] text-[#64748B]">
                          Login: {formatAdminDate(u.lastLoginAt, 'Never')}
                        </div>
                      </td>

                      <td
                        className="px-4 py-3.5 whitespace-nowrap text-xs text-[#44403C] tabular-nums"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="mb-1">
                          {u.organization?.counts?.buildings ?? 0} bldgs ·{' '}
                          {u.organization?.counts?.equipments ?? 0} assets
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openAgencyDrawer(u.id, 'TECHNICIANS')}
                            className="lg-chip inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                          >
                            <Wrench className="w-3 h-3 text-[#EA580C]" />
                            {techCount} Techs
                          </button>
                          <button
                            type="button"
                            onClick={() => openAgencyDrawer(u.id, 'PORTAL')}
                            className="lg-chip inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                          >
                            <Globe className="w-3 h-3 text-[#EA580C]" />
                            {portalCount} Portal
                          </button>
                        </div>
                      </td>

                      <td
                        className="px-4 py-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {u.status === 'SUSPENDED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmState({ user: u, targetStatus: 'APPROVED' });
                              }}
                              className="btn-glass-emerald px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
                            >
                              Reactivate
                            </button>
                          )}
                          {!isSelf && u.role !== 'SUPER_ADMIN' && Boolean(u.organization?.id) && (
                            <button
                              type="button"
                              disabled={impersonatingUserId !== null}
                              onClick={() => handleImpersonateAgency(u)}
                              title={`Open ${u.organization?.name || u.email} workspace without password`}
                              className="btn-flame inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              {impersonatingUserId === u.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <LogIn className="w-3.5 h-3.5" />
                              )}
                              <span>Login as Agency</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openAgencyDrawer(u.id, 'OVERVIEW')}
                            className="btn-liquid-secondary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                          >
                            View Agency
                          </button>
                          {!isSelf && u.role !== 'SUPER_ADMIN' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteUserError(null);
                                setDeleteUserTarget(u);
                              }}
                              title={`Delete ${u.email}`}
                              aria-label={`Delete ${u.email}`}
                              className="p-1.5 rounded-xl bg-white/70 border border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {compactLimit && filteredTenants.length > compactLimit && (
          <div className="px-5 py-3 bg-[#FFF8F2]/65 border-t border-[#FED7AA]/45 flex items-center justify-between">
            <span className="text-xs text-[#44403C] tabular-nums">
              Showing {compactLimit} of {filteredTenants.length} agencies
            </span>
            <button
              type="button"
              onClick={() => setActiveSection('AGENCIES')}
              className="text-xs font-bold text-[#C2410C] hover:underline cursor-pointer"
            >
              View all agencies
            </button>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="min-h-screen flex dashboard-liquid-canvas dashboard-liquid-glass text-[#1C1917]">
      {/* Desktop Persistent Left Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 min-h-screen lg-sidebar sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1C1917]/35 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full lg-sidebar shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Top Header Bar */}
        <header className="sticky top-0 z-20 px-4 sm:px-6 pt-3">
          <div className="lg-topbar rounded-2xl px-4 py-2.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Toggle navigation"
                className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl btn-liquid-secondary"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search agency, user, contact lead, license, GSTIN, or coupon..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl border text-sm text-[#1C1917] placeholder:text-[#64748B]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveSection('AUDIT')}
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full lg-chip cursor-pointer"
              >
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    (metrics?.syncHealth?.failedCount ?? 0) > 0
                      ? 'bg-[#D97706]'
                      : 'bg-[#059669]'
                  }`}
                />
                <span className="text-xs font-semibold text-[#1C1917] tabular-nums">
                  Sync API {metrics?.syncHealth?.syncRatePct ?? 100}%
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCreateUserModalOpen(true)}
                className="btn-liquid-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#EA580C]" />
                <span>Add User</span>
              </button>

              <button
                type="button"
                onClick={() => setCouponModalOpen(true)}
                className="btn-flame inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Coupon</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 pb-20 max-w-[1440px] w-full mx-auto flex flex-col gap-6">
          {(overviewError || usersError) && (
            <div className="rounded-2xl bg-[#FEF2F2]/90 border border-[#FECACA] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#B91C1C]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{overviewError || usersError}</span>
              </div>
              <button
                type="button"
                onClick={refreshAll}
                className="px-3 py-1.5 rounded-xl bg-white border border-[#FECACA] text-xs font-bold text-[#B91C1C] cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* SECTION 1: OVERVIEW & BILLING */}
          {activeSection === 'OVERVIEW' && (
            <>
              {/* Title Row */}
              <section className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <h1 className="font-display text-2xl font-bold text-[#1C1917] tracking-tight">
                    Platform Operations &amp; Billing
                  </h1>
                  <p className="text-sm text-[#44403C]">
                    Internal control plane for vigilamc.com agencies, pay-first onboarding, subscriptions, coupons, and sync health.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportTenantsCsv}
                  className="btn-liquid-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#EA580C]" />
                  Export Billing CSV
                </button>
              </section>

              {/* Row 1: 4 KPI Summary Cards */}
              <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
                {overviewLoading && !metrics ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-28 rounded-2xl glass-panel animate-pulse"
                    />
                  ))
                ) : (
                  <>
                    <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
                      <header className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-[#44403C]">Monthly MRR</h2>
                        <IndianRupee className="w-5 h-5 text-[#EA580C]" />
                      </header>
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
                          {formatInrAmount(metrics?.monthlyMrr)}
                        </p>
                        <span className="text-xs font-bold text-[#059669] tabular-nums">
                          {metrics?.paidSubscriptions ?? 0} paid
                        </span>
                      </div>
                      <p className="text-xs text-[#44403C] tabular-nums">
                        {metrics?.expiringSoonCount ?? 0} renewals due in 7d
                      </p>
                    </article>

                    <button
                      type="button"
                      onClick={() => setActiveSection('AGENCIES')}
                      className="text-left glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2 cursor-pointer"
                    >
                      <header className="flex items-center justify-between w-full">
                        <h2 className="text-sm font-semibold text-[#44403C]">Active Agencies</h2>
                        <Building2 className="w-5 h-5 text-[#EA580C]" />
                      </header>
                      <div className="flex items-center justify-between gap-2 w-full">
                        <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
                          {metrics?.totalAgencies ?? 0}
                        </p>
                        <span className="text-xs font-semibold text-[#44403C] tabular-nums">
                          {metrics?.trialSubscriptions ?? 0} trial / demo
                        </span>
                      </div>
                      <p className="text-xs text-[#44403C] tabular-nums">
                        {metrics?.activeTechnicians ?? 0} active field technicians · {metrics?.totalUsers ?? 0} users
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSection('APPROVALS')}
                      className="text-left glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2 cursor-pointer"
                    >
                      <header className="flex items-center justify-between w-full">
                        <h2 className="text-sm font-semibold text-[#44403C]">Unpaid Signups</h2>
                        <CreditCard className="w-5 h-5 text-[#EA580C]" />
                      </header>
                      <div className="flex items-center justify-between gap-2 w-full">
                        <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
                          {unpaidSignupsCount}
                        </p>
                        <span className="text-xs font-bold text-[#C2410C]">
                          Pay-First
                        </span>
                      </div>
                      <p className="text-xs text-[#44403C] tabular-nums">
                        Awaiting plan checkout or demo coupon{metrics?.lapsedSubscriptions ? ` · ${metrics.lapsedSubscriptions} lapsed` : ''}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSection('AUDIT')}
                      className="text-left glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2 cursor-pointer"
                    >
                      <header className="flex items-center justify-between w-full">
                        <h2 className="text-sm font-semibold text-[#44403C]">Sync Outbox (24h)</h2>
                        <Cloud className="w-5 h-5 text-[#EA580C]" />
                      </header>
                      <div className="flex items-center justify-between gap-2 w-full">
                        <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">
                          {metrics?.syncHealth?.syncRatePct ?? 100}%
                        </p>
                        <span
                          className={`text-xs font-bold tabular-nums ${
                            (metrics?.syncHealth?.failedCount ?? 0) > 0
                              ? 'text-[#DC2626]'
                              : 'text-[#059669]'
                          }`}
                        >
                          {metrics?.syncHealth?.failedCount ?? 0} errors
                        </span>
                      </div>
                      <p className="text-xs text-[#44403C] tabular-nums">
                        {metrics?.syncHealth?.synced24h ?? 0} field checks synced · {metrics?.adminEvents24h ?? 0} admin logs
                      </p>
                    </button>
                  </>
                )}
              </section>

              {/* Row 2: Unpaid Signups Queue (7 cols) & Promo Coupons Quick Table (5 cols) */}
              <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Left 7 Cols: Unpaid Signups (Awaiting Payment) */}
                <div className="xl:col-span-7 glass-panel rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#FED7AA]/50 bg-white/45 flex items-center justify-between gap-3">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <h2 className="font-display text-lg font-bold text-[#1C1917]">
                          Unpaid Signups
                        </h2>
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFF0E6] border border-[#FED7AA] text-[#C2410C] text-[11px] font-bold tabular-nums">
                          {unpaidAgencyRows.length} Awaiting Payment
                        </span>
                      </div>
                      <p className="text-xs text-[#44403C]">
                        New agencies sent straight to /pricing after signup. Activate a plan or issue a free demo coupon anytime.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSection('APPROVALS')}
                      className="text-xs font-bold text-[#C2410C] hover:underline shrink-0 cursor-pointer"
                    >
                      Open Queue
                    </button>
                  </div>

                  <div className="divide-y divide-[#FED7AA]/35">
                    {unpaidAgencyRows.length === 0 ? (
                      <div className="p-8 text-center space-y-2">
                        <div className="w-10 h-10 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center mx-auto">
                          <CheckCircle2 className="w-5 h-5" />
                        </div>
                        <p className="text-sm font-bold text-[#1C1917]">
                          All registered agencies have an active plan
                        </p>
                        <p className="text-xs text-[#44403C] max-w-md mx-auto">
                          New self-serve signups start as INACTIVE and appear here automatically until they pay via Razorpay or redeem a promo coupon.
                        </p>
                      </div>
                    ) : (
                      unpaidAgencyRows.slice(0, 5).map((u) => (
                        <div
                          key={u.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/55 transition-colors"
                        >
                          <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-[#1C1917] truncate">
                                {u.organization?.name || u.fullName || u.email}
                              </span>
                              <span className="font-mono text-xs text-[#44403C] bg-[#FFF0E6] border border-[#FED7AA]/60 px-2 py-0.5 rounded-md">
                                {u.email}
                              </span>
                            </div>
                            <p className="text-xs text-[#44403C] truncate">
                              {u.fullName || 'New Registrant'} · {u.phone || 'No phone'} · Signed up{' '}
                              {formatAdminDate(u.createdAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={quickPlanBusyId === u.id}
                              onClick={() => handleQuickPlanChange(u, 'BASIC')}
                              className="btn-flame px-3 py-1.5 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              {quickPlanBusyId === u.id ? 'Activating...' : 'Activate Basic'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openAgencyDrawer(u.id, 'OVERVIEW')}
                              className="btn-liquid-secondary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                            >
                              Manage
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Right 5 Cols: Promo Coupons Compact Table */}
                <div className="xl:col-span-5 glass-panel rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#FED7AA]/50 bg-white/45 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#1C1917]">Promo Coupons</h2>
                      <p className="text-xs text-[#44403C]">Free demo (100% off) &amp; discount codes</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCouponModalOpen(true)}
                      className="btn-liquid-secondary px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                    >
                      New Code
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#FFF8F2]/75 border-b border-[#FED7AA]/45">
                        <tr className="text-xs font-semibold text-[#44403C]">
                          <th className="px-4 py-3">Code</th>
                          <th className="px-4 py-3">Discount</th>
                          <th className="px-4 py-3">Used</th>
                          <th className="px-4 py-3 text-right">Active</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#FED7AA]/35 text-sm">
                        {coupons.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-xs text-[#64748B]">
                              No promo coupons yet. Click &ldquo;New Code&rdquo; to create a free demo or discount code.
                            </td>
                          </tr>
                        ) : (
                          coupons.slice(0, 5).map((c) => (
                            <tr key={c.id} className="hover:bg-white/55 transition-colors">
                              <td className="px-4 py-3 font-mono text-xs font-bold text-[#1C1917]">
                                <div>{c.code}</div>
                                <div className="font-sans text-[10px] font-semibold text-[#64748B]">
                                  {(c.applicableCycle || 'BOTH') === 'MONTHLY'
                                    ? 'Monthly only'
                                    : (c.applicableCycle || 'BOTH') === 'YEARLY'
                                    ? 'Yearly only'
                                    : 'Monthly & Yearly'}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs font-semibold text-[#1C1917] tabular-nums">
                                {c.applicableCycle === 'BOTH' &&
                                c.yearlyDiscountValue !== null &&
                                c.yearlyDiscountValue !== undefined &&
                                c.yearlyDiscountValue !== c.discountValue
                                  ? c.discountType === 'PERCENTAGE'
                                    ? `Mo ${c.discountValue}% · Yr ${c.yearlyDiscountValue}%`
                                    : `Mo ₹${c.discountValue.toLocaleString('en-IN')} · Yr ₹${c.yearlyDiscountValue.toLocaleString('en-IN')}`
                                  : c.discountType === 'PERCENTAGE'
                                  ? `${c.applicableCycle === 'YEARLY' ? c.yearlyDiscountValue ?? c.discountValue : c.discountValue}% off`
                                  : `₹${(c.applicableCycle === 'YEARLY' ? c.yearlyDiscountValue ?? c.discountValue : c.discountValue).toLocaleString('en-IN')} off`}
                              </td>
                              <td className="px-4 py-3 text-xs text-[#44403C] tabular-nums">
                                {c.usedCount} / {c.maxUses ?? '∞'}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <StitchSwitch
                                  checked={c.isActive}
                                  disabled={couponTogglingId === c.id}
                                  ariaLabel={`Toggle ${c.code}`}
                                  onToggle={() => handleToggleQuickCoupon(c)}
                                />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {/* Row 3: Agencies & Subscriptions Preview Table */}
              {renderTenantsTable(10)}
            </>
          )}

          {/* SECTION 2: UNPAID SIGNUPS & ACCOUNT ACCESS SPLIT WORKSPACE */}
          {activeSection === 'APPROVALS' && (
            <ApprovalsSplitView
              users={users}
              loading={usersLoading}
              globalSearch={globalSearch}
              currentAdmin={currentAdmin}
              onToggleFeature={handleToggleOrgFeature}
              featureBusyKey={featureBusyKey}
              onRequestStatusChange={(user, targetStatus) => {
                setConfirmError(null);
                setConfirmState({ user, targetStatus });
              }}
              onInspectFullProfile={(id) => openAgencyDrawer(id, 'OVERVIEW')}
              onQuickActivatePlan={(user, plan) => handleQuickPlanChange(user, plan)}
              quickPlanBusyId={quickPlanBusyId}
              onOpenCreateCoupon={() => setCouponModalOpen(true)}
              onImpersonateAgency={handleImpersonateAgency}
              impersonatingUserId={impersonatingUserId}
            />
          )}

          {/* SECTION 3: AGENCIES & SUBSCRIPTION PLANS */}
          {activeSection === 'AGENCIES' && (
            <div className="flex flex-col gap-6">
              <section className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <h1 className="font-display text-2xl font-bold text-[#1C1917] tracking-tight">
                    Agencies &amp; Subscription Plans
                  </h1>
                  <p className="text-sm text-[#44403C]">
                    Click any agency below to view its technicians, client portal users, feature switches, and subscription plan.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setCreateUserModalOpen(true)}
                    className="btn-flame inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Add New User
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTenantsCsv}
                    className="btn-liquid-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#EA580C]" />
                    Export Tenants CSV
                  </button>
                </div>
              </section>

              {/* Plan Tiers Live Breakdown */}
              <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
                  <header className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-[#1C1917]">Free &amp; Basic</h2>
                    <span className="text-xs font-semibold text-[#44403C] tabular-nums">
                      {(planBreakdown.FREE || 0) + (planBreakdown.BASIC || 0)} agencies
                    </span>
                  </header>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">₹1,400/mo</p>
                    <span className="text-xs font-bold text-[#44403C] tabular-nums">
                      {formatInrAmount((planMrr.FREE || 0) + (planMrr.BASIC || 0))} MRR
                    </span>
                  </div>
                  <p className="text-xs text-[#44403C]">
                    Up to 10 buildings · 100 assets · 2 technicians
                  </p>
                </article>

                <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
                  <header className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-[#1C1917]">Pro Plan</h2>
                    <span className="text-xs font-semibold text-[#44403C] tabular-nums">
                      {planBreakdown.PRO || 0} agencies
                    </span>
                  </header>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">₹2,500/mo</p>
                    <span className="text-xs font-bold text-[#059669] tabular-nums">
                      {formatInrAmount(planMrr.PRO || 0)} MRR
                    </span>
                  </div>
                  <p className="text-xs text-[#44403C]">
                    Up to 50 buildings · 500 assets · Messaging &amp; Client Portal
                  </p>
                </article>

                <article className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
                  <header className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-[#1C1917]">Max &amp; Enterprise</h2>
                    <span className="text-xs font-semibold text-[#44403C] tabular-nums">
                      {(planBreakdown.ADVANCED || 0) + (planBreakdown.ENTERPRISE || 0)} agencies
                    </span>
                  </header>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-2xl font-bold text-[#1C1917] tabular-nums">₹4,000+/mo</p>
                    <span className="text-xs font-bold text-[#059669] tabular-nums">
                      {formatInrAmount((planMrr.ADVANCED || 0) + (planMrr.ENTERPRISE || 0))} MRR
                    </span>
                  </div>
                  <p className="text-xs text-[#44403C]">
                    Unlimited buildings · Unlimited assets · Priority support
                  </p>
                </article>
              </section>

              {renderTenantsTable()}
            </div>
          )}

          {/* SECTION 4: CONTACTS & INBOUND LEADS */}
          {activeSection === 'CONTACTS' && (
            <ContactsLeadsView
              enquiries={enquiries}
              investors={investors}
              subscribers={subscribers}
              loading={contactsLoading}
              error={contactsError}
              globalSearch={globalSearch}
              getAuthHeaders={getAuthHeaders}
              onRefresh={async () => {
                await Promise.all([fetchContacts(), fetchOverview(), fetchAuditAndSync()]);
              }}
            />
          )}

          {/* SECTION 5: COUPONS & DISCOUNTS (Stitch Screen 3) */}
          {activeSection === 'COUPONS' && (
            <CouponsManager
              coupons={coupons}
              metrics={metrics}
              loading={couponsLoading}
              error={couponsError}
              globalSearch={globalSearch}
              getAuthHeaders={getAuthHeaders}
              onOpenCreateModal={() => setCouponModalOpen(true)}
              onRefresh={async () => {
                await Promise.all([fetchCoupons(), fetchOverview(), fetchAuditAndSync()]);
              }}
            />
          )}

          {/* SECTION 5: SYNC HEALTH & AUDIT LOGS (Stitch Screen 4) */}
          {activeSection === 'AUDIT' && (
            <SyncAuditView
              metrics={metrics}
              auditLogs={auditLogs}
              syncItems={syncItems}
              loading={auditLoading}
              error={auditError}
              globalSearch={globalSearch}
              getAuthHeaders={getAuthHeaders}
              onRefresh={async () => {
                await Promise.all([fetchOverview(), fetchAuditAndSync()]);
              }}
            />
          )}
        </main>
      </div>

      {/* Create User Modal */}
      <CreateUserModal
        open={createUserModalOpen}
        getAuthHeaders={getAuthHeaders}
        onClose={() => setCreateUserModalOpen(false)}
        onCreated={async () => {
          await Promise.all([fetchOverview(), fetchUsers(), fetchAuditAndSync()]);
        }}
      />

      {/* Create Coupon Modal (accessible from header button on every tab) */}
      <CreateCouponModal
        open={couponModalOpen}
        getAuthHeaders={getAuthHeaders}
        onClose={() => setCouponModalOpen(false)}
        onCreated={async () => {
          await Promise.all([fetchCoupons(), fetchOverview(), fetchAuditAndSync()]);
        }}
      />

      {/* Agency Profile, Technicians, Portal & Subscription Override Drawer */}
      <UserDetailDrawer
        userId={selectedUserId}
        initialTab={selectedDrawerTab}
        currentAdmin={currentAdmin}
        getAuthHeaders={getAuthHeaders}
        onClose={() => setSelectedUserId(null)}
        onUpdated={async () => {
          await Promise.all([fetchOverview(), fetchUsers(), fetchAuditAndSync()]);
        }}
        onSelectUserId={(id, tab = 'OVERVIEW') => openAgencyDrawer(id, tab)}
        onToggleOrgFeature={handleToggleOrgFeature}
        featureBusyKey={featureBusyKey}
        onRequestStatusChange={(user, targetStatus) => {
          setConfirmError(null);
          setConfirmState({ user, targetStatus });
        }}
        onRequestDeleteUser={(user) => {
          setDeleteUserError(null);
          setDeleteUserTarget(user);
        }}
        onImpersonateAgency={handleImpersonateAgency}
        impersonatingUserId={impersonatingUserId}
      />

      {/* Delete User Confirmation Dialog */}
      <ConfirmActionDialog
        open={Boolean(deleteUserTarget)}
        title={`Delete ${deleteUserTarget?.fullName || deleteUserTarget?.email || 'user'}?`}
        description={`This permanently deletes ${deleteUserTarget?.email || 'this account'} from Supabase Auth and PostgreSQL (removing any empty agency record with zero buildings or inspections) and logs DELETE_USER in the audit trail. This cannot be undone.`}
        confirmLabel="Permanently Delete User"
        variant="danger"
        loading={deletingUser}
        errorMessage={deleteUserError}
        onCancel={() => {
          if (!deletingUser) {
            setDeleteUserTarget(null);
            setDeleteUserError(null);
          }
        }}
        onConfirm={handleConfirmDeleteUser}
      />

      {/* Reactivate / Suspend Confirmation Dialog */}
      <ConfirmActionDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.targetStatus === 'APPROVED'
            ? `Reactivate ${confirmState?.user.organization?.name || confirmState?.user.email}?`
            : `Suspend ${confirmState?.user.organization?.name || confirmState?.user.email}?`
        }
        description={
          confirmState?.targetStatus === 'APPROVED'
            ? `This restores login access for ${confirmState?.user.email} and logs APPROVE_USER in the audit trail.`
            : `This immediately blocks ${confirmState?.user.email} from signing in or calling workspace APIs and logs SUSPEND_USER in the audit trail.`
        }
        confirmLabel={
          confirmState?.targetStatus === 'APPROVED'
            ? 'Reactivate Account'
            : 'Suspend Account'
        }
        variant={confirmState?.targetStatus === 'APPROVED' ? 'approve' : 'danger'}
        requireReason={confirmState?.targetStatus === 'SUSPENDED'}
        reasonLabel="Suspension reason (optional, saved to audit log)"
        reasonPlaceholder="e.g., Terms violation or duplicate account"
        loading={confirmBusy}
        errorMessage={confirmError}
        onCancel={() => {
          if (!confirmBusy) {
            setConfirmState(null);
            setConfirmError(null);
          }
        }}
        onConfirm={handleConfirmStatusChange}
      />
    </div>
  );
}
