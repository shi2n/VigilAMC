'use client';

import React from 'react';
import Link from 'next/link';
import {
  Instagram,
  Linkedin,
  Mail,
  Phone,
  Rss,
  ShieldCheck,
  Twitter,
  Youtube,
} from 'lucide-react';
import { SITE_CONFIG } from '@/lib/siteConfig';
import { BlogNewsletterForm } from '@/components/blog/BlogNewsletterForm';
import { SkylineStrip } from '@/components/SkylineStrip';
import { GooglePlayBadge } from '@/components/GooglePlayBadge';
import { AppStoreBadge } from '@/components/AppStoreBadge';

interface BlogFooterProps {
  blogHomeHref: string;
  rssHref: string;
}

export function BlogFooter({ blogHomeHref, rssHref }: BlogFooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-[#FFF8F2] text-[#44403C] border-t border-[#FED7AA]/60 pt-12 sm:pt-16 pb-0 overflow-hidden no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Zone: Brand Lockup & Newsletter Card (matches CorporateFooter identity) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 pb-12 border-b border-[#FED7AA]/50 items-start">
          <div className="lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={SITE_CONFIG.SITE_URL}
                className="inline-flex items-center gap-3 min-h-[44px] rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] group"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo.svg"
                  alt="VigilAMC Brand Logo"
                  width={44}
                  height={44}
                  className="w-11 h-11 rounded-xl shadow-sm shrink-0 transition-transform duration-200 group-hover:scale-105"
                />
                <span className="font-display text-2xl font-bold tracking-tight text-[#1C1917]">
                  Vigil<span className="text-[#C2410C]">AMC</span>
                </span>
              </a>
              <Link
                href={blogHomeHref}
                className="lg-pill inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold text-[#C2410C]"
              >
                Insights
              </Link>
            </div>

            <p className="text-sm text-[#44403C] leading-relaxed max-w-lg">
              Engineering guides on IS 2190 maintenance, IS 2189 alarm reliability, Form B renewals, and field operations for Indian fire-safety AMC teams.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <GooglePlayBadge size="sm" theme="light" />
              <AppStoreBadge size="sm" theme="light" />
              <span className="text-xs text-[#57534E] font-medium block w-full sm:w-auto">
                Field app on Google Play &amp; Apple App Store.
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="blog-floating-glass-panel p-6 sm:p-7 space-y-3.5">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  Compliance Dispatch
                </span>
                <h3 className="font-display text-lg font-bold text-[#1C1917] tracking-tight">
                  Get new fire-safety guides by email
                </h3>
              </div>
              <BlogNewsletterForm source="blog-footer" />
            </div>
          </div>
        </div>

        {/* Middle Zone: 4 Directory Columns */}
        <div className="py-11 border-b border-[#FED7AA]/50">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 lg:gap-10">
            <nav aria-label="Editorial Topics" className="space-y-3">
              <h4 className="font-display text-xs font-bold text-[#1C1917]">
                Editorial
              </h4>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link href={blogHomeHref} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    All Insights
                  </Link>
                </li>
                <li>
                  <a href={rssHref} className="inline-flex items-center gap-1.5 text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    <Rss className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                    <span>RSS Feed</span>
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/sample-report`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Sample Form B Report
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/tools/extinguisher-calculator`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Free Audit Calculator
                  </a>
                </li>
              </ul>
            </nav>

            <nav aria-label="Platform" className="space-y-3">
              <h4 className="font-display text-xs font-bold text-[#1C1917]">
                Platform
              </h4>
              <ul className="space-y-2 text-sm">
                <li>
                  <a href={SITE_CONFIG.SITE_URL} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Home
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/technician-app`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Technician App
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/features`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Features
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/pricing`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Pricing
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/demo`} className="text-[#C2410C] hover:text-[#9A3412] transition-colors font-semibold">
                    Demo Tour
                  </a>
                </li>
              </ul>
            </nav>

            <nav aria-label="Company" className="space-y-3">
              <h4 className="font-display text-xs font-bold text-[#1C1917]">
                Company
              </h4>
              <ul className="space-y-2 text-sm">
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/about`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Why VigilAMC
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/founder`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Founder Desk
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/help`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Help &amp; Guide
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/privacy`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a href={`${SITE_CONFIG.SITE_URL}/terms`} className="text-[#44403C] hover:text-[#EA580C] transition-colors font-medium">
                    Terms &amp; Conditions
                  </a>
                </li>
              </ul>
            </nav>

            <div className="space-y-3">
              <h4 className="font-display text-xs font-bold text-[#1C1917]">
                Connect
              </h4>
              <div className="space-y-2 text-sm">
                <a
                  href={`mailto:${SITE_CONFIG.EMAILS.sales}`}
                  className="inline-flex items-center gap-1.5 text-[#44403C] hover:text-[#EA580C] transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-[#C2410C] shrink-0" aria-hidden="true" />
                  <span>{SITE_CONFIG.EMAILS.sales}</span>
                </a>
                <a
                  href={SITE_CONFIG.PHONE_TEL}
                  className="flex items-center gap-1.5 font-semibold text-[#1C1917] hover:text-[#EA580C] transition-colors"
                >
                  <Phone className="w-3.5 h-3.5 text-[#C2410C] shrink-0" aria-hidden="true" />
                  <span>{SITE_CONFIG.PHONE_DISPLAY}</span>
                </a>
                <div className="pt-2 flex items-center gap-2">
                  <a
                    href={SITE_CONFIG.SOCIAL.YOUTUBE}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="VigilAMC on YouTube"
                    className="lg-icon-btn w-9 h-9 rounded-xl flex items-center justify-center"
                  >
                    <Youtube className="w-4 h-4 text-[#C2410C]" aria-hidden="true" />
                  </a>
                  <a
                    href={SITE_CONFIG.SOCIAL.LINKEDIN}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="VigilAMC on LinkedIn"
                    className="lg-icon-btn w-9 h-9 rounded-xl flex items-center justify-center"
                  >
                    <Linkedin className="w-4 h-4 text-[#0077B5]" aria-hidden="true" />
                  </a>
                  <a
                    href={SITE_CONFIG.SOCIAL.INSTAGRAM}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="VigilAMC on Instagram"
                    className="lg-icon-btn w-9 h-9 rounded-xl flex items-center justify-center"
                  >
                    <Instagram className="w-4 h-4 text-[#E1306C]" aria-hidden="true" />
                  </a>
                  <a
                    href={SITE_CONFIG.SOCIAL.TWITTER}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="VigilAMC on X"
                    className="lg-icon-btn w-9 h-9 rounded-xl flex items-center justify-center"
                  >
                    <Twitter className="w-4 h-4 text-[#1C1917]" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legal Line */}
        <div className="py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#57534E]">
          <p className="text-center sm:text-left leading-relaxed">
            VigilAMC is fire-safety AMC software for Indian agencies. Licensed agencies sign and stamp statutory reports.
          </p>
          <p className="font-semibold text-[#1C1917] shrink-0">
            &copy; {currentYear} VigilAMC. All Rights Reserved.
          </p>
        </div>
      </div>

      <div className="w-full mt-2 -mb-px">
        <SkylineStrip />
      </div>
    </footer>
  );
}
