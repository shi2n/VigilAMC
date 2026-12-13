'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { CheckCircle2, ShieldCheck, FileCheck2, Building2, Mail, Phone, Clock } from 'lucide-react';
import { toast } from 'sonner';
import {
  AdminUserRow,
  SuperAdminIdentity,
  formatAdminDateTime,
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
}: ApprovalsSplitViewProps) {
  const [queueFilter, setQueueFilter] = useState<'PENDING' | 'APPROVED' | 'SUSPENDED'>('PENDING');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reviewerNote, setReviewerNote] = useState('');

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let suspended = 0;
    for (const u of users) {
      if (u.status === 'PENDING') pending += 1;
      else if (u.status === 'SUSPENDED') suspended += 1;
      else approved += 1;
    }
    return { pending, approved, suspended };
  }, [users]);

  const filteredQueue = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (u.status !== queueFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.email} ${u.phone || ''} ${u.organization?.name || ''} ${u.organization?.licenseNumber || ''} ${u.organization?.gstin || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, queueFilter, globalSearch]);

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

  return (
    <div className="flex flex-col gap-6">
      {/* Page Title & Queue Filter Row */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">
            Agency &amp; User Approvals
          </h1>
          <p className="text-sm text-[#52525B]">
            Verify agency registrations, licenses, and GSTIN details before unlocking workspace access.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setQueueFilter('PENDING')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              queueFilter === 'PENDING'
                ? 'bg-[#C84B11] text-white'
                : 'bg-white border border-[#E4DDD4] text-[#52525B] hover:bg-[#FAF7F2]'
            }`}
          >
            Pending ({counts.pending})
          </button>
          <button
            type="button"
            onClick={() => setQueueFilter('APPROVED')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              queueFilter === 'APPROVED'
                ? 'bg-[#C84B11] text-white'
                : 'bg-white border border-[#E4DDD4] text-[#52525B] hover:bg-[#FAF7F2]'
            }`}
          >
            Approved ({counts.approved})
          </button>
          <button
            type="button"
            onClick={() => setQueueFilter('SUSPENDED')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              queueFilter === 'SUSPENDED'
                ? 'bg-[#C84B11] text-white'
                : 'bg-white border border-[#E4DDD4] text-[#52525B] hover:bg-[#FAF7F2]'
            }`}
          >
            Suspended ({counts.suspended})
          </button>
        </div>
      </section>

      {/* Split-Pane Verification Workspace */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Queue List */}
        <div className="xl:col-span-5 bg-white border border-[#E4DDD4] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4DDD4] flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#18181B]">Verification Queue</h2>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                queueFilter === 'PENDING'
                  ? 'bg-[#FEF3C7] text-[#78350F]'
                  : queueFilter === 'APPROVED'
                  ? 'bg-[#DCFCE7] text-[#14532D]'
                  : 'bg-[#FFDAD6] text-[#93000A]'
              }`}
            >
              {filteredQueue.length}{' '}
              {queueFilter === 'PENDING'
                ? 'Pending'
                : queueFilter === 'APPROVED'
                ? 'Approved'
                : 'Suspended'}
            </span>
          </div>

          <div className="divide-y divide-[#E4DDD4] max-h-[680px] overflow-y-auto">
            {loading && users.length === 0 ? (
              <div className="p-6 space-y-3 animate-pulse">
                <div className="h-16 rounded-lg bg-[#FAF7F2]" />
                <div className="h-16 rounded-lg bg-[#FAF7F2]" />
              </div>
            ) : filteredQueue.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-[#18181B]">
                  {queueFilter === 'PENDING'
                    ? 'No pending approvals'
                    : `No ${queueFilter.toLowerCase()} accounts`}
                </p>
                <p className="text-xs text-[#52525B]">
                  {queueFilter === 'PENDING'
                    ? 'New agency signups will appear here automatically for review.'
                    : 'Try switching the status filter or clearing the search query.'}
                </p>
              </div>
            ) : (
              filteredQueue.map((u) => {
                const isSelected = u.id === selected?.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(u.id);
                      setReviewerNote('');
                    }}
                    className={`w-full text-left p-4 flex flex-col gap-1.5 transition-colors ${
                      isSelected
                        ? 'bg-[#FAF7F2] border-l-4 border-[#C84B11]'
                        : 'hover:bg-[#FAF7F2]/70 border-l-4 border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-sm font-semibold text-[#18181B] truncate">
                        {u.organization?.name || u.fullName || u.email}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                          u.status === 'PENDING'
                            ? 'bg-[#FEF3C7] text-[#78350F]'
                            : u.status === 'APPROVED'
                            ? 'bg-[#DCFCE7] text-[#14532D]'
                            : 'bg-[#FFDAD6] text-[#93000A]'
                        }`}
                      >
                        {u.status === 'PENDING'
                          ? 'Pending'
                          : u.status === 'APPROVED'
                          ? 'Approved'
                          : 'Suspended'}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-[#52525B] truncate">
                      {u.organization?.licenseNumber || u.email}
                      {u.organization?.city ? ` · ${u.organization.city}` : ''}
                    </span>
                    <span className="text-xs text-[#71717A] tabular-nums">
                      {u.fullName || u.email.split('@')[0]} · {u.subscription.planName} ·{' '}
                      {formatAdminDateTime(u.createdAt)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right 7 Cols: Verification Dossier */}
        <div className="xl:col-span-7 bg-white border border-[#E4DDD4] rounded-xl overflow-hidden flex flex-col">
          {!selected ? (
            <div className="p-12 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-[#C84B11] mx-auto" />
              <p className="text-sm font-semibold text-[#18181B]">
                Select an agency or user from the queue
              </p>
              <p className="text-xs text-[#52525B]">
                Inspect registration details, statutory credentials, and provisioning toggles here.
              </p>
            </div>
          ) : (
            <>
              {/* Dossier Header */}
              <div className="px-6 py-5 border-b border-[#E4DDD4] flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold text-[#18181B]">
                      {selected.organization?.name || selected.fullName || selected.email}
                    </h2>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        selected.status === 'PENDING'
                          ? 'bg-[#FEF3C7] text-[#78350F]'
                          : selected.status === 'APPROVED'
                          ? 'bg-[#DCFCE7] text-[#14532D]'
                          : 'bg-[#FFDAD6] text-[#93000A]'
                      }`}
                    >
                      {selected.status === 'PENDING'
                        ? 'Pending Approval'
                        : selected.status === 'APPROVED'
                        ? 'Approved'
                        : 'Suspended'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#52525B]">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-[#71717A]" />
                      {selected.email}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-[#71717A]" />
                      {selected.phone || 'No phone provided'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-0.5 text-right">
                  <span className="text-sm font-semibold text-[#18181B]">
                    {selected.subscription.planName} ({selected.subscription.status})
                  </span>
                  <span className="text-xs text-[#52525B]">
                    {[selected.organization?.city, selected.organization?.state]
                      .filter(Boolean)
                      .join(', ') || 'Location not specified'}
                  </span>
                </div>
              </div>

              {/* Dossier Body */}
              <div className="p-6 flex flex-col gap-6">
                {/* Statutory Credentials Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-3.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4] flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                      Fire License No.
                    </span>
                    <span className="font-mono text-xs font-medium text-[#18181B] break-all">
                      {selected.organization?.licenseNumber || 'Not submitted'}
                    </span>
                    <span className="text-[11px] text-[#52525B]">
                      Role: {selected.role}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4] flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                      GSTIN
                    </span>
                    <span className="font-mono text-xs font-medium text-[#18181B] break-all">
                      {selected.organization?.gstin || 'Not submitted'}
                    </span>
                    <span className="text-[11px] text-[#52525B]">
                      Signed up {formatAdminDateTime(selected.createdAt)}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4] flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                      Workspace Fleet
                    </span>
                    <span className="font-mono text-xs font-medium text-[#18181B] tabular-nums">
                      {selected.organization?.counts?.buildings ?? 0} Bldgs ·{' '}
                      {selected.organization?.counts?.equipments ?? 0} Assets
                    </span>
                    <span className="text-[11px] text-[#52525B] tabular-nums">
                      {selected.organization?.counts?.users ?? 1} users ·{' '}
                      {selected.organization?.counts?.inspections ?? 0} inspections
                    </span>
                  </div>
                </div>

                {/* Registration Summary Card */}
                <div className="border border-[#E4DDD4] rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#FAF7F2] border-b border-[#E4DDD4] flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#18181B]">
                      <FileCheck2 className="w-4 h-4 text-[#C84B11]" />
                      Agency Registration Record
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectFullProfile(selected.id)}
                      className="text-xs font-semibold text-[#C84B11] hover:underline"
                    >
                      Open Full Profile &amp; Billing
                    </button>
                  </div>
                  <div className="p-4 bg-[#F7F0E8]/60">
                    <div className="bg-white border border-[#E4DDD4] rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A] block">
                          Primary Contact
                        </span>
                        <span className="font-semibold text-[#18181B]">
                          {selected.fullName || 'Not provided'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A] block">
                          Organization Entity
                        </span>
                        <span className="font-semibold text-[#18181B] inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-[#C84B11]" />
                          {selected.organization?.name || 'None'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A] block">
                          Last Login
                        </span>
                        <span className="text-[#52525B] inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {formatAdminDateTime(selected.lastLoginAt, 'Never logged in')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A] block">
                          Audit Record Status
                        </span>
                        <span className="text-[#15803D] font-semibold">
                          Verified Email Session
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Provisioning Feature Flags (Live Organization Toggles) */}
                {selected.organization && (
                  <div className="flex flex-col gap-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                      Provisioning Capabilities
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-[#E4DDD4] bg-white">
                        <div>
                          <p className="text-sm font-semibold text-[#18181B]">
                            Client Portal Access
                          </p>
                          <p className="text-xs text-[#52525B]">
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

                      <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-[#E4DDD4] bg-white">
                        <div>
                          <p className="text-sm font-semibold text-[#18181B]">
                            Public Asset Verification
                          </p>
                          <p className="text-xs text-[#52525B]">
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

                      <div className="flex items-center justify-between pt-3 border-t border-black/5">
                        <div>
                          <p className="text-sm font-semibold text-[#18181B]">
                            7-State Jurisdiction Engine (V2)
                          </p>
                          <p className="text-xs text-[#52525B]">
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

                {/* Internal Verification Note */}
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="stitch-reviewer-note"
                    className="text-xs font-semibold text-[#18181B]"
                  >
                    Internal Verification Note
                  </label>
                  <input
                    id="stitch-reviewer-note"
                    type="text"
                    value={reviewerNote}
                    onChange={(e) => setReviewerNote(e.target.value)}
                    placeholder="Optional note for audit log (e.g., Fire license verified)"
                    className="px-3 py-2 rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
                  />
                </div>
              </div>

              {/* Decision Footer */}
              <div className="px-6 py-4 bg-[#FAF7F2] border-t border-[#E4DDD4] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={isSelf || selected.status === 'SUSPENDED'}
                  onClick={() => {
                    if (isSelf) {
                      toast.error('Self-protection blocks suspending your own account.');
                      return;
                    }
                    onRequestStatusChange(selected, 'SUSPENDED');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#BA1A1A] text-white text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Reject / Suspend
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectFullProfile(selected.id)}
                    className="px-4 py-2 rounded-lg bg-white border border-[#E4DDD4] hover:bg-[#F7F0E8] text-[#18181B] text-xs font-semibold transition-colors"
                  >
                    Manage Plan &amp; Role
                  </button>
                  {selected.status !== 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() => onRequestStatusChange(selected, 'APPROVED')}
                      className="px-4 py-2 rounded-lg bg-[#C84B11] hover:bg-[#9F390A] text-white text-xs font-semibold transition-colors"
                    >
                      Approve &amp; Unlock Workspace
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
