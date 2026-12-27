'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  CheckCircle2,
  ShieldCheck,
  FileCheck2,
  Building2,
  Mail,
  Phone,
  Clock,
  CreditCard,
  Ticket,
  AlertTriangle,
  Ban,
  LogIn,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AdminUserRow,
  SuperAdminIdentity,
  formatAdminDateTime,
  formatAdminDate,
  formatInrAmount,
} from './types';
import { StitchSwitch } from './StitchSwitch';

interface ApprovalsSplitViewProps {
  users: AdminUserRow[];
  loading: boolean;
  globalSearch: string;
  currentAdmin: SuperAdminIdentity;
  onToggleFeature: (
    user: AdminUserRow,
    field: 'clientPortalEnabled' | 'publicVerificationEnabled' | 'jurisdictionV2Enabled',
    nextVal: boolean
  ) => Promise<void>;
  featureBusyKey: string | null;
  onRequestStatusChange: (
    user: AdminUserRow,
    targetStatus: 'APPROVED' | 'SUSPENDED'
  ) => void;
  onInspectFullProfile: (userId: string) => void;
  onQuickActivatePlan?: (
    user: AdminUserRow,
    plan: 'BASIC' | 'PRO' | 'ADVANCED' | 'ENTERPRISE'
  ) => Promise<void>;
  quickPlanBusyId?: string | null;
  onOpenCreateCoupon?: () => void;
  onImpersonateAgency?: (user: AdminUserRow) => void | Promise<void>;
  impersonatingUserId?: string | null;
}

type QueueFilter = 'UNPAID' | 'LAPSED' | 'ACTIVE' | 'SUSPENDED';

const LAPSED_STATUSES = new Set(['EXPIRED', 'HALTED', 'CANCELLED', 'PAST_DUE']);

function classifyAgencyAccess(u: AdminUserRow): QueueFilter {
  if (u.status === 'SUSPENDED') return 'SUSPENDED';
  const eff = String(u.subscription?.effectiveStatus || u.subscription?.status || '').toUpperCase();
  if (eff === 'INACTIVE' || eff === 'PENDING') return 'UNPAID';
  if (!u.subscription?.isActive || LAPSED_STATUSES.has(eff)) return 'LAPSED';
  return 'ACTIVE';
}

