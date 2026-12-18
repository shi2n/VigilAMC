'use client';

import React from 'react';
import Link from 'next/link';
import { Building2, CheckCircle2, ArrowRight } from 'lucide-react';
import { AppleReveal } from './AppleReveal';
import { LightBrowserFrame } from './DeviceFrames';
import { ClientPortalMockup } from './mockups/ClientPortalMockup';

export function ClientPortalSection({ showDemoCta = false }: { showDemoCta?: boolean }) {
  return (
    <section
      id="client-portal"
      aria-labelledby="client-portal-heading"
      className="py-20 sm:py-28 bg-[#FFF8F2] border-t border-[#FED7AA]/70"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Copy */}
          <AppleReveal className="lg:col-span-5 space-y-5">
            <div className="lg-pill inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#FED7AA] text-xs font-bold text-[#C2410C]">
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Client Portal · Pro &amp; Advanced</span>
            </div>

            <h2
              id="client-portal-heading"
              className="font-sans font-bold text-[32px] sm:text-[42px] lg:text-[44px] leading-[1.1] tracking-[-0.03em] text-[#1C1917]"
            >
              The facility head downloads the report from their login, and the receipt is timestamped.
            </h2>

            <p className="text-[17px] text-[#44403C] leading-relaxed">
              Clients log in to see live building status, verified units, and Form B delivery receipts instead of asking your office to resend PDFs on WhatsApp. Included on Pro and Advanced.
            </p>

            <ul className="space-y-3 pt-1 text-[15px] text-[#1C1917]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0 mt-1" aria-hidden="true" />
                <span>
                  Invite RWA secretaries and facility heads in seconds with a one-click secure login
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0 mt-1" aria-hidden="true" />
                <span>
                  Record timestamped client acknowledgments whenever a Form B report is delivered
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0 mt-1" aria-hidden="true" />
                <span>
                  Show your own agency name, logo, and contact details across the portal
                </span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              {showDemoCta && (
                <Link
                  href="/contact"
                  className="btn-flame min-h-[48px] px-7 py-3 rounded-2xl text-white font-bold text-[15px] inline-flex items-center justify-center gap-2 shadow-[0_12px_28px_-8px_rgba(194,65,12,0.45)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
                >
                  <span>Book a 15-min walkthrough</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              )}
              <Link
                href="/portal/login"
                className="btn-liquid-secondary min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-[15px] bg-white border border-[#C2410C]/30 hover:bg-[#FFF0E6] text-sm font-bold text-[#C2410C] transition-all duration-300"
              >
                <span>See Client Portal login</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </AppleReveal>

          {/* Right Portal Visual */}
          <AppleReveal delayMs={80} className="lg:col-span-7">
            <LightBrowserFrame url="vigilamc.com/portal · Client Compliance View">
              <ClientPortalMockup variant="full" />
            </LightBrowserFrame>
          </AppleReveal>
        </div>
      </div>
    </section>
  );
}

export default ClientPortalSection;
