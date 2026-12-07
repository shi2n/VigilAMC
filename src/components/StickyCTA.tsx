'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

interface StickyCTAProps {
  onOpenDemo?: () => void;
}

export function StickyCTA({ onOpenDemo }: StickyCTAProps) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 280) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (!isVisible) return null;

  return (
    <div className="fixed bottom-6 left-6 z-40 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl p-1.5 pr-4 shadow-2xl border border-[#FED7AA] flex items-center gap-3">
        {onOpenDemo ? (
          <button
            type="button"
            onClick={onOpenDemo}
            className="btn-flame flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-md cursor-pointer"
          >
            <span>Book a 15-min walkthrough</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : (
          <Link
            href="/contact"
            className="btn-flame flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-md"
          >
            <span>Book a 15-min walkthrough</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        )}

        <Link
          href="/login?mode=signup"
          className="text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] underline underline-offset-4 whitespace-nowrap"
        >
          Start free testing
        </Link>
      </div>
    </div>
  );
}