export function ApprovalsSplitView({
  users,
  loading,
  globalSearch,
  currentAdmin,
  onToggleFeature,
  featureBusyKey,
  onRequestStatusChange,
  onInspectFullProfile,
  onQuickActivatePlan,
  quickPlanBusyId,
  onOpenCreateCoupon,
  onImpersonateAgency,
  impersonatingUserId,
}: ApprovalsSplitViewProps) {
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('UNPAID');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quickGrantPlan, setQuickGrantPlan] = useState<'BASIC' | 'PRO' | 'ADVANCED'>('BASIC');

  // Focus on agency owner / admin rows (plus any suspended users so bans remain easy to manage)
  const primaryAccounts = useMemo(() => {
    const byOrg = new Map<string, AdminUserRow>();
    const extras: AdminUserRow[] = [];

    for (const u of users) {
      if (u.status === 'SUSPENDED' && u.role === 'TECHNICIAN') {
        extras.push(u);
        continue;
      }
      if (u.role === 'TECHNICIAN' || u.role === 'CLIENT') continue;
      if (!u.organization?.id) {
        extras.push(u);
        continue;
      }
      const existing = byOrg.get(u.organization.id);
      if (!existing || (existing.role !== 'ORG_ADMIN' && u.role === 'ORG_ADMIN')) {
        byOrg.set(u.organization.id, u);
      }
    }

    return [...Array.from(byOrg.values()), ...extras].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [users]);

  const counts = useMemo(() => {
    let unpaid = 0;
    let lapsed = 0;
    let active = 0;
    let suspended = 0;
    for (const u of primaryAccounts) {
      const bucket = classifyAgencyAccess(u);
      if (bucket === 'UNPAID') unpaid += 1;
      else if (bucket === 'LAPSED') lapsed += 1;
      else if (bucket === 'SUSPENDED') suspended += 1;
      else active += 1;
    }
    return { unpaid, lapsed, active, suspended };
  }, [primaryAccounts]);

  const filteredQueue = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return primaryAccounts.filter((u) => {
      if (classifyAgencyAccess(u) !== queueFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.email} ${u.phone || ''} ${u.organization?.name || ''} ${u.organization?.licenseNumber || ''} ${u.organization?.gstin || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [primaryAccounts, queueFilter, globalSearch]);

  useEffect(() => {
    if (filteredQueue.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filteredQueue.some((u) => u.id === selectedId)) {
      setSelectedId(filteredQueue[0].id);
    }
  }, [filteredQueue, selectedId]);

  const selected = useMemo(
    () => filteredQueue.find((u) => u.id === selectedId) || null,
    [filteredQueue, selectedId]
  );

  const isSelf = selected?.id === currentAdmin.id;
  const selectedBucket = selected ? classifyAgencyAccess(selected) : null;

  const badgeStyleForBucket = (bucket: QueueFilter) => {
    if (bucket === 'UNPAID') return 'bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]';
    if (bucket === 'LAPSED') return 'bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]';
    if (bucket === 'SUSPENDED') return 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]';
    return 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]';
  };

  const labelForBucket = (bucket: QueueFilter) => {
    if (bucket === 'UNPAID') return 'Awaiting Payment';
    if (bucket === 'LAPSED') return 'Lapsed / Expired';
    if (bucket === 'SUSPENDED') return 'Suspended';
    return 'Active Plan';
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page Title & Queue Filter Row */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold text-[#1C1917] tracking-tight">
            Unpaid Signups &amp; Account Access
          </h1>
          <p className="text-sm text-[#44403C]">
            New signups activate immediately after email verification and wait here until they pay or redeem a demo coupon.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(
            [
              ['UNPAID', `Awaiting Payment (${counts.unpaid})`],
              ['LAPSED', `Lapsed (${counts.lapsed})`],
              ['ACTIVE', `Active Plans (${counts.active})`],
              ['SUSPENDED', `Suspended (${counts.suspended})`],
            ] as Array<[QueueFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setQueueFilter(key)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                queueFilter === key ? 'lg-chip-active' : 'lg-chip'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Split-Pane Pay-First & Access Workspace */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Account Queue */}
        <div className="xl:col-span-5 glass-panel rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#FED7AA]/50 flex items-center justify-between gap-2 bg-white/40">
            <h2 className="text-base font-bold text-[#1C1917]">
              {queueFilter === 'UNPAID'
                ? 'Unpaid Signups'
                : queueFilter === 'LAPSED'
                ? 'Lapsed Subscriptions'
                : queueFilter === 'SUSPENDED'
                ? 'Suspended Accounts'
                : 'Active Agencies'}
            </h2>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${badgeStyleForBucket(
                queueFilter
              )}`}
            >
              {filteredQueue.length} {labelForBucket(queueFilter)}
            </span>
          </div>

          <div className="divide-y divide-[#FED7AA]/35 max-h-[680px] overflow-y-auto">
            {loading && users.length === 0 ? (
              <div className="p-6 space-y-3 animate-pulse">
                <div className="h-16 rounded-xl bg-white/60" />
                <div className="h-16 rounded-xl bg-white/60" />
              </div>
            ) : filteredQueue.length === 0 ? (
              <div className="p-8 text-center space-y-2.5">
                <div className="w-11 h-11 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-[#1C1917]">
                  {queueFilter === 'UNPAID'
                    ? 'No unpaid signups waiting'
                    : queueFilter === 'LAPSED'
                    ? 'No lapsed subscriptions'
                    : queueFilter === 'SUSPENDED'
                    ? 'No suspended accounts'
                    : 'No active agencies match your search'}
                </p>
                <p className="text-xs text-[#44403C] max-w-xs mx-auto leading-relaxed">
                  {queueFilter === 'UNPAID'
                    ? 'When a new agency creates an account and has not paid or redeemed a coupon yet, they appear here automatically.'
                    : 'Switch filter tabs above or clear the global search box to view other accounts.'}
                </p>
              </div>
            ) : (
              filteredQueue.map((u) => {
                const isSelected = u.id === selected?.id;
                const bucket = classifyAgencyAccess(u);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedId(u.id)}
                    className={`w-full text-left p-4 flex flex-col gap-1.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#FFF0E6]/75 border-l-4 border-[#EA580C]'
                        : 'hover:bg-white/55 border-l-4 border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-sm font-semibold text-[#1C1917] truncate">
                        {u.organization?.name || u.fullName || u.email}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${badgeStyleForBucket(
                          bucket
                        )}`}
                      >
                        {labelForBucket(bucket)}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-[#44403C] truncate">
                      {u.email}
                      {u.organization?.city ? ` · ${u.organization.city}` : ''}
                    </span>
                    <span className="text-xs text-[#64748B] tabular-nums">
                      {u.fullName || u.email.split('@')[0]} · {u.subscription.planName} ({u.subscription.effectiveStatus}) ·{' '}
                      {formatAdminDateTime(u.createdAt)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right 7 Cols: Agency Billing & Access Dossier */}
        <div className="xl:col-span-7 glass-panel-dense rounded-2xl overflow-hidden flex flex-col">
          {!selected || !selectedBucket ? (
            <div className="p-12 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-[#FFF0E6] border border-[#FED7AA] text-[#EA580C] flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[#1C1917]">
                Select an agency from the list
              </p>
              <p className="text-xs text-[#44403C] max-w-sm mx-auto">
                Inspect subscription status, grant instant plan access, issue a 100% free demo coupon, toggle workspace modules, or suspend/reactivate accounts here.
              </p>
            </div>
          ) : (
            <>
              {/* Dossier Header */}
              <div className="px-6 py-5 border-b border-[#FED7AA]/50 bg-white/45 flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display text-lg font-bold text-[#1C1917]">
                      {selected.organization?.name || selected.fullName || selected.email}
                    </h2>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${badgeStyleForBucket(
                        selectedBucket
                      )}`}
                    >
                      {labelForBucket(selectedBucket)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#44403C]">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-[#EA580C]" />
                      {selected.email}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-[#EA580C]" />
                      {selected.phone || 'No phone provided'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-0.5 text-right">
                  <span className="text-sm font-bold text-[#1C1917]">
                    {selected.subscription.planName} · {selected.subscription.effectiveStatus}
                  </span>
                  <span className="text-xs text-[#44403C] tabular-nums">
                    {selected.subscription.amount > 0
                      ? `${formatInrAmount(selected.subscription.amount)} / ${selected.subscription.billingCycle === 'ANNUAL' ? 'yr' : 'mo'}`
                      : '₹0 billed'}
                  </span>
                </div>
              </div>

              {/* Dossier Body */}
              <div className="p-6 flex flex-col gap-5">
                {/* Pay-first banner when awaiting payment */}
                {selectedBucket === 'UNPAID' && (
                  <div className="rounded-xl bg-[#FFF8F2]/90 border border-[#FED7AA] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <CreditCard className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                      <div className="text-xs text-[#44403C]">
                        <p className="font-bold text-[#1C1917]">
                          Redirected to /pricing until activated
                        </p>
                        <p className="mt-0.5">
                          This account is active and can sign in, pay via Razorpay, or redeem a 100% demo coupon. You can also grant a plan directly below.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {selectedBucket === 'LAPSED' && (
                  <div className="rounded-xl bg-[#FFFBEB]/90 border border-[#FDE68A] p-4 flex items-start gap-2.5 text-xs text-[#92400E]">
                    <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Subscription lapsed ({selected.subscription.effectiveStatus})</p>
                      <p className="mt-0.5">
                        Paid dashboard actions are restricted until the agency renews or you extend their subscription.
                      </p>
                    </div>
                  </div>
                )}

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="lg-tile p-3.5 rounded-xl flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Fire License / Role
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#1C1917] break-all">
                      {selected.organization?.licenseNumber || 'Not submitted'}
                    </span>
                    <span className="text-[11px] text-[#44403C]">
                      Role: {selected.role}
                    </span>
                  </div>

                  <div className="lg-tile p-3.5 rounded-xl flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      GSTIN / Expiry
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#1C1917] break-all">
                      {selected.organization?.gstin || 'Not submitted'}
                    </span>
                    <span className="text-[11px] text-[#44403C] tabular-nums">
                      Expires: {formatAdminDate(selected.subscription.expiresAt || selected.subscription.renewalDate, 'Not set')}
                    </span>
                  </div>

                  <div className="lg-tile p-3.5 rounded-xl flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Workspace Fleet
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#1C1917] tabular-nums">
                      {selected.organization?.counts?.buildings ?? 0} Bldgs ·{' '}
                      {selected.organization?.counts?.equipments ?? 0} Assets
                    </span>
                    <span className="text-[11px] text-[#44403C] tabular-nums">
                      {selected.organization?.counts?.users ?? 1} users ·{' '}
                      {selected.organization?.counts?.inspections ?? 0} checks
                    </span>
                  </div>
                </div>

                {/* Registration Record */}
                <div className="rounded-xl border border-[#FED7AA]/55 bg-white/55 overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#FFF8F2]/80 border-b border-[#FED7AA]/45 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1C1917]">
                      <FileCheck2 className="w-4 h-4 text-[#EA580C]" />
                      Registration &amp; Account Summary
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectFullProfile(selected.id)}
                      className="text-xs font-bold text-[#C2410C] hover:underline cursor-pointer"
                    >
                      Open Full Profile &amp; Billing
                    </button>
                  </div>
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] block">
                        Primary Contact
                      </span>
                      <span className="font-semibold text-[#1C1917]">
                        {selected.fullName || 'Not provided'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] block">
                        Organization
                      </span>
                      <span className="font-semibold text-[#1C1917] inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-[#EA580C]" />
                        {selected.organization?.name || 'None'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] block">
                        Signed Up / Last Login
                      </span>
                      <span className="text-[#44403C] inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                        {formatAdminDateTime(selected.lastLoginAt, 'Never logged in')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] block">
                        Login Account Status
                      </span>
                      <span
                        className={`font-bold ${
                          selected.status === 'SUSPENDED' ? 'text-[#DC2626]' : 'text-[#059669]'
                        }`}
                      >
                        {selected.status === 'SUSPENDED' ? 'Suspended (Blocked)' : 'Active (Self-Serve)'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick Plan Grant Bar (for Unpaid / Lapsed accounts) */}
                {onQuickActivatePlan && selected.status !== 'SUSPENDED' && (
                  <div className="rounded-xl border border-[#FED7AA]/65 bg-white/60 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#1C1917] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#EA580C]" />
                        Quick Activate Subscription
                      </p>
                      <p className="text-[11px] text-[#44403C] mt-0.5">
                        Unlock their dashboard immediately without waiting for Razorpay checkout.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={quickGrantPlan}
                        onChange={(e) => setQuickGrantPlan(e.target.value as 'BASIC' | 'PRO' | 'ADVANCED')}
                        aria-label="Choose plan to grant"
                        className="rounded-xl border border-[#FED7AA] px-2.5 py-1.5 text-xs font-semibold text-[#1C1917]"
                      >
                        <option value="BASIC">Basic (₹1,400/mo)</option>
                        <option value="PRO">Pro (₹2,500/mo)</option>
                        <option value="ADVANCED">Max (₹4,000/mo)</option>
                      </select>
                      <button
                        type="button"
                        disabled={quickPlanBusyId === selected.id}
                        onClick={() => onQuickActivatePlan(selected, quickGrantPlan)}
                        className="btn-flame inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {quickPlanBusyId === selected.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Activate Now</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Provisioning Feature Flags (Live Organization Toggles) */}
                {selected.organization && (
                  <div className="flex flex-col gap-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#44403C]">
                      Workspace Feature Flags
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="lg-tile flex items-center justify-between gap-3 p-3.5 rounded-xl">
                        <div>
                          <p className="text-sm font-semibold text-[#1C1917]">
                            Client Portal Access
                          </p>
                          <p className="text-xs text-[#44403C]">
                            Allow building clients to view Form B &amp; compliance status
                          </p>
                        </div>
                        <StitchSwitch
                          checked={Boolean(selected.organization.clientPortalEnabled)}
                          disabled={featureBusyKey === `${selected.id}:clientPortalEnabled`}
                          ariaLabel={`Toggle Client Portal for ${selected.organization.name}`}
                          onToggle={() =>
                            onToggleFeature(
                              selected,
                              'clientPortalEnabled',
                              !selected.organization?.clientPortalEnabled
                            )
                          }
                        />
                      </div>

                      <div className="lg-tile flex items-center justify-between gap-3 p-3.5 rounded-xl">
                        <div>
                          <p className="text-sm font-semibold text-[#1C1917]">
                            Public Asset Verification
                          </p>
                          <p className="text-xs text-[#44403C]">
                            Enable public /verify lookup for agency reports
                          </p>
                        </div>
                        <StitchSwitch
                          checked={Boolean(selected.organization.publicVerificationEnabled)}
                          disabled={featureBusyKey === `${selected.id}:publicVerificationEnabled`}
                          ariaLabel={`Toggle Public Verification for ${selected.organization.name}`}
                          onToggle={() =>
                            onToggleFeature(
                              selected,
                              'publicVerificationEnabled',
                              !selected.organization?.publicVerificationEnabled
                            )
                          }
                        />
                      </div>

                      <div className="lg-tile sm:col-span-2 flex items-center justify-between gap-3 p-3.5 rounded-xl">
                        <div>
                          <p className="text-sm font-semibold text-[#1C1917]">
                            7-State Jurisdiction Engine (V2)
                          </p>
                          <p className="text-xs text-[#44403C]">
                            Server-resolved state templates (MH, DL, UP, HR, RJ, GJ, CH)
                          </p>
                        </div>
                        <StitchSwitch
                          checked={Boolean(selected.organization.jurisdictionV2Enabled)}
                          disabled={featureBusyKey === `${selected.id}:jurisdictionV2Enabled`}
                          ariaLabel={`Toggle 7-State Jurisdiction V2 for ${selected.organization.name}`}
                          onToggle={() =>
                            onToggleFeature(
                              selected,
                              'jurisdictionV2Enabled',
                              !selected.organization?.jurisdictionV2Enabled
                            )
                          }
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Footer */}
              <div className="px-6 py-4 bg-white/45 border-t border-[#FED7AA]/50 flex flex-wrap items-center justify-between gap-3">
                {selected.status === 'SUSPENDED' ? (
                  <button
                    type="button"
                    onClick={() => onRequestStatusChange(selected, 'APPROVED')}
                    className="btn-glass-emerald inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Reactivate Account
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSelf}
                    onClick={() => {
                      if (isSelf) {
                        toast.error('Self-protection blocks suspending your own account.');
                        return;
                      }
                      onRequestStatusChange(selected, 'SUSPENDED');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FEF2F2] hover:bg-[#DC2626] text-[#DC2626] hover:text-white border border-[#FECACA] text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Suspend Account
                  </button>
                )}

                <div className="flex items-center gap-2 flex-wrap">
                  {onOpenCreateCoupon && (
                    <button
                      type="button"
                      onClick={onOpenCreateCoupon}
                      className="btn-liquid-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <Ticket className="w-3.5 h-3.5 text-[#EA580C]" />
                      Issue Demo Coupon
                    </button>
                  )}
                  {onImpersonateAgency && !isSelf && selected.role !== 'SUPER_ADMIN' && Boolean(selected.organization?.id) && (
                    <button
                      type="button"
                      disabled={impersonatingUserId !== null}
                      onClick={() => onImpersonateAgency(selected)}
                      className="btn-flame inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {impersonatingUserId === selected.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LogIn className="w-3.5 h-3.5" />
                      )}
                      <span>Login as Agency</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onInspectFullProfile(selected.id)}
                    className="btn-liquid-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Manage Plan &amp; Limits
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
