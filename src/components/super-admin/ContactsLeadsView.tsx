'use client';

import React, { useState, useMemo } from 'react';
import {
  MessageSquare,
  Mail,
  Phone,
  Building2,
  MapPin,
  Clock,
  Globe,
  Download,
  Trash2,
  Eye,
  X,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ContactEnquiryRow,
  InvestorLeadRow,
  NewsletterRow,
  downloadTextFile,
  formatAdminDateTime,
  formatRelativeTime,
} from './types';
import { todayCalendarDateString } from '@/lib/dates';
import { ConfirmActionDialog } from './ConfirmActionDialog';

interface ContactsLeadsViewProps {
  enquiries: ContactEnquiryRow[];
  investors: InvestorLeadRow[];
  subscribers: NewsletterRow[];
  loading: boolean;
  error: string | null;
  globalSearch: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
}

type SubTab = 'ENQUIRIES' | 'NEWSLETTER' | 'INVESTORS';

export function ContactsLeadsView({
  enquiries,
  investors,
  subscribers,
  loading,
  error,
  globalSearch,
  getAuthHeaders,
  onRefresh,
}: ContactsLeadsViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('ENQUIRIES');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'NEW' | 'CONTACTED' | 'CONVERTED' | 'ARCHIVED'>('ALL');
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [viewedLead, setViewedLead] = useState<ContactEnquiryRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContactEnquiryRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const counts = useMemo(() => {
    let newCount = 0;
    let contacted = 0;
    let converted = 0;
    for (const e of enquiries) {
      if (e.status === 'NEW') newCount += 1;
      else if (e.status === 'CONTACTED') contacted += 1;
      else if (e.status === 'CONVERTED') converted += 1;
    }
    return {
      total: enquiries.length,
      newCount,
      contacted,
      converted,
    };
  }, [enquiries]);

  const filteredEnquiries = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return enquiries.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (q) {
        const hay = `${e.name || ''} ${e.email} ${e.phone || ''} ${e.company || ''} ${e.city || ''} ${e.source || ''} ${e.type} ${e.message || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enquiries, statusFilter, globalSearch]);

  const filteredSubscribers = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return subscribers;
    return subscribers.filter(
      (s) =>
        s.email.toLowerCase().includes(q) || s.source.toLowerCase().includes(q)
    );
  }, [subscribers, globalSearch]);

  const filteredInvestors = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return investors;
    return investors.filter((inv) =>
      `${inv.fullName} ${inv.email} ${inv.organization || ''} ${inv.city || ''} ${inv.investorType}`
        .toLowerCase()
        .includes(q)
    );
  }, [investors, globalSearch]);

  const handleStatusChange = async (
    enquiry: ContactEnquiryRow,
    nextStatus: 'NEW' | 'CONTACTED' | 'CONVERTED' | 'ARCHIVED'
  ) => {
    if (enquiry.status === nextStatus) return;
    setStatusBusyId(enquiry.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/contacts/${encodeURIComponent(enquiry.id)}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update contact status.');
      }
      toast.success(`Updated status to ${nextStatus}.`);
      if (viewedLead?.id === enquiry.id) {
        setViewedLead({ ...viewedLead, status: nextStatus });
      }
      await onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update status.');
      await onRefresh();
    } finally {
      setStatusBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/contacts/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to delete contact.');
      }
      toast.success('Contact submission deleted.');
      if (viewedLead?.id === deleteTarget.id) setViewedLead(null);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err: any) {
      const msg = err?.message || 'Could not delete contact.';
      setDeleteError(msg);
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const header = 'CreatedAt,Type,Source,Name,Company,Email,Phone,City,FacilityType,Assets,Status,Message\n';
    const rows = filteredEnquiries
      .map(
        (e) =>
          `"${e.createdAt}","${e.type}","${(e.source || '').replace(/"/g, '""')}","${(e.name || '').replace(
            /"/g,
            '""'
          )}","${(e.company || '').replace(/"/g, '""')}","${e.email}","${e.phone || ''}","${(
            e.city || ''
          ).replace(/"/g, '""')}","${e.facilityType || ''}","${e.assetCount || ''}","${
            e.status
          }","${(e.message || '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`
      )
      .join('\n');
    downloadTextFile(
      `vigilamc-contacts-${todayCalendarDateString()}.csv`,
      header + rows,
      'text/csv;charset=utf-8'
    );
    toast.success(`Exported ${filteredEnquiries.length} contact submissions (CSV).`);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page Title Row */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">
            Contacts &amp; Inbound Leads
          </h1>
          <p className="text-sm text-[#52525B]">
            Every contact form, demo walkthrough request, newsletter signup, and investor inquiry with exact timestamp and submission source.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-[#E4DDD4] hover:bg-[#FAF7F2] text-xs font-semibold text-[#18181B] transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Export Contacts CSV
        </button>
      </section>

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <article className="bg-white border border-[#E4DDD4] rounded-xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#52525B]">Contact &amp; Demo Requests</h2>
            <MessageSquare className="w-5 h-5 text-[#71717A]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">{counts.total}</p>
            <span className="text-xs font-semibold text-[#B45309] tabular-nums">
              {counts.newCount} new
            </span>
          </div>
          <p className="text-xs text-[#52525B] tabular-nums">
            {counts.contacted} contacted · {counts.converted} converted
          </p>
        </article>

        <article className="bg-white border border-[#E4DDD4] rounded-xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#52525B]">Newsletter Subscribers</h2>
            <Mail className="w-5 h-5 text-[#71717A]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">
              {subscribers.length}
            </p>
            <span className="text-xs font-semibold text-[#15803D]">Opted In</span>
          </div>
          <p className="text-xs text-[#52525B]">Website footer &amp; blog capture forms</p>
        </article>

        <article className="bg-white border border-[#E4DDD4] rounded-xl p-5 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#52525B]">Investor Inquiries</h2>
            <Sparkles className="w-5 h-5 text-[#71717A]" />
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">
              {investors.length}
            </p>
            <span className="text-xs font-medium text-[#52525B]">Private</span>
          </div>
          <p className="text-xs text-[#52525B]">Direct founder &amp; partner submissions</p>
        </article>
      </section>

      {error && (
        <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/20 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#93000A]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-lg bg-white text-xs font-semibold text-[#93000A]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Sub-Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab('ENQUIRIES')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'ENQUIRIES'
                ? 'bg-[#C84B11] text-white'
                : 'bg-white border border-[#E4DDD4] text-[#52525B] hover:bg-[#FAF7F2]'
            }`}
          >
            Contact &amp; Demo Forms ({enquiries.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('NEWSLETTER')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'NEWSLETTER'
                ? 'bg-[#C84B11] text-white'
                : 'bg-white border border-[#E4DDD4] text-[#52525B] hover:bg-[#FAF7F2]'
            }`}
          >
            Newsletter Signups ({subscribers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('INVESTORS')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'INVESTORS'
                ? 'bg-[#C84B11] text-white'
                : 'bg-white border border-[#E4DDD4] text-[#52525B] hover:bg-[#FAF7F2]'
            }`}
          >
            Investor Inquiries ({investors.length})
          </button>
        </div>

        {subTab === 'ENQUIRIES' && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['ALL', 'NEW', 'CONTACTED', 'CONVERTED', 'ARCHIVED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  statusFilter === st
                    ? 'bg-[#18181B] text-white'
                    : 'bg-white border border-[#E4DDD4] text-[#52525B] hover:bg-[#FAF7F2]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TABLE 1: CONTACT & DEMO ENQUIRIES */}
      {subTab === 'ENQUIRIES' && (
        <section className="bg-white border border-[#E4DDD4] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#FAF7F2] border-b border-[#E4DDD4]">
                <tr className="text-xs font-semibold text-[#52525B]">
                  <th className="px-4 py-3">Person &amp; Contact</th>
                  <th className="px-4 py-3">How Submitted (Channel &amp; Type)</th>
                  <th className="px-4 py-3">When Created</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DDD4] text-sm">
                {loading && enquiries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#71717A]">
                      Loading contact submissions...
                    </td>
                  </tr>
                ) : filteredEnquiries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#71717A]">
                      No contact submissions match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredEnquiries.map((e) => (
                    <tr key={e.id} className="hover:bg-[#FAF7F2] transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col gap-0.5 max-w-[260px]">
                          <span className="font-semibold text-[#18181B] truncate">
                            {e.name || 'Unnamed Visitor'}
                          </span>
                          <span className="text-xs text-[#52525B] truncate">{e.email}</span>
                          <span className="text-[11px] text-[#71717A] truncate">
                            {[e.phone, e.company, e.city].filter(Boolean).join(' · ') || 'No extra details'}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#F7F0E8] text-[#18181B] font-mono text-[11px] font-semibold">
                              {e.type}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#18181B]">
                              <Globe className="w-3.5 h-3.5 text-[#C84B11]" />
                              {e.source || 'Website Lead Form'}
                            </span>
                          </div>
                          {(e.facilityType || e.assetCount || e.preferredDate) && (
                            <span className="text-[11px] text-[#52525B]">
                              {[
                                e.facilityType,
                                e.assetCount ? `${e.assetCount} assets` : null,
                                e.preferredDate
                                  ? `Slot: ${e.preferredDate} ${e.preferredTime || ''}`.trim()
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-xs font-medium text-[#18181B] tabular-nums">
                          {formatAdminDateTime(e.createdAt)}
                        </div>
                        <div className="text-[11px] text-[#71717A]">
                          {formatRelativeTime(e.createdAt)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <select
                            value={e.status}
                            disabled={statusBusyId === e.id}
                            aria-label={`Update status for ${e.email}`}
                            onChange={(ev) => handleStatusChange(e, ev.target.value as any)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold focus:outline-none focus:border-[#C84B11] ${
                              e.status === 'NEW'
                                ? 'bg-[#FEF3C7] border-[#B45309]/30 text-[#78350F]'
                                : e.status === 'CONVERTED'
                                ? 'bg-[#DCFCE7] border-[#15803D]/30 text-[#14532D]'
                                : 'bg-white border-[#E4DDD4] text-[#18181B]'
                            }`}
                          >
                            <option value="NEW">NEW</option>
                            <option value="CONTACTED">CONTACTED</option>
                            <option value="CONVERTED">CONVERTED</option>
                            <option value="ARCHIVED">ARCHIVED</option>
                          </select>
                          {statusBusyId === e.id && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C84B11]" />
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewedLead(e)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4DDD4] text-xs font-semibold text-[#18181B] hover:bg-[#F7F0E8]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(e);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4DDD4] text-xs font-semibold text-[#BA1A1A] hover:bg-[#FFDAD6]"
                            aria-label={`Delete enquiry from ${e.email}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TABLE 2: NEWSLETTER SIGNUPS */}
      {subTab === 'NEWSLETTER' && (
        <section className="bg-white border border-[#E4DDD4] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#FAF7F2] border-b border-[#E4DDD4]">
                <tr className="text-xs font-semibold text-[#52525B]">
                  <th className="px-4 py-3">Subscriber Email</th>
                  <th className="px-4 py-3">How Subscribed (Source)</th>
                  <th className="px-4 py-3">When Subscribed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DDD4] text-sm">
                {filteredSubscribers.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-10 text-center text-xs text-[#71717A]">
                      No newsletter subscribers found.
                    </td>
                  </tr>
                ) : (
                  filteredSubscribers.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAF7F2]">
                      <td className="px-4 py-3.5 font-medium text-[#18181B]">{s.email}</td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F7F0E8] font-mono text-xs text-[#18181B]">
                          <Globe className="w-3 h-3 text-[#C84B11]" />
                          {s.source || 'footer'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#52525B] tabular-nums">
                        {formatAdminDateTime(s.createdAt)} ({formatRelativeTime(s.createdAt)})
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TABLE 3: INVESTOR INQUIRIES */}
      {subTab === 'INVESTORS' && (
        <section className="bg-white border border-[#E4DDD4] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#FAF7F2] border-b border-[#E4DDD4]">
                <tr className="text-xs font-semibold text-[#52525B]">
                  <th className="px-4 py-3">Investor</th>
                  <th className="px-4 py-3">Type &amp; Range</th>
                  <th className="px-4 py-3">When Submitted</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DDD4] text-sm">
                {filteredInvestors.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-xs text-[#71717A]">
                      No investor inquiries received yet.
                    </td>
                  </tr>
                ) : (
                  filteredInvestors.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[#FAF7F2]">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-[#18181B]">{inv.fullName}</div>
                        <div className="text-xs text-[#52525B]">
                          {inv.email} {inv.organization ? `· ${inv.organization}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#18181B]">
                        <div className="font-semibold">{inv.investorType}</div>
                        <div className="text-[#52525B]">{inv.investmentRange || 'Unspecified'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#52525B] tabular-nums">
                        {formatAdminDateTime(inv.createdAt)} ({formatRelativeTime(inv.createdAt)})
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="px-2 py-0.5 rounded-full bg-[#F7F0E8] text-xs font-semibold text-[#18181B]">
                          {inv.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* View Full Contact Message Modal */}
      {viewedLead && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18181B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Contact Submission Details"
        >
          <div className="w-full max-w-lg rounded-xl bg-white border border-[#E4DDD4] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#E4DDD4] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#18181B]">
                  {viewedLead.name || 'Website Contact Lead'}
                </h3>
                <p className="text-xs text-[#52525B]">
                  Submitted {formatAdminDateTime(viewedLead.createdAt)} ({formatRelativeTime(viewedLead.createdAt)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewedLead(null)}
                className="p-1.5 rounded-lg text-[#52525B] hover:bg-white hover:text-[#18181B]"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4]">
                  <span className="text-[10px] font-semibold uppercase text-[#71717A] block">
                    How Submitted
                  </span>
                  <span className="font-semibold text-[#18181B] flex items-center gap-1 mt-0.5">
                    <Globe className="w-3.5 h-3.5 text-[#C84B11]" />
                    {viewedLead.source || 'Website Lead Form'} ({viewedLead.type})
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4]">
                  <span className="text-[10px] font-semibold uppercase text-[#71717A] block">
                    When Created
                  </span>
                  <span className="font-semibold text-[#18181B] flex items-center gap-1 mt-0.5">
                    <Clock className="w-3.5 h-3.5 text-[#C84B11]" />
                    {formatAdminDateTime(viewedLead.createdAt)}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4]">
                  <span className="text-[10px] font-semibold uppercase text-[#71717A] block">
                    Email
                  </span>
                  <span className="font-semibold text-[#18181B] flex items-center gap-1 mt-0.5 break-all">
                    <Mail className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                    {viewedLead.email}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4]">
                  <span className="text-[10px] font-semibold uppercase text-[#71717A] block">
                    Phone
                  </span>
                  <span className="font-semibold text-[#18181B] flex items-center gap-1 mt-0.5">
                    <Phone className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                    {viewedLead.phone || 'Not provided'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4]">
                  <span className="text-[10px] font-semibold uppercase text-[#71717A] block">
                    Company / Agency
                  </span>
                  <span className="font-semibold text-[#18181B] flex items-center gap-1 mt-0.5">
                    <Building2 className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                    {viewedLead.company || 'Not provided'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4]">
                  <span className="text-[10px] font-semibold uppercase text-[#71717A] block">
                    Location
                  </span>
                  <span className="font-semibold text-[#18181B] flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                    {viewedLead.city || 'Not provided'}
                  </span>
                </div>
              </div>

              {viewedLead.message && (
                <div className="p-4 rounded-lg bg-[#FAF7F2] border border-[#E4DDD4] space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-[#71717A] block">
                    Message / Notes
                  </span>
                  <p className="text-sm text-[#18181B] whitespace-pre-wrap leading-relaxed">
                    {viewedLead.message}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E4DDD4]">
                <div className="flex items-center gap-2">
                  {viewedLead.email.includes('@') && (
                    <a
                      href={`mailto:${viewedLead.email}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C84B11] hover:bg-[#9F390A] text-white font-semibold"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Reply via Email
                    </a>
                  )}
                  {viewedLead.phone && (
                    <a
                      href={`tel:${viewedLead.phone}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E4DDD4] hover:bg-[#FAF7F2] text-[#18181B] font-semibold"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Call
                    </a>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setViewedLead(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-white border border-[#E4DDD4] text-[#18181B] font-semibold hover:bg-[#FAF7F2]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionDialog
        open={Boolean(deleteTarget)}
        title={`Delete contact from ${deleteTarget?.name || deleteTarget?.email || ''}?`}
        description="This permanently removes this contact submission from PostgreSQL and records the deletion in the audit log."
        confirmLabel="Delete Contact"
        variant="danger"
        loading={deleting}
        errorMessage={deleteError}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
