'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  X,
  User,
  Building2,
  Mail,
  Phone,
  Calendar,
  Clock,
  ShieldCheck,
  CreditCard,
  CheckCircle2,
  Ban,
  Loader2,
  AlertCircle,
  History,
  Sparkles,
  Lock,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AdminAuditLogRow,
  AdminUserRow,
  SuperAdminIdentity,
  formatAdminDate,
  formatAdminDateTime,
  toDateInputValue,
} from './types';

interface UserDetailDrawerProps {
  userId: string | null;
  currentAdmin: SuperAdminIdentity;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
  onRequestStatusChange: (
    user: AdminUserRow,
    targetStatus: 'APPROVED' | 'SUSPENDED'
  ) => void;
  onRequestDeleteUser?: (user: AdminUserRow) => void;
}

const PLAN_SUMMARY: Record<
  string,
  {
    label: string;
    price: string;
    buildings: string;
    assets: string;
    techs: string;
    messaging: boolean;
    portal: boolean;
  }
> = {
  FREE: {
    label: 'Free Starter',
    price: '₹0/mo',
    buildings: '3 buildings',
    assets: '25 assets',
    techs: '1 technician',
    messaging: false,
    portal: false,
  },
  BASIC: {
    label: 'Basic',
    price: '₹1,400/mo',
    buildings: '10 buildings',
    assets: '100 assets',
    techs: '2 technicians',
    messaging: false,
    portal: false,
  },
  PRO: {
    label: 'Pro',
    price: '₹2,500/mo',
    buildings: '50 buildings',
    assets: '500 assets',
    techs: '10 technicians',
    messaging: true,
    portal: true,
  },
  ADVANCED: {
    label: 'Advanced',
    price: '₹4,000/mo',
    buildings: 'Unlimited',
    assets: 'Unlimited',
    techs: 'Unlimited',
    messaging: true,
    portal: true,
  },
  ENTERPRISE: {
    label: 'Enterprise Fleet',
    price: '₹19,999/mo',
    buildings: 'Unlimited',
    assets: 'Unlimited',
    techs: 'Unlimited',
    messaging: true,
    portal: true,
  },
};

