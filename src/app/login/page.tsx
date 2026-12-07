import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';
import LoginClient, { type LoginAuthMode } from './LoginClient';

export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams?: {
    mode?: string | string[];
  };
}

function resolveMode(searchParams?: { mode?: string | string[] }): {
  initialMode: LoginAuthMode;
  initialSignInMethod: 'PASSWORD' | 'EMAIL_OTP';
} {
  const raw = Array.isArray(searchParams?.mode)
    ? searchParams?.mode[0]
    : searchParams?.mode;
  const requested = (raw || '').toLowerCase();

  if (requested === 'signup') {
    return { initialMode: 'SIGN_UP', initialSignInMethod: 'PASSWORD' };
  }
  if (requested === 'otp') {
    return { initialMode: 'SIGN_IN', initialSignInMethod: 'EMAIL_OTP' };
  }
  if (requested === 'forgot') {
    return { initialMode: 'FORGOT_PASSWORD', initialSignInMethod: 'PASSWORD' };
  }
  if (requested === 'complete-profile') {
    return { initialMode: 'COMPLETE_PROFILE', initialSignInMethod: 'PASSWORD' };
  }
  return { initialMode: 'SIGN_IN', initialSignInMethod: 'PASSWORD' };
}

export function generateMetadata({ searchParams }: LoginPageProps): Metadata {
  const { initialMode } = resolveMode(searchParams);

  if (initialMode === 'SIGN_UP') {
    return {
      title: 'Create Your Agency Account · Free Testing Access | VigilAMC',
      description:
        'Start free testing access on VigilAMC. Create your agency account, verify your email with OTP, and start with a clean workspace for your buildings and Excel register.',
      alternates: { canonical: '/login?mode=signup' },
      openGraph: {
        title: 'Create Your Agency Account · Free Testing Access | VigilAMC',
        description:
          'Create your VigilAMC agency account for free testing access.',
        url: `${SITE_CONFIG.SITE_URL}/login?mode=signup`,
        siteName: SITE_CONFIG.COMPANY_NAME,
        locale: 'en_IN',
        type: 'website',
      },
    };
  }

  return {
    title: 'Agency Login | VigilAMC',
    description:
      'Sign in to your VigilAMC agency dashboard to manage fire safety inspections, equipment registers, and technician schedules.',
    alternates: { canonical: '/login' },
    openGraph: {
      title: 'Agency Login | VigilAMC',
      description: 'Sign in to your VigilAMC agency dashboard.',
      url: `${SITE_CONFIG.SITE_URL}/login`,
      siteName: SITE_CONFIG.COMPANY_NAME,
      locale: 'en_IN',
      type: 'website',
    },
  };
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  const { initialMode, initialSignInMethod } = resolveMode(searchParams);

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FFF8F2]" />}>
      <LoginClient
        initialMode={initialMode}
        initialSignInMethod={initialSignInMethod}
      />
    </Suspense>
  );
}
