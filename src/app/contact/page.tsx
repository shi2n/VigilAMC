'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Mail,
  Phone,
  MapPin,
  Clock,
  CheckCircle2,
  Building,
  User,
  ArrowRight,
  MessageCircle,
  Lock,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';
import { SITE_CONFIG } from '@/lib/siteConfig';

const WALKTHROUGH_SLOTS = [
  '10:00 AM - 10:15 AM IST',
  '11:00 AM - 11:15 AM IST',
  '12:00 PM - 12:15 PM IST',
  '02:30 PM - 02:45 PM IST',
  '04:00 PM - 04:15 PM IST',
  '05:30 PM - 05:45 PM IST',
] as const;

function formatDateDdMmYyyy(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
  const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
  const yyyy = parts.find((p) => p.type === 'year')?.value ?? '2026';
  return `${dd}/${mm}/${yyyy}`;
}

function getQuickDateOptions(): { label: string; value: string }[] {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const dayAfter = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  return [
    { label: 'Today', value: formatDateDdMmYyyy(now) },
    { label: 'Tomorrow', value: formatDateDdMmYyyy(tomorrow) },
    { label: '+2 Days', value: formatDateDdMmYyyy(dayAfter) },
  ];
}

function formatDdMmYyyyInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function isValidDdMmYyyy(val: string): boolean {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(val.trim());
  if (!match) return false;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2025 || year > 2035) {
    return false;
  }
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

