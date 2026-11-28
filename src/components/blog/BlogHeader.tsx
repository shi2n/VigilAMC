'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, LogIn, Menu, X } from 'lucide-react';
import { SITE_CONFIG } from '@/lib/siteConfig';

interface BlogHeaderProps {
  blogHomeHref: string;
}

const MAIN_NAV_LINKS = [
  { name: 'Home', href: SITE_CONFIG.SITE_URL },
  { name: 'Features', href: `${SITE_CONFIG.SITE_URL}/features` },
  { name: 'Pricing', href: `${SITE_CONFIG.SITE_URL}/pricing` },
  { name: 'Audit Calculator', href: `${SITE_CONFIG.SITE_URL}/tools/extinguisher-calculator` },
];

export function BlogHeader({ blogHomeHref }: BlogHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <header
      data-testid="blog-glass-navbar"
      className="sticky top-0 z-50 w-full bg-white/95 backdrop-blur-md border-b border-[#FED7AA]/60 shadow-sm"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand + Blog Badge */}
        <div className="flex items-center gap-2.5 shrink-0">
          <a
            href={SITE_CONFIG.SITE_URL}
            className="inline-flex items-center gap-2.5 min-h-[44px] px-1 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] group"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-tile-192.png"
              alt="VigilAMC Logo"
              width={36}
              height={36}
              className="w-9 h-9 rounded-xl object-cover shadow-sm shrink-0 transition-transform duration-200 group-hover:scale-105"
            />
            <span className="font-display text-lg sm:text-xl font-bold tracking-[-0.02em] text-[#1C1917]">
              Vigil<span className="text-[#C2410C]">AMC</span>
            </span>
          </a>

          <span className="text-[#FED7AA] font-light select-none" aria-hidden="true">
            /
          </span>

          <Link
            href={blogHomeHref}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF4EC] border border-[#FED7AA]/80 text-xs font-bold uppercase tracking-wider text-[#C2410C] hover:bg-[#FFEDD5] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
            <span>Blog</span>
          </Link>
        </div>

        {/* Desktop Nav */}
        <nav aria-label="Blog Navigation" className="hidden md:flex items-center gap-1">
          <Link
            href={blogHomeHref}
            className="min-h-[44px] inline-flex items-center px-3.5 py-2 rounded-xl text-sm font-semibold text-[#C2410C] bg-[#FFF4EC] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
          >
            Articles
          </Link>
          {MAIN_NAV_LINKS.map((link) => (
            <a
              key={link.name}
              href={link.href}
              className="min-h-[44px] inline-flex items-center px-3.5 py-2 rounded-xl text-sm font-medium text-[#44403C] hover:text-[#1C1917] hover:bg-[#FFF8F2] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
            >
              {link.name}
            </a>
          ))}
        </nav>

        {/* Desktop CTAs */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          <a
            href={`${SITE_CONFIG.SITE_URL}/login`}
            className="min-h-[44px] h-[44px] px-4 rounded-xl border border-[#C2410C] text-[#C2410C] hover:bg-[#FFF0E6] font-bold text-sm inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Login</span>
          </a>
          <a
            href={`${SITE_CONFIG.SITE_URL}/contact`}
            className="btn-flame min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-bold shadow-[0_6px_20px_-4px_rgba(194,65,12,0.38)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
          >
            <span>Book Demo</span>
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>

        {/* Mobile Actions */}
        <div className="flex md:hidden items-center gap-2">
          <a
            href={`${SITE_CONFIG.SITE_URL}/contact`}
            className="btn-flame min-h-[44px] inline-flex items-center justify-center px-3.5 py-2 rounded-xl text-white text-xs font-bold whitespace-nowrap shadow-sm"
          >
            Book Demo
          </a>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-[#1C1917] hover:bg-[#FFF4EC] border border-[#FED7AA]/70"
            aria-expanded={mobileOpen}
            aria-label="Toggle blog navigation menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-white border-t border-[#FED7AA]/60 shadow-lg px-4 pt-3 pb-5 space-y-3">
          <div className="flex flex-col gap-2.5 pb-3 border-b border-[#FED7AA]/50">
            <a
              href={`${SITE_CONFIG.SITE_URL}/login`}
              onClick={() => setMobileOpen(false)}
              className="min-h-[48px] w-full rounded-xl border border-[#C2410C] text-[#C2410C] hover:bg-[#FFF0E6] font-bold text-sm inline-flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>Login</span>
            </a>
            <a
              href={`${SITE_CONFIG.SITE_URL}/contact`}
              onClick={() => setMobileOpen(false)}
              className="btn-flame min-h-[48px] w-full rounded-xl text-white font-bold text-sm inline-flex items-center justify-center gap-1.5"
            >
              <span>Book a Free Demo</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
          <nav aria-label="Mobile Blog Navigation" className="space-y-1">
            <Link
              href={blogHomeHref}
              onClick={() => setMobileOpen(false)}
              className="min-h-[44px] flex items-center px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-[#FFF4EC] text-[#C2410C]"
            >
              All Articles
            </Link>
            {MAIN_NAV_LINKS.map((link) => (
              <a
                key={link.name}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] flex items-center px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[#1C1917] hover:bg-[#FFF4EC] hover:text-[#C2410C]"
              >
                {link.name}
              </a>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
