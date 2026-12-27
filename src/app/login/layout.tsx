import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';

export const metadata: Metadata = {
  title: 'Agency Login & Account Setup | VigilAMC',
  description:
    'Sign in to your VigilAMC agency dashboard or create your agency account and activate a plan.',
  alternates: {
    canonical: '/login',
  },
  openGraph: {
    title: 'Agency Login & Account Setup | VigilAMC',
    description:
      'Sign in to your VigilAMC agency dashboard or create your agency account.',
    url: `${SITE_CONFIG.SITE_URL}/login`,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Agency Login & Account Setup | VigilAMC',
    description:
      'Sign in to your VigilAMC agency dashboard or create your agency account.',
    creator: '@vigilamc',
  },
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