export default function ContactPage() {
  const quickDates = getQuickDateOptions();

  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    company: '',
    assetCount: '300-1000',
    facilityType: 'Fire Safety AMC Agency (Multi-Site)',
    preferredDate: quickDates[1].value,
    preferredTime: WALKTHROUGH_SLOTS[1] as string,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!formData.fullName.trim()) {
      errs.fullName = 'Contact name is required';
    }
    if (!formData.phone.trim() || formData.phone.replace(/[^0-9]/g, '').length < 8) {
      errs.phone = 'Valid WhatsApp number is required';
    }
    if (!formData.company.trim()) {
      errs.company = 'Agency name is required';
    }
    if (formData.preferredDate.trim() && !isValidDdMmYyyy(formData.preferredDate)) {
      errs.preferredDate = 'Enter date as dd/mm/yyyy (e.g. 15/01/2027)';
    }
    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setServerError(null);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'CONTACT',
          name: formData.fullName.trim(),
          phone: formData.phone.trim(),
          company: formData.company.trim(),
          facilityType: formData.facilityType,
          assetCount: formData.assetCount,
          preferredDate: formData.preferredDate.trim() || null,
          preferredTime: formData.preferredTime,
          source: 'Contact 15-Min Walkthrough Form',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit your walkthrough booking. Please try again.');
      }

      // Single verified GTM conversion event (fires once on confirmed API submission)
      if (typeof window !== 'undefined') {
        const w = window as unknown as { dataLayer?: Record<string, unknown>[] };
        w.dataLayer = w.dataLayer || [];
        w.dataLayer.push({
          event: 'contact_form_submitted',
          form_name: 'walkthrough_booking',
          asset_band: formData.assetCount,
          agency_profile: formData.facilityType,
          enquiry_id: data.id || null,
        });
      }

      setIsSubmitted(true);
      toast.success('Your 15-minute walkthrough request is confirmed.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Something went wrong while booking your walkthrough. Please try again.';
      setServerError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full bg-white text-[#1C1917]">
      {/* Header Banner */}
      <section className="bg-gradient-to-b from-[#FFF8F2] to-white py-14 sm:py-18 px-4 sm:px-6 lg:px-8 border-b border-[#FED7AA]/60">
        <div className="max-w-3xl mx-auto text-center">
          <span className="inline-flex items-center gap-1.5 text-xs uppercase font-extrabold tracking-widest text-[#C2410C] bg-white px-3.5 py-1.5 rounded-full border border-[#FED7AA] shadow-xs">
            15-Minute Agency Walkthrough
          </span>
          <h1 className="text-3xl sm:text-5xl font-black text-[#1C1917] tracking-tight mt-4 text-balance">
            Bring one building&apos;s Excel register.
          </h1>
          <p className="mt-3 text-base sm:text-lg text-[#44403C] leading-relaxed max-w-2xl mx-auto">
            Fifteen minutes with the person who will import the sheet, show you an offline basement check, and print a sample inspection report on your letterhead.
          </p>
        </div>
      </section>

      {/* Primary Centered Booking Form */}
      <section className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto">
        <div
          data-testid="contact-walkthrough-card"
          className="p-6 sm:p-10 bg-white border border-[#FED7AA] shadow-[0_24px_60px_-24px_rgba(28,25,23,0.14)] rounded-3xl"
        >
          {isSubmitted ? (
            <div
              data-testid="contact-confirmation"
              className="text-center py-8 space-y-4 animate-in fade-in duration-300"
            >
              <div className="w-16 h-16 bg-[#ECFDF5] text-[#059669] rounded-full flex items-center justify-center mx-auto border border-[#A7F3D0]">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h2 className="text-2xl font-black text-[#1C1917]">
                15-Minute Walkthrough Requested
              </h2>
              <p className="text-sm text-[#44403C] max-w-md mx-auto leading-relaxed">
                Thank you, <strong>{formData.fullName}</strong>. We will message{' '}
                <strong>{formData.company}</strong> on WhatsApp at{' '}
                <strong>{formData.phone}</strong> to confirm your{' '}
                <strong>
                  {formData.preferredDate} ({formData.preferredTime})
                </strong>{' '}
                slot.
              </p>
              <div className="p-4 bg-[#FFF8F2] rounded-xl border border-[#FED7AA] text-xs text-[#44403C] max-w-md mx-auto text-left space-y-1">
                <p className="font-bold text-[#1C1917]">Before the call:</p>
                <p>
                  Keep one building&apos;s Excel register handy. We map the columns live on the call so you see your own tags and due dates.
                </p>
              </div>
              <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3">
                <Link
                  href="/sample-report"
                  className="btn-flame w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 text-white text-xs font-bold rounded-xl"
                >
                  <span>Open the sample report</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setIsSubmitted(false);
                    setFormData({
                      fullName: '',
                      phone: '',
                      company: '',
                      assetCount: '300-1000',
                      facilityType: 'Fire Safety AMC Agency (Multi-Site)',
                      preferredDate: quickDates[1].value,
                      preferredTime: WALKTHROUGH_SLOTS[1],
                    });
                  }}
                  className="w-full sm:w-auto px-5 py-2.5 text-[#C2410C] hover:text-[#9A3412] text-xs font-semibold underline underline-offset-4 cursor-pointer"
                >
                  Book another slot
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#1C1917]">
                  Book a 15-min walkthrough
                </h2>
                <p className="text-xs sm:text-sm text-[#44403C] mt-1">
                  Four quick details and a 15-minute IST slot.
                </p>
              </div>

              {/* 4 Core Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="contact-name"
                    className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
                  >
                    Contact name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#78716C] absolute left-3 top-3 pointer-events-none" />
                    <input
                      id="contact-name"
                      name="fullName"
                      type="text"
                      autoComplete="name"
                      placeholder="e.g. Ramesh Kulkarni"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className={`w-full min-h-[44px] pl-9 pr-3 py-2 text-sm rounded-xl border ${
                        errors.fullName ? 'border-[#DC2626] bg-[#FEF2F2]' : 'border-[#E7D6C7]'
                      } focus:outline-none focus:ring-2 focus:ring-[#EA580C]`}
                    />
                  </div>
                  {errors.fullName && (
                    <p className="text-xs text-[#DC2626] mt-1">{errors.fullName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="contact-whatsapp"
                    className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
                  >
                    WhatsApp *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#78716C] absolute left-3 top-3 pointer-events-none" />
                    <input
                      id="contact-whatsapp"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="+91 98200 45678"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className={`w-full min-h-[44px] pl-9 pr-3 py-2 text-sm rounded-xl border ${
                        errors.phone ? 'border-[#DC2626] bg-[#FEF2F2]' : 'border-[#E7D6C7]'
                      } focus:outline-none focus:ring-2 focus:ring-[#EA580C]`}
                    />
                  </div>
                  {errors.phone && <p className="text-xs text-[#DC2626] mt-1">{errors.phone}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="contact-agency"
                    className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
                  >
                    Agency name *
                  </label>
                  <div className="relative">
                    <Building className="w-4 h-4 text-[#78716C] absolute left-3 top-3 pointer-events-none" />
                    <input
                      id="contact-agency"
                      name="company"
                      type="text"
                      autoComplete="organization"
                      placeholder="e.g. Apex Fire Protection Services"
                      value={formData.company}
                      onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                      className={`w-full min-h-[44px] pl-9 pr-3 py-2 text-sm rounded-xl border ${
                        errors.company ? 'border-[#DC2626] bg-[#FEF2F2]' : 'border-[#E7D6C7]'
                      } focus:outline-none focus:ring-2 focus:ring-[#EA580C]`}
                    />
                  </div>
                  {errors.company && (
                    <p className="text-xs text-[#DC2626] mt-1">{errors.company}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="contact-asset-band"
                    className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
                  >
                    Estimated asset band
                  </label>
                  <select
                    id="contact-asset-band"
                    name="assetCount"
                    value={formData.assetCount}
                    onChange={(e) => setFormData({ ...formData, assetCount: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#E7D6C7] bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  >
                    <option value="under-300">Under 300 Assets (1-3 Buildings)</option>
                    <option value="300-1000">300 to 1,000 Assets (4-10 Buildings)</option>
                    <option value="1000-3000">1,000 to 3,000 Assets (10-25 Buildings)</option>
                    <option value="3000+">3,000+ Assets (25+ Buildings)</option>
                  </select>
                </div>
              </div>

              {/* Agency Profile (strictly agency buyer profiles only) */}
              <div>
                <label
                  htmlFor="contact-agency-profile"
                  className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
                >
                  Agency profile
                </label>
                <select
                  id="contact-agency-profile"
                  name="facilityType"
                  value={formData.facilityType}
                  onChange={(e) => setFormData({ ...formData, facilityType: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#E7D6C7] bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                >
                  <option value="Fire Safety AMC Agency (Multi-Site)">
                    Fire Safety AMC Agency (Multi-Site)
                  </option>
                  <option value="State Licensed Fire Agency (Form-B Signatory)">
                    State Licensed Fire Agency (Form-B Signatory)
                  </option>
                </select>
              </div>

              {/* Preferred Date (dd/mm/yyyy) + 15-Minute IST Slot */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="contact-date"
                    className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
                  >
                    Preferred date (dd/mm/yyyy)
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-[#78716C] absolute left-3 top-3 pointer-events-none" />
                    <input
                      id="contact-date"
                      name="preferredDate"
                      type="text"
                      inputMode="numeric"
                      placeholder="dd/mm/yyyy"
                      maxLength={10}
                      value={formData.preferredDate}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          preferredDate: formatDdMmYyyyInput(e.target.value),
                        })
                      }
                      className={`w-full min-h-[44px] pl-9 pr-3 py-2 text-sm font-mono rounded-xl border ${
                        errors.preferredDate ? 'border-[#DC2626] bg-[#FEF2F2]' : 'border-[#E7D6C7]'
                      } focus:outline-none focus:ring-2 focus:ring-[#EA580C]`}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {quickDates.map((qd) => (
                      <button
                        key={qd.label}
                        type="button"
                        onClick={() => setFormData({ ...formData, preferredDate: qd.value })}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                          formData.preferredDate === qd.value
                            ? 'bg-[#FFF0E6] border-[#EA580C] text-[#C2410C]'
                            : 'bg-[#FFF8F2] border-[#FED7AA] text-[#57534E] hover:text-[#1C1917]'
                        }`}
                      >
                        {qd.label}
                      </button>
                    ))}
                  </div>
                  {errors.preferredDate && (
                    <p className="text-xs text-[#DC2626] mt-1">{errors.preferredDate}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="contact-slot"
                    className="block text-xs font-bold text-[#1C1917] uppercase tracking-wider mb-1.5"
                  >
                    15-minute slot (IST)
                  </label>
                  <select
                    id="contact-slot"
                    name="preferredTime"
                    value={formData.preferredTime}
                    onChange={(e) => setFormData({ ...formData, preferredTime: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#E7D6C7] bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                  >
                    {WALKTHROUGH_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {serverError && (
                <div
                  role="alert"
                  className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl"
                >
                  {serverError}
                </div>
              )}

              <div className="pt-2 space-y-2.5">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="contact-submit-btn"
                  className="btn-flame w-full min-h-[50px] py-3.5 px-6 disabled:opacity-60 text-white font-bold text-[15px] rounded-xl shadow-[0_10px_28px_-8px_rgba(194,65,12,0.45)] flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <span>Booking your 15 minutes...</span>
                  ) : (
                    <>
                      <span>Book my 15 minutes</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
                <p
                  data-testid="contact-non-compete-note"
                  className="text-center text-xs font-medium text-[#44403C] flex items-center justify-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5 text-[#059669] shrink-0" aria-hidden="true" />
                  <span>We never contact your buildings. Your register stays in your agency.</span>
                </p>
              </div>
            </form>
          )}
        </div>

        {/* Secondary Paths & Direct Contact Details BELOW the Form */}
        <div className="mt-10 pt-8 border-t border-[#FED7AA]/70 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-[#FFF8F2] border border-[#FED7AA]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#FED7AA] flex items-center justify-center text-[#059669] shrink-0">
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#1C1917]">Prefer to message first?</h3>
                <p className="text-xs text-[#44403C] mt-0.5">
                  Send a quick WhatsApp message with your building count, or start free testing on your own.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0 pl-12 sm:pl-0">
              <a
                href={SITE_CONFIG.WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-bold text-[#047857] hover:text-[#065F46] underline underline-offset-4"
              >
                WhatsApp ({SITE_CONFIG.PHONE_DISPLAY})
              </a>
              <Link
                href="/login?mode=signup"
                className="text-xs font-bold text-[#C2410C] hover:text-[#9A3412] underline underline-offset-4"
              >
                Start free testing
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[#44403C]">
            <div className="p-4 rounded-2xl bg-white border border-[#E7E5E4] space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
                <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                Phones
              </span>
              <div>
                <a href={SITE_CONFIG.PHONE_TEL} className="font-semibold text-[#1C1917] hover:text-[#C2410C] block">
                  Helpline: {SITE_CONFIG.PHONE_DISPLAY}
                </a>
                <a href={SITE_CONFIG.SALES_PHONE_TEL} className="font-semibold text-[#1C1917] hover:text-[#C2410C] block mt-0.5">
                  Sales: {SITE_CONFIG.SALES_PHONE_DISPLAY}
                </a>
              </div>
              <p className="text-[11px] text-[#57534E] flex items-center gap-1 pt-1">
                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                Mon to Sat, 9:00 AM to 7:00 PM IST
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-[#E7E5E4] space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                Email
              </span>
              <div className="space-y-0.5">
                <a href={`mailto:${SITE_CONFIG.SALES_EMAIL}`} className="font-semibold text-[#1C1917] hover:text-[#C2410C] block break-all">
                  Sales: {SITE_CONFIG.SALES_EMAIL}
                </a>
                <a href={`mailto:${SITE_CONFIG.SUPPORT_EMAIL}`} className="font-semibold text-[#1C1917] hover:text-[#C2410C] block break-all">
                  Support: {SITE_CONFIG.SUPPORT_EMAIL}
                </a>
                <a href={`mailto:${SITE_CONFIG.FOUNDER_EMAIL}`} className="text-[#57534E] hover:text-[#C2410C] block break-all">
                  Founder: {SITE_CONFIG.FOUNDER_EMAIL}
                </a>
                <a href={`mailto:${SITE_CONFIG.COFOUNDER_EMAIL}`} className="text-[#57534E] hover:text-[#C2410C] block break-all">
                  Co-Founder: {SITE_CONFIG.COFOUNDER_EMAIL}
                </a>
                <a href={`mailto:${SITE_CONFIG.PRIMARY_GMAIL}`} className="text-[#57534E] hover:text-[#C2410C] block break-all">
                  General: {SITE_CONFIG.PRIMARY_GMAIL}
                </a>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-[#E7E5E4] space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                Office
              </span>
              <p className="font-semibold text-[#1C1917]">{SITE_CONFIG.LEGAL_NAME}</p>
              <p className="text-[#57534E]">{SITE_CONFIG.ADDRESS_DISPLAY}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
