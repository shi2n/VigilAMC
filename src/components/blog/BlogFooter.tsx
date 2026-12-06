'use client';

import React from 'react';
import Link from 'next/link';
import { Rss, ShieldCheck } from 'lucide-react';
import { SITE_CONFIG } from '@/lib/siteConfig';
import { NewsletterForm } from '@/components/NewsletterForm';
import { SkylineStrip } from '@/components/SkylineStrip';

interface BlogFooterProps {
  blogHomeHref: string;
  rssHref: string;
}

export function BlogFooter({ blogHomeHref, rssHref }: BlogFooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-[#FFF8F2] text-[#44403C] border-t border-[#FED7AA]/60 pt-12 sm:pt-14 pb-0 overflow-hidden no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-10 border-b border-[#FED7AA]/50 items-start">
          <div className="lg:col-span-6 space-y-4">
            <a
              href={SITE_CONFIG.SITE_URL}
              className="inline-flex items-center gap-3 min-h-[44px] rounded-xl group"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.svg"
                alt="VigilAMC Brand Logo"
                width={40}
                height={40}
                className="w-10 h-10 rounded-xl shadow-sm shrink-0 transition-transform duration-200 group-hover:scale-105"
              />
              <span className="font-display text-2xl font-bold tracking-tight text-[#1C1917]">
                Vigil<span className="text-[#C2410C]">AMC</span>{' '}
                <span className="text-base font-semibold text-[#57534E]">Blog</span>
              </span>
            </a>

            <p className="text-sm text-[#44403C] leading-relaxed max-w-md">
              Field guides on IS 2190 maintenance, Form B compliance, and fire-safety AMC operations across India.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-sm font-medium">
              <Link
                href={blogHomeHref}
                className="text-[#44403C] hover:text-[#EA580C] transition-colors"
              >
                All Articles
              </Link>
              <a
                href={`${SITE_CONFIG.SITE_URL}/features`}
                className="text-[#44403C] hover:text-[#EA580C] transition-colors"
              >
                Platform Features
              </a>
              <a
                href={`${SITE_CONFIG.SITE_URL}/pricing`}
                className="text-[#44403C] hover:text-[#EA580C] transition-colors"
              >
                Pricing
              </a>
              <a
                href={`${SITE_CONFIG.SITE_URL}/help`}
                className="text-[#44403C] hover:text-[#EA580C] transition-colors"
              >
                Help &amp; Guide
              </a>
              <a
                href={`${SITE_CONFIG.SITE_URL}/contact`}
                className="text-[#C2410C] font-semibold hover:text-[#9A3412] transition-colors"
              >
                Contact
              </a>
              <a
                href={rssHref}
                className="inline-flex items-center gap-1 text-[#44403C] hover:text-[#EA580C] transition-colors"
              >
                <Rss className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                <span>RSS</span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl bg-white/85 backdrop-blur-md border border-[#FED7AA]/70 p-6 shadow-[0_8px_30px_rgb(234,88,12,0.06)] space-y-3">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  Compliance Dispatch
                </span>
                <h3 className="font-display text-lg font-bold text-[#1C1917] tracking-tight">
                  Get new fire-safety guides by email
                </h3>
              </div>
              <NewsletterForm />
            </div>
          </div>
        </div>

        <div className="py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#57534E]">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4">
            <a
              href={`${SITE_CONFIG.SITE_URL}/privacy`}
              className="hover:text-[#EA580C] transition-colors"
            >
              Privacy Policy
            </a>
            <a
              href={`${SITE_CONFIG.SITE_URL}/terms`}
              className="hover:text-[#EA580C] transition-colors"
            >
              Terms
            </a>
            <a
              href={SITE_CONFIG.SITE_URL}
              className="hover:text-[#EA580C] transition-colors"
            >
              vigilamc.com
            </a>
          </div>
          <p className="font-semibold text-[#1C1917]">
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
