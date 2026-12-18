'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter, useSelectedLayoutSegment } from 'next/navigation';
import { CorporateHeader } from './CorporateHeader';
import { CorporateFooter } from './CorporateFooter';
import { isIosApp } from '@/lib/native/nativeBridge';

/** Field-app routes. Pricing, signup, demo, and the agency dashboard stay outside the iOS shell. */
const IOS_APP_PATH = /^\/(technician|login|reset-password|auth|report|verify|help)(\/|$)/;

interface SiteLayoutProps {
  children: React.ReactNode;
}

export function SiteLayout({ children }: SiteLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const segment = useSelectedLayoutSegment();
  const [iosApp, setIosApp] = useState(false);

  useEffect(() => {
    const nativeIos = isIosApp();
    setIosApp(nativeIos);
    if (!nativeIos) return;
    const path = pathname || '/';
    if (!IOS_APP_PATH.test(path)) {
      router.replace('/technician');
    }
  }, [pathname, router]);

  if (iosApp && pathname && !IOS_APP_PATH.test(pathname)) {
    return <div className="min-h-screen bg-white" />;
  }

  // Product & standalone surfaces (/dashboard, /technician, /report, /login, /verify, /blog)
  // bypass the main marketing header & footer and keep their dedicated layout.
  // useSelectedLayoutSegment() returns 'blog' on both SSR (Vercel edge rewrite / -> /blog)
  // and client hydration, even when the visible browser pathname is '/' or '/<slug>'.
  const isProductOrStandaloneSurface =
    segment === 'blog' ||
    segment === 'dashboard' ||
    segment === 'super-admin' ||
    segment === 'admin' ||
    segment === 'technician' ||
    segment === 'report' ||
    segment === 'verify' ||
    segment === 'login' ||
    pathname?.startsWith('/dashboard') ||
    pathname?.startsWith('/super-admin') ||
    pathname?.startsWith('/admin') ||
    pathname === '/technician' ||
    pathname?.startsWith('/technician/') ||
    pathname?.startsWith('/report') ||
    pathname?.startsWith('/verify') ||
    pathname?.startsWith('/login') ||
    pathname === '/blog' ||
    pathname?.startsWith('/blog/');

  if (isProductOrStandaloneSurface) {
    return (
      <div className="min-h-screen font-sans selection:bg-[#C2410C] selection:text-white print:bg-white w-full max-w-full overflow-x-hidden">
        {children}
      </div>
    );
  }

  const isInternalWorkspaceRoute =
    pathname?.startsWith('/amc') ||
    pathname?.startsWith('/assets') ||
    pathname?.startsWith('/buildings') ||
    pathname?.startsWith('/certificates') ||
    pathname?.startsWith('/portal') ||
    pathname?.startsWith('/reset-password') ||
    pathname?.startsWith('/auth');

  const isLandingPage = pathname === '/';
  const surfaceClass = isInternalWorkspaceRoute
    ? ''
    : isLandingPage
    ? ' public-liquid-glass landing-liquid-glass'
    : ' public-liquid-glass';

  return (
    <div
      className={`min-h-screen flex flex-col bg-white text-[#1C1917] font-sans selection:bg-[#EA580C] selection:text-white w-full max-w-full overflow-x-clip${surfaceClass}`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:px-4 focus:py-2 focus:bg-[#EA580C] focus:text-white focus:font-semibold focus:rounded-xl focus:shadow-xl focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#EA580C]"
      >
        Skip to main content
      </a>
      <div className="print:hidden no-print sticky top-0 z-50">
        <CorporateHeader />
      </div>

      <main id="main-content" tabIndex={-1} className="flex-1 w-full focus:outline-none">
        {children}
      </main>

      <div className="print:hidden no-print">
        <CorporateFooter />
      </div>
    </div>
  );
}
