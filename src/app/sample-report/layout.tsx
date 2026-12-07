import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';

export const metadata: Metadata = {
  title: 'Sample Fire Safety Inspection & Compliance Report | VigilAMC',
  description:
    'Preview an A4 fire safety inspection report with GPS readings, photo annexure, IS 2190 defect flags, and an itemized GST repair quote.',
  alternates: {
    canonical: '/sample-report',
  },
  openGraph: {
    title: 'Sample Fire Safety Inspection & Compliance Report | VigilAMC',
    description:
      'Preview an A4 fire safety inspection report with GPS readings, photo annexure, IS 2190 defect flags, and an itemized GST repair quote.',
    url: `${SITE_CONFIG.SITE_URL}/sample-report`,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sample Fire Safety Inspection & Compliance Report | VigilAMC',
    description:
      'Preview an A4 fire safety inspection report with GPS readings, photo annexure, IS 2190 defect flags, and an itemized GST repair quote.',
    creator: '@vigilamc',
  },
};

export default function SampleReportLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
