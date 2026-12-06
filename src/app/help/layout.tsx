import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';

export const metadata: Metadata = {
  title: 'Help & Settings Guide | VigilAMC',
  description:
    'Self-serve documentation for VigilAMC Agency Admin settings, Technician field app preferences, dispatch matching workflows, and troubleshooting.',
  alternates: {
    canonical: '/help',
  },
  openGraph: {
    title: 'Help & Settings Guide | VigilAMC',
    description:
      'Everything you need to configure your VigilAMC workspace, manage technician dispatches, and troubleshoot common settings issues.',
    url: `${SITE_CONFIG.SITE_URL}/help`,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'website',
  },
};

export default function HelpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