export function UserDetailDrawer({
  userId,
  currentAdmin,
  getAuthHeaders,
  onClose,
  onUpdated,
  onRequestStatusChange,
  onRequestDeleteUser,
}: UserDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<AdminUserRow | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRow[]>([]);

  // Subscription override form state
  const [plan, setPlan] = useState<'FREE' | 'BASIC' | 'PRO' | 'ADVANCED' | 'ENTERPRISE'>('BASIC');
  const [subStatus, setSubStatus] = useState<'ACTIVE' | 'TRIAL' | 'CANCELLED' | 'EXPIRED'>('ACTIVE');
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [notes, setNotes] = useState('');
  const [savingSub, setSavingSub] = useState(false);

  // Role override state
  const [selectedRole, setSelectedRole] = useState<string>('ORG_ADMIN');
  const [savingRole, setSavingRole] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        headers,
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not load user profile.');
      }
      const u: AdminUserRow = json.user;
      setUserDetail(u);
      setAuditLogs(json.auditLogs || []);
      setPlan(u.subscription?.plan || 'FREE');
      setSubStatus(
        (['ACTIVE', 'TRIAL', 'CANCELLED', 'EXPIRED'].includes(u.subscription?.status || '')
          ? u.subscription.status
          : 'ACTIVE') as 'ACTIVE' | 'TRIAL' | 'CANCELLED' | 'EXPIRED'
      );
      setBillingCycle(
        u.subscription?.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY'
      );
      setExpiresAtInput(toDateInputValue(u.subscription?.expiresAt));
      setNotes(u.subscription?.notes || '');
      setSelectedRole(u.role || 'ORG_ADMIN');
    } catch (err: any) {
      const msg = err?.message || 'Failed to load user details.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [userId, getAuthHeaders]);

  useEffect(() => {
    if (userId) {
      loadDetail();
    } else {
      setUserDetail(null);
      setAuditLogs([]);
      setErrorMsg(null);
    }
  }, [userId, loadDetail]);

  if (!userId) return null;

  const isSelf = userDetail?.id === currentAdmin.id;
  const preview = PLAN_SUMMARY[plan] || PLAN_SUMMARY.BASIC;

  const handleExtendExpiry = (days: number | null) => {
    if (days === null) {
      setExpiresAtInput('');
      return;
    }
    const base = expiresAtInput ? new Date(`${expiresAtInput}T00:00:00`) : new Date();
    const start = Number.isFinite(base.getTime()) && base.getTime() > Date.now() ? base : new Date();
    const next = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
    setExpiresAtInput(toDateInputValue(next.toISOString()));
    if (subStatus === 'EXPIRED' || subStatus === 'CANCELLED') {
      setSubStatus('ACTIVE');
    }
  };

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userDetail) return;
    setSavingSub(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(userDetail.id)}/subscription`,
        {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            plan,
            status: subStatus,
            billingCycle,
            expiresAt: expiresAtInput ? new Date(`${expiresAtInput}T23:59:59.000Z`).toISOString() : null,
            notes: notes.trim() || null,
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update subscription.');
      }
      toast.success(json.message || 'Subscription updated.');
      await Promise.all([loadDetail(), Promise.resolve(onUpdated())]);
    } catch (err: any) {
      toast.error(err?.message || 'Could not update subscription.');
    } finally {
      setSavingSub(false);
    }
  };

  const handleSaveRole = async () => {
    if (!userDetail || selectedRole === userDetail.role) return;
    if (isSelf && selectedRole !== 'SUPER_ADMIN') {
      toast.error('You cannot remove your own SUPER_ADMIN role.');
      return;
    }
    setSavingRole(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(userDetail.id)}/role`,
        {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: selectedRole }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update user role.');
      }
      toast.success(json.message || 'User role updated.');
      await Promise.all([loadDetail(), Promise.resolve(onUpdated())]);
    } catch (err: any) {
      toast.error(err?.message || 'Could not update user role.');
      if (userDetail) setSelectedRole(userDetail.role);
    } finally {
      setSavingRole(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1C1917]/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="User Profile & Subscription Manager"
    >
      <div className="w-full max-w-2xl h-full bg-[#FFF8F2] border-l border-[#FED7AA] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 bg-white border-b border-[#1C1917]/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FFF0E6] border border-[#FED7AA] text-[#EA580C] flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#1C1917] truncate">
                {userDetail?.fullName || userDetail?.email || 'Loading user...'}
              </h2>
              <p className="text-xs text-[#44403C] truncate">
                {userDetail?.email || 'Fetching profile metadata and subscription'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#44403C] hover:bg-[#FFF0E6] hover:text-[#1C1917] transition-colors"
            aria-label="Close user details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading && !userDetail && (
            <div className="space-y-4 animate-pulse">
              <div className="h-28 rounded-2xl bg-white/80 border border-[#FED7AA]/60" />
              <div className="h-56 rounded-2xl bg-white/80 border border-[#FED7AA]/60" />
              <div className="h-40 rounded-2xl bg-white/80 border border-[#FED7AA]/60" />
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#DC2626]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={loadDetail}
                className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-[#DC2626] hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          )}

          {userDetail && (
            <>
              {/* Account Metadata Card */}
              <div className="rounded-2xl bg-white border border-[#1C1917]/10 p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                        userDetail.status === 'APPROVED'
                          ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                          : userDetail.status === 'PENDING'
                          ? 'bg-amber-50 text-[#D97706] border-amber-200'
                          : 'bg-red-50 text-[#DC2626] border-red-200'
                      }`}
                    >
                      {userDetail.status}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {userDetail.role}
                    </span>
                    {isSelf && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#1C1917] text-white">
                        <Lock className="w-3 h-3" />
                        Current Session (Protected)
                      </span>
                    )}
                  </div>

                  {/* Quick Approval / Suspend Actions */}
                  <div className="flex items-center gap-2">
                    {userDetail.status !== 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => onRequestStatusChange(userDetail, 'APPROVED')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                    )}
                    {userDetail.status !== 'SUSPENDED' && (
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => onRequestStatusChange(userDetail, 'SUSPENDED')}
                        title={
                          isSelf
                            ? 'Self-protection prevents suspending your own Super Admin account'
                            : 'Suspend account'
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-[#DC2626] text-[#DC2626] hover:text-white border border-red-200 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Suspend
                      </button>
                    )}
                    {onRequestDeleteUser && !isSelf && userDetail.role !== 'SUPER_ADMIN' && (
                      <button
                        type="button"
                        onClick={() => onRequestDeleteUser(userDetail)}
                        title="Permanently delete user account"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#DC2626] text-[#DC2626] hover:text-white border border-red-200 text-xs font-bold transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {userDetail.suspensionReason && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-[#DC2626]">
                    <span className="font-bold">Suspension note:</span> {userDetail.suspensionReason}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF8F2] border border-[#FED7AA]/50">
                    <Mail className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
                        Email
                      </p>
                      <p className="font-semibold text-[#1C1917] truncate">{userDetail.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF8F2] border border-[#FED7AA]/50">
                    <Phone className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
                        Phone
                      </p>
                      <p className="font-semibold text-[#1C1917] truncate">
                        {userDetail.phone || 'Not provided'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF8F2] border border-[#FED7AA]/50">
                    <Building2 className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
                        Agency / Company
                      </p>
                      <p className="font-semibold text-[#1C1917] truncate">
                        {userDetail.organization?.name || 'No agency linked'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF8F2] border border-[#FED7AA]/50">
                    <Calendar className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
                        Account Created
                      </p>
                      <p className="font-semibold text-[#1C1917]">
                        {formatAdminDateTime(userDetail.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF8F2] border border-[#FED7AA]/50">
                    <Clock className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
                        Last Login
                      </p>
                      <p className="font-semibold text-[#1C1917]">
                        {formatAdminDateTime(userDetail.lastLoginAt, 'Never logged in')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF8F2] border border-[#FED7AA]/50">
                    <Sparkles className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
                        Workspace Usage
                      </p>
                      <p className="font-semibold text-[#1C1917] tabular-nums">
                        {userDetail.organization?.counts?.buildings ?? 0} buildings ·{' '}
                        {userDetail.organization?.counts?.equipments ?? 0} assets ·{' '}
                        {userDetail.organization?.counts?.users ?? 0} users
                      </p>
                    </div>
                  </div>
                </div>

                {/* Role Management (with self-protection) */}
                <div className="pt-3 border-t border-[#1C1917]/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#1C1917]">RBAC Role Assignment</p>
                    <p className="text-[11px] text-[#44403C]">
                      {isSelf
                        ? 'Your own SUPER_ADMIN role is protected from accidental demotion.'
                        : 'Assign or elevate access permissions for this account.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedRole}
                      disabled={isSelf || savingRole}
                      onChange={(e) => setSelectedRole(e.target.value)}
                      className="rounded-xl border border-[#1C1917]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 disabled:opacity-50"
                    >
                      <option value="ORG_ADMIN">ORG_ADMIN</option>
                      <option value="USER">USER</option>
                      <option value="TECHNICIAN">TECHNICIAN</option>
                      <option value="CLIENT">CLIENT</option>
                    </select>
                    <button
                      type="button"
                      disabled={isSelf || savingRole || selectedRole === userDetail.role}
                      onClick={handleSaveRole}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1C1917] hover:bg-[#EA580C] text-white text-xs font-bold transition-colors disabled:opacity-40"
                    >
                      {savingRole && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Update Role
                    </button>
                  </div>
                </div>
              </div>

              {/* Subscription Override Card */}
              <form
                onSubmit={handleSaveSubscription}
                className="rounded-2xl bg-white border border-[#FED7AA] p-5 shadow-xs space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#FFF0E6] border border-[#FED7AA] text-[#EA580C] flex items-center justify-center">
                      <CreditCard className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#1C1917]">
                        Subscription Plan &amp; Manual Override
                      </h3>
                      <p className="text-[11px] text-[#44403C]">
                        Changes take effect immediately across API limits and feature gates.
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      userDetail.subscription?.isActive
                        ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                        : 'bg-red-50 text-[#DC2626] border-red-200'
                    }`}
                  >
                    {userDetail.subscription?.effectiveStatus || 'ACTIVE'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#44403C] mb-1">
                      Subscription Tier
                    </label>
                    <select
                      value={plan}
                      onChange={(e) => setPlan(e.target.value as any)}
                      className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                    >
                      <option value="FREE">FREE (Starter)</option>
                      <option value="BASIC">BASIC (₹1,400/mo)</option>
                      <option value="PRO">PRO (₹2,500/mo)</option>
                      <option value="ADVANCED">ADVANCED (₹4,000/mo)</option>
                      <option value="ENTERPRISE">ENTERPRISE (₹19,999/mo)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#44403C] mb-1">
                      Plan Status
                    </label>
                    <select
                      value={subStatus}
                      onChange={(e) => setSubStatus(e.target.value as any)}
                      className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="TRIAL">TRIAL</option>
                      <option value="CANCELLED">CANCELLED</option>
                      <option value="EXPIRED">EXPIRED</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#44403C] mb-1">
                      Billing Cycle
                    </label>
                    <select
                      value={billingCycle}
                      onChange={(e) => setBillingCycle(e.target.value as any)}
                      className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                    >
                      <option value="MONTHLY">MONTHLY</option>
                      <option value="ANNUAL">ANNUAL</option>
                    </select>
                  </div>
                </div>

                {/* Expiration Date + Quick Extend */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-[#44403C]">
                      Expiration Date (optional)
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleExtendExpiry(30)}
                        className="px-2 py-1 rounded-lg bg-[#FFF0E6] hover:bg-[#FED7AA] text-[#C2410C] text-[10px] font-bold transition-colors"
                      >
                        +30 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExtendExpiry(90)}
                        className="px-2 py-1 rounded-lg bg-[#FFF0E6] hover:bg-[#FED7AA] text-[#C2410C] text-[10px] font-bold transition-colors"
                      >
                        +90 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExtendExpiry(365)}
                        className="px-2 py-1 rounded-lg bg-[#FFF0E6] hover:bg-[#FED7AA] text-[#C2410C] text-[10px] font-bold transition-colors"
                      >
                        +1 Year
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExtendExpiry(null)}
                        className="px-2 py-1 rounded-lg bg-white border border-[#1C1917]/15 hover:bg-[#FFF8F2] text-[#44403C] text-[10px] font-semibold transition-colors"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <input
                    type="date"
                    value={expiresAtInput}
                    onChange={(e) => setExpiresAtInput(e.target.value)}
                    className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs font-medium text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                  />
                  <p className="text-[11px] text-[#64748B]">
                    Current expiry: {formatAdminDate(userDetail.subscription?.expiresAt, 'No expiration date set')}
                  </p>
                </div>

                {/* Live Plan Entitlements Preview */}
                <div className="rounded-xl bg-[#FFF8F2] border border-[#FED7AA]/70 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1C1917]">
                      {preview.label} Entitlements ({preview.price})
                    </span>
                    <span className="text-[11px] font-semibold text-[#C2410C]">
                      {subStatus === 'CANCELLED' || subStatus === 'EXPIRED'
                        ? 'Feature writes paused'
                        : 'Applied immediately'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#44403C]">
                    Limits: {preview.buildings} · {preview.assets} · {preview.techs} · In-App Messaging:{' '}
                    <strong>{preview.messaging ? 'Enabled' : 'Off'}</strong> · Client Portal:{' '}
                    <strong>{preview.portal ? 'Enabled' : 'Off'}</strong>
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#44403C] mb-1">
                    Override Note (saved to audit log)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Partner pilot upgrade, annual invoice #INV-204"
                    className="w-full rounded-xl border border-[#1C1917]/15 bg-white px-3 py-2 text-xs text-[#1C1917] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingSub}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-60"
                  >
                    {savingSub && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Save Subscription Override
                  </button>
                </div>
              </form>

              {/* User Audit Trail */}
              <div className="rounded-2xl bg-white border border-[#1C1917]/10 p-5 shadow-xs space-y-3">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[#EA580C]" />
                  <h3 className="text-sm font-bold text-[#1C1917]">Recent Admin Actions</h3>
                </div>
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No admin audit actions recorded for this account yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl bg-[#FFF8F2] border border-[#FED7AA]/50 px-3.5 py-2.5 text-xs flex items-start justify-between gap-3"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <span className="inline-block font-bold text-[#1C1917]">
                            {log.action.replace(/_/g, ' ')}
                          </span>
                          <p className="text-[11px] text-[#44403C]">
                            By {log.adminEmail || log.adminId}
                          </p>
                        </div>
                        <span className="text-[10px] text-[#64748B] whitespace-nowrap">
                          {formatAdminDateTime(log.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
