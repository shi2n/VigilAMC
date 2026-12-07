import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';

export const metadata: Metadata = {
  title: 'Product Walkthroughs & Inspection Scenarios | VigilAMC',
  description:
    'Product walkthroughs showing how fire-safety AMC agencies run offline basement inspections, track overdue units, and prepare A4 inspection reports in VigilAMC.',
  alternates: {
    canonical: '/customers',
  },
  openGraph: {
    title: 'Product Walkthroughs & Inspection Scenarios | VigilAMC',
    description:
      'Product walkthroughs showing how fire-safety AMC agencies run offline basement inspections, track overdue units, and prepare A4 inspection reports in VigilAMC.',
    url: `${SITE_CONFIG.SITE_URL}/customers`,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'website',
  },
};

export default function CustomersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
