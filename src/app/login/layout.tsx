import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';

export const metadata: Metadata = {
  title: 'Agency Login & Free 1-Month Demo | VigilAMC',
  description:
    'Sign in to your VigilAMC agency dashboard or create an agency account to enjoy a free 1-month demo.',
  alternates: {
    canonical: '/login',
  },
  openGraph: {
    title: 'Agency Login & Free 1-Month Demo | VigilAMC',
    description:
      'Sign in to your VigilAMC agency dashboard or enjoy a free 1-month demo.',
    url: `${SITE_CONFIG.SITE_URL}/login`,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Agency Login & Free 1-Month Demo | VigilAMC',
    description:
      'Sign in to your VigilAMC agency dashboard or enjoy a free 1-month demo.',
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
