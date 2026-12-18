import React from 'react';
import Link from 'next/link';
import { Calendar, ArrowUpRight, FileText } from 'lucide-react';
import { SITE_CONFIG } from '@/lib/siteConfig';

/**
 * Dated seasonal banner for the January Form B filing window.
 * Remove after January 2027.
 */
export function JanuaryFormBBand() {
  return (
    <section
      id="january-form-b-window"
      data-testid="january-form-b-band"
      aria-label="January Form B filing window"
      className="bg-[#FFF4EC] border-y border-[#FED7AA] py-5 sm:py-6"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="lg-icon-well w-9 h-9 rounded-xl bg-white border border-[#FED7AA] flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
            <Calendar className="w-4 h-4 text-[#C2410C]" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
              January Filing Window
            </p>
            <p className="text-sm sm:text-[15px] font-semibold text-[#1C1917] leading-snug">
              January Form B filings are the next window. Licensed agencies sign the certificate. VigilAMC prepares the inspection file from GPS visits.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0 pl-12 lg:pl-0">
          <a
            href={`${SITE_CONFIG.BLOG_URL}/form-b-fire-safety-compliance-india`}
            className="btn-liquid-secondary min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-[#C2410C]"
          >
            <span>Form B filing guide</span>
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </a>
          <Link
            href="/sample-report"
            className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-bold text-[#1C1917] hover:text-[#C2410C] underline underline-offset-4 transition-colors duration-300"
          >
            <FileText className="w-4 h-4 text-[#C2410C]" aria-hidden="true" />
            <span>Open the sample report</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

export default JanuaryFormBBand;
