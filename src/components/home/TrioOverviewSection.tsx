'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Smartphone, LayoutDashboard, Building2 } from 'lucide-react';
import { AppleReveal } from './AppleReveal';
import { LightBrowserFrame, LightPhoneFrame } from './DeviceFrames';
import { TechnicianAppMockup } from './mockups/TechnicianAppMockup';
import { AdminDashboardMockup } from './mockups/AdminDashboardMockup';
import { ClientPortalMockup } from './mockups/ClientPortalMockup';

export function TrioOverviewSection() {
  return (
    <section
      id="products"
      aria-labelledby="trio-heading"
      className="py-16 sm:py-24 lg:py-28 bg-white border-t border-[#E7E5E4]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <AppleReveal className="text-center max-w-[700px] mx-auto mb-12 sm:mb-16">
          <p className="text-xs sm:text-[13px] font-bold uppercase tracking-[0.12em] text-[#C2410C] mb-3">
            The complete suite
          </p>
          <h2
            id="trio-heading"
            className="font-sans font-bold text-[32px] sm:text-[42px] lg:text-[48px] leading-[1.1] tracking-[-0.03em] text-[#1C1917]"
          >
            One record for the field, the office, and the building.
          </h2>
          <p className="mt-4 text-[17px] sm:text-[18px] text-[#44403C] max-w-[580px] mx-auto leading-relaxed">
            Your field technicians, office coordinators, and building clients all work from the same live compliance record.
          </p>
          <div className="mt-4">
            <Link
              href="/products"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#C2410C] hover:text-[#9A3412] underline underline-offset-4"
            >
              <span>Explore all products</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </AppleReveal>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-7">
          {/* Card 1: Technician App */}
          <AppleReveal delayMs={0}>
            <a
              href="#technician-app"
              data-testid="trio-card-technician"
              className="group h-full rounded-3xl bg-[#FFF8F2] border border-[#FED7AA]/80 p-6 sm:p-7 flex flex-col hover:-translate-y-0.5 hover:border-[#EA580C]/50 shadow-[0_16px_40px_-24px_rgba(28,25,23,0.14)] transition-all duration-200"
            >
              <div>
                <div className="mb-6 flex items-center justify-center bg-white rounded-2xl p-4 border border-[#FED7AA]/60 lg:h-[325px]">
                  <div className="w-[138px]">
                    <LightPhoneFrame>
                      <TechnicianAppMockup variant="compact" />
                    </LightPhoneFrame>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C2410C] mb-2">
                  <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>01 · Field Team</span>
                </div>
                <h3 className="font-sans font-bold text-2xl text-[#1C1917] tracking-tight">
                  Technician App
                </h3>
                <p className="mt-2 text-[15px] text-[#44403C] leading-relaxed">
                  A basement with no signal still gets a finished checklist and a GPS photo.
                </p>

                <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[#C2410C] group-hover:translate-x-1 transition-transform">
                  <span>See the Technician App</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </div>

                <ul className="mt-5 pt-4 border-t border-[#FED7AA]/60 space-y-2 text-[14px] text-[#1C1917]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Works offline with auto-sync outbox</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>GPS-stamped camera photo proof</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>10 Indian languages + voice remarks</span>
                  </li>
                </ul>
              </div>
            </a>
          </AppleReveal>

          {/* Card 2: Admin Dashboard */}
          <AppleReveal delayMs={70}>
            <a
              href="#admin-dashboard"
              data-testid="trio-card-dashboard"
              className="group h-full rounded-3xl bg-[#FFF8F2] border border-[#FED7AA]/80 p-6 sm:p-7 flex flex-col hover:-translate-y-0.5 hover:border-[#EA580C]/50 shadow-[0_16px_40px_-24px_rgba(28,25,23,0.14)] transition-all duration-200"
            >
              <div>
                <div className="mb-6 bg-white rounded-2xl p-3.5 border border-[#FED7AA]/60 flex items-center justify-center min-h-[270px] lg:h-[325px]">
                  <LightBrowserFrame url="vigilamc.com/dashboard · Overview" className="w-full">
                    <AdminDashboardMockup variant="compact" />
                  </LightBrowserFrame>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C2410C] mb-2">
                  <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>02 · Office Desk</span>
                </div>
                <h3 className="font-sans font-bold text-2xl text-[#1C1917] tracking-tight">
                  Admin Dashboard
                </h3>
                <p className="mt-2 text-[15px] text-[#44403C] leading-relaxed">
                  Overdue units, open repairs, and who is on site, on one desk.
                </p>

                <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[#C2410C] group-hover:translate-x-1 transition-transform">
                  <span>See the Admin Dashboard</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </div>

                <ul className="mt-5 pt-4 border-t border-[#FED7AA]/60 space-y-2 text-[14px] text-[#1C1917]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Auto AMC cycles &amp; Run scheduling now</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Excel bulk import for whole registers</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Inspection reports on your agency letterhead</span>
                  </li>
                </ul>
              </div>
            </a>
          </AppleReveal>

          {/* Card 3: Client Portal */}
          <AppleReveal delayMs={140}>
            <a
              href="#client-portal"
              data-testid="trio-card-portal"
              className="group h-full rounded-3xl bg-[#FFF8F2] border border-[#FED7AA]/80 p-6 sm:p-7 flex flex-col hover:-translate-y-0.5 hover:border-[#EA580C]/50 shadow-[0_16px_40px_-24px_rgba(28,25,23,0.14)] transition-all duration-200"
            >
              <div>
                <div className="mb-6 bg-white rounded-2xl p-3.5 border border-[#FED7AA]/60 flex items-center justify-center min-h-[270px] lg:h-[325px]">
                  <LightBrowserFrame url="vigilamc.com/portal · Client Insights" className="w-full">
                    <ClientPortalMockup variant="compact" />
                  </LightBrowserFrame>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C2410C] mb-2">
                  <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>03 · Building Clients</span>
                </div>
                <h3 className="font-sans font-bold text-2xl text-[#1C1917] tracking-tight">
                  Client Portal
                </h3>
                <p className="mt-2 text-[15px] text-[#44403C] leading-relaxed">
                  The facility head downloads the report from their login, and the receipt is timestamped.{' '}
                  <span className="font-semibold text-[#C2410C]">Included on Pro and Advanced.</span>
                </p>

                <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[#C2410C] group-hover:translate-x-1 transition-transform">
                  <span>See the Client Portal</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </div>

                <ul className="mt-5 pt-4 border-t border-[#FED7AA]/60 space-y-2 text-[14px] text-[#1C1917]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Live building compliance status</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Verified Form B delivery receipts</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>White-labelled under your agency</span>
                  </li>
                </ul>
              </div>
            </a>
          </AppleReveal>
        </div>
      </div>
    </section>
  );
}

export default TrioOverviewSection;
