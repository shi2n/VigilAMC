'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  Flame,
  MapPin,
  CheckCircle2,
  LayoutDashboard,
  ShieldCheck,
} from 'lucide-react';
import heroTechnician from '../../../public/images/hero-technician-v2.jpg';
import { LightBrowserFrame, LightPhoneFrame } from './DeviceFrames';
import {
  AdminDashboardMockup,
  type AdminMockupView,
} from './mockups/AdminDashboardMockup';
import { TechnicianAppMockup } from './mockups/TechnicianAppMockup';

const HERO_TRUTHS = [
  'Offline outbox',
  'GPS photo on the visit',
  'Signed inspection report',
];

const HERO_VIEWS: {
  id: AdminMockupView;
  label: string;
  urlSuffix: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'OVERVIEW',
    label: 'Overview Summary',
    urlSuffix: 'Overview',
    icon: LayoutDashboard,
  },
  {
    id: 'CLIENT_INSIGHTS',
    label: 'Client Insights Portal',
    urlSuffix: 'Client Insights',
    icon: ShieldCheck,
  },
  {
    id: 'FIRE_EQUIPMENT',
    label: 'Fire Equipment Registry',
    urlSuffix: 'Fire Equipment',
    icon: Flame,
  },
];

export function HeroSection() {
  const [heroView, setHeroView] = useState<AdminMockupView>('OVERVIEW');
  const activeMeta = HERO_VIEWS.find((v) => v.id === heroView) ?? HERO_VIEWS[0];

  return (
    <section
      id="hero-screen"
      aria-label="VigilAMC Fire Safety Compliance Platform Overview"
      className="relative overflow-hidden pt-7 pb-14 sm:pt-9 sm:pb-16 lg:pt-10 lg:pb-20"
      style={{
        background: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8F2 100%)',
      }}
    >
      {/* Subtle warm ambient radial behind hero visual */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[28%] left-1/2 -translate-x-1/2 w-[900px] h-[440px] rounded-full"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(234, 88, 12, 0.10) 0%, rgba(255, 140, 66, 0.05) 45%, rgba(255, 255, 255, 0) 72%)',
        }}
      />

      <div className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Centered Apple-grade Hero Copy */}
        <div className="text-center max-w-[960px] mx-auto">
          <div className="lg-pill inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF8F2] border border-[#FED7AA] shadow-[0_1px_2px_rgba(28,25,23,0.04)] mb-4 sm:mb-5">
            <Flame className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
            <span className="text-xs sm:text-[13px] font-semibold text-[#C2410C]">
              Built for fire-safety agencies
            </span>
          </div>

          <h1 className="font-sans font-bold tracking-[-0.035em] text-[#1C1917] text-[36px] sm:text-[52px] lg:text-[64px] leading-[1.06] text-balance">
            Run your entire fire-safety agency from{' '}
            <span className="text-[#C2410C]">one place.</span>
          </h1>

          <p className="mt-5 sm:mt-6 text-[17px] sm:text-[19px] text-[#44403C] max-w-[680px] mx-auto leading-[1.55]">
            A basement check with no signal stays on the technician&apos;s phone, then syncs to the office with the GPS photo. The inspection report carries your letterhead and license number.
          </p>

          {/* Primary CTA (glossy liquid glass) + Secondary frosted translucent white glass CTA */}
          <div className="mt-7 sm:mt-8 flex flex-col items-center justify-center gap-3.5">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 w-full sm:w-auto">
              <Link
                href="/contact"
                data-testid="hero-book-demo-btn"
                className="btn-flame w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-[15px] font-semibold text-[15px] shadow-[0_8px_24px_-6px_rgba(194,65,12,0.4)]"
              >
                <span>Book a 15-min walkthrough</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/login?mode=signup"
                data-testid="hero-start-trial-btn"
                className="btn-liquid-secondary w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-1.5 px-6 py-3.5 rounded-[15px] font-semibold text-[15px] text-[#C2410C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
              >
                <span>Start free testing</span>
              </Link>
            </div>
            <p className="text-[13px] text-[#57534E] font-medium">
              Bring one building&apos;s Excel register. We map the columns on the call.
            </p>
          </div>

          {/* Proof Chips */}
          <div
            data-testid="hero-stat-strip"
            className="mt-6 sm:mt-7 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[13px] font-semibold text-[#1C1917]"
          >
            {HERO_TRUTHS.map((item, idx) => (
              <React.Fragment key={item}>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" aria-hidden="true" />
                  <span>{item}</span>
                </span>
                {idx < HERO_TRUTHS.length - 1 && (
                  <span className="text-[#78716C] hidden sm:inline" aria-hidden="true">
                    ·
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Verbatim Offline Micro-copy under Hero Chips */}
          <p
            data-testid="hero-offline-microcopy"
            className="mt-3 text-[13px] sm:text-sm text-[#44403C] max-w-[660px] mx-auto leading-relaxed"
          >
            The phone saves the checklist and the photos in an outbox. When the signal returns, that visit syncs to the office with the GPS coordinates, the time, and the Asset Tag ID on the photo.
          </p>
        </div>

        {/* Hero Product Visual Stage: Interactive Dashboard + Field Technician App + On-Site Proof */}
        <div className="mt-8 sm:mt-10 relative max-w-[1180px] mx-auto">
          {/* Interactive Module Switcher above Hero Stage */}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 mb-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] mr-1">
              Explore live workspace:
            </span>
            <div
              role="tablist"
              aria-label="Hero admin dashboard preview views"
              className="lg-segmented inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white border border-[#FED7AA] shadow-2xs"
            >
              {HERO_VIEWS.map((view) => {
                const Icon = view.icon;
                const selected = heroView === view.id;
                return (
                  <button
                    key={view.id}
                    type="button"
                    role="tab"
                    data-testid={`hero-view-tab-${view.id.toLowerCase()}`}
                    aria-selected={selected}
                    onClick={() => setHeroView(view.id)}
                    className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all duration-300 cursor-pointer ${
                      selected
                        ? 'lg-segment-active bg-[#C2410C] text-white shadow-2xs'
                        : 'text-[#44403C] hover:text-[#1C1917] hover:bg-[#FFF8F2]/90'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{view.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
            {/* Admin Dashboard Browser Chrome (Interactive Overview, Client Insights, Fire Equipment) */}
            <div className="lg:col-span-7">
              <LightBrowserFrame url={`vigilamc.com/dashboard · ${activeMeta.urlSuffix}`}>
                <AdminDashboardMockup
                  variant="hero"
                  activeView={heroView}
                  onViewChange={setHeroView}
                  hideMobileTabs
                />
              </LightBrowserFrame>
            </div>

            {/* Right Column: Live Field Technician Phone App + On-Site GPS Proof Photo */}
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div className="max-w-[226px] mx-auto w-full">
                <LightPhoneFrame>
                  <TechnicianAppMockup variant="hero" />
                </LightPhoneFrame>
              </div>

              <div className="lg-card lg-card-interactive max-w-[240px] sm:max-w-none mx-auto w-full rounded-2xl bg-white p-2.5 border border-[#E7E5E4] shadow-[0_18px_40px_-20px_rgba(28,25,23,0.20)]">
                <div className="relative aspect-[3/4] w-full rounded-xl overflow-hidden bg-[#FFF8F2]">
                  <Image
                    src={heroTechnician}
                    alt="Fire safety technician inspecting an extinguisher pressure gauge on site"
                    fill
                    priority
                    sizes="(min-width: 1024px) 220px, 45vw"
                    className="object-cover object-[70%_30%]"
                  />
                  <div className="absolute inset-x-2 bottom-2 rounded-lg bg-[#1C1917]/80 backdrop-blur-xs px-2.5 py-1.5 text-[10px] font-mono text-white">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold">EXT-104</span>
                      <span className="text-[#6EE7B7] font-bold">±4m GPS</span>
                    </div>
                    <div className="text-[9px] text-white/85 truncate">
                      28.6279° N, 77.3649° E
                    </div>
                  </div>
                </div>
                <div className="pt-2.5 px-1 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#1C1917]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                    GPS Proof
                  </span>
                  <span className="text-[#047857]">On Site</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
