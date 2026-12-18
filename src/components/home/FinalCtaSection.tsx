'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Mail, Phone } from 'lucide-react';
import { SITE_CONFIG } from '@/lib/siteConfig';

export function FinalCtaSection() {
  return (
    <section
      id="final-cta"
      data-testid="final-cta-section"
      aria-labelledby="final-cta-heading"
      className="relative overflow-hidden py-20 sm:py-28 bg-[#C2410C] text-white border-t border-[#EA580C]"
    >
      {/* Subtle FIRE ember radial highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[780px] h-[360px] rounded-full"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(234, 88, 12, 0.75) 0%, rgba(194, 65, 12, 0) 72%)',
        }}
      />

      <div className="relative z-10 max-w-[1000px] mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <h2
          id="final-cta-heading"
          className="font-sans font-bold text-[34px] sm:text-[44px] lg:text-[52px] leading-[1.08] tracking-[-0.03em] text-white text-balance"
        >
          Bring one register. Leave with a signed inspection report.
        </h2>

        <p className="mt-4 sm:mt-5 text-[17px] sm:text-[19px] text-white/95 max-w-[600px] mx-auto leading-relaxed">
          Fifteen minutes with the person who will import the sheet. Your buildings stay yours.
        </p>

        {/* Primary glossy white glass button + Secondary frosted glass button */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3.5 sm:gap-4">
          <Link
            href="/contact"
            data-testid="final-cta-book-demo"
            className="btn-liquid-on-orange w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-[15px] bg-white hover:bg-[#FFF8F2] text-[#9A3412] font-bold text-[15px] shadow-lg"
          >
            <span>Book a 15-min walkthrough</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>

          <Link
            href="/login?mode=signup"
            data-testid="final-cta-start-trial"
            className="btn-liquid-ghost-on-orange w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center px-6 py-3.5 rounded-[15px] bg-white/15 hover:bg-white/25 border border-white/40 text-white font-semibold text-[15px] transition-colors"
          >
            <span>Start free testing</span>
          </Link>
        </div>

        {/* Short legal reminder */}
        <p className="mt-6 text-xs text-white/85">
          You still sign the report. We prepare the pages from GPS visits.
        </p>

        {/* Subtle Direct Phone & Email */}
        <div className="mt-6 pt-6 border-t border-white/20 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-white/90">
          <a
            href={SITE_CONFIG.PHONE_TEL}
            className="inline-flex items-center gap-1.5 hover:underline underline-offset-4"
          >
            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{SITE_CONFIG.PHONE_DISPLAY}</span>
          </a>
          <a
            href={`mailto:${SITE_CONFIG.SALES_EMAIL}`}
            className="inline-flex items-center gap-1.5 hover:underline underline-offset-4"
          >
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{SITE_CONFIG.SALES_EMAIL}</span>
          </a>
        </div>
      </div>
    </section>
  );
}

export default FinalCtaSection;
