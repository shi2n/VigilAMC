'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  UserCheck,
  Users,
  Ticket,
  History,
  Search,
  RefreshCw,
  CheckCircle2,
  Ban,
  Clock,
  CreditCard,
  Building2,
  Phone,
  Mail,
  AlertCircle,
  LogOut,
  ArrowLeft,
  Loader2,
  ChevronRight,
  Flame,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import {
  AdminAuditLogRow,
  AdminCouponRow,
  AdminUserRow,
  OverviewMetrics,
  SuperAdminIdentity,
  formatAdminDate,
  formatAdminDateTime,
} from './types';
import { ConfirmActionDialog } from './ConfirmActionDialog';
import { UserDetailDrawer } from './UserDetailDrawer';
import { CouponsManager } from './CouponsManager';

type SuperAdminTab = 'APPROVALS' | 'USERS' | 'COUPONS' | 'AUDIT';

interface SuperAdminDashboardClientProps {
  currentAdmin: SuperAdminIdentity;
}

export function SuperAdminDashboardClient({
  currentAdmin,
}: SuperAdminDashboardClientProps) {
  const supabase = useMemo(() => createClient(), []);
  const [activeTab, setActiveTab] = useState<SuperAdminTab>('APPROVALS');

  // Overview state
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Users state
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'SUSPENDED'>('ALL');
  const [planFilter, setPlanFilter] = useState<'ALL' | 'FREE' | 'BASIC' | 'PRO' | 'ADVANCED' | 'ENTERPRISE'>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ORG_ADMIN' | 'SUPER_ADMIN' | 'TECHNICIAN' | 'USER'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [quickPlanBusyId, setQuickPlanBusyId] = useState<string | null>(null);

  // Coupons state
  const [coupons, setCoupons] = useState<AdminCouponRow[]>([]);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const [couponsError, setCouponsError] = useState<string | null>(null);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRow[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditActionFilter, setAuditActionFilter] = useState<string>('ALL');

  // Detail drawer + confirmation dialog state
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    user: AdminUserRow;
    targetStatus: 'APPROVED' | 'SUSPENDED';
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const {
      data: { session },
    } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
    const headers: Record<string, string> = {};
    if (session?.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
    }
    return headers;
  }, [supabase]);

  const fetchOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/overview', { headers, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.href = '/login?redirect=/super-admin';
        return;
      }
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load overview metrics.');
      }
      setMetrics(json.metrics);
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
        window.location.href = '/login?redirect=/super-admin';
        return;
      }
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load user directory.');
      }
      setUsers(json.users || []);
    } catch (err: any) {
      setUsersError(err?.message || 'Unable to load users.');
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

  const fetchAuditLogs = useCallback(
    async (actionFilter = auditActionFilter) => {
      setAuditLoading(true);
      setAuditError(null);
      try {
        const headers = await getAuthHeaders();
        const qs = new URLSearchParams({
          action: actionFilter,
          limit: '100',
        });
        const res = await fetch(`/api/admin/audit-logs?${qs.toString()}`, {
          headers,
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Failed to load audit logs.');
        }
        setAuditLogs(json.logs || []);
      } catch (err: any) {
        setAuditError(err?.message || 'Unable to load audit logs.');
      } finally {
        setAuditLoading(false);
      }
    },
    [getAuthHeaders, auditActionFilter]
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([
      fetchOverview(),
      fetchUsers(),
      fetchCoupons(),
      fetchAuditLogs(),
    ]);
  }, [fetchOverview, fetchUsers, fetchCoupons, fetchAuditLogs]);

  useEffect(() => {
    fetchOverview();
    fetchUsers();
    fetchCoupons();
    fetchAuditLogs('ALL');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab === 'AUDIT') {
      fetchAuditLogs(auditActionFilter);
    }
  }, [activeTab, auditActionFilter, fetchAuditLogs]);

  const pendingUsers = useMemo(
    () => users.filter((u) => u.status === 'PENDING'),
    [users]
  );

  const filteredDirectoryUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      if (planFilter !== 'ALL' && u.subscription.plan !== planFilter) return false;
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.email} ${u.phone || ''} ${u.organization?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, statusFilter, planFilter, roleFilter, searchQuery]);

  const handleConfirmStatusChange = async (reason?: string) => {
    if (!confirmState) return;
    const { user, targetStatus } = confirmState;
    if (user.id === currentAdmin.id && targetStatus !== 'APPROVED') {
      const msg = 'You cannot suspend your own Super Admin account.';
      setConfirmError(msg);
      toast.error(msg);
      return;
    }

    setConfirmBusy(true);
    setConfirmError(null);
    const snapshot = users;
    // Optimistic update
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
      toast.success(
        json.message ||
          `${user.email} status updated to ${targetStatus}.`
      );
      setConfirmState(null);
      await Promise.all([fetchOverview(), fetchUsers(), fetchAuditLogs()]);
    } catch (err: any) {
      // Revert optimistic UI and re-fetch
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
            billingCycle: user.subscription.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY',
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to change subscription plan.');
      }
      toast.success(json.message || `Updated ${user.email} to ${nextPlan}.`);
      await Promise.all([fetchOverview(), fetchUsers(), fetchAuditLogs()]);
    } catch (err: any) {
      setUsers(snapshot);
      toast.error(err?.message || 'Could not update subscription plan.');
      await fetchUsers();
    } finally {
      setQuickPlanBusyId(null);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut().catch(() => {});
    window.location.href = '/login';
  };

  const navItems: Array<{
    id: SuperAdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'APPROVALS',
      label: 'Approvals Queue',
      icon: UserCheck,
      badge: metrics?.pendingApprovals ?? pendingUsers.length,
    },
    { id: 'USERS', label: 'User Directory', icon: Users },
    { id: 'COUPONS', label: 'Coupons & Promos', icon: Ticket },
    { id: 'AUDIT', label: 'Audit Log', icon: History },
  ];

  return (
    <div className="min-h-screen bg-[#FFF8F2] text-[#1C1917] relative overflow-x-clip">
      {/* Subtle warm radial ember glow behind glass surfaces */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-24 right-[-10%] w-[520px] h-[520px] rounded-full opacity-25 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(234,88,12,0.22) 0%, rgba(255,140,66,0.08) 55%, transparent 75%)',
          }}
        />
        <div
          className="absolute bottom-[-120px] left-[-10%] w-[480px] h-[480px] rounded-full opacity-20 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(255,140,66,0.18) 0%, transparent 70%)',
          }}
        />
      </div>

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 glass-panel-dense border-b border-[#1C1917]/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shadow-xs shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold text-[#1C1917] tracking-tight truncate">
                  VigilAMC Super Admin
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]">
                  <ShieldCheck className="w-3 h-3" />
                  RBAC Protected
                </span>
              </div>
              <p className="text-[11px] text-[#44403C] truncate">
                Signed in as {currentAdmin.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={refreshAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#1C1917]/15 hover:bg-[#FFF0E6] text-xs font-semibold text-[#1C1917] transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${overviewLoading || usersLoading ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#1C1917]/15 hover:bg-[#FFF0E6] text-xs font-semibold text-[#1C1917] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Agency Workspace</span>
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1C1917] hover:bg-[#EA580C] text-white text-xs font-bold transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Overview Error Banner */}
        {overviewError && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs font-medium text-[#DC2626]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{overviewError}</span>
            </div>
            <button
              type="button"
              onClick={fetchOverview}
              className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-[#DC2626]"
            >
              Retry
            </button>
          </div>
        )}

        {/* KPI Summary Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {overviewLoading && !metrics ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-24 rounded-2xl bg-white/80 border border-[#FED7AA]/60 animate-pulse"
              />
            ))
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('APPROVALS')}
                className="text-left rounded-2xl bg-white/90 border border-[#FED7AA] p-4 shadow-xs hover:border-[#EA580C] transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#44403C]">
                    Pending Approvals
                  </span>
                  <Clock className="w-4 h-4 text-[#D97706]" />
                </div>
                <p className="text-2xl font-black text-[#1C1917] mt-1 tabular-nums">
                  {metrics?.pendingApprovals ?? 0}
                </p>
                <p className="text-[11px] text-[#D97706] font-semibold mt-0.5">
                  Awaiting access gate review
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusFilter('ALL');
                  setActiveTab('USERS');
                }}
                className="text-left rounded-2xl bg-white/90 border border-[#1C1917]/10 p-4 shadow-xs hover:border-[#EA580C] transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#44403C]">
                    Total Users
                  </span>
                  <Users className="w-4 h-4 text-[#EA580C]" />
                </div>
                <p className="text-2xl font-black text-[#1C1917] mt-1 tabular-nums">
                  {metrics?.totalUsers ?? 0}
                </p>
                <p className="text-[11px] text-[#44403C] mt-0.5 tabular-nums">
                  {metrics?.approvedUsers ?? 0} approved · {metrics?.suspendedUsers ?? 0} suspended
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('USERS')}
                className="text-left rounded-2xl bg-white/90 border border-[#1C1917]/10 p-4 shadow-xs hover:border-[#EA580C] transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#44403C]">
                    Active Subscriptions
                  </span>
                  <CreditCard className="w-4 h-4 text-[#059669]" />
                </div>
                <p className="text-2xl font-black text-[#1C1917] mt-1 tabular-nums">
                  {metrics?.activeSubscriptions ?? 0}
                </p>
                <p className="text-[11px] text-[#44403C] mt-0.5 tabular-nums">
                  of {metrics?.totalSubscriptions ?? 0} agency records
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('COUPONS')}
                className="text-left rounded-2xl bg-white/90 border border-[#1C1917]/10 p-4 shadow-xs hover:border-[#EA580C] transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#44403C]">
                    Active Coupons
                  </span>
                  <Ticket className="w-4 h-4 text-[#EA580C]" />
                </div>
                <p className="text-2xl font-black text-[#1C1917] mt-1 tabular-nums">
                  {metrics?.activeCoupons ?? 0}
                </p>
                <p className="text-[11px] text-[#44403C] mt-0.5 tabular-nums">
                  {metrics?.totalCouponRedemptions ?? 0} total redemptions
                </p>
              </button>
            </>
          )}
        </section>

        {/* Primary Tab Bar */}
        <nav
          className="flex items-center gap-2 overflow-x-auto pb-1"
          aria-label="Super Admin Sections"
        >
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                  isActive
                    ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs'
                    : 'bg-white text-[#1C1917] border-[#1C1917]/10 hover:border-[#FED7AA] hover:bg-[#FFF0E6]/60'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                      isActive
                        ? 'bg-white text-[#EA580C]'
                        : 'bg-[#D97706] text-white'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* TAB 1: PENDING USER APPROVALS QUEUE */}
        {activeTab === 'APPROVALS' && (
          <section className="space-y-4">
            {usersError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#DC2626]">
                  <AlertCircle className="w-4 h-4" />
                  <span>{usersError}</span>
                </div>
                <button
                  type="button"
                  onClick={fetchUsers}
                  className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-[#DC2626]"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-white border border-[#FED7AA] shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-[#1C1917]/10 bg-[#FFF8F2]/70 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#1C1917]">
                    Pending Signup Approvals Queue ({pendingUsers.length})
                  </h2>
                  <p className="text-xs text-[#44403C]">
                    New registrations stay blocked from /dashboard until approved here.
                  </p>
                </div>
              </div>

              {usersLoading && users.length === 0 ? (
                <div className="p-8 space-y-3 animate-pulse">
                  <div className="h-16 rounded-xl bg-[#FFF8F2]" />
                  <div className="h-16 rounded-xl bg-[#FFF8F2]" />
                </div>
              ) : pendingUsers.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#059669] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm font-bold text-[#1C1917]">
                    All signups reviewed
                  </h3>
                  <p className="text-xs text-[#64748B] max-w-md mx-auto">
                    There are no pending accounts waiting in the approval queue right now.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#1C1917]/10">
                  {pendingUsers.map((u) => (
                    <div
                      key={u.id}
                      className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FFF8F2]/50 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedUserId(u.id)}
                        className="text-left flex-1 min-w-0 space-y-1.5 group"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#1C1917] group-hover:text-[#EA580C] transition-colors">
                            {u.fullName || 'Unnamed Registrant'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-[#D97706] border border-amber-200">
                            PENDING
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]">
                            {u.role}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#44403C]">
                          <span className="inline-flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-[#EA580C]" />
                            {u.email}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-[#EA580C]" />
                            {u.organization?.name || 'No agency name provided'}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-[#EA580C]" />
                            {u.phone || 'No phone provided'}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                            <Clock className="w-3.5 h-3.5" />
                            Signed up {formatAdminDateTime(u.createdAt)}
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmError(null);
                            setConfirmState({ user: u, targetStatus: 'APPROVED' });
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmError(null);
                            setConfirmState({ user: u, targetStatus: 'SUSPENDED' });
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 hover:bg-[#DC2626] text-[#DC2626] hover:text-white border border-red-200 text-xs font-bold transition-colors"
                        >
                          <Ban className="w-4 h-4" />
                          Reject / Suspend
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedUserId(u.id)}
                          className="p-2 rounded-xl bg-white border border-[#1C1917]/15 hover:bg-[#FFF0E6] text-[#44403C] transition-colors"
                          aria-label={`Inspect ${u.email}`}
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 2: USER DIRECTORY & SUBSCRIPTION OVERRIDES */}
        {activeTab === 'USERS' && (
          <section className="space-y-4">
            {/* Search & Filters */}
            <div className="rounded-2xl bg-white border border-[#1C1917]/10 p-4 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name, email, agency, or phone..."
                  className="w-full rounded-xl border border-[#1C1917]/15 bg-[#FFF8F2]/40 pl-10 pr-4 py-2 text-xs text-[#1C1917] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  aria-label="Filter by status"
                  className="rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                >
                  <option value="ALL">Status: All</option>
                  <option value="PENDING">Pending</option>
                  <option value="APPROVED">Approved</option>
                  <option value="SUSPENDED">Suspended</option>
                </select>

                <select
                  value={planFilter}
                  onChange={(e) => setPlanFilter(e.target.value as any)}
                  aria-label="Filter by subscription tier"
                  className="rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                >
                  <option value="ALL">Plan: All Tiers</option>
                  <option value="FREE">FREE</option>
                  <option value="BASIC">BASIC</option>
                  <option value="PRO">PRO</option>
                  <option value="ADVANCED">ADVANCED</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>

                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as any)}
                  aria-label="Filter by role"
                  className="rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                >
                  <option value="ALL">Role: All</option>
                  <option value="ORG_ADMIN">Agency Admin</option>
                  <option value="SUPER_ADMIN">Super Admin</option>
                  <option value="TECHNICIAN">Technician</option>
                  <option value="USER">User</option>
                </select>
              </div>
            </div>

            {usersError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#DC2626]">
                  <AlertCircle className="w-4 h-4" />
                  <span>{usersError}</span>
                </div>
                <button
                  type="button"
                  onClick={fetchUsers}
                  className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-[#DC2626]"
                >
                  Retry
                </button>
              </div>
            )}

            {/* User Directory Table */}
            <div className="rounded-2xl bg-white border border-[#1C1917]/10 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#1C1917]/10 bg-[#FFF8F2]/60 flex items-center justify-between">
                <p className="text-xs font-bold text-[#1C1917]">
                  Showing {filteredDirectoryUsers.length} of {users.length} users
                </p>
                <p className="text-[11px] text-[#64748B]">
                  Click any user row to manage full profile &amp; subscription expiry
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1C1917]/10 bg-[#FFF8F2]/40 text-[11px] uppercase tracking-wider font-bold text-[#44403C]">
                      <th className="px-5 py-3">User &amp; Agency</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Quick Plan Override</th>
                      <th className="px-4 py-3">Expiry / Last Login</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C1917]/10 text-xs">
                    {usersLoading && users.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-[#64748B]">
                          Loading user directory...
                        </td>
                      </tr>
                    ) : filteredDirectoryUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-[#64748B]">
                          No users match the active search or filters.
                        </td>
                      </tr>
                    ) : (
                      filteredDirectoryUsers.map((u) => {
                        const isSelf = u.id === currentAdmin.id;
                        return (
                          <tr
                            key={u.id}
                            className="hover:bg-[#FFF8F2]/60 transition-colors"
                          >
                            <td className="px-5 py-3.5">
                              <button
                                type="button"
                                onClick={() => setSelectedUserId(u.id)}
                                className="text-left group space-y-0.5 max-w-[280px]"
                              >
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-[#1C1917] group-hover:text-[#EA580C] truncate">
                                    {u.fullName || u.email.split('@')[0]}
                                  </span>
                                  {isSelf && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#1C1917] text-white text-[9px] font-bold">
                                      <Lock className="w-2.5 h-2.5" />
                                      YOU
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#44403C] truncate">
                                  {u.email}
                                </p>
                                <p className="text-[11px] text-[#64748B] truncate">
                                  {u.organization?.name || 'No agency linked'}
                                  {u.phone ? ` · ${u.phone}` : ''}
                                </p>
                              </button>
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  u.role === 'SUPER_ADMIN'
                                    ? 'bg-[#FFF0E6] text-[#C2410C] border-[#FED7AA]'
                                    : 'bg-slate-50 text-[#44403C] border-slate-200'
                                }`}
                              >
                                {u.role}
                              </span>
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                  u.status === 'APPROVED'
                                    ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                                    : u.status === 'PENDING'
                                    ? 'bg-amber-50 text-[#D97706] border-amber-200'
                                    : 'bg-red-50 text-[#DC2626] border-red-200'
                                }`}
                              >
                                {u.status}
                              </span>
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <select
                                  value={u.subscription.plan}
                                  disabled={quickPlanBusyId === u.id}
                                  aria-label={`Change subscription tier for ${u.email}`}
                                  onChange={(e) =>
                                    handleQuickPlanChange(u, e.target.value as any)
                                  }
                                  className="rounded-lg border border-[#1C1917]/15 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 disabled:opacity-50"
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
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap text-[11px] text-[#44403C]">
                              <div>
                                Exp:{' '}
                                <span className="font-semibold text-[#1C1917]">
                                  {formatAdminDate(u.subscription.expiresAt, 'No expiry')}
                                </span>
                              </div>
                              <div className="text-[#64748B]">
                                Login: {formatAdminDate(u.lastLoginAt, 'Never')}
                              </div>
                            </td>

                            <td className="px-5 py-3.5 whitespace-nowrap text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {u.status !== 'APPROVED' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmError(null);
                                      setConfirmState({ user: u, targetStatus: 'APPROVED' });
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#059669] hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors"
                                  >
                                    Approve
                                  </button>
                                )}
                                {u.status !== 'SUSPENDED' && !isSelf && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmError(null);
                                      setConfirmState({ user: u, targetStatus: 'SUSPENDED' });
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-[#DC2626] text-[#DC2626] hover:text-white border border-red-200 text-[11px] font-bold transition-colors"
                                  >
                                    Suspend
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedUserId(u.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#FFF0E6] hover:bg-[#EA580C] text-[#C2410C] hover:text-white border border-[#FED7AA] text-[11px] font-bold transition-colors"
                                >
                                  Manage
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* TAB 3: COUPON & PROMO CODE ENGINE */}
        {activeTab === 'COUPONS' && (
          <CouponsManager
            coupons={coupons}
            loading={couponsLoading}
            error={couponsError}
            getAuthHeaders={getAuthHeaders}
            onRefresh={async () => {
              await Promise.all([fetchCoupons(), fetchOverview(), fetchAuditLogs()]);
            }}
          />
        )}

        {/* TAB 4: IMMUTABLE ADMIN AUDIT LOG */}
        {activeTab === 'AUDIT' && (
          <section className="space-y-4">
            {auditError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#DC2626]">
                  <AlertCircle className="w-4 h-4" />
                  <span>{auditError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => fetchAuditLogs(auditActionFilter)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-[#DC2626]"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-white border border-[#1C1917]/10 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-[#1C1917]/10 bg-[#FFF8F2]/60 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[#EA580C]" />
                  <h2 className="text-sm font-bold text-[#1C1917]">
                    Admin Audit Trail ({auditLogs.length})
                  </h2>
                </div>
                <select
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  aria-label="Filter audit logs by action"
                  className="rounded-xl border border-[#1C1917]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                >
                  <option value="ALL">All Actions</option>
                  <option value="APPROVE_USER">APPROVE_USER</option>
                  <option value="SUSPEND_USER">SUSPEND_USER</option>
                  <option value="UPDATE_USER_ROLE">UPDATE_USER_ROLE</option>
                  <option value="CHANGE_SUBSCRIPTION">CHANGE_SUBSCRIPTION</option>
                  <option value="CREATE_COUPON">CREATE_COUPON</option>
                  <option value="UPDATE_COUPON">UPDATE_COUPON</option>
                  <option value="DELETE_COUPON">DELETE_COUPON</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1C1917]/10 bg-[#FFF8F2]/40 text-[11px] uppercase tracking-wider font-bold text-[#44403C]">
                      <th className="px-5 py-3">Timestamp</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Admin</th>
                      <th className="px-4 py-3">Target</th>
                      <th className="px-5 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C1917]/10 text-xs">
                    {auditLoading && auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-[#64748B]">
                          Loading audit records...
                        </td>
                      </tr>
                    ) : auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-[#64748B]">
                          No audit log entries recorded for this filter yet.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#FFF8F2]/40">
                          <td className="px-5 py-3 whitespace-nowrap text-[#44403C]">
                            {formatAdminDateTime(log.timestamp)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                log.action === 'APPROVE_USER' || log.action === 'CREATE_COUPON'
                                  ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                                  : log.action === 'SUSPEND_USER' || log.action === 'DELETE_COUPON'
                                  ? 'bg-red-50 text-[#DC2626] border-red-200'
                                  : 'bg-[#FFF0E6] text-[#C2410C] border-[#FED7AA]'
                              }`}
                            >
                              {log.action}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#1C1917] font-medium">
                            {log.adminEmail || log.adminId}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-[#44403C]">
                            {log.targetType}: {log.targetId.slice(0, 14)}
                          </td>
                          <td className="px-5 py-3 text-[11px] text-[#44403C] max-w-md truncate">
                            {log.actionDetails ? JSON.stringify(log.actionDetails) : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* User Detail Slide-Over Drawer */}
      <UserDetailDrawer
        userId={selectedUserId}
        currentAdmin={currentAdmin}
        getAuthHeaders={getAuthHeaders}
        onClose={() => setSelectedUserId(null)}
        onUpdated={async () => {
          await Promise.all([fetchOverview(), fetchUsers(), fetchAuditLogs()]);
        }}
        onRequestStatusChange={(user, targetStatus) => {
          setConfirmError(null);
          setConfirmState({ user, targetStatus });
        }}
      />

      {/* Approve / Suspend Confirmation Dialog */}
      <ConfirmActionDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.targetStatus === 'APPROVED'
            ? `Approve ${confirmState?.user.fullName || confirmState?.user.email}?`
            : `Suspend ${confirmState?.user.fullName || confirmState?.user.email}?`
        }
        description={
          confirmState?.targetStatus === 'APPROVED'
            ? `This grants immediate dashboard and API access to ${confirmState?.user.email} and logs APPROVE_USER in the audit trail.`
            : `This immediately blocks ${confirmState?.user.email} from signing in or calling workspace APIs and logs SUSPEND_USER in the audit trail.`
        }
        confirmLabel={
          confirmState?.targetStatus === 'APPROVED'
            ? 'Approve Account'
            : 'Suspend Account'
        }
        variant={confirmState?.targetStatus === 'APPROVED' ? 'approve' : 'danger'}
        requireReason={confirmState?.targetStatus === 'SUSPENDED'}
        reasonLabel="Suspension reason (optional, shown to user & saved in audit log)"
        reasonPlaceholder="e.g., Duplicate agency registration or verification failed"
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
