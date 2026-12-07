import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';

export const metadata: Metadata = {
  title: 'Agency Login & Free Testing Access | VigilAMC',
  description:
    'Sign in to your VigilAMC agency dashboard or create an agency account for free testing access to offline inspections, equipment registers, and compliance reports.',
  alternates: {
    canonical: '/login',
  },
  openGraph: {
    title: 'Agency Login & Free Testing Access | VigilAMC',
    description:
      'Sign in to your VigilAMC agency dashboard or create an agency account for free testing access.',
    url: `${SITE_CONFIG.SITE_URL}/login`,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Agency Login & Free Testing Access | VigilAMC',
    description:
      'Sign in to your VigilAMC agency dashboard or create an agency account for free testing access.',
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
