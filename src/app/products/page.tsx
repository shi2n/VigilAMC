import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Flame, Smartphone, Monitor, Building2 } from 'lucide-react';
import { SITE_CONFIG } from '@/lib/siteConfig';
import { LightBrowserFrame, LightPhoneFrame } from '@/components/home/DeviceFrames';
import { AdminDashboardMockup } from '@/components/home/mockups/AdminDashboardMockup';
import { TechnicianAppMockup } from '@/components/home/mockups/TechnicianAppMockup';
import { TechnicianAppSection } from '@/components/home/TechnicianAppSection';
import { AdminDashboardSection } from '@/components/home/AdminDashboardSection';
import { ClientPortalSection } from '@/components/home/ClientPortalSection';
import { FinalCtaSection } from '@/components/home/FinalCtaSection';

export const metadata: Metadata = {
  title: 'Fire Safety AMC Software Modules & Products | VigilAMC',
  description:
    "Explore VigilAMC's suite of tools for fire safety agencies: Asset Tag ID registers, mobile field inspection logs, and client compliance portals.",
  alternates: {
    canonical: '/products',
  },
  openGraph: {
    title: 'Fire Safety AMC Software Modules & Products | VigilAMC',
    description:
      "Explore VigilAMC's suite of tools for fire safety agencies: Asset Tag ID registers, mobile field inspection logs, and client compliance portals.",
    url: `${SITE_CONFIG.SITE_URL}/products`,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'website',
    images: [
      {
        url: `${SITE_CONFIG.SITE_URL}/screenshots/dashboard-fire-1440x900.png`,
        width: 1440,
        height: 900,
        alt: 'VigilAMC Admin Dashboard and Field Technician App overview',
      },
    ],
  },
};

export default function ProductsPage() {
  return (
    <div className="w-full bg-[#FFFFFF] text-[#1C1917] overflow-x-clip">
      {/* Compact Hero with Dashboard + Phone Combo */}
      <section
        aria-label="VigilAMC Product Suite Overview"
        className="pt-8 pb-14 sm:pt-12 sm:pb-16 lg:pt-14 lg:pb-20 border-b border-[#FED7AA]/40"
        style={{
          background: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8F2 100%)',
        }}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-[820px] mx-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF8F2] border border-[#FED7AA] mb-4 sm:mb-5">
              <Flame className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
              <span className="text-xs sm:text-[13px] font-semibold text-[#C2410C]">
                The VigilAMC Product Suite
              </span>
            </div>

            <h1 className="font-display text-[36px] sm:text-[50px] lg:text-[60px] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#1C1917] text-balance">
              One record for the field, the office,{' '}
              <span className="text-[#C2410C]">and the building.</span>
            </h1>

            <p className="mt-4 sm:mt-5 text-[17px] sm:text-[19px] leading-[1.55] text-[#44403C] max-w-[640px] mx-auto">
              The field app, the office dashboard, and the client portal, all working from the same live inspection record.
            </p>

            {/* Quick Product Anchors */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <a
                href="#technician-app"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#FED7AA] text-xs font-bold text-[#1C1917] hover:border-[#C2410C] hover:text-[#C2410C] transition-colors"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                <span>01 · Technician App</span>
              </a>
              <a
                href="#admin-dashboard"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#FED7AA] text-xs font-bold text-[#1C1917] hover:border-[#C2410C] hover:text-[#C2410C] transition-colors"
              >
                <Monitor className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                <span>02 · Admin Dashboard</span>
              </a>
              <a
                href="#client-portal"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#FED7AA] text-xs font-bold text-[#1C1917] hover:border-[#C2410C] hover:text-[#C2410C] transition-colors"
              >
                <Building2 className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                <span>03 · Client Portal</span>
              </a>
            </div>

            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/contact"
                className="btn-flame w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-2xl text-white font-bold text-[15px] inline-flex items-center justify-center gap-2 shadow-[0_12px_28px_-8px_rgba(194,65,12,0.45)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
              >
                <span>Book a 15-min walkthrough</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/login?mode=signup"
                className="min-h-[44px] px-2 py-2 font-semibold text-[15px] text-[#C2410C] hover:text-[#9A3412] underline underline-offset-4 inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
              >
                Start free testing
              </Link>
            </div>
          </div>

          {/* Dashboard + Phone Combo Visual */}
          <div className="mt-8 sm:mt-10 max-w-[1120px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
            <div className="lg:col-span-9">
              <LightBrowserFrame url="vigilamc.com/dashboard · Admin Control">
                <AdminDashboardMockup variant="hero" />
              </LightBrowserFrame>
            </div>

            <div className="lg:col-span-3 flex justify-center">
              <div className="w-[215px] sm:w-[226px]">
                <LightPhoneFrame>
                  <TechnicianAppMockup variant="hero" />
                </LightPhoneFrame>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Product 01: Flagship Technician App (with Book a Free Demo CTA) */}
      <TechnicianAppSection showDemoCta />

      {/* Product 02: Admin Dashboard (with Book a Free Demo CTA) */}
      <AdminDashboardSection showDemoCta />

      {/* Product 03: Client Portal (with Book a Free Demo CTA) */}
      <ClientPortalSection showDemoCta />

      {/* Final Conversion Band */}
      <FinalCtaSection />
    </div>
  );
}
