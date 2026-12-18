'use client';

import React from 'react';
import Link from 'next/link';
import { FileSpreadsheet, MapPinOff, ClockAlert } from 'lucide-react';
import { AppleReveal } from './AppleReveal';

const OWNER_PAINS = [
  {
    icon: FileSpreadsheet,
    text: 'A missed Excel cell lapses an AMC or upsets an RWA.',
  },
  {
    icon: MapPinOff,
    text: 'A technician says they visited, and you have no GPS photo when the society questions the bill.',
  },
  {
    icon: ClockAlert,
    text: 'Form B week turns into a weekend of stitching WhatsApp and paper.',
  },
];

export function ProblemSection() {
  return (
    <section
      id="the-problem"
      data-testid="owner-pains-strip"
      aria-label="Why fire-safety agencies switch to VigilAMC"
      className="py-10 sm:py-12 bg-[#FFF8F2] border-b border-[#FED7AA]/60"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {OWNER_PAINS.map((pain, idx) => {
            const Icon = pain.icon;
            return (
              <AppleReveal key={pain.text} delayMs={idx * 50}>
                <div className="lg-card lg-card-interactive h-full rounded-2xl bg-white border border-[#FED7AA]/80 p-5 shadow-[0_10px_28px_-20px_rgba(28,25,23,0.12)] flex items-start gap-3.5">
                  <div className="lg-icon-well w-9 h-9 rounded-xl bg-[#FFF0E6] border border-[#FED7AA] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4 text-[#C2410C]" aria-hidden="true" />
                  </div>
                  <p className="text-[15px] font-semibold text-[#1C1917] leading-snug">
                    {pain.text}
                  </p>
                </div>
              </AppleReveal>
            );
          })}
        </div>

        <p
          data-testid="owner-pains-walkthrough-line"
          className="mt-6 text-center text-sm font-semibold text-[#44403C]"
        >
          The walkthrough is 15 minutes. Bring one building&apos;s Excel register.{' '}
          <Link
            href="/contact"
            className="text-[#C2410C] hover:text-[#9A3412] underline underline-offset-4 font-bold"
          >
            Book a 15-min walkthrough
          </Link>
        </p>
      </div>
    </section>
  );
}

export default ProblemSection;
