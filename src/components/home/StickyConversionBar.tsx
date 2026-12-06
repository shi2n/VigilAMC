'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Flame, X } from 'lucide-react';

export function StickyConversionBar() {
  const [pastHero, setPastHero] = useState(false);
  const [finalCtaVisible, setFinalCtaVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setPastHero(window.scrollY > 420);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const target = document.getElementById('final-cta');
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setFinalCtaVisible(entry.isIntersecting);
      },
      { threshold: 0.1 }
    );
    io.observe(target);
    return () => io.disconnect();
  }, []);

  if (dismissed || !pastHero || finalCtaVisible) return null;

  return (
    <aside
      data-testid="sticky-conversion-bar"
      aria-label="Quick actions"
      className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 max-w-[740px] sm:w-[calc(100%-2rem)] print:hidden no-print"
    >
      <div className="rounded-2xl bg-white/95 backdrop-blur-md border border-[#FED7AA] shadow-[0_20px_50px_-14px_rgba(28,25,23,0.28)] px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3">
        <div className="hidden md:flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#FFF0E6] border border-[#FED7AA] flex items-center justify-center text-[#C2410C] shrink-0">
            <Flame className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#1C1917] truncate">
              Run your fire-safety AMC from one place
            </div>
            <div className="text-[11px] text-[#44403C] truncate">
              Offline field app, dashboard, and 5-page Form B
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-1 md:flex-initial justify-end">
          <Link
            href="/contact"
            data-testid="sticky-cta-book-demo"
            className="btn-flame flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 py-2 rounded-xl font-bold text-xs sm:text-[13px] whitespace-nowrap shadow-[0_8px_20px_-6px_rgba(194,65,12,0.45)]"
          >
            <span>Book a Free Demo</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>

          <Link
            href="/start-trial"
            data-testid="sticky-cta-start-trial"
            className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center px-4 sm:px-5 py-2 rounded-xl font-bold text-xs sm:text-[13px] bg-[#1C1917] hover:bg-[#292524] text-white whitespace-nowrap transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
          >
            <span>Start Free Trial</span>
          </Link>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss quick actions bar"
            className="w-9 h-9 rounded-xl bg-[#FFF8F2] hover:bg-[#FFF0E6] border border-[#FED7AA] text-[#44403C] hover:text-[#1C1917] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}

export default StickyConversionBar;
