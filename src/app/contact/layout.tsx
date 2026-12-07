import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';

export const metadata: Metadata = {
  title: 'Book a 15-Min Walkthrough | Contact VigilAMC',
  description:
    'Book a 15-minute walkthrough for your fire-safety AMC agency. Bring one building Excel register and see offline basement checks and inspection reports.',
  alternates: {
    canonical: '/contact',
  },
  openGraph: {
    title: 'Book a 15-Min Walkthrough | Contact VigilAMC',
    description:
      'Book a 15-minute walkthrough for your fire-safety AMC agency. Bring one building Excel register and see offline basement checks and inspection reports.',
    url: `${SITE_CONFIG.SITE_URL}/contact`,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'website',
  },
};

export default function ContactLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
