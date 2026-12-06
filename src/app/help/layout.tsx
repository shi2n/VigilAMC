import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/siteConfig';

const PAGE_URL = `${SITE_CONFIG.SITE_URL}/help`;
const OG_IMAGE = `${SITE_CONFIG.SITE_URL}/images/help/admin-profile-branding.png`;

export const metadata: Metadata = {
  title: 'Help & Settings Guide | Agency Admin, Technician App & Troubleshooting | VigilAMC',
  description:
    'Self-serve VigilAMC Help & Settings Guide with real screen previews for Agency Admin branding, roles, rate cards, SLAs, Technician skill tags, shift availability, notifications, and troubleshooting.',
  keywords: [
    'VigilAMC Help Guide',
    'VigilAMC Settings Guide',
    'Fire Safety AMC Software Help',
    'Agency Admin Settings Guide',
    'Technician Field App Settings',
    'Form-B White-Label Report Branding',
    'AMC Compliance Cycles and SLAs',
    'Technician Skill Tags Auto-Dispatch',
    'Offline Field Inspection Sync Troubleshooting',
    'VigilAMC FAQ',
  ],
  alternates: {
    canonical: '/help',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    title: 'Help & Settings Guide | VigilAMC',
    description:
      'Configure Agency Admin branding, roles, pricing, and SLAs, set up Technician skill tags and alerts, and troubleshoot common workspace issues with real screen previews.',
    url: PAGE_URL,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: 'en_IN',
    type: 'article',
    images: [
      {
        url: OG_IMAGE,
        width: 1440,
        height: 900,
        alt: 'VigilAMC Agency Settings and Help Guide screen preview',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Help & Settings Guide | VigilAMC',
    description:
      'Step-by-step documentation and real screen previews for VigilAMC Agency Admin Settings, Technician Settings, dispatch matching, and self-serve troubleshooting.',
    creator: '@vigilamc',
    images: [OG_IMAGE],
  },
};

export default function HelpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
